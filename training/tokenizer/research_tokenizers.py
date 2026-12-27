"""Measure tokenizer candidates for RIKE-AI.

Trains experimental unified tokenizers on local train text. Measures the
vendored Qwen2.5 tokenizer and each candidate. Does not run model inference
and does not call a hosted AI API.
"""

from __future__ import annotations

import hashlib
import json
import platform
import sys
import time
import unicodedata
from collections import Counter
from pathlib import Path

import tokenizers
from tokenizers import Tokenizer, decoders, models, normalizers, pre_tokenizers, trainers

ROOT = Path(__file__).resolve().parents[2]
TRAIN = ROOT / "data" / "train.jsonl"
VAL = ROOT / "data" / "validation.jsonl"
FIXTURES = ROOT / "data" / "eval" / "tokenizer_fixtures.json"
QWEN_JSON = ROOT / "training" / "tokenizer" / "vendor" / "qwen2.5" / "tokenizer.json"
QWEN_CONFIG = ROOT / "training" / "tokenizer" / "vendor" / "qwen2.5" / "tokenizer_config.json"
WORK = ROOT / "training" / "tokenizer" / "work"
ARTIFACT = ROOT / "training" / "tokenizer" / "experimental" / "v0.1.0"
RESULTS = ROOT / "data" / "eval" / "tokenizer_research_results.json"
SEED = 20261228
ALGO_VOCAB = 16000
ALLOC_VOCABS = (8000, 16000)
SERVING_WINDOW = 4096
SP_MAX_SENTENCE_LENGTH = 4192
REQUIRED = [
    "bengali_script",
    "conjunct",
    "diacritic",
    "punctuation",
    "english",
    "code",
    "mixed",
]
EXTRA = ["banglish", "numerals"]
SPECIAL = ["[UNK]", "[PAD]", "[BOS]", "[EOS]"]
UNSEEN_PROBES = [
    {"id": "uu-emoji", "category": "unseen_unicode", "text": "🙂"},
    {"id": "uu-cjk", "category": "unseen_unicode", "text": "東京"},
    {"id": "uu-zwj-family", "category": "unseen_unicode", "text": "👨‍👩‍👧‍👦"},
    {"id": "uu-control", "category": "unseen_unicode", "text": "a\u0001b"},
    {"id": "uu-unused-bn", "category": "unseen_unicode", "text": "\u0980"},
]


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def nfc(text: str) -> str:
    return unicodedata.normalize("NFC", text)


def word_count(text: str) -> int:
    return len([part for part in text.split() if part])


def row_text(row: dict) -> str:
    parts: list[str] = []
    for message in row.get("messages") or []:
        if message.get("role") == "system":
            continue
        text = str(message.get("content") or "").strip()
        if text:
            parts.append(text)
    return "\n".join(parts)


def load_jsonl(path: Path) -> list[dict]:
    rows: list[dict] = []
    with path.open(encoding="utf-8") as handle:
        for line in handle:
            if line.strip():
                rows.append(json.loads(line))
    return rows


def script_class(text: str) -> str:
    has_bn = any("\u0980" <= char <= "\u09FF" for char in text)
    has_latin = any(("A" <= char <= "Z") or ("a" <= char <= "z") for char in text)
    if has_bn and has_latin:
        return "mixed_script"
    if has_bn:
        return "bengali_script"
    if has_latin:
        return "latin_script"
    return "other_script"


def profile_rows(rows: list[dict]) -> dict:
    lang = Counter()
    source = Counter()
    script = Counter()
    chars = 0
    conjunct_rows = 0
    diacritic_rows = 0
    texts = 0
    for row in rows:
        text = row_text(row)
        if not text:
            continue
        texts += 1
        lang[str(row.get("lang") or "<missing>")] += 1
        source[str(row.get("source") or "<missing>")] += 1
        script[script_class(text)] += 1
        chars += len(text)
        if "\u09CD" in text:
            conjunct_rows += 1
        if any(char in text for char in ("\u0981", "\u0982", "\u0983", "\u09BC", "\u09BE")):
            diacritic_rows += 1
    return {
        "rows": len(rows),
        "nonempty_texts": texts,
        "chars": chars,
        "lang_counts": dict(sorted(lang.items())),
        "source_counts": dict(sorted(source.items())),
        "script_counts": dict(sorted(script.items())),
        "rows_with_hasant": conjunct_rows,
        "rows_with_selected_marks": diacritic_rows,
    }


def write_corpus(rows: list[dict], path: Path) -> dict:
    path.parent.mkdir(parents=True, exist_ok=True)
    lines = 0
    skipped_over_sp_limit = 0
    with path.open("w", encoding="utf-8", newline="\n") as handle:
        for row in rows:
            text = row_text(row).replace("\r\n", "\n").replace("\r", "\n")
            if not text.strip():
                continue
            flat = text.replace("\n", " ")
            if len(flat) > SP_MAX_SENTENCE_LENGTH:
                skipped_over_sp_limit += 1
            handle.write(flat + "\n")
            lines += 1
    return {
        "path": str(path.relative_to(ROOT)).replace("\\", "/"),
        "lines": lines,
        "bytes": path.stat().st_size,
        "sha256": sha256_file(path),
        "lines_over_sentencepiece_max_length": skipped_over_sp_limit,
        "sentencepiece_max_sentence_length": SP_MAX_SENTENCE_LENGTH,
    }


def load_fixtures() -> list[dict]:
    payload = json.loads(FIXTURES.read_text(encoding="utf-8"))
    return payload["fixtures"]


def encode_ids(tokenizer, text: str) -> list[int]:
    if hasattr(tokenizer, "encode") and not hasattr(tokenizer, "EncodeAsIds"):
        return list(tokenizer.encode(text).ids)
    return list(tokenizer.EncodeAsIds(text))


def decode_ids(tokenizer, ids: list[int]) -> str:
    if hasattr(tokenizer, "decode") and not hasattr(tokenizer, "DecodeIds"):
        return tokenizer.decode(ids)
    return tokenizer.DecodeIds(ids)


def unk_id(tokenizer) -> int | None:
    if hasattr(tokenizer, "token_to_id"):
        value = tokenizer.token_to_id("[UNK]")
        return int(value) if value is not None else None
    if hasattr(tokenizer, "unk_id"):
        value = tokenizer.unk_id()
        return int(value) if value is not None and value >= 0 else None
    return None


def vocab_size(tokenizer) -> int:
    if hasattr(tokenizer, "get_vocab_size"):
        return int(tokenizer.get_vocab_size())
    return int(tokenizer.GetPieceSize())


def measure_texts(tokenizer, items: list[dict]) -> dict:
    rows = []
    tokens = 0
    chars = 0
    words = 0
    nfc_ok = 0
    exact_ok = 0
    unk_tokens = 0
    texts_with_unk = 0
    over_window = 0
    max_item_tokens = 0
    unknown = unk_id(tokenizer)
    started = time.perf_counter()
    for item in items:
        text = item["text"]
        ids = encode_ids(tokenizer, text)
        decoded = decode_ids(tokenizer, ids)
        row_unk = sum(1 for token_id in ids if unknown is not None and token_id == unknown)
        rec = {
            "id": item.get("id"),
            "category": item.get("category"),
            "tokens": len(ids),
            "chars": len(text),
            "words": word_count(text),
            "utf8_bytes": len(text.encode("utf-8")),
            "roundtrip_nfc": decoded == nfc(text),
            "roundtrip_exact": decoded == text,
            "unk_tokens": row_unk,
        }
        rows.append(rec)
        tokens += rec["tokens"]
        chars += rec["chars"]
        words += rec["words"]
        nfc_ok += int(rec["roundtrip_nfc"])
        exact_ok += int(rec["roundtrip_exact"])
        unk_tokens += row_unk
        texts_with_unk += int(row_unk > 0)
        over_window += int(rec["tokens"] > SERVING_WINDOW)
        if rec["tokens"] > max_item_tokens:
            max_item_tokens = rec["tokens"]
    elapsed = time.perf_counter() - started
    return {
        "items": len(items),
        "tokens": tokens,
        "chars": chars,
        "words": words,
        "tokens_per_char": (tokens / chars) if chars else None,
        "tokens_per_word": (tokens / words) if words else None,
        "tokens_per_item": (tokens / len(items)) if items else None,
        "nfc_roundtrip_ok": nfc_ok,
        "exact_roundtrip_ok": exact_ok,
        "unk_tokens": unk_tokens,
        "texts_with_unk": texts_with_unk,
        "unk_token_rate": (unk_tokens / tokens) if tokens else None,
        "items_over_serving_window": over_window,
        "max_item_tokens": max_item_tokens,
        "serving_window": SERVING_WINDOW,
        "encode_seconds": elapsed,
        "tokens_per_second": (tokens / elapsed) if elapsed else None,
        "rows": rows,
    }


def category_metrics(measured: dict) -> dict:
    grouped: dict[str, list[dict]] = {}
    for row in measured["rows"]:
        grouped.setdefault(row["category"] or "heldout", []).append(row)
    out = {}
    for name, rows in grouped.items():
        tokens = sum(row["tokens"] for row in rows)
        chars = sum(row["chars"] for row in rows)
        words = sum(row["words"] for row in rows)
        out[name] = {
            "items": len(rows),
            "tokens": tokens,
            "chars": chars,
            "words": words,
            "tokens_per_char": (tokens / chars) if chars else None,
            "tokens_per_word": (tokens / words) if words else None,
            "nfc_roundtrip_ok": sum(1 for row in rows if row["roundtrip_nfc"]),
            "exact_roundtrip_ok": sum(1 for row in rows if row["roundtrip_exact"]),
            "unk_tokens": sum(row["unk_tokens"] for row in rows),
        }
    return out


def fragmentation(tokenizer, items: list[dict]) -> dict:
    words = 0
    tokens = 0
    max_tokens = 0
    words_tokens_gt_chars = 0
    words_tokens_gt_bytes = 0
    for item in items:
        for word in item["text"].split():
            ids = encode_ids(tokenizer, word)
            count = len(ids)
            words += 1
            tokens += count
            if count > max_tokens:
                max_tokens = count
            if count > len(word):
                words_tokens_gt_chars += 1
            if count > len(word.encode("utf-8")):
                words_tokens_gt_bytes += 1
    return {
        "words": words,
        "tokens": tokens,
        "tokens_per_word": (tokens / words) if words else None,
        "max_tokens_per_word": max_tokens,
        "words_tokens_gt_chars": words_tokens_gt_chars,
        "words_tokens_gt_utf8_bytes": words_tokens_gt_bytes,
    }


def compact_measure(measured: dict) -> dict:
    return {key: value for key, value in measured.items() if key != "rows"}


def measure_candidate(tokenizer, fixtures: list[dict], val_items: list[dict]) -> dict:
    fixture = measure_texts(tokenizer, fixtures)
    heldout = measure_texts(tokenizer, val_items)
    unseen = measure_texts(tokenizer, UNSEEN_PROBES)
    return {
        "vocab_size": vocab_size(tokenizer),
        "unk_id": unk_id(tokenizer),
        "fixture": compact_measure(fixture),
        "fixture_categories": category_metrics(fixture),
        "heldout": compact_measure(heldout),
        "heldout_lang": category_metrics(heldout),
        "unseen_unicode": compact_measure(unseen),
        "unseen_unicode_rows": unseen["rows"],
        "fragmentation_fixtures": fragmentation(tokenizer, fixtures),
        "fragmentation_bengali_fixtures": fragmentation(
            tokenizer,
            [item for item in fixtures if item["category"] in {"bengali_script", "conjunct"}],
        ),
        "fragmentation_english_fixtures": fragmentation(
            tokenizer,
            [item for item in fixtures if item["category"] == "english"],
        ),
    }


def train_hf_bpe(corpus: Path, vocab: int, dest: Path, byte_level: bool) -> Tokenizer:
    tokenizer = Tokenizer(models.BPE(unk_token="[UNK]"))
    tokenizer.normalizer = normalizers.NFC()
    if byte_level:
        tokenizer.pre_tokenizer = pre_tokenizers.ByteLevel(add_prefix_space=False)
        tokenizer.decoder = decoders.ByteLevel()
        trainer = trainers.BpeTrainer(
            vocab_size=vocab,
            special_tokens=SPECIAL,
            initial_alphabet=pre_tokenizers.ByteLevel.alphabet(),
            show_progress=False,
        )
    else:
        tokenizer.pre_tokenizer = pre_tokenizers.Whitespace()
        trainer = trainers.BpeTrainer(
            vocab_size=vocab,
            special_tokens=SPECIAL,
            show_progress=False,
        )
    tokenizer.train([str(corpus)], trainer)
    dest.parent.mkdir(parents=True, exist_ok=True)
    tokenizer.save(str(dest))
    return tokenizer


def train_hf_unigram(corpus: Path, vocab: int, dest: Path) -> Tokenizer:
    tokenizer = Tokenizer(models.Unigram())
    tokenizer.normalizer = normalizers.NFC()
    tokenizer.pre_tokenizer = pre_tokenizers.Whitespace()
    trainer = trainers.UnigramTrainer(
        vocab_size=vocab,
        special_tokens=SPECIAL,
        unk_token="[UNK]",
        show_progress=False,
    )
    tokenizer.train([str(corpus)], trainer)
    dest.parent.mkdir(parents=True, exist_ok=True)
    tokenizer.save(str(dest))
    return tokenizer


def train_sentencepiece(corpus: Path, vocab: int, dest_prefix: Path):
    import sentencepiece as spm

    dest_prefix.parent.mkdir(parents=True, exist_ok=True)
    model_prefix = str(dest_prefix)
    spm.SentencePieceTrainer.train(
        input=str(corpus),
        model_prefix=model_prefix,
        vocab_size=vocab,
        model_type="unigram",
        character_coverage=1.0,
        unk_id=0,
        pad_id=1,
        bos_id=2,
        eos_id=3,
        unk_piece="[UNK]",
        pad_piece="[PAD]",
        bos_piece="[BOS]",
        eos_piece="[EOS]",
        normalization_rule_name="identity",
        num_threads=1,
        shuffle_input_sentence=False,
        max_sentence_length=SP_MAX_SENTENCE_LENGTH,
    )
    return spm.SentencePieceProcessor(model_file=model_prefix + ".model")


def qwen_special_tokens() -> list[str]:
    config = json.loads(QWEN_CONFIG.read_text(encoding="utf-8"))
    decoder = config.get("added_tokens_decoder") or {}
    names = []
    for item in decoder.values():
        if item.get("special"):
            names.append(item.get("content"))
    return names


def decide(qwen_fixture: dict) -> dict:
    required_fail = []
    categories = qwen_fixture["categories"]
    for name in REQUIRED:
        summary = categories[name]
        if summary["nfc_roundtrip_ok"] != summary["items"]:
            required_fail.append(name)
    if required_fail:
        label = "integrity_fix_required"
        keep_qwen = False
    else:
        label = "retain_qwen_tokenizer_for_adaptation"
        keep_qwen = True
    return {
        "label": label,
        "keep_qwen_tokenizer_for_adaptation": keep_qwen,
        "experimental_tokenizers_are_research_only": True,
        "separate_language_tokenizers": False,
        "live_chat_tokenizer_changed": False,
        "required_nfc_failures": required_fail,
        "reason": (
            "Qwen2.5 required-category fixtures failed NFC round-trip."
            if required_fail
            else (
                "Qwen2.5 required-category fixtures passed NFC round-trip. "
                "Keep that tokenizer for live serving and Qwen adaptation. "
                "Experimental tokenizers stay research artifacts."
            )
        ),
    }


def trainer_config() -> dict:
    return {
        "seed": SEED,
        "hf_seed_applied": False,
        "hf_seed_note": (
            "Hugging Face tokenizers trainers used in this step do not accept "
            "the recorded seed. Training order is the corpus file order."
        ),
        "algorithm_vocab": ALGO_VOCAB,
        "allocation_vocabs": list(ALLOC_VOCABS),
        "hf_normalizer": "NFC",
        "hf_bpe_pre_tokenizer": "Whitespace",
        "hf_unigram_pre_tokenizer": "Whitespace",
        "hf_byte_bpe_pre_tokenizer": "ByteLevel",
        "hf_byte_bpe_add_prefix_space": False,
        "sentencepiece_model_type": "unigram",
        "sentencepiece_normalization": "identity",
        "sentencepiece_character_coverage": 1.0,
        "sentencepiece_shuffle_input_sentence": False,
        "sentencepiece_num_threads": 1,
        "sentencepiece_max_sentence_length": SP_MAX_SENTENCE_LENGTH,
        "corpus_text": "train user and assistant messages; system skipped; newlines flattened to spaces",
        "serving_window": SERVING_WINDOW,
    }


def candidate_manifest_view(candidate: dict) -> dict:
    return {
        "kind": candidate["kind"],
        "vocab_size": candidate["vocab_size"],
        "files": candidate["files"],
        "fixture_nfc_roundtrip_ok": candidate["fixture"]["nfc_roundtrip_ok"],
        "fixture_items": candidate["fixture"]["items"],
        "heldout_nfc_roundtrip_ok": candidate["heldout"]["nfc_roundtrip_ok"],
        "heldout_items": candidate["heldout"]["items"],
        "bengali_tokens_per_word": candidate["fixture_categories"]["bengali_script"][
            "tokens_per_word"
        ],
        "english_tokens_per_word": candidate["fixture_categories"]["english"]["tokens_per_word"],
        "heldout_tokens_per_second": candidate["heldout"]["tokens_per_second"],
    }


def main() -> None:
    run_started = time.perf_counter()
    if not TRAIN.exists() or not VAL.exists():
        raise SystemExit("Missing data/train.jsonl or data/validation.jsonl")

    ARTIFACT.mkdir(parents=True, exist_ok=True)
    WORK.mkdir(parents=True, exist_ok=True)

    train_rows = load_jsonl(TRAIN)
    val_rows = load_jsonl(VAL)
    fixtures = load_fixtures()
    corpus_info = write_corpus(train_rows, WORK / "train_corpus.txt")
    val_items = []
    for index, row in enumerate(val_rows):
        text = row_text(row)
        if text:
            val_items.append(
                {
                    "id": row.get("id") or f"val:{index}",
                    "category": str(row.get("lang") or "heldout"),
                    "text": text,
                }
            )

    sentencepiece_available = False
    sentencepiece_version = None
    try:
        import sentencepiece as spm

        sentencepiece_available = True
        sentencepiece_version = getattr(spm, "__version__", "unknown")
    except ImportError:
        sentencepiece_available = False

    candidates: dict[str, dict] = {}

    qwen = Tokenizer.from_file(str(QWEN_JSON))
    qwen_measured = measure_candidate(qwen, fixtures, val_items)
    candidates["qwen2.5"] = {
        "kind": "vendored_byte_level_bpe",
        **qwen_measured,
        "files": {
            "tokenizer.json": {
                "sha256": sha256_file(QWEN_JSON),
                "bytes": QWEN_JSON.stat().st_size,
            }
        },
    }

    train_jobs = [
        ("hf_bpe_16000", "hf_bpe", ALGO_VOCAB, False),
        ("hf_unigram_16000", "hf_unigram", ALGO_VOCAB, False),
        ("hf_byte_bpe_16000", "hf_byte_bpe", ALGO_VOCAB, True),
        ("hf_byte_bpe_8000", "hf_byte_bpe", 8000, True),
    ]

    for name, kind, vocab, byte_level in train_jobs:
        dest = ARTIFACT / f"{name}.json"
        started = time.perf_counter()
        if kind == "hf_bpe":
            tokenizer = train_hf_bpe(WORK / "train_corpus.txt", vocab, dest, False)
        elif kind == "hf_unigram":
            tokenizer = train_hf_unigram(WORK / "train_corpus.txt", vocab, dest)
        else:
            tokenizer = train_hf_bpe(WORK / "train_corpus.txt", vocab, dest, True)
        train_seconds = time.perf_counter() - started
        measured = measure_candidate(tokenizer, fixtures, val_items)
        candidates[name] = {
            "kind": kind,
            "vocab_size_requested": vocab,
            "train_seconds": train_seconds,
            **measured,
            "files": {
                dest.name: {"sha256": sha256_file(dest), "bytes": dest.stat().st_size}
            },
        }
        print(f"trained {name} vocab={measured['vocab_size']} train_seconds={train_seconds:.4f}")

    if sentencepiece_available:
        prefix = ARTIFACT / "sentencepiece_unigram_16000"
        started = time.perf_counter()
        sp = train_sentencepiece(WORK / "train_corpus.txt", ALGO_VOCAB, prefix)
        train_seconds = time.perf_counter() - started
        measured = measure_candidate(sp, fixtures, val_items)
        model_path = Path(str(prefix) + ".model")
        vocab_path = Path(str(prefix) + ".vocab")
        candidates["sentencepiece_unigram_16000"] = {
            "kind": "sentencepiece_unigram",
            "vocab_size_requested": ALGO_VOCAB,
            "train_seconds": train_seconds,
            **measured,
            "files": {
                model_path.name: {
                    "sha256": sha256_file(model_path),
                    "bytes": model_path.stat().st_size,
                },
                vocab_path.name: {
                    "sha256": sha256_file(vocab_path),
                    "bytes": vocab_path.stat().st_size,
                },
            },
        }
        print(
            "trained sentencepiece_unigram_16000 "
            f"vocab={measured['vocab_size']} train_seconds={train_seconds:.4f}"
        )

    qwen_fixture_view = {"categories": candidates["qwen2.5"]["fixture_categories"]}
    decision = decide(qwen_fixture_view)

    fertility_compare = {}
    qwen_bn = candidates["qwen2.5"]["fixture_categories"]["bengali_script"]["tokens_per_word"]
    for name, candidate in candidates.items():
        bn = candidate["fixture_categories"]["bengali_script"]["tokens_per_word"]
        en = candidate["fixture_categories"]["english"]["tokens_per_word"]
        fertility_compare[name] = {
            "bengali_tokens_per_word": bn,
            "english_tokens_per_word": en,
            "banglish_tokens_per_word": candidate["fixture_categories"]["banglish"][
                "tokens_per_word"
            ],
            "mixed_tokens_per_word": candidate["fixture_categories"]["mixed"]["tokens_per_word"],
            "code_tokens_per_word": candidate["fixture_categories"]["code"]["tokens_per_word"],
            "numerals_tokens_per_word": candidate["fixture_categories"]["numerals"][
                "tokens_per_word"
            ],
            "bengali_tokens_per_word_minus_qwen": (
                None if bn is None or qwen_bn is None else bn - qwen_bn
            ),
        }

    config = trainer_config()
    manifest = {
        "name": "rike-ai-experimental-tokenizer",
        "version": "v0.1.0",
        "seed": SEED,
        "created_date": "2026-12-28",
        "corpus": corpus_info,
        "config": config,
        "algorithm_vocab": ALGO_VOCAB,
        "allocation_vocabs": list(ALLOC_VOCABS),
        "live_tokenizer": {
            "path": "training/tokenizer/vendor/qwen2.5/tokenizer.json",
            "sha256": sha256_file(QWEN_JSON),
            "compatible_with_experimental": False,
            "reason": "Vocab size and merges differ. Embedding resize would be required.",
        },
        "decision": decision,
        "metrics": {
            name: candidate_manifest_view(candidate) for name, candidate in candidates.items()
        },
        "candidates": {
            name: {
                "kind": candidate["kind"],
                "vocab_size": candidate["vocab_size"],
                "files": candidate["files"],
            }
            for name, candidate in candidates.items()
        },
    }
    manifest_path = ARTIFACT / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    run_seconds = time.perf_counter() - run_started
    result = {
        "step": 32,
        "date": "2026-12-28",
        "seed": SEED,
        "inference_calls": 0,
        "hosted_ai_api_calls": 0,
        "python_version": sys.version,
        "platform": platform.platform(),
        "tokenizers_version": tokenizers.__version__,
        "sentencepiece_available": sentencepiece_available,
        "sentencepiece_version": sentencepiece_version,
        "research_run_seconds": run_seconds,
        "config": config,
        "corpus_profile": {
            "train": profile_rows(train_rows),
            "validation": profile_rows(val_rows),
        },
        "corpus": corpus_info,
        "qwen_special_tokens": qwen_special_tokens(),
        "unseen_unicode_probes": UNSEEN_PROBES,
        "candidates": candidates,
        "fertility_compare": fertility_compare,
        "decision": decision,
        "manifest_path": str(manifest_path.relative_to(ROOT)).replace("\\", "/"),
        "hidden_size_local": None,
        "embedding_parameter_count": None,
        "embedding_note": (
            "Hidden size is not present in local model config files. "
            "Embedding parameter count was not computed."
        ),
    }
    RESULTS.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"wrote {RESULTS.relative_to(ROOT)}")
    print(f"decision={decision['label']}")
    print(f"research_run_seconds={run_seconds:.4f}")
    for name, candidate in candidates.items():
        bn = candidate["fixture_categories"]["bengali_script"]
        en = candidate["fixture_categories"]["english"]
        print(
            f"{name}: vocab={candidate['vocab_size']} "
            f"bn_tok/word={bn['tokens_per_word']:.4f} "
            f"en_tok/word={en['tokens_per_word']:.4f} "
            f"fixture_nfc={candidate['fixture']['nfc_roundtrip_ok']}/{candidate['fixture']['items']} "
            f"heldout_nfc={candidate['heldout']['nfc_roundtrip_ok']}/{candidate['heldout']['items']} "
            f"heldout_tok/s={candidate['heldout']['tokens_per_second']:.2f} "
            f"unseen_nfc={candidate['unseen_unicode']['nfc_roundtrip_ok']}/{candidate['unseen_unicode']['items']}"
        )


if __name__ == "__main__":
    main()

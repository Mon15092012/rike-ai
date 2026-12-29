"""Comparable TK-06..TK-10 tokenizer experiments using local corpus data only."""

from __future__ import annotations

import hashlib
import json
import random
import time
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path

import sentencepiece as spm
import tokenizers
from tokenizers import Tokenizer, decoders, models, normalizers, pre_tokenizers, trainers

ROOT = Path(__file__).resolve().parents[2]
TRAIN = ROOT / "data/train.jsonl"
VALIDATION = ROOT / "data/validation.jsonl"
FIXTURES = ROOT / "data/eval/tokenizer_fixtures.json"
TECHNICAL = ROOT / "data/eval/tokenizer_requirements_fixtures.json"
UNICODE = ROOT / "data/eval/tokenizer_unicode_normalization_fixtures.json"
BN_FRAGMENT = ROOT / "data/eval/bengali_fragmentation_fixtures.json"
OUT = ROOT / "data/eval/tokenizer_followup_results.json"
ARTIFACT = ROOT / "training/tokenizer/experimental/v0.3.0"
WORK = ROOT / "training/tokenizer/work"
SIZES = (8000, 16000)
SPECIAL = ["[UNK]", "[PAD]", "[BOS]", "[EOS]"]
SEED = 20261229
MAX_SENTENCE_CHARS = 4192
UNSEEN = [
    {"id": "u-01-han", "category": "unseen_unicode", "text": "東京"},
    {"id": "u-02-arabic", "category": "unseen_unicode", "text": "مَرْحَبًا"},
    {"id": "u-03-chakma", "category": "unseen_unicode", "text": "𑄃𑄨"},
    {"id": "u-04-emoji-zwj", "category": "unseen_unicode", "text": "🧑🏽‍🚀"},
    {"id": "u-05-control", "category": "unseen_unicode", "text": "a\u0001b\u007fc"},
    {"id": "u-06-noncharacter", "category": "unseen_unicode", "text": "x\U0010ffffy"},
]


def digest(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def row_text(row: dict) -> str:
    parts = [str(m.get("content") or "").strip() for m in row.get("messages") or []
             if m.get("role") != "system" and str(m.get("content") or "").strip()]
    return "\n".join(parts)


def load_rows(path: Path) -> list[dict]:
    with path.open(encoding="utf-8") as stream:
        return [json.loads(line) for line in stream if line.strip()]


def load_items() -> list[dict]:
    items = []
    for path in (FIXTURES, TECHNICAL, UNICODE):
        items.extend(json.loads(path.read_text(encoding="utf-8"))["fixtures"])
    return items


def prepare_rows(rows: list[dict]) -> tuple[list[dict], dict]:
    kept, excluded = [], 0
    for row in rows:
        text = unicodedata.normalize("NFC", row_text(row)).replace("\r\n", "\n").replace("\r", "\n")
        text = text.replace("\n", " ").strip()
        if not text:
            continue
        if len(text) > MAX_SENTENCE_CHARS:
            excluded += 1
            continue
        source = str(row.get("source") or "")
        lang = str(row.get("lang") or "und")
        group = "code" if source == "mbpp" else ("bn" if lang == "bn" else "en")
        kept.append({"text": text, "group": group})
    return kept, {"kept_rows": len(kept), "excluded_over_sentence_limit": excluded,
                  "max_sentence_chars": MAX_SENTENCE_CHARS,
                  "policy": "non-system message text, flattened, NFC, row order preserved; same filter for all algorithms"}


def allocation_rows(rows: list[dict], mode: str) -> tuple[list[dict], dict]:
    if mode == "corpus_observed":
        selected = rows[:]
    else:
        groups = {name: [row for row in rows if row["group"] == name] for name in ("bn", "en", "code")}
        shares = {"balanced_bn_en": {"bn": 0.5, "en": 0.5, "code": 0.0},
                  "code_10pct": {"bn": 0.45, "en": 0.45, "code": 0.10}}[mode]
        total = len(rows)
        counts = {name: round(total * share) for name, share in shares.items()}
        counts["en"] += total - sum(counts.values())
        rng = random.Random(SEED)
        selected = []
        for name in ("bn", "en", "code"):
            if counts[name] and not groups[name]:
                raise ValueError(f"no rows for allocation category {name}")
            selected.extend(rng.choice(groups[name]) for _ in range(counts[name]))
        rng.shuffle(selected)
    actual = Counter(row["group"] for row in selected)
    return selected, {"rows": len(selected), "row_counts": dict(sorted(actual.items())),
                      "row_shares": {key: actual[key] / len(selected) for key in sorted(actual)},
                      "sampling": "without replacement for observed; deterministic replacement for target share experiments",
                      "seed": SEED}


def corpus_file(rows: list[dict], mode: str) -> tuple[Path, dict]:
    path = WORK / f"followup_{mode}.txt"
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="\n") as stream:
        for row in rows:
            stream.write(row["text"] + "\n")
    return path, {"path": str(path.relative_to(ROOT)).replace("\\", "/"),
                  "bytes": path.stat().st_size, "sha256": digest(path)}


def train_byte_bpe(corpus: Path, size: int, path: Path) -> Tokenizer:
    tok = Tokenizer(models.BPE(unk_token="[UNK]"))
    tok.normalizer = normalizers.NFC()
    tok.pre_tokenizer = pre_tokenizers.ByteLevel(add_prefix_space=False)
    tok.decoder = decoders.ByteLevel()
    tok.train([str(corpus)], trainers.BpeTrainer(vocab_size=size, special_tokens=SPECIAL,
                                                initial_alphabet=pre_tokenizers.ByteLevel.alphabet(),
                                                show_progress=False))
    tok.save(str(path))
    return tok


def train_sentencepiece(corpus: Path, size: int, prefix: Path):
    spm.SentencePieceTrainer.train(input=str(corpus), model_prefix=str(prefix), vocab_size=size,
        model_type="unigram", character_coverage=1.0, unk_id=0, pad_id=1, bos_id=2, eos_id=3,
        unk_piece="[UNK]", pad_piece="[PAD]", bos_piece="[BOS]", eos_piece="[EOS]",
        normalization_rule_name="identity", num_threads=1, shuffle_input_sentence=False,
        max_sentence_length=MAX_SENTENCE_CHARS, hard_vocab_limit=False, minloglevel=2)
    return spm.SentencePieceProcessor(model_file=str(prefix) + ".model")


def encode_decode(tok, text: str, kind: str) -> tuple[list[int], str, int | None]:
    if kind == "sentencepiece_unigram":
        ids = list(tok.encode(text, out_type=int))
        return ids, tok.decode(ids), int(tok.unk_id())
    encoded = tok.encode(text, add_special_tokens=False)
    unk = tok.token_to_id("[UNK]")
    return list(encoded.ids), tok.decode(encoded.ids), int(unk) if unk is not None else None


def metric(items: list[dict], tok, kind: str) -> dict:
    start = time.perf_counter()
    words = chars = byte_count = tokens = nfc_ok = exact_ok = unk_count = 0
    max_item = 0
    rows = []
    for item in items:
        ids, decoded, unk_id = encode_decode(tok, item["text"], kind)
        word_count = len(item["text"].split())
        unk = sum(i == unk_id for i in ids) if unk_id is not None else 0
        row = {"id": item.get("id"), "category": item.get("category", "heldout"),
               "tokens": len(ids), "words": word_count, "chars": len(item["text"]),
               "utf8_bytes": len(item["text"].encode("utf-8")), "unk_tokens": unk,
               "roundtrip_exact": decoded == item["text"],
               "roundtrip_nfc": decoded == unicodedata.normalize("NFC", item["text"])}
        rows.append(row)
        tokens += row["tokens"]; words += word_count; chars += row["chars"]
        byte_count += row["utf8_bytes"]; unk_count += unk
        nfc_ok += row["roundtrip_nfc"]; exact_ok += row["roundtrip_exact"]
        max_item = max(max_item, len(ids))
    elapsed = time.perf_counter() - start
    grouped = defaultdict(list)
    for row in rows:
        grouped[row["category"]].append(row)
    by_slice = {}
    for name, group in sorted(grouped.items()):
        gt = sum(r["tokens"] for r in group); gw = sum(r["words"] for r in group)
        by_slice[name] = {"items": len(group), "tokens": gt, "words": gw,
                          "tokens_per_word": gt / gw if gw else None,
                          "tokens_per_char": gt / sum(r["chars"] for r in group),
                          "tokens_per_utf8_byte": gt / sum(r["utf8_bytes"] for r in group),
                          "nfc_roundtrip_ok": sum(r["roundtrip_nfc"] for r in group),
                          "exact_roundtrip_ok": sum(r["roundtrip_exact"] for r in group),
                          "unk_tokens": sum(r["unk_tokens"] for r in group)}
    return {"items": len(items), "tokens": tokens, "words": words, "chars": chars,
            "utf8_bytes": byte_count, "tokens_per_word": tokens / words if words else None,
            "tokens_per_char": tokens / chars if chars else None,
            "tokens_per_utf8_byte": tokens / byte_count if byte_count else None,
            "nfc_roundtrip_ok": nfc_ok, "exact_roundtrip_ok": exact_ok,
            "unk_tokens": unk_count, "unknown_token_rate": unk_count / tokens if tokens else None,
            "max_item_tokens": max_item, "encode_seconds": elapsed,
            "items_per_second": len(items) / elapsed if elapsed else None,
            "tokens_per_second": tokens / elapsed if elapsed else None,
            "by_slice": by_slice}


def bn_fragmentation(tok, kind: str) -> dict:
    payload = json.loads(BN_FRAGMENT.read_text(encoding="utf-8"))
    by_class = defaultdict(list)
    rows = []
    for item in payload["words"]:
        ids, decoded, unk = encode_decode(tok, item["text"], kind)
        rec = {"id": item["id"], "class": item["class"], "tokens": len(ids),
               "chars": len(item["text"]), "unk_tokens": sum(i == unk for i in ids) if unk is not None else 0,
               "roundtrip_nfc": decoded == unicodedata.normalize("NFC", item["text"])}
        rows.append(rec); by_class[item["class"]].append(rec)
    def summarize(group):
        return {"words": len(group), "tokens": sum(r["tokens"] for r in group),
                "tokens_per_word": sum(r["tokens"] for r in group) / len(group),
                "max_tokens_per_word": max(r["tokens"] for r in group),
                "words_over_7_tokens": sum(r["tokens"] >= 8 for r in group),
                "words_tokens_gt_codepoints": sum(r["tokens"] > r["chars"] for r in group),
                "nfc_roundtrip_ok": sum(r["roundtrip_nfc"] for r in group),
                "unk_tokens": sum(r["unk_tokens"] for r in group)}
    sentences = []
    for item in payload["sentences"]:
        ids, decoded, unk = encode_decode(tok, item["text"], kind)
        sentences.append({"id": item["id"], "tokens": len(ids), "chars": len(item["text"]),
                          "roundtrip_nfc": decoded == unicodedata.normalize("NFC", item["text"]),
                          "unk_tokens": sum(i == unk for i in ids) if unk is not None else 0})
    return {"word_overall": summarize(rows),
            "word_by_class": {name: summarize(group) for name, group in sorted(by_class.items())},
            "pathological_rule": "flag a curated word at 8 or more tokens; descriptive threshold, not a winner gate",
            "pathological_words": [r for r in rows if r["tokens"] >= 8],
            "sentence_context": {"sentences": sentences,
                "total_tokens": sum(r["tokens"] for r in sentences),
                "max_sentence_tokens": max(r["tokens"] for r in sentences),
                "serving_window_reference": 4096,
                "sentences_over_4096": sum(r["tokens"] > 4096 for r in sentences)}}


def candidate_record(name: str, tok, kind: str, fixtures: list[dict], validation: list[dict], unseen: list[dict]) -> dict:
    size = int(tok.GetPieceSize()) if kind == "sentencepiece_unigram" else tok.get_vocab_size()
    return {"kind": kind, "vocab_size": size,
            "fixtures": metric(fixtures, tok, kind), "validation": metric(validation, tok, kind),
            "unseen_unicode": metric(unseen, tok, kind), "bengali_fragmentation": bn_fragmentation(tok, kind),
            "embedding_cost": {"vocabulary_entries": size,
                "input_embedding_parameters": f"{size} * hidden_size",
                "parameter_delta_vs_qwen": f"({size} - 151665) * hidden_size",
                "fp16_or_bf16_storage_bytes": f"{size} * hidden_size * 2",
                "fp32_storage_bytes": f"{size} * hidden_size * 4",
                "untied_output_head_extra_parameters": f"{size} * hidden_size if untied",
                "hidden_size_available": False, "tied_head_status_available": False,
                "numeric_embedding_cost_claimed": False}}


def run() -> dict:
    started = time.perf_counter()
    train_rows, val_rows = load_rows(TRAIN), load_rows(VALIDATION)
    prepared, prep_meta = prepare_rows(train_rows)
    fixtures = load_items()
    validation = [{"id": row.get("id", f"v-{i}"), "category": str(row.get("lang") or "und"), "text": row_text(row)}
                  for i, row in enumerate(val_rows) if row_text(row)]
    candidates, corpora = {}, {}
    ARTIFACT.mkdir(parents=True, exist_ok=True)
    for mode in ("corpus_observed", "balanced_bn_en", "code_10pct"):
        selected, allocation = allocation_rows(prepared, mode)
        corpus, file_meta = corpus_file(selected, mode)
        corpora[mode] = {**allocation, **file_meta}
        for size in SIZES:
            name = f"byte_bpe_{mode}_{size}"
            path = ARTIFACT / f"{name}.json"
            t0 = time.perf_counter(); tok = train_byte_bpe(corpus, size, path); train_s = time.perf_counter() - t0
            candidates[name] = {**candidate_record(name, tok, "byte_level_bpe", fixtures, validation, UNSEEN),
                                "corpus": mode, "target_vocab_size": size, "train_seconds": train_s,
                                "artifact": {"path": str(path.relative_to(ROOT)).replace("\\", "/"),
                                             "bytes": path.stat().st_size, "sha256": digest(path)}}
            if mode == "corpus_observed":
                sp_prefix = ARTIFACT / f"sentencepiece_unigram_observed_{size}"
                t0 = time.perf_counter(); sp = train_sentencepiece(corpus, size, sp_prefix); sp_s = time.perf_counter() - t0
                model_path = Path(str(sp_prefix) + ".model")
                candidates[f"sentencepiece_unigram_{size}"] = {
                    **candidate_record(f"sentencepiece_unigram_{size}", sp, "sentencepiece_unigram", fixtures, validation, UNSEEN),
                    "corpus": mode, "target_vocab_size": size, "train_seconds": sp_s,
                    "artifact": {"path": str(model_path.relative_to(ROOT)).replace("\\", "/"),
                                 "bytes": model_path.stat().st_size, "sha256": digest(model_path)}}
    result = {"sequence": "TK-06..TK-10", "criteria": {
        "TK-06": "Train SentencePiece Unigram at 8k and 16k on the same NFC-prepared observed corpus; report shared metrics.",
        "TK-07": "Train byte-level BPE at 8k and 16k under the same observed-corpus condition; include six unseen Unicode probes.",
        "TK-08": "Measure 8k/16k byte-BPE candidates on observed, 50/50 bn-en, and 45/45/10 bn-en-code row shares.",
        "TK-09": "Report tokens per whitespace word for all candidates, fixture slices, and held-out language labels.",
        "TK-10": "Measure curated Bengali common/conjunct/inflection/long-compound/mark word splits and sentence token impact.",
        "integrity": "NFC round-trip is reported as a gate; no tokenizer winner or live path change is permitted from this benchmark."},
        "corpus": {"source": "data/train.jsonl", "source_sha256": digest(TRAIN),
                   "validation": "data/validation.jsonl", "validation_sha256": digest(VALIDATION),
                   "preprocessing": prep_meta, "allocations": corpora},
        "fixture_set": {"items": len(fixtures), "sha256": hashlib.sha256(json.dumps(fixtures, ensure_ascii=False, separators=(",", ":")).encode()).hexdigest(),
                        "unseen_unicode_probes": len(UNSEEN), "bengali_word_fixtures": 30},
        "trainer_config": {"byte_bpe": "NFC, ByteLevel(add_prefix_space=False), ByteLevel decoder, four specials; tokenizers " + tokenizers.__version__,
                           "sentencepiece": "Unigram, identity normalization over NFC-prepared corpus, character_coverage=1.0, one thread, no shuffle; SentencePiece " + spm.__version__,
                           "sentencepiece_max_sentence_chars": MAX_SENTENCE_CHARS, "sizes": list(SIZES), "seed_for_sampling": SEED},
        "candidates": candidates,
        "decision": {"label": "no_tokenizer_or_allocation_frozen", "live_tokenizer_changed": False,
                     "reason": "Finite fixture and source-label measurements are comparative evidence, not model compatibility or complete demand labels."},
        "resource_record": {"elapsed_seconds": time.perf_counter() - started, "paid_cost": 0,
                            "inference_calls": 0, "hosted_ai_api_calls": 0,
                            "new_dependencies": 0}}
    OUT.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return result


if __name__ == "__main__":
    result = run()
    print(f"candidates={len(result['candidates'])} fixtures={result['fixture_set']['items']} unseen={result['fixture_set']['unseen_unicode_probes']}")
    for name, candidate in result["candidates"].items():
        print(f"{name}: vocab={candidate['vocab_size']} fertility={candidate['fixtures']['tokens_per_word']:.4f} nfc={candidate['fixtures']['nfc_roundtrip_ok']}/{candidate['fixtures']['items']}")
    print(f"elapsed_seconds={result['resource_record']['elapsed_seconds']:.6f}")

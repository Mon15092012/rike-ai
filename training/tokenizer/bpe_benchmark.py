"""Train and benchmark fresh local whitespace and byte-level BPE candidates."""

from __future__ import annotations

import hashlib
import json
import time
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path

import tokenizers
from tokenizers import Tokenizer, decoders, models, normalizers, pre_tokenizers, trainers

ROOT = Path(__file__).resolve().parents[2]
TRAIN = ROOT / "data/train.jsonl"
VALIDATION = ROOT / "data/validation.jsonl"
FIXTURES = ROOT / "data/eval/tokenizer_fixtures.json"
TECHNICAL_FIXTURES = ROOT / "data/eval/tokenizer_requirements_fixtures.json"
UNICODE_FIXTURES = ROOT / "data/eval/tokenizer_unicode_normalization_fixtures.json"
ARTIFACT_DIR = ROOT / "training/tokenizer/experimental/v0.2.0"
WORK_CORPUS = ROOT / "training/tokenizer/work/bpe_benchmark_v0.2.0.txt"
RESULTS = ROOT / "data/eval/bpe_benchmark_results.json"
MANIFEST = ARTIFACT_DIR / "manifest.json"
SPECIAL = ["[UNK]", "[PAD]", "[BOS]", "[EOS]"]
TARGET_SIZES = (8000, 16000)
VARIANTS = ("whitespace", "byte_level")


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def row_text(row: dict) -> str:
    parts = []
    for message in row.get("messages") or []:
        if message.get("role") == "system":
            continue
        text = str(message.get("content") or "").strip()
        if text:
            parts.append(text)
    return "\n".join(parts)


def load_jsonl(path: Path) -> list[dict]:
    with path.open(encoding="utf-8") as stream:
        return [json.loads(line) for line in stream if line.strip()]


def items_from_rows(rows: list[dict], split: str) -> list[dict]:
    items = []
    for row in rows:
        text = row_text(row)
        if text:
            items.append({"category": str(row.get("lang") or "<missing>"), "text": text})
    return items


def load_fixtures() -> list[dict]:
    items = []
    for path in (FIXTURES, TECHNICAL_FIXTURES, UNICODE_FIXTURES):
        items.extend(json.loads(path.read_text(encoding="utf-8"))["fixtures"])
    ids = [item["id"] for item in items]
    if len(ids) != len(set(ids)):
        raise ValueError("BPE benchmark fixture ids must be unique")
    return items


def write_training_corpus(rows: list[dict]) -> dict:
    WORK_CORPUS.parent.mkdir(parents=True, exist_ok=True)
    lines = 0
    with WORK_CORPUS.open("w", encoding="utf-8", newline="\n") as stream:
        for row in rows:
            text = row_text(row).replace("\r\n", "\n").replace("\r", "\n")
            if text.strip():
                stream.write(text.replace("\n", " ") + "\n")
                lines += 1
    return {"path": str(WORK_CORPUS.relative_to(ROOT)).replace("\\", "/"), "lines": lines,
            "bytes": WORK_CORPUS.stat().st_size, "sha256": sha256(WORK_CORPUS)}


def train_bpe(corpus: Path, size: int, variant: str, dest: Path) -> tuple[Tokenizer, float]:
    tokenizer = Tokenizer(models.BPE(unk_token="[UNK]"))
    tokenizer.normalizer = normalizers.NFC()
    if variant == "byte_level":
        tokenizer.pre_tokenizer = pre_tokenizers.ByteLevel(add_prefix_space=False)
        tokenizer.decoder = decoders.ByteLevel()
        trainer = trainers.BpeTrainer(
            vocab_size=size,
            special_tokens=SPECIAL,
            initial_alphabet=pre_tokenizers.ByteLevel.alphabet(),
            show_progress=False,
        )
    else:
        tokenizer.pre_tokenizer = pre_tokenizers.Whitespace()
        trainer = trainers.BpeTrainer(vocab_size=size, special_tokens=SPECIAL, show_progress=False)
    started = time.perf_counter()
    tokenizer.train([str(corpus)], trainer)
    elapsed = time.perf_counter() - started
    dest.parent.mkdir(parents=True, exist_ok=True)
    tokenizer.save(str(dest))
    return tokenizer, elapsed


def unknown_id(tokenizer: Tokenizer) -> int | None:
    value = tokenizer.token_to_id("[UNK]")
    return int(value) if value is not None else None


def measure(items: list[dict], tokenizer: Tokenizer) -> dict:
    totals = Counter()
    token_counts = []
    encode_seconds = 0.0
    decode_seconds = 0.0
    unknown = unknown_id(tokenizer)
    max_item_tokens = 0
    for item in items:
        text = item["text"]
        start = time.perf_counter()
        encoded = tokenizer.encode(text, add_special_tokens=False)
        encode_seconds += time.perf_counter() - start
        start = time.perf_counter()
        decoded = tokenizer.decode(encoded.ids)
        decode_seconds += time.perf_counter() - start
        ids = encoded.ids
        nfc_ok = decoded == unicodedata.normalize("NFC", text)
        exact_ok = decoded == text
        unk_count = sum(token_id == unknown for token_id in ids) if unknown is not None else 0
        words = len(text.split())
        char_count = len(text)
        byte_count = len(text.encode("utf-8"))
        token_count = len(ids)
        totals["items"] += 1
        totals["tokens"] += token_count
        totals["words"] += words
        totals["chars"] += char_count
        totals["utf8_bytes"] += byte_count
        totals["nfc_roundtrip_ok"] += nfc_ok
        totals["exact_roundtrip_ok"] += exact_ok
        totals["unk_tokens"] += unk_count
        totals["items_with_unk"] += unk_count > 0
        max_item_tokens = max(max_item_tokens, token_count)
        token_counts.append(token_count)

    fragmentation_words = 0
    fragmentation_tokens = 0
    max_word_tokens = 0
    words_over_chars = 0
    words_over_bytes = 0
    for item in items:
        for word in item["text"].split():
            count = len(tokenizer.encode(word, add_special_tokens=False).ids)
            fragmentation_words += 1
            fragmentation_tokens += count
            max_word_tokens = max(max_word_tokens, count)
            words_over_chars += count > len(word)
            words_over_bytes += count > len(word.encode("utf-8"))

    tokens = totals["tokens"]
    result = dict(totals)
    result.update({
        "token_coverage_rate": ((tokens - totals["unk_tokens"]) / tokens) if tokens else None,
        "nfc_roundtrip_rate": totals["nfc_roundtrip_ok"] / totals["items"] if totals["items"] else None,
        "exact_roundtrip_rate": totals["exact_roundtrip_ok"] / totals["items"] if totals["items"] else None,
        "tokens_per_word": tokens / totals["words"] if totals["words"] else None,
        "tokens_per_char": tokens / totals["chars"] if totals["chars"] else None,
        "tokens_per_utf8_byte": tokens / totals["utf8_bytes"] if totals["utf8_bytes"] else None,
        "max_item_tokens": max_item_tokens,
        "encode_seconds": encode_seconds,
        "decode_seconds": decode_seconds,
        "items_per_second": totals["items"] / encode_seconds if encode_seconds else None,
        "utf8_bytes_per_second": totals["utf8_bytes"] / encode_seconds if encode_seconds else None,
        "tokens_per_second": tokens / encode_seconds if encode_seconds else None,
        "fragmentation": {
            "words": fragmentation_words,
            "tokens": fragmentation_tokens,
            "tokens_per_word": fragmentation_tokens / fragmentation_words if fragmentation_words else None,
            "max_tokens_per_word": max_word_tokens,
            "words_tokens_gt_chars": words_over_chars,
            "words_tokens_gt_utf8_bytes": words_over_bytes,
        },
    })
    return result


def group_items(items: list[dict]) -> dict[str, list[dict]]:
    groups: dict[str, list[dict]] = defaultdict(list)
    for item in items:
        groups[item["category"]].append(item)
    return dict(sorted(groups.items()))


def candidate_metrics(tokenizer: Tokenizer, fixtures: list[dict], validation: list[dict]) -> dict:
    fixture_groups = group_items(fixtures)
    validation_groups = group_items(validation)
    return {
        "vocab_size": tokenizer.get_vocab_size(),
        "unknown_token_id": unknown_id(tokenizer),
        "fixtures_overall": measure(fixtures, tokenizer),
        "fixtures_by_slice": {name: measure(items, tokenizer) for name, items in fixture_groups.items()},
        "validation_overall": measure(validation, tokenizer),
        "validation_by_language": {name: measure(items, tokenizer) for name, items in validation_groups.items()},
    }


def run() -> dict:
    run_started = time.perf_counter()
    train_rows = load_jsonl(TRAIN)
    validation_rows = load_jsonl(VALIDATION)
    fixtures = load_fixtures()
    validation = items_from_rows(validation_rows, "validation")
    corpus_meta = write_training_corpus(train_rows)
    ARTIFACT_DIR.mkdir(parents=True, exist_ok=True)
    candidates = {}
    candidate_manifest = {}
    for variant in VARIANTS:
        for size in TARGET_SIZES:
            name = f"bpe_{variant}_{size}"
            path = ARTIFACT_DIR / f"{name}.json"
            tokenizer, train_seconds = train_bpe(WORK_CORPUS, size, variant, path)
            candidates[name] = {
                "variant": variant,
                "target_vocab_size": size,
                "train_seconds": train_seconds,
                "artifact_bytes": path.stat().st_size,
                "artifact_sha256": sha256(path),
                **candidate_metrics(tokenizer, fixtures, validation),
            }
            candidate_manifest[name] = {
                "path": path.name,
                "bytes": path.stat().st_size,
                "sha256": sha256(path),
                "variant": variant,
                "target_vocab_size": size,
                "actual_vocab_size": tokenizer.get_vocab_size(),
            }

    elapsed = time.perf_counter() - run_started
    result = {
        "step": 38,
        "criteria": {
            "B38-01": "Train whitespace and byte-level BPE at 8000 and 16000 on one corpus and config family.",
            "B38-02": "Measure all committed language, technical, code, and Unicode fixture slices.",
            "B38-03": "Record coverage, exact/NFC round-trip, and unknown-token counts per slice and held-out language.",
            "B38-04": "Record fertility and word fragmentation per slice and held-out language.",
            "B38-05": "Measure train time and encode throughput; timings are local observations.",
            "B38-06": "No hosted inference/API, model call, source mutation, or live tokenizer change.",
        },
        "training_corpus": {**corpus_meta, "source_path": "data/train.jsonl",
                            "source_bytes": TRAIN.stat().st_size, "source_sha256": sha256(TRAIN),
                            "rows": len(train_rows),
                            "validation_path": "data/validation.jsonl", "validation_rows": len(validation_rows),
                            "validation_bytes": VALIDATION.stat().st_size, "validation_sha256": sha256(VALIDATION),
                            "text_policy": "non-system message content, stripped; line breaks flattened to spaces in train corpus; row order preserved"},
        "fixture_set": {"count": len(fixtures), "categories": {name: len(items) for name, items in group_items(fixtures).items()},
                        "sources": [str(path.relative_to(ROOT)).replace("\\", "/") for path in (FIXTURES, TECHNICAL_FIXTURES, UNICODE_FIXTURES)]},
        "trainer_config": {"algorithm": "BPE", "normalizer": "NFC", "target_sizes": list(TARGET_SIZES),
                           "special_tokens": SPECIAL, "specials_added_during_encoding": False,
                           "whitespace_pre_tokenizer": "Whitespace", "byte_level_pre_tokenizer": "ByteLevel(add_prefix_space=False)",
                           "byte_level_decoder": "ByteLevel", "seed_supported": False,
                           "training_order": "corpus file order", "tokenizers_version": tokenizers.__version__},
        "candidates": candidates,
        "decision": {"label": "no_bpe_candidate_or_vocab_size_frozen", "live_tokenizer_changed": False,
                     "rule": "NFC fixture round-trip is an integrity gate; other metrics are reported without an invented winner cutoff."},
        "resource_record": {"run_seconds": elapsed, "paid_cost": 0, "inference_calls": 0,
                            "hosted_ai_api_calls": 0, "new_dependencies": 0,
                            "candidate_artifact_bytes_total": sum(item["bytes"] for item in candidate_manifest.values())},
    }
    manifest = {
        "version": "v0.2.0", "purpose": "BPE benchmark research artifacts only",
        "live_tokenizer_changed": False, "training_corpus": corpus_meta,
        "training_source_sha256": result["training_corpus"]["source_sha256"],
        "validation_sha256": result["training_corpus"]["validation_sha256"],
        "trainer_config": result["trainer_config"], "candidates": candidate_manifest,
    }
    MANIFEST.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    RESULTS.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return result


def main() -> None:
    result = run()
    for name, candidate in result["candidates"].items():
        overall = candidate["fixtures_overall"]
        heldout = candidate["validation_overall"]
        print(f"{name}: vocab={candidate['vocab_size']} train_s={candidate['train_seconds']:.3f} "
              f"fixture_nfc={overall['nfc_roundtrip_ok']}/{overall['items']} "
              f"validation_nfc={heldout['nfc_roundtrip_ok']}/{heldout['items']} "
              f"fixture_tok_s={overall['tokens_per_second']:.0f}")
    print(f"run_seconds={result['resource_record']['run_seconds']:.3f}")


if __name__ == "__main__":
    main()

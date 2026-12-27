"""Build packed, sharded, fingerprinted training artifacts for RIKE-AI.

Reads local chat JSONL splits. Does not train a model and does not call a hosted AI API.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import time
from pathlib import Path

from tokenizers import Tokenizer

ROOT = Path(__file__).resolve().parents[1]
TOKENIZER_JSON = ROOT / "training" / "tokenizer" / "vendor" / "qwen2.5" / "tokenizer.json"
DEFAULT_SPLITS = {
    "train": ROOT / "data" / "train.jsonl",
    "validation": ROOT / "data" / "validation.jsonl",
    "test": ROOT / "data" / "eval" / "eval_full.jsonl",
}
PACKED_DIR = ROOT / "data" / "packed"
MANIFEST_PATH = ROOT / "data" / "dataset_pipeline_manifest.json"
RESULTS_PATH = ROOT / "data" / "eval" / "training_pipeline_results.json"
SCHEMA_VERSION = "v0.1.0"
MAX_SEQ_LEN = 1024
SHARD_COUNTS = {"train": 8, "validation": 2, "test": 2}
IGNORE_LABEL = -100
ALLOWED_ROLES = {"system", "user", "assistant"}
END_TEXT = "<|endoftext|>"


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def iter_jsonl(path: Path):
    with path.open(encoding="utf-8") as handle:
        for line_no, line in enumerate(handle, start=1):
            if not line.strip():
                continue
            yield line_no, json.loads(line)


def load_jsonl(path: Path) -> list[dict]:
    return [row for _, row in iter_jsonl(path)]


def write_jsonl(path: Path, rows: list[dict]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="\n") as handle:
        for row in rows:
            handle.write(json.dumps(row, ensure_ascii=False) + "\n")


def norm(text: str) -> str:
    return " ".join(text.split()).strip().lower()


def first_user(row: dict) -> str:
    for message in row.get("messages") or []:
        if message.get("role") == "user":
            return str(message.get("content") or "")
    return ""


def last_assistant(row: dict) -> str:
    text = ""
    for message in row.get("messages") or []:
        if message.get("role") == "assistant":
            text = str(message.get("content") or "")
    return text


def content_key(row: dict) -> str:
    return f"{norm(first_user(row))}||{norm(last_assistant(row))}"


def validate_chat_row(row: dict, split: str, line_no: int) -> list[str]:
    errors: list[str] = []
    prefix = f"{split}:{line_no}"
    if not isinstance(row, dict):
        return [f"{prefix}: row is not an object"]
    for field in ("id", "source", "lang"):
        value = row.get(field)
        if not isinstance(value, str) or not value.strip():
            errors.append(f"{prefix}: {field} must be a non-empty string")
    messages = row.get("messages")
    if not isinstance(messages, list) or len(messages) < 2:
        errors.append(f"{prefix}: messages must contain at least two turns")
        return errors
    roles = []
    for index, message in enumerate(messages):
        if not isinstance(message, dict):
            errors.append(f"{prefix}: message {index} is not an object")
            continue
        role = message.get("role")
        content = message.get("content")
        if role not in ALLOWED_ROLES:
            errors.append(f"{prefix}: message {index} has invalid role")
        if not isinstance(content, str):
            errors.append(f"{prefix}: message {index} content must be a string")
        roles.append(role)
    if "user" not in roles:
        errors.append(f"{prefix}: missing user message")
    if "assistant" not in roles:
        errors.append(f"{prefix}: missing assistant message")
    return errors


def validate_packed_row(row: dict) -> list[str]:
    errors: list[str] = []
    pack_id = row.get("pack_id")
    if not isinstance(pack_id, str) or not pack_id:
        errors.append("packed row missing pack_id")
    if row.get("split") not in SHARD_COUNTS:
        errors.append(f"{pack_id}: invalid split")
    input_ids = row.get("input_ids")
    labels = row.get("labels")
    if not isinstance(input_ids, list) or not input_ids:
        errors.append(f"{pack_id}: input_ids missing")
        return errors
    if not isinstance(labels, list) or len(labels) != len(input_ids):
        errors.append(f"{pack_id}: labels length mismatch")
    token_count = row.get("token_count")
    if token_count != len(input_ids):
        errors.append(f"{pack_id}: token_count mismatch")
    if len(input_ids) > MAX_SEQ_LEN:
        errors.append(f"{pack_id}: exceeds max_seq_len")
    if not row.get("example_ids"):
        errors.append(f"{pack_id}: example_ids missing")
    return errors


def render_chat(messages: list[dict]) -> str:
    parts: list[str] = []
    for message in messages:
        role = message["role"]
        content = message["content"]
        parts.append(f"<|im_start|>{role}\n{content}<|im_end|>\n")
    return "".join(parts)


def assistant_char_ranges(messages: list[dict]) -> list[tuple[int, int]]:
    ranges: list[tuple[int, int]] = []
    cursor = 0
    for message in messages:
        rendered = f"<|im_start|>{message['role']}\n{message['content']}<|im_end|>\n"
        if message["role"] == "assistant":
            start = cursor + len(f"<|im_start|>assistant\n")
            end = cursor + len(rendered) - 1
            ranges.append((start, end))
        cursor += len(rendered)
    return ranges


def encode_example(tokenizer: Tokenizer, row: dict) -> tuple[list[int], list[int], bool]:
    text = render_chat(row["messages"])
    encoding = tokenizer.encode(text)
    ids = list(encoding.ids)
    labels = [IGNORE_LABEL] * len(ids)
    ranges = assistant_char_ranges(row["messages"])
    for index, (start, end) in enumerate(encoding.offsets):
        if start == end:
            token = encoding.tokens[index]
            if token == "<|im_end|>" and any(
                prev_end <= start for _, prev_end in ranges
            ):
                # Keep the assistant closer as a label when offsets collapse.
                labels[index] = ids[index]
            continue
        for range_start, range_end in ranges:
            if start < range_end and end > range_start:
                labels[index] = ids[index]
                break
    eos_id = tokenizer.token_to_id(END_TEXT)
    if eos_id is not None:
        ids.append(int(eos_id))
        labels.append(int(eos_id))
    truncated = False
    if len(ids) > MAX_SEQ_LEN:
        ids = ids[:MAX_SEQ_LEN]
        labels = labels[:MAX_SEQ_LEN]
        truncated = True
    return ids, labels, truncated


def pack_split(tokenizer: Tokenizer, split: str, rows: list[dict]) -> list[dict]:
    ordered = sorted(rows, key=lambda row: row["id"])
    packs: list[dict] = []
    current_ids: list[int] = []
    current_labels: list[int] = []
    current_examples: list[str] = []
    truncated_examples = 0

    def emit() -> None:
        nonlocal current_ids, current_labels, current_examples, truncated_examples
        if not current_ids:
            return
        pack_index = len(packs)
        packs.append(
            {
                "pack_id": f"{split}:{pack_index:06d}",
                "split": split,
                "input_ids": current_ids,
                "labels": current_labels,
                "token_count": len(current_ids),
                "example_ids": current_examples,
                "truncated_examples": truncated_examples,
            }
        )
        current_ids = []
        current_labels = []
        current_examples = []
        truncated_examples = 0

    for row in ordered:
        ids, labels, truncated = encode_example(tokenizer, row)
        if current_ids and len(current_ids) + len(ids) > MAX_SEQ_LEN:
            emit()
        current_ids.extend(ids)
        current_labels.extend(labels)
        current_examples.append(row["id"])
        truncated_examples += int(truncated)
    emit()
    return packs


def shard_packs(packs: list[dict], shard_count: int) -> list[list[dict]]:
    shards: list[list[dict]] = [[] for _ in range(shard_count)]
    for index, pack in enumerate(packs):
        shards[index % shard_count].append(pack)
    return shards


def measure_leakage(splits: dict[str, list[dict]]) -> dict:
    ids = {name: [row["id"] for row in rows] for name, rows in splits.items()}
    keys = {name: [content_key(row) for row in rows] for name, rows in splits.items()}
    pairs = [("train", "validation"), ("train", "test"), ("validation", "test")]
    shared_ids = {}
    shared_content = {}
    for left, right in pairs:
        shared_ids[f"{left}_{right}"] = len(set(ids[left]) & set(ids[right]))
        shared_content[f"{left}_{right}"] = len(set(keys[left]) & set(keys[right]))
    duplicate_ids = {
        name: len(values) - len(set(values)) for name, values in ids.items()
    }
    overlapping_rows = {}
    for left, right in pairs:
        right_keys = set(keys[right])
        overlapping_rows[f"{right}_rows_in_{left}"] = sum(
            1 for key in keys[left] if key in right_keys
        )
        left_keys = set(keys[left])
        overlapping_rows[f"{left}_rows_in_{right}"] = sum(
            1 for key in keys[right] if key in left_keys
        )
    total = (
        sum(shared_ids.values())
        + sum(shared_content.values())
        + sum(duplicate_ids.values())
    )
    return {
        "shared_ids": shared_ids,
        "shared_content_keys": shared_content,
        "overlapping_rows": overlapping_rows,
        "duplicate_ids_inside_split": duplicate_ids,
        "total_leakage_events": total,
    }


def filter_leaked_rows(splits: dict[str, list[dict]]) -> tuple[dict[str, list[dict]], dict]:
    train_rows = list(splits["train"])
    train_keys = {content_key(row) for row in train_rows}
    validation_rows = []
    dropped_validation = 0
    for row in splits["validation"]:
        if content_key(row) in train_keys:
            dropped_validation += 1
            continue
        validation_rows.append(row)
    blocked = train_keys | {content_key(row) for row in validation_rows}
    test_rows = []
    dropped_test = 0
    for row in splits["test"]:
        if content_key(row) in blocked:
            dropped_test += 1
            continue
        test_rows.append(row)
    filtered = {
        "train": train_rows,
        "validation": validation_rows,
        "test": test_rows,
    }
    dropped = {
        "train": 0,
        "validation": dropped_validation,
        "test": dropped_test,
    }
    return filtered, dropped


def stream_jsonl(path: Path):
    for _, row in iter_jsonl(path):
        yield row


def stream_packed_split(packed_dir: Path, split: str):
    shard_count = SHARD_COUNTS[split]
    for shard_index in range(shard_count):
        path = packed_dir / split / f"shard-{shard_index:03d}.jsonl"
        if not path.exists():
            continue
        yield from stream_jsonl(path)


def fingerprint_sources(split_paths: dict[str, Path]) -> dict:
    files = {}
    for split, path in split_paths.items():
        files[split] = {
            "path": str(path.relative_to(ROOT)).replace("\\", "/")
            if path.is_relative_to(ROOT)
            else str(path).replace("\\", "/"),
            "bytes": path.stat().st_size,
            "sha256": sha256_file(path),
        }
    files["tokenizer"] = {
        "path": "training/tokenizer/vendor/qwen2.5/tokenizer.json",
        "bytes": TOKENIZER_JSON.stat().st_size,
        "sha256": sha256_file(TOKENIZER_JSON),
    }
    return files


def run_pipeline(
    split_paths: dict[str, Path],
    packed_dir: Path,
    manifest_path: Path,
    results_path: Path | None = None,
) -> dict:
    started = time.perf_counter()
    tokenizer = Tokenizer.from_file(str(TOKENIZER_JSON))
    splits: dict[str, list[dict]] = {}
    schema_errors: list[str] = []
    row_counts: dict[str, int] = {}
    for split, path in split_paths.items():
        if not path.exists():
            raise SystemExit(f"Missing split file: {path}")
        rows = []
        for line_no, row in iter_jsonl(path):
            schema_errors.extend(validate_chat_row(row, split, line_no))
            rows.append(row)
        splits[split] = rows
        row_counts[split] = len(rows)
    if schema_errors:
        raise SystemExit("Schema validation failed:\n" + "\n".join(schema_errors[:20]))

    raw_leakage = measure_leakage(splits)
    filtered_splits, dropped_rows = filter_leaked_rows(splits)
    leakage = measure_leakage(filtered_splits)
    filtered_dir = packed_dir / "filtered"
    filtered_paths = {}
    for split, rows in filtered_splits.items():
        path = filtered_dir / f"{split}.jsonl"
        write_jsonl(path, rows)
        filtered_paths[split] = path
    if leakage["total_leakage_events"] != 0:
        decision = "leakage_fix_required"
        packs_by_split = {split: [] for split in filtered_splits}
    else:
        decision = "pipeline_ready"
        packs_by_split = {
            split: pack_split(tokenizer, split, rows)
            for split, rows in filtered_splits.items()
        }
    row_counts = {split: len(rows) for split, rows in splits.items()}
    filtered_row_counts = {split: len(rows) for split, rows in filtered_splits.items()}

    packed_errors: list[str] = []
    shard_manifest: dict[str, list[dict]] = {}
    pack_counts: dict[str, int] = {}
    truncated_counts: dict[str, int] = {}
    token_counts: dict[str, int] = {}
    for split, packs in packs_by_split.items():
        for pack in packs:
            packed_errors.extend(validate_packed_row(pack))
        shards = shard_packs(packs, SHARD_COUNTS[split])
        shard_manifest[split] = []
        split_dir = packed_dir / split
        split_dir.mkdir(parents=True, exist_ok=True)
        for shard_index, shard_rows in enumerate(shards):
            shard_path = split_dir / f"shard-{shard_index:03d}.jsonl"
            write_jsonl(shard_path, shard_rows)
            shard_manifest[split].append(
                {
                    "path": str(shard_path.relative_to(ROOT)).replace("\\", "/")
                    if shard_path.is_relative_to(ROOT)
                    else str(shard_path).replace("\\", "/"),
                    "rows": len(shard_rows),
                    "bytes": shard_path.stat().st_size,
                    "sha256": sha256_file(shard_path),
                }
            )
        pack_counts[split] = len(packs)
        truncated_counts[split] = sum(pack["truncated_examples"] for pack in packs)
        token_counts[split] = sum(pack["token_count"] for pack in packs)
    if packed_errors:
        raise SystemExit("Packed validation failed:\n" + "\n".join(packed_errors[:20]))

    source_fingerprints = fingerprint_sources(split_paths)
    elapsed = time.perf_counter() - started
    manifest = {
        "schema_version": SCHEMA_VERSION,
        "date": "2026-12-28",
        "decision": decision,
        "max_seq_len": MAX_SEQ_LEN,
        "shard_counts": SHARD_COUNTS,
        "tokenizer": source_fingerprints["tokenizer"],
        "sources": {split: source_fingerprints[split] for split in split_paths},
        "row_counts": row_counts,
        "filtered_row_counts": filtered_row_counts,
        "dropped_rows": dropped_rows,
        "pack_counts": pack_counts,
        "truncated_examples": truncated_counts,
        "packed_tokens": token_counts,
        "raw_leakage": raw_leakage,
        "leakage": leakage,
        "filtered_sources": fingerprint_sources(filtered_paths),
        "shards": shard_manifest,
        "config": {
            "sort_by_id": True,
            "pack_across_splits": False,
            "pad_packed_rows": False,
            "label_ignore_index": IGNORE_LABEL,
            "chat_template": "qwen_im_start",
            "add_special_tokens": False,
            "append_endoftext": True,
        },
    }
    manifest_path.parent.mkdir(parents=True, exist_ok=True)
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    result = {
        "step": 34,
        "date": "2026-12-28",
        "inference_calls": 0,
        "hosted_ai_api_calls": 0,
        "pipeline_run_seconds": elapsed,
        "decision": decision,
        "row_counts": row_counts,
        "filtered_row_counts": filtered_row_counts,
        "dropped_rows": dropped_rows,
        "pack_counts": pack_counts,
        "truncated_examples": truncated_counts,
        "packed_tokens": token_counts,
        "raw_leakage": raw_leakage,
        "leakage": leakage,
        "source_fingerprints": source_fingerprints,
        "manifest_path": str(manifest_path.relative_to(ROOT)).replace("\\", "/")
        if manifest_path.is_relative_to(ROOT)
        else str(manifest_path).replace("\\", "/"),
        "packed_dir": str(packed_dir.relative_to(ROOT)).replace("\\", "/")
        if packed_dir.is_relative_to(ROOT)
        else str(packed_dir).replace("\\", "/"),
    }
    if results_path is not None:
        results_path.parent.mkdir(parents=True, exist_ok=True)
        results_path.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return result


def compare_manifests(first: dict, second: dict) -> list[str]:
    mismatches: list[str] = []
    for key in (
        "row_counts",
        "filtered_row_counts",
        "dropped_rows",
        "pack_counts",
        "truncated_examples",
        "packed_tokens",
        "raw_leakage",
        "leakage",
        "filtered_sources",
    ):
        if first.get(key) != second.get(key):
            mismatches.append(key)
    if first.get("sources") != second.get("sources"):
        mismatches.append("sources")
    if first.get("tokenizer") != second.get("tokenizer"):
        mismatches.append("tokenizer")
    if first.get("shards") != second.get("shards"):
        mismatches.append("shards")
    return mismatches


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser()
    parser.add_argument("--train", type=Path, default=DEFAULT_SPLITS["train"])
    parser.add_argument("--validation", type=Path, default=DEFAULT_SPLITS["validation"])
    parser.add_argument("--test", type=Path, default=DEFAULT_SPLITS["test"])
    parser.add_argument("--packed-dir", type=Path, default=PACKED_DIR)
    parser.add_argument("--manifest", type=Path, default=MANIFEST_PATH)
    parser.add_argument("--results", type=Path, default=RESULTS_PATH)
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    split_paths = {
        "train": args.train,
        "validation": args.validation,
        "test": args.test,
    }
    first = run_pipeline(split_paths, args.packed_dir, args.manifest, args.results)
    first_manifest = json.loads(args.manifest.read_text(encoding="utf-8"))
    second_manifest_path = args.manifest.with_name(args.manifest.stem + ".rerun.json")
    run_pipeline(split_paths, args.packed_dir, second_manifest_path, None)
    second_manifest = json.loads(second_manifest_path.read_text(encoding="utf-8"))
    mismatches = compare_manifests(first_manifest, second_manifest)
    second_manifest_path.unlink(missing_ok=True)
    if mismatches:
        raise SystemExit(f"Fingerprint rerun mismatch: {mismatches}")
    print(f"decision={first['decision']}")
    print(f"row_counts={first['row_counts']}")
    print(f"filtered_row_counts={first['filtered_row_counts']}")
    print(f"dropped_rows={first['dropped_rows']}")
    print(f"raw_leakage_events={first['raw_leakage']['total_leakage_events']}")
    print(f"pack_counts={first['pack_counts']}")
    print(f"truncated_examples={first['truncated_examples']}")
    print(f"packed_tokens={first['packed_tokens']}")
    print(f"leakage_events={first['leakage']['total_leakage_events']}")
    print(f"pipeline_run_seconds={first['pipeline_run_seconds']:.4f}")
    print("fingerprint_rerun=match")


if __name__ == "__main__":
    main()

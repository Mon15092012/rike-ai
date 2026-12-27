"""Generate, validate, checkpoint, and report the English RIKE-AI dataset."""

from __future__ import annotations

import argparse
import json
import sys
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

from dedup import DedupIndex
from quality import is_low_quality
from scale_generators import generate_for_category
from schema import CATEGORIES
from validate import parse_line, validate_sample

ROOT = Path(__file__).resolve().parents[1]
TRAIN_PATH = ROOT / "english_train.jsonl"
REPORT_PATH = ROOT / "english_dataset_report.json"
VALIDATION_PATH = ROOT / "english_validation_report.json"
CHECKPOINT_PATH = ROOT / "checkpoints" / "progress.json"
BATCH_DIR = ROOT / "batches"
TARGET = 600_000


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def load_checkpoint() -> dict:
    if CHECKPOINT_PATH.exists():
        state = json.loads(CHECKPOINT_PATH.read_text(encoding="utf-8"))
    else:
        state = {}
    state.setdefault("target", TARGET)
    state.setdefault("verified_count", 0)
    state.setdefault("next_batch", 1)
    state.setdefault("next_index", 1)
    state.setdefault("seed", 20261227)
    state.setdefault("complete", False)
    state.setdefault("updated_at", utc_now())
    return state


def save_checkpoint(state: dict) -> None:
    CHECKPOINT_PATH.parent.mkdir(parents=True, exist_ok=True)
    state["updated_at"] = utc_now()
    CHECKPOINT_PATH.write_text(json.dumps(state, indent=2) + "\n", encoding="utf-8")


def iter_jsonl(path: Path):
    if not path.exists():
        return
    with path.open("r", encoding="utf-8") as handle:
        for line_no, line in enumerate(handle, start=1):
            yield line_no, line.rstrip("\n")


def write_jsonl(path: Path, samples: list[dict]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="\n") as handle:
        for sample in samples:
            handle.write(json.dumps(sample, ensure_ascii=False) + "\n")


def append_samples(path: Path, samples: list[dict]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("a", encoding="utf-8", newline="\n") as handle:
        for sample in samples:
            handle.write(json.dumps(sample, ensure_ascii=False) + "\n")


def load_clean_samples() -> tuple[list[dict], Counter, list[str]]:
    samples: list[dict] = []
    categories: Counter = Counter()
    errors: list[str] = []
    index = DedupIndex()
    for line_no, line in iter_jsonl(TRAIN_PATH) or []:
        sample, parse_error = parse_line(line, line_no)
        if parse_error:
            errors.append(parse_error)
            continue
        sample_errors = validate_sample(sample, check_python=True)
        if sample_errors:
            errors.append(f"line {line_no}: {'; '.join(sample_errors)}")
            continue
        if is_low_quality(sample):
            errors.append(f"line {line_no}: low quality")
            continue
        duplicate = index.is_duplicate(sample)
        if duplicate:
            errors.append(f"line {line_no}: duplicate ({duplicate})")
            continue
        index.remember(sample)
        samples.append(sample)
        categories[sample["category"]] += 1
    return samples, categories, errors


def rebuild_index(index: DedupIndex) -> tuple[int, Counter, list[str]]:
    samples, categories, errors = load_clean_samples()
    for sample in samples:
        index.add_existing(sample)
    return len(samples), categories, errors


def choose_category(category_counts: Counter) -> str:
    return min(CATEGORIES, key=lambda name: (category_counts[name], CATEGORIES.index(name)))


def generate_batch(
    batch_size: int,
    start_index: int,
    index: DedupIndex,
    category_counts: Counter,
    local_counts: Counter,
) -> tuple[list[dict], Counter, int]:
    accepted: list[dict] = []
    rejects: Counter = Counter()
    attempts = 0
    next_index = start_index
    max_attempts = batch_size * 20
    while len(accepted) < batch_size and attempts < max_attempts:
        attempts += 1
        category = choose_category(category_counts)
        local = local_counts[category]
        try:
            sample = generate_for_category(category, local, next_index)
        except Exception:
            rejects["generation_error"] += 1
            next_index += 1
            local_counts[category] += 1
            continue
        next_index += 1
        local_counts[category] += 1
        errors = validate_sample(sample, check_python=True)
        if errors:
            rejects["validation"] += 1
            continue
        duplicate = index.is_duplicate(sample)
        if duplicate:
            rejects[duplicate] += 1
            continue
        index.remember(sample)
        category_counts[sample["category"]] += 1
        accepted.append(sample)
    rejects["attempts"] = attempts
    return accepted, rejects, next_index


def validate_dataset(path: Path, check_python: bool = True) -> dict:
    index = DedupIndex()
    categories: Counter = Counter()
    errors: list[str] = []
    duplicate_hits = 0
    empty_fields = 0
    malformed = 0
    role_errors = 0
    language_errors = 0
    python_errors = 0
    low_quality = 0
    count = 0
    seen_lines = 0

    for line_no, line in iter_jsonl(path) or []:
        seen_lines += 1
        sample, parse_error = parse_line(line, line_no)
        if parse_error:
            malformed += 1
            errors.append(parse_error)
            continue
        sample_errors = validate_sample(sample, check_python=check_python)
        if sample_errors:
            joined = "; ".join(sample_errors)
            errors.append(f"line {line_no}: {joined}")
            if any("empty" in item for item in sample_errors):
                empty_fields += 1
            if any("role" in item or "system" in item or "assistant" in item for item in sample_errors):
                role_errors += 1
            if any("language" in item for item in sample_errors):
                language_errors += 1
            if any("python" in item for item in sample_errors):
                python_errors += 1
            if any("low-quality" in item or "wrapper" in item or "too short" in item for item in sample_errors):
                low_quality += 1
            continue
        duplicate = index.is_duplicate(sample)
        if duplicate:
            duplicate_hits += 1
            errors.append(f"line {line_no}: duplicate ({duplicate})")
            continue
        index.remember(sample)
        categories[sample["category"]] += 1
        count += 1

    missing_categories = [name for name in CATEGORIES if categories[name] == 0]
    return {
        "path": str(path),
        "measured_at": utc_now(),
        "lines_read": seen_lines,
        "valid_unique_rows": count,
        "malformed_json": malformed,
        "empty_fields": empty_fields,
        "role_structure_errors": role_errors,
        "language_errors": language_errors,
        "python_syntax_errors": python_errors,
        "low_quality_rows": low_quality,
        "duplicate_or_near_duplicate_rows": duplicate_hits,
        "error_count": len(errors),
        "errors_preview": errors[:50],
        "category_counts": dict(sorted(categories.items())),
        "missing_categories": missing_categories,
        "complete_target_reached": count >= TARGET and not errors,
    }


def write_reports(validation: dict, checkpoint: dict, last_rejects: dict | None = None) -> None:
    verified = validation["valid_unique_rows"]
    report = {
        "project": "RIKE-AI",
        "language": "English",
        "role": "English dataset specialist",
        "target_samples": TARGET,
        "verified_unique_samples": verified,
        "complete": verified >= TARGET and validation["error_count"] == 0,
        "measured_from": str(TRAIN_PATH),
        "measured_at": utc_now(),
        "source": "self-generated",
        "format": "JSONL conversational messages",
        "system_prompt": "You are RIKE-AI, an AI assistant, not a human.",
        "categories": validation["category_counts"],
        "missing_categories": validation["missing_categories"],
        "checkpoint": checkpoint,
        "last_batch_rejects": last_rejects or {},
        "notes": [
            "The verified count is the number of valid unique rows measured from english_train.jsonl.",
            "The dataset is not complete unless the measured count reaches 600000 and validation passes.",
            "Facts that change over time, such as live prices or office holders, are excluded.",
        ],
    }
    REPORT_PATH.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    VALIDATION_PATH.write_text(json.dumps(validation, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def write_readme(verified: int, complete: bool) -> None:
    status = "complete" if complete else "in progress"
    text = f"""# RIKE-AI English dataset

This folder holds the English-language supervised fine-tuning data for RIKE-AI.

The assistant identity in every sample is: `You are RIKE-AI, an AI assistant, not a human.`

## Status

- Target: 600,000 verified unique samples
- Measured unique valid rows: {verified}
- Status: {status}

Do not treat this dataset as complete unless `english_dataset_report.json` shows a measured count of 600000 and `complete` is true.

## Files

- `english_train.jsonl` — accepted training conversations
- `english_dataset_report.json` — measured counts and category coverage
- `english_validation_report.json` — JSON, role, language, duplicate, and code checks
- `pipeline/` — generator, validator, and deduplicator
- `checkpoints/progress.json` — resume state
- `batches/` — per-batch JSONL copies

## Sample format

Each line is one JSON object:

```json
{{
  "messages": [
    {{"role": "system", "content": "You are RIKE-AI, an AI assistant, not a human."}},
    {{"role": "user", "content": "USER INPUT"}},
    {{"role": "assistant", "content": "IDEAL RESPONSE"}}
  ],
  "source": "self-generated",
  "language": "English",
  "category": "CATEGORY"
}}
```

Multi-turn samples keep alternating `user` and `assistant` messages after the system prompt and always end with `assistant`.

## Generation rules

- Conversations are original and self-generated.
- Mathematics and numeric science answers are computed, not guessed.
- Code samples are executed or syntax-checked before they are kept.
- SQL samples are run in SQLite.
- Live or changing facts are not invented.
- Harmful or illegal requests are refused without operational detail.
- Exact duplicates, repeated user texts, and near-duplicates are rejected.

## How to continue

From this folder's parent repository:

```text
python datasets/english/pipeline/run.py --batch-size 5000 --batches 20
```

The runner resumes from `english_train.jsonl` and `checkpoints/progress.json`.
"""
    (ROOT / "README.md").write_text(text, encoding="utf-8")


def rewrite_clean_train() -> tuple[int, Counter]:
    samples, categories, errors = load_clean_samples()
    write_jsonl(TRAIN_PATH, samples)
    if errors:
        print(f"removed {len(errors)} invalid or low-quality existing rows", file=sys.stderr)
    return len(samples), categories


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--batch-size", type=int, default=1000)
    parser.add_argument("--batches", type=int, default=1)
    parser.add_argument("--validate-only", action="store_true")
    parser.add_argument("--skip-clean", action="store_true")
    args = parser.parse_args()

    ROOT.mkdir(parents=True, exist_ok=True)
    BATCH_DIR.mkdir(parents=True, exist_ok=True)

    checkpoint = load_checkpoint()
    if not args.skip_clean and TRAIN_PATH.exists() and not args.validate_only:
        rewrite_clean_train()

    index = DedupIndex()
    existing, category_counts, load_errors = rebuild_index(index)
    if load_errors:
        print(f"existing file has {len(load_errors)} load issues", file=sys.stderr)

    local_counts: Counter = Counter()
    last_rejects: dict | None = None
    if not args.validate_only:
        for _ in range(args.batches):
            if existing >= TARGET:
                break
            remaining = TARGET - existing
            size = min(args.batch_size, remaining)
            samples, rejects, next_index = generate_batch(
                size,
                checkpoint["next_index"],
                index,
                category_counts,
                local_counts,
            )
            checkpoint["next_index"] = next_index
            last_rejects = dict(rejects)
            if not samples:
                print("no new samples accepted; stopping this run")
                break
            batch_path = BATCH_DIR / f"batch_{checkpoint['next_batch']:05d}.jsonl"
            write_jsonl(batch_path, samples)
            append_samples(TRAIN_PATH, samples)
            existing += len(samples)
            checkpoint["verified_count"] = existing
            checkpoint["next_batch"] += 1
            checkpoint["complete"] = existing >= TARGET
            save_checkpoint(checkpoint)
            print(
                f"batch accepted={len(samples)} total={existing} "
                f"rejects={dict(rejects)}"
            )

    validation = validate_dataset(TRAIN_PATH, check_python=True)
    checkpoint["verified_count"] = validation["valid_unique_rows"]
    checkpoint["complete"] = (
        validation["valid_unique_rows"] >= TARGET and validation["error_count"] == 0
    )
    save_checkpoint(checkpoint)
    write_reports(validation, checkpoint, last_rejects)
    write_readme(validation["valid_unique_rows"], checkpoint["complete"])
    print(
        json.dumps(
            {
                "verified_unique_samples": validation["valid_unique_rows"],
                "error_count": validation["error_count"],
                "complete": checkpoint["complete"],
            }
        )
    )
    return 0 if validation["error_count"] == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())

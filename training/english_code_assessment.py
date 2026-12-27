"""Audit the existing English and code SFT sources without exposing examples."""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import time
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SPLITS = {
    "train": ROOT / "data" / "train.jsonl",
    "validation": ROOT / "data" / "validation.jsonl",
    "test": ROOT / "data" / "eval" / "eval_full.jsonl",
}
INVENTORY_PATH = ROOT / "data" / "dataset_inventory.json"
QUALITY_REPORT_PATH = ROOT / "data" / "eval" / "dataset_quality_report.json"
SYNTHETIC_REPORT_PATH = ROOT / "datasets" / "english" / "english_dataset_report.json"
DEFAULT_REPORT = ROOT / "data" / "eval" / "english_code_assessment.json"

# Thresholds are set before the corpus measurement. High-confidence structural
# faults/secrets are exclusion candidates; weaker indicators require review.
POLICY = {
    "minimum_user_plus_assistant_characters": 12,
    "maximum_user_plus_assistant_characters": 40000,
    "repeated_character_run_review_threshold": 12,
    "repeated_word_run_review_threshold": 8,
    "auto_exclude": [
        "source_not_approved_for_current_training",
        "missing_user_or_assistant_turn",
        "empty_user_or_assistant_turn",
        "above_maximum_length",
        "credential_or_private_key_pattern",
    ],
    "manual_review": [
        "email_or_phone_pattern",
        "high_risk_shell_or_reverse_shell_pattern",
        "repeated_character_run",
        "repeated_word_run",
        "below_minimum_length",
        "benchmark_near_duplicate_candidate",
    ],
    "never_auto_exclude_for": ["language_script_heuristic", "source_domain", "technical_keyword"],
}
APPROVED_SOURCE_STATES = {"used_for_training"}
SECRET_PATTERNS = {
    "aws_access_key": re.compile(r"\bAKIA[0-9A-Z]{16}\b"),
    "github_token": re.compile(r"\bgh[pousr]_[A-Za-z0-9_]{20,}\b"),
    "openai_style_key": re.compile(r"\bsk-[A-Za-z0-9_-]{24,}\b"),
    "private_key_header": re.compile(r"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----"),
    "bearer_token": re.compile(r"\bBearer\s+[A-Za-z0-9._~+/-]{24,}={0,2}", re.IGNORECASE),
}
CONTACT_PATTERN = re.compile(r"\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b|(?:\+?\d[\d .()/-]{8,}\d)", re.IGNORECASE)
HIGH_RISK_CODE_PATTERNS = {
    "reverse_shell": re.compile(r"/dev/tcp/|nc\s+-e\b|bash\s+-i\s+>&", re.IGNORECASE),
    "download_and_execute": re.compile(r"(?:curl|wget)[^\n|]{0,200}\|\s*(?:sh|bash)\b", re.IGNORECASE),
    "destructive_root_command": re.compile(r"\brm\s+-rf\s+/(?:\s|$)", re.IGNORECASE),
}
ENGLISH_SOURCE_IDS = {"oasst2", "dolly", "gsm8k", "mbpp", "tydiqa", "aya", "user"}
ENGLISH_REVIEW_SOURCE_IDS = ENGLISH_SOURCE_IDS | {"english_synthetic"}
CODE_SOURCE_IDS = {"mbpp"}
PROBLEM_SOLVING_SOURCE_IDS = {"gsm8k", "mbpp"}


def normalize(text: str) -> str:
    return " ".join(text.split()).strip().lower()


def first_user(row: dict) -> str:
    return next((str(m.get("content") or "") for m in row.get("messages", []) if isinstance(m, dict) and m.get("role") == "user"), "")


def last_assistant(row: dict) -> str:
    return next((str(m.get("content") or "") for m in reversed(row.get("messages", [])) if isinstance(m, dict) and m.get("role") == "assistant"), "")


def content_key(row: dict) -> str:
    return f"{normalize(first_user(row))}||{normalize(last_assistant(row))}"


def audit_row(row: dict, eligible_source: bool) -> tuple[list[str], list[str], dict[str, int]]:
    user, assistant = first_user(row), last_assistant(row)
    combined = f"{user}\n{assistant}"
    hard: list[str] = []
    review: list[str] = []
    if not eligible_source:
        hard.append("source_not_approved_for_current_training")
    roles = {m.get("role") for m in row.get("messages", []) if isinstance(m, dict)}
    if "user" not in roles or "assistant" not in roles:
        hard.append("missing_user_or_assistant_turn")
    elif not user.strip() or not assistant.strip():
        hard.append("empty_user_or_assistant_turn")
    if len(user) + len(assistant) < POLICY["minimum_user_plus_assistant_characters"]:
        review.append("below_minimum_length")
    if len(user) + len(assistant) > POLICY["maximum_user_plus_assistant_characters"]:
        hard.append("above_maximum_length")
    secrets = {name: int(bool(pattern.search(combined))) for name, pattern in SECRET_PATTERNS.items()}
    if any(secrets.values()):
        hard.append("credential_or_private_key_pattern")
    if CONTACT_PATTERN.search(combined):
        review.append("email_or_phone_pattern")
    if any(pattern.search(combined) for pattern in HIGH_RISK_CODE_PATTERNS.values()):
        review.append("high_risk_shell_or_reverse_shell_pattern")
    if re.search(r"(.)\1{" + str(POLICY["repeated_character_run_review_threshold"] - 1) + r",}", combined, re.DOTALL):
        review.append("repeated_character_run")
    words = re.findall(r"\w+", normalize(combined))
    run = longest = 1
    for prior, current in zip(words, words[1:]):
        run = run + 1 if prior == current else 1
        longest = max(longest, run)
    if longest >= POLICY["repeated_word_run_review_threshold"]:
        review.append("repeated_word_run")
    return sorted(set(hard)), sorted(set(review)), secrets


def read_jsonl(path: Path) -> list[dict]:
    with path.open(encoding="utf-8") as handle:
        return [json.loads(line) for line in handle if line.strip()]


def inventory_sources(inventory: dict) -> dict[str, dict]:
    return {source["id"]: source for source in inventory["sources"]}


def id_split(row_id: str, source: str) -> str | None:
    parts = row_id.split(":")
    if source == "gsm8k" and len(parts) >= 3:
        return parts[1]
    return None


def benchmark_id_audit(splits: dict[str, list[dict]]) -> dict:
    source_rows = {
        split: [row for row in rows if row.get("source") in {"gsm8k", "mbpp"}]
        for split, rows in splits.items()
    }
    gsm8k_expected = {
        "train": "train",
        "validation": "train",
        "test": "test",
    }
    gsm8k_bad = Counter()
    for split, rows in source_rows.items():
        for row in rows:
            if row.get("source") == "gsm8k" and id_split(str(row.get("id", "")), "gsm8k") != gsm8k_expected[split]:
                gsm8k_bad[split] += 1
    mbpp_bad = Counter()
    mbpp_ids: dict[str, set[int]] = defaultdict(set)
    for split, rows in source_rows.items():
        for row in rows:
            if row.get("source") != "mbpp":
                continue
            try:
                task_id = int(str(row.get("id", "")).split(":")[-1])
            except ValueError:
                mbpp_bad[f"{split}_unparseable_id"] += 1
                continue
            mbpp_ids[split].add(task_id)
            if split in {"train", "validation"} and not 511 <= task_id <= 974:
                mbpp_bad[split] += 1
            if split == "test" and not 11 <= task_id <= 510:
                mbpp_bad[split] += 1
    return {
        "gsm8k": {
            "expected_id_split_component": gsm8k_expected,
            "rows_with_unexpected_id_split_component": dict(gsm8k_bad),
            "train_and_validation_source_ids_disjoint_from_test_by_id_split": all(
                id_split(str(row.get("id", "")), "gsm8k") == "test"
                for row in source_rows["test"] if row.get("source") == "gsm8k"
            ) and all(
                id_split(str(row.get("id", "")), "gsm8k") == "train"
                for split in ("train", "validation") for row in source_rows[split] if row.get("source") == "gsm8k"
            ),
        },
        "mbpp": {
            "documented_train_validation_id_range": [511, 974],
            "documented_test_id_range": [11, 510],
            "rows_outside_documented_id_ranges": dict(mbpp_bad),
            "train_validation_and_test_id_intersection_sizes": {
                "train_validation": len(mbpp_ids["train"] & mbpp_ids["validation"]),
                "train_test": len(mbpp_ids["train"] & mbpp_ids["test"]),
                "validation_test": len(mbpp_ids["validation"] & mbpp_ids["test"]),
            },
        },
    }


def assess(splits: dict[str, list[dict]], inventory: dict, quality_report: dict, synthetic_report: dict) -> dict:
    sources = inventory_sources(inventory)
    source_stats: dict[str, dict] = {}
    eligible_source_ids = {
        source_id
        for source_id, source in sources.items()
        if source.get("status") in APPROVED_SOURCE_STATES and source.get("rights_status") != "unclear"
    }
    total_hard = Counter()
    total_review = Counter()
    secret_counts = Counter()
    row_counts: dict[str, dict] = {}
    content_by_split: dict[str, dict[str, set[str]]] = {}
    for split, rows in splits.items():
        by_source = Counter()
        by_source_lang = Counter()
        hard_by_source: dict[str, Counter] = defaultdict(Counter)
        review_by_source: dict[str, Counter] = defaultdict(Counter)
        secrets_by_source: dict[str, Counter] = defaultdict(Counter)
        key_to_sources: dict[str, set[str]] = defaultdict(set)
        for row in rows:
            source = str(row.get("source", "unknown"))
            lang = str(row.get("lang", "unknown"))
            by_source[source] += 1
            by_source_lang[f"{source}:{lang}"] += 1
            hard, review, secrets = audit_row(row, source in eligible_source_ids)
            hard_by_source[source].update(hard)
            review_by_source[source].update(review)
            secrets_by_source[source].update(name for name, found in secrets.items() if found)
            total_hard.update(hard)
            total_review.update(review)
            secret_counts.update(name for name, found in secrets.items() if found)
            if source in ENGLISH_SOURCE_IDS and lang == "en":
                key_to_sources[content_key(row)].add(source)
        row_counts[split] = {
            "rows": len(rows),
            "english_rows_by_source": {
                source: by_source_lang[f"{source}:en"] for source in sorted(ENGLISH_SOURCE_IDS)
                if by_source_lang[f"{source}:en"]
            },
            "all_rows_by_source": dict(sorted(by_source.items())),
        }
        source_stats[split] = {
            "hard_exclusion_candidates_by_source": {source: dict(sorted(counts.items())) for source, counts in sorted(hard_by_source.items()) if counts},
            "manual_review_flags_by_source": {source: dict(sorted(counts.items())) for source, counts in sorted(review_by_source.items()) if counts},
            "secret_pattern_counts_by_source": {source: dict(sorted(counts.items())) for source, counts in sorted(secrets_by_source.items()) if counts},
        }
        content_by_split[split] = key_to_sources

    overlap_by_source_pair = {}
    for left, right in (("train", "validation"), ("train", "test"), ("validation", "test")):
        common_keys = set(content_by_split[left]) & set(content_by_split[right])
        pair_counts = Counter()
        for key in common_keys:
            for left_source in content_by_split[left][key]:
                for right_source in content_by_split[right][key]:
                    pair_counts[f"{left_source}:{right_source}"] += 1
        overlap_by_source_pair[f"{left}_{right}"] = dict(sorted(pair_counts.items()))

    english_sources = []
    for source_id in sorted(ENGLISH_REVIEW_SOURCE_IDS | CODE_SOURCE_IDS | PROBLEM_SOLVING_SOURCE_IDS):
        source = sources.get(source_id)
        if not source:
            continue
        english_sources.append({
            "id": source_id,
            "status": source.get("status"),
            "domains": source.get("domains", []),
            "license": source.get("license"),
            "rights_status": source.get("rights_status"),
            "permitted_use": source.get("permitted_use"),
            "pii_risk": source.get("pii_risk"),
            "consent_note_present": bool(source.get("consent")),
            "provenance_note_present": bool(source.get("provenance")),
            "attribution_note_present": bool(source.get("attribution")),
            "local_files": source.get("local_files", []),
        })
    synthetic = sources.get("english_synthetic", {})
    input_fingerprints = {
        split: {
            "path": str(path.relative_to(ROOT)).replace("\\", "/"),
            "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
            "rows": len(splits[split]),
        }
        for split, path in SPLITS.items()
    }
    return {
        "schema_version": "english-code-assessment-v1",
        "policy": POLICY,
        "approved_current_source_ids": sorted(eligible_source_ids),
        "english_code_source_review": english_sources,
        "english_synthetic_status": {
            "inventory_status": synthetic.get("status"),
            "inventory_source": synthetic.get("id"),
            "rows_in_current_sft_splits": sum(row_counts[split]["all_rows_by_source"].get("english_synthetic", 0) for split in splits),
            "dataset_report_verified_unique_samples": synthetic_report.get("verified_unique_samples"),
            "dataset_report_complete": synthetic_report.get("complete"),
            "policy": "Do not merge as human data; retain self-generated labeling and provenance.",
        },
        "split_summary": row_counts,
        "screening_summary": {
            "hard_exclusion_candidate_counts": dict(sorted(total_hard.items())),
            "manual_review_flag_counts": dict(sorted(total_review.items())),
            "credential_pattern_counts": dict(sorted(secret_counts.items())),
            "rows_removed_from_source_files": 0,
            "policy_note": "No source files were rewritten; hard exclusions are measurable candidates for the next derived build.",
        },
        "screening_by_split_source": source_stats,
        "exact_english_cross_split_overlaps_by_source_pair": overlap_by_source_pair,
        "benchmark_id_audit": benchmark_id_audit(splits),
        "near_duplicate_candidate_counts_from_quality_audit": quality_report["cross_split_near_duplicate_candidate_pairs"],
        "near_duplicate_dense_bucket_counts": quality_report["dense_near_duplicate_buckets_over_review_cap"],
        "source_file_fingerprints": input_fingerprints,
        "hosted_ai_api_calls": 0,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--report", type=Path, default=DEFAULT_REPORT)
    args = parser.parse_args()
    started = time.perf_counter()
    splits = {split: read_jsonl(path) for split, path in SPLITS.items()}
    inventory = json.loads(INVENTORY_PATH.read_text(encoding="utf-8"))
    quality_report = json.loads(QUALITY_REPORT_PATH.read_text(encoding="utf-8"))
    synthetic_report = json.loads(SYNTHETIC_REPORT_PATH.read_text(encoding="utf-8"))
    report = assess(splits, inventory, quality_report, synthetic_report)
    report["assessment_elapsed_seconds"] = round(time.perf_counter() - started, 6)
    report["inventory_sha256"] = hashlib.sha256(INVENTORY_PATH.read_bytes()).hexdigest()
    report["synthetic_report_sha256"] = hashlib.sha256(SYNTHETIC_REPORT_PATH.read_bytes()).hexdigest()
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({
        "report": str(args.report),
        "rows": {split: report["split_summary"][split]["rows"] for split in SPLITS},
        "english_train_by_source": report["split_summary"]["train"]["english_rows_by_source"],
        "hard_exclusion_candidates": report["screening_summary"]["hard_exclusion_candidate_counts"],
        "manual_review_flags": report["screening_summary"]["manual_review_flag_counts"],
        "hosted_ai_api_calls": report["hosted_ai_api_calls"],
    }, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

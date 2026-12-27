"""Offline, deterministic quality audit for local chat JSONL datasets.

The audit emits aggregate counts only. It never writes example text or row IDs.
Near-duplicate and quality findings are review signals, not automatic deletions.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import time
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_SPLITS = {
    "train": ROOT / "data" / "train.jsonl",
    "validation": ROOT / "data" / "validation.jsonl",
    "test": ROOT / "data" / "eval" / "eval_full.jsonl",
}
DEFAULT_REPORT = ROOT / "data" / "eval" / "dataset_quality_report.json"
CONFIG = {
    "normalization": "Unicode NFKC, casefold, collapse whitespace",
    "language_id": "script-ratio heuristic; bn/en/mixed/other/unknown; not a language model",
    "minimum_combined_characters": 12,
    "maximum_combined_characters": 40000,
    "repeated_character_run": 12,
    "repeated_word_run": 8,
    "symbol_ratio_review_threshold": 0.45,
    "url_only_review": True,
    "near_duplicate": "64-bit word-trigram SimHash; candidate if Hamming distance <= 3",
    "near_duplicate_policy": "review only; never auto-drop",
    "near_duplicate_bucket_review_cap": 8,
}


def normalize(text: str) -> str:
    return " ".join(unicodedata.normalize("NFKC", text).casefold().split())


def message_text(row: dict, role: str) -> str:
    return "\n".join(
        str(message.get("content") or "")
        for message in row.get("messages", [])
        if isinstance(message, dict) and message.get("role") == role
    )


def normalized_content(row: dict) -> str:
    first_user = next(
        (str(message.get("content") or "") for message in row.get("messages", [])
         if isinstance(message, dict) and message.get("role") == "user"),
        "",
    )
    last_assistant = next(
        (str(message.get("content") or "") for message in reversed(row.get("messages", []))
         if isinstance(message, dict) and message.get("role") == "assistant"),
        "",
    )
    return f"{normalize(first_user)}||{normalize(last_assistant)}"


def language_signal(text: str) -> str:
    letters = [char for char in text if char.isalpha()]
    if len(letters) < 8:
        return "unknown"
    bn = sum("\u0980" <= char <= "\u09ff" for char in letters)
    latin = sum("LATIN" in unicodedata.name(char, "") for char in letters)
    bn_ratio, latin_ratio = bn / len(letters), latin / len(letters)
    if bn_ratio >= 0.15 and latin_ratio >= 0.15:
        return "mixed"
    if bn_ratio >= 0.7:
        return "bn"
    if latin_ratio >= 0.7:
        return "en"
    return "other"


def simhash(text: str) -> int:
    words = re.findall(r"\w+", text, flags=re.UNICODE)
    features = [" ".join(words[i : i + 3]) for i in range(max(1, len(words) - 2))]
    if not features:
        features = [text[:80]]
    weights = [0] * 64
    for feature in set(features):
        value = int.from_bytes(hashlib.blake2b(feature.encode("utf-8"), digest_size=8).digest(), "big")
        for bit in range(64):
            weights[bit] += 1 if value & (1 << bit) else -1
    result = 0
    for bit, weight in enumerate(weights):
        if weight >= 0:
            result |= 1 << bit
    return result


def quality_flags(text: str) -> list[str]:
    flags = []
    if len(text) < CONFIG["minimum_combined_characters"]:
        flags.append("too_short")
    if len(text) > CONFIG["maximum_combined_characters"]:
        flags.append("too_long")
    if re.search(r"(.)\1{" + str(CONFIG["repeated_character_run"] - 1) + r",}", text, re.DOTALL):
        flags.append("repeated_character")
    words = re.findall(r"\w+", normalize(text))
    longest_run = 1
    run = 1
    for previous, current in zip(words, words[1:]):
        run = run + 1 if previous == current else 1
        longest_run = max(longest_run, run)
    if longest_run >= CONFIG["repeated_word_run"]:
        flags.append("repeated_word")
    if text:
        symbols = sum(not char.isalnum() and not char.isspace() for char in text)
        if symbols / len(text) > CONFIG["symbol_ratio_review_threshold"]:
            flags.append("symbol_heavy")
    stripped = re.sub(r"https?://\S+|www\.\S+", "", text, flags=re.IGNORECASE).strip()
    if text and not stripped:
        flags.append("url_only")
    return flags


def _pair_candidates(records: list[tuple[str, str, int]]) -> tuple[set[tuple[int, int]], int, int]:
    """Create bounded candidate pairs; report dense buckets that need review."""
    buckets: dict[tuple[int, int], list[int]] = defaultdict(list)
    for index, (_, _, signature) in enumerate(records):
        for band in range(4):
            buckets[(band, (signature >> (16 * band)) & 0xFFFF)].append(index)
    pairs: set[tuple[int, int]] = set()
    dense_buckets = 0
    dense_rows = 0
    cap = int(CONFIG["near_duplicate_bucket_review_cap"])
    for indices in buckets.values():
        if len(indices) > cap:
            dense_buckets += 1
            dense_rows += len(indices)
            indices = indices[:cap]
        for offset, left in enumerate(indices):
            for right in indices[offset + 1 :]:
                pairs.add((min(left, right), max(left, right)))
    pairs = {
        (left, right)
        for left, right in pairs
        if (records[left][2] ^ records[right][2]).bit_count() <= 3
    }
    return pairs, dense_buckets, dense_rows


def audit(splits: dict[str, list[dict]]) -> dict:
    summary: dict[str, dict] = {}
    per_split_rows: dict[str, list[tuple[dict, str, str, int]]] = {}
    for split, rows in splits.items():
        sources, declared, detected, lengths, flag_counts = (Counter() for _ in range(5))
        keys = Counter()
        prepared = []
        for row in rows:
            content = normalized_content(row)
            full_text = "\n".join(str(m.get("content") or "") for m in row.get("messages", []) if isinstance(m, dict))
            detected_lang = language_signal(message_text(row, "user") + "\n" + message_text(row, "assistant"))
            flags = quality_flags(full_text)
            sources[str(row.get("source", "unknown"))] += 1
            declared[str(row.get("lang", "unknown"))] += 1
            detected[detected_lang] += 1
            lengths["characters"] += len(full_text)
            lengths["empty_or_whitespace_messages"] += sum(
                not str(m.get("content") or "").strip() for m in row.get("messages", []) if isinstance(m, dict)
            )
            flag_counts.update(flags)
            keys[content] += 1
            prepared.append((row, content, full_text, simhash(content)))
        summary[split] = {
            "rows": len(rows),
            "rows_by_source": dict(sorted(sources.items())),
            "rows_by_declared_language": dict(sorted(declared.items())),
            "rows_by_script_signal": dict(sorted(detected.items())),
            "normalized_exact_duplicate_excess_rows": sum(count - 1 for count in keys.values()),
            "quality_review_flags": dict(sorted(flag_counts.items())),
            "total_characters": lengths["characters"],
            "empty_or_whitespace_messages": lengths["empty_or_whitespace_messages"],
        }
        per_split_rows[split] = prepared

    exact_cross_split = {}
    near_cross_split = {}
    near_within_split = {}
    dense_bucket_counts = {"cross_split": 0, "within_split": 0}
    dense_bucket_rows = {"cross_split": 0, "within_split": 0}
    split_names = list(splits)
    for left_index, left in enumerate(split_names):
        for right in split_names[left_index + 1 :]:
            left_rows, right_rows = per_split_rows[left], per_split_rows[right]
            right_keys = {item[1] for item in right_rows}
            exact_cross_split[f"{left}_{right}"] = sum(item[1] in right_keys for item in left_rows)
            combined = [(left, item[1], item[3]) for item in left_rows] + [(right, item[1], item[3]) for item in right_rows]
            candidates, dense_count, dense_rows = _pair_candidates(combined)
            dense_bucket_counts["cross_split"] += dense_count
            dense_bucket_rows["cross_split"] += dense_rows
            near_cross_split[f"{left}_{right}"] = sum(
                combined[a][0] != combined[b][0] and combined[a][1] != combined[b][1] for a, b in candidates
            )
    for split, rows in per_split_rows.items():
        records = [(split, item[1], item[3]) for item in rows]
        candidates, dense_count, dense_rows = _pair_candidates(records)
        dense_bucket_counts["within_split"] += dense_count
        dense_bucket_rows["within_split"] += dense_rows
        near_within_split[split] = sum(records[a][1] != records[b][1] for a, b in candidates)
    config_hash = hashlib.sha256(json.dumps(CONFIG, sort_keys=True).encode()).hexdigest()
    return {
        "schema_version": "dataset-quality-v1",
        "audit_policy": "review-only; source rows and evaluation split are unchanged",
        "config": CONFIG,
        "config_sha256": config_hash,
        "split_summary": summary,
        "cross_split_exact_duplicate_rows": exact_cross_split,
        "cross_split_near_duplicate_candidate_pairs": near_cross_split,
        "within_split_near_duplicate_candidate_pairs": near_within_split,
        "dense_near_duplicate_buckets_over_review_cap": dense_bucket_counts,
        "rows_in_dense_near_duplicate_buckets": dense_bucket_rows,
        "near_duplicate_distance_threshold": 3,
        "hosted_ai_api_calls": 0,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--report", type=Path, default=DEFAULT_REPORT)
    args = parser.parse_args()
    from dataset_pipeline import iter_jsonl, sha256_file

    started = time.perf_counter()
    splits = {name: [row for _, row in iter_jsonl(path)] for name, path in DEFAULT_SPLITS.items() if path.exists()}
    if len(splits) != len(DEFAULT_SPLITS):
        missing = [str(path) for path in DEFAULT_SPLITS.values() if not path.exists()]
        raise SystemExit("Missing required split(s): " + ", ".join(missing))
    report = audit(splits)
    report["audit_elapsed_seconds"] = round(time.perf_counter() - started, 6)
    report["source_files"] = {
        name: {"path": str(path.relative_to(ROOT)), "sha256": sha256_file(path), "rows": len(splits[name])}
        for name, path in DEFAULT_SPLITS.items()
    }
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"report": str(args.report), "splits": report["split_summary"], "exact_contamination": report["cross_split_exact_duplicate_rows"], "near_candidates": report["cross_split_near_duplicate_candidate_pairs"]}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

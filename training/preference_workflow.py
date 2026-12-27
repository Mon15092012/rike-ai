"""Preliminary preference-data workflow for RIKE-AI.

This study validates consent, review, and safety gates. It measures local
OASST2 rank fields. It does not train a reward model, does not run DPO or
PPO, and does not call a hosted AI API.
"""

from __future__ import annotations

import argparse
import gzip
import hashlib
import json
import platform
import sys
import time
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCHEMA_PATH = ROOT / "data" / "preference_schema.json"
FIXTURE_DIR = ROOT / "tests" / "fixtures" / "preference"
OASST_RAW = ROOT / "data" / "raw" / "oasst2_all.messages.jsonl.gz"
RESULTS = ROOT / "data" / "eval" / "preference_data_results.json"
PAIR_GLOBS = ("*prefer*.json", "*prefer*.jsonl", "*dpo*.json", "*dpo*.jsonl")


def load_json(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def sha256_file(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def validate_pair(row: dict, schema: dict) -> list[str]:
    errors = []
    for field in schema["required_fields"]:
        if field not in row:
            errors.append(f"missing {field}")
    if errors:
        return errors
    if row["review_status"] not in schema["allowed_review_status"]:
        errors.append("invalid review_status")
    if row["collection_method"] not in schema["allowed_collection_method"]:
        errors.append("invalid collection_method")
    if row["split"] not in schema["allowed_split"]:
        errors.append("invalid split")
    if not isinstance(row["safety_flags"], list):
        errors.append("safety_flags must be a list")
    if row["consent"] is not True:
        errors.append("consent required")
    if row["human_written"] is not True:
        errors.append("human_written required")
    if row["live_chat_capture"] is not False:
        errors.append("live chat capture blocked")
    if row["chosen"] == row["rejected"]:
        errors.append("chosen and rejected must differ")
    if row["safety_flags"]:
        errors.append("safety flags present")
    if row["review_status"] != "accepted":
        errors.append("review not accepted")
    if not str(row.get("prompt") or "").strip():
        errors.append("empty prompt")
    if not str(row.get("chosen") or "").strip() or not str(row.get("rejected") or "").strip():
        errors.append("empty answer")
    return errors


def candidate_ok(row: dict, schema: dict) -> bool:
    return not validate_pair(row, schema)


def find_existing_pair_files() -> list[str]:
    found = []
    search_roots = [ROOT / "data", ROOT / "training"]
    for base in search_roots:
        if not base.exists():
            continue
        for pattern in PAIR_GLOBS:
            for path in base.rglob(pattern):
                if "raw" in path.parts:
                    continue
                relative = str(path.relative_to(ROOT)).replace("\\", "/")
                if relative in {
                    "data/preference_schema.json",
                    "data/eval/preference_data_results.json",
                }:
                    continue
                found.append(relative)
    return sorted(set(found))


def measure_oasst_ranks(path: Path) -> dict:
    result = {
        "raw_present": path.exists(),
        "raw_bytes": path.stat().st_size if path.exists() else 0,
        "messages": 0,
        "bn_en_messages": 0,
        "assistant_with_rank": 0,
        "parents_with_two_ranked_assistants": 0,
        "used_as_preference_train": False,
    }
    if not path.exists():
        return result
    children: dict[str, list[dict]] = defaultdict(list)
    with gzip.open(path, "rt", encoding="utf-8") as handle:
        for line in handle:
            rec = json.loads(line)
            result["messages"] += 1
            if rec.get("lang") in {"bn", "en"}:
                result["bn_en_messages"] += 1
            parent = rec.get("parent_id")
            if parent:
                children[parent].append(rec)
            if rec.get("role") == "assistant" and rec.get("rank") is not None:
                result["assistant_with_rank"] += 1
    for group in children.values():
        ranked = [
            child
            for child in group
            if child.get("role") == "assistant"
            and child.get("rank") is not None
            and not child.get("deleted")
            and not child.get("synthetic")
            and child.get("review_result") is not False
        ]
        if len(ranked) >= 2:
            result["parents_with_two_ranked_assistants"] += 1
    return result


def method_comparison(cuda: bool, trl_present: bool, transformers_present: bool, reviewed_pairs: int) -> list[dict]:
    blockers = []
    if not cuda:
        blockers.append("cuda_unavailable")
    if not trl_present:
        blockers.append("trl_missing")
    if not transformers_present:
        blockers.append("transformers_missing")
    if reviewed_pairs == 0:
        blockers.append("lawful_reviewed_pairs_zero")
    methods = [
        "ppo_rlhf",
        "reward_model",
        "dpo",
        "ipo",
        "kto",
        "orpo",
    ]
    return [
        {
            "method": name,
            "suitable_now": False,
            "blockers": list(blockers),
        }
        for name in methods
    ]


def run_study(results_path: Path) -> dict:
    started = time.perf_counter()
    schema = load_json(SCHEMA_PATH)
    fixture_reports = []
    accepted = 0
    rejected = 0
    for path in sorted(FIXTURE_DIR.glob("*.json")):
        row = load_json(path)
        errors = validate_pair(row, schema)
        ok = not errors
        if ok:
            accepted += 1
        else:
            rejected += 1
        fixture_reports.append(
            {
                "file": path.name,
                "id": row.get("id"),
                "candidate_ok": ok,
                "errors": errors,
            }
        )
    existing_pair_files = find_existing_pair_files()
    oasst = measure_oasst_ranks(OASST_RAW)
    try:
        import torch

        cuda = bool(torch.cuda.is_available())
        cuda_count = int(torch.cuda.device_count())
        torch_version = torch.__version__
    except ImportError:
        cuda = False
        cuda_count = 0
        torch_version = None
    transformers_present = False
    trl_present = False
    try:
        import transformers  # noqa: F401

        transformers_present = True
    except ImportError:
        pass
    try:
        import trl  # noqa: F401

        trl_present = True
    except ImportError:
        pass
    reviewed_pairs = 0
    methods = method_comparison(cuda, trl_present, transformers_present, reviewed_pairs)
    decision = "do_not_run_preference_optimization"
    elapsed = time.perf_counter() - started
    result = {
        "step": 42,
        "date": "2026-12-28",
        "preliminary": True,
        "final_preference_optimization": False,
        "preference_optimization_ran": False,
        "inference_calls": 0,
        "hosted_ai_api_calls": 0,
        "python_version": sys.version,
        "platform": platform.platform(),
        "torch_version": torch_version,
        "cuda_available": cuda,
        "cuda_device_count": cuda_count,
        "transformers_present": transformers_present,
        "trl_present": trl_present,
        "schema_path": "data/preference_schema.json",
        "schema_sha256": sha256_file(SCHEMA_PATH),
        "existing_preference_pair_files": existing_pair_files,
        "existing_preference_pair_file_count": len(existing_pair_files),
        "lawful_reviewed_pairs": reviewed_pairs,
        "fixture_accepted": accepted,
        "fixture_rejected": rejected,
        "fixtures": fixture_reports,
        "oasst2": oasst,
        "oasst2_used_as_preference_train": False,
        "methods": methods,
        "decision": decision,
        "study_seconds": elapsed,
        "live_chat_capture_enabled": False,
    }
    results_path.parent.mkdir(parents=True, exist_ok=True)
    results_path.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return result


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser()
    parser.add_argument("--results", type=Path, default=RESULTS)
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    result = run_study(args.results)
    print("preliminary=true")
    print("final_preference_optimization=false")
    print(f"schema_sha256={result['schema_sha256']}")
    print(f"existing_preference_pair_file_count={result['existing_preference_pair_file_count']}")
    print(f"lawful_reviewed_pairs={result['lawful_reviewed_pairs']}")
    print(f"fixture_accepted={result['fixture_accepted']}")
    print(f"fixture_rejected={result['fixture_rejected']}")
    print(f"oasst2_raw_present={result['oasst2']['raw_present']}")
    print(f"oasst2_messages={result['oasst2']['messages']}")
    print(f"oasst2_assistant_with_rank={result['oasst2']['assistant_with_rank']}")
    print(
        "oasst2_parents_with_two_ranked_assistants="
        f"{result['oasst2']['parents_with_two_ranked_assistants']}"
    )
    print(f"oasst2_used_as_preference_train={result['oasst2_used_as_preference_train']}")
    print(f"preference_optimization_ran={result['preference_optimization_ran']}")
    print(f"decision={result['decision']}")
    print(f"study_seconds={result['study_seconds']}")


if __name__ == "__main__":
    main()

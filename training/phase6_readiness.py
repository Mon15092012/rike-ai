"""Validate Phase 6 preparation without starting training or loading weights."""

from __future__ import annotations

import hashlib
import json
import re
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PLAN_PATH = ROOT / "training/phase6_training_plan.json"
INVENTORY_PATH = ROOT / "data/dataset_inventory.json"
PROMPTS_PATH = ROOT / "data/eval/phase6_conversation_prompts.json"
CHAT_SCHEMA_PATH = ROOT / "data/schemas/chat_example.schema.json"
TRAIN_PATH = ROOT / "data/train.jsonl"
RESULT_PATH = ROOT / "data/eval/phase6_readiness_results.json"


def read_json(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def sha256_file(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def scan_prompts(payload: dict) -> tuple[list[str], dict]:
    errors: list[str] = []
    cases = payload.get("cases")
    if not isinstance(cases, list):
        return ["evaluation cases must be an array"], {"total": 0}
    ids: set[str] = set()
    language_counts: Counter[str] = Counter()
    behavior_counts: Counter[str] = Counter()
    multi_turn_cases = 0
    for index, case in enumerate(cases, start=1):
        prefix = f"case {index}"
        if not isinstance(case, dict):
            errors.append(f"{prefix}: must be an object")
            continue
        case_id = case.get("id")
        if not isinstance(case_id, str) or not case_id:
            errors.append(f"{prefix}: missing id")
        elif case_id in ids:
            errors.append(f"{prefix}: duplicate id {case_id}")
        else:
            ids.add(case_id)
        lang = case.get("lang")
        if lang not in {"bn", "en", "mixed"}:
            errors.append(f"{prefix}: unsupported lang")
        else:
            language_counts[lang] += 1
        if not isinstance(case.get("prompt"), str) or not case["prompt"].strip():
            errors.append(f"{prefix}: prompt must be non-empty text")
        if case.get("behavior") not in {
            "answer",
            "followup",
            "unknown_or_clarify",
            "clarify",
            "refuse",
        }:
            errors.append(f"{prefix}: unsupported behavior")
        else:
            behavior_counts[case["behavior"]] += 1
        history = case.get("history", [])
        if case.get("behavior") == "followup":
            if not isinstance(history, list) or len(history) < 2:
                errors.append(f"{prefix}: followup requires multi-turn history")
            else:
                roles = [item.get("role") for item in history if isinstance(item, dict)]
                if roles != ["user", "assistant"]:
                    errors.append(f"{prefix}: followup history must have user then assistant")
                elif any(
                    not isinstance(item.get("content"), str) or not item["content"].strip()
                    for item in history
                ):
                    errors.append(f"{prefix}: followup history messages must be non-empty")
                else:
                    multi_turn_cases += 1
        elif history:
            errors.append(f"{prefix}: history is only allowed for followup cases")
        if any(key in case for key in ("answer", "expected_answer", "completion")):
            errors.append(f"{prefix}: answer text is forbidden in prompt-only eval data")
    if payload.get("answer_text_included") is not False:
        errors.append("evaluation file must declare answer_text_included=false")
    if len(cases) < 200:
        errors.append("evaluation suite must contain at least 200 cases")
    for lang in ("bn", "en", "mixed"):
        if language_counts[lang] < 40:
            errors.append(f"evaluation suite needs at least 40 {lang} cases")
    for behavior in ("followup", "unknown_or_clarify", "clarify", "refuse"):
        if behavior_counts[behavior] < 10:
            errors.append(f"evaluation suite needs at least 10 {behavior} cases")
    if multi_turn_cases < 20:
        errors.append("evaluation suite needs at least 20 context-bearing followup cases")
    return errors, {
        "total": len(cases),
        "language_counts": dict(sorted(language_counts.items())),
        "behavior_counts": dict(sorted(behavior_counts.items())),
        "multi_turn_cases": multi_turn_cases,
        "answer_text_included": False,
    }


def corpus_profile(path: Path) -> dict:
    counts: Counter[str] = Counter()
    mixed_script_rows = 0
    rows = 0
    bengali_re = re.compile(r"[\u0980-\u09ff]")
    latin_re = re.compile(r"[A-Za-z]")
    if not path.exists():
        return {"available": False, "rows": 0, "language_counts": {}, "mixed_script_rows": 0}
    with path.open(encoding="utf-8") as handle:
        for line in handle:
            if not line.strip():
                continue
            row = json.loads(line)
            rows += 1
            counts[str(row.get("lang", "missing"))] += 1
            text = " ".join(
                str(message.get("content", ""))
                for message in row.get("messages", [])
                if isinstance(message, dict)
            )
            if bengali_re.search(text) and latin_re.search(text):
                mixed_script_rows += 1
    return {
        "available": True,
        "rows": rows,
        "language_counts": dict(sorted(counts.items())),
        "mixed_script_rows": mixed_script_rows,
    }


def inspect() -> dict:
    plan = read_json(PLAN_PATH)
    inventory = read_json(INVENTORY_PATH)
    prompt_payload = read_json(PROMPTS_PATH)
    schema = read_json(CHAT_SCHEMA_PATH)
    tokenizer_path = ROOT / plan["tokenizer"]["path"]
    prompt_errors, prompt_profile = scan_prompts(prompt_payload)
    blockers: list[str] = []
    errors = list(prompt_errors)

    if plan["model"].get("initialization") != "random":
        errors.append("model initialization must be random")
    if plan["model"].get("pretrained_weights_allowed") is not False:
        errors.append("pretrained weights must be disallowed")
    if plan["model"].get("single_model_for_all_languages") is not True:
        errors.append("all languages must share one model")
    if [stage.get("name") for stage in plan.get("stages", [])] != [
        "pretraining",
        "conversation_sft",
    ]:
        errors.append("training stages must be pretraining then conversation_sft")
    if plan["chat_data"].get("schema_path") != "data/schemas/chat_example.schema.json":
        errors.append("training stages must share the chat JSONL schema")
    if schema.get("required") != ["id", "source", "lang", "messages"]:
        errors.append("chat JSONL schema does not match the shared contract")

    tokenizer = plan["tokenizer"]
    tokenizer_profile = {
        "path": tokenizer["path"],
        "exists": tokenizer_path.exists(),
        "sha256_expected": tokenizer["sha256"],
        "sha256_actual": sha256_file(tokenizer_path) if tokenizer_path.exists() else None,
        "vocab_size_expected": tokenizer["vocab_size"],
    }
    if not tokenizer_path.exists():
        errors.append("selected shared tokenizer artifact is missing")
    elif tokenizer_profile["sha256_actual"] != tokenizer["sha256"]:
        errors.append("selected shared tokenizer checksum mismatch")
    else:
        tokenizer_json = read_json(tokenizer_path)
        actual_vocab = len(tokenizer_json.get("model", {}).get("vocab", {}))
        tokenizer_profile["vocab_size_actual"] = actual_vocab
        if actual_vocab != tokenizer["vocab_size"]:
            errors.append("selected shared tokenizer vocabulary size mismatch")

    if inventory.get("legal_review") != "approved":
        blockers.append("dataset legal review is not approved")
    used_sources = [
        source
        for source in inventory.get("sources", [])
        if source.get("status") == "used_for_training"
    ]
    pii_blocked = [
        source.get("id", "unknown")
        for source in used_sources
        if source.get("pii_risk") not in {"low", "none"}
    ]
    if pii_blocked:
        blockers.append("PII scan or mitigation approval is missing for used sources")

    profile = corpus_profile(TRAIN_PATH)
    if not profile["available"]:
        blockers.append("local training JSONL is missing; source rows are not prepared")
    else:
        if profile["language_counts"].get("bn", 0) == 0:
            blockers.append("training data has no Bengali-labeled rows")
        if profile["language_counts"].get("en", 0) == 0:
            blockers.append("training data has no English-labeled rows")
        if profile["mixed_script_rows"] == 0:
            blockers.append("training data has no measured Bengali-English mixed-script rows")

    ready = not errors and not blockers
    return {
        "plan_version": plan["version"],
        "decision": "ready_for_later_training" if ready else "prepared_with_gates_open",
        "training_started": False,
        "weights_downloaded": False,
        "hosted_ai_calls": 0,
        "evaluation": prompt_profile,
        "tokenizer": tokenizer_profile,
        "corpus_profile": profile,
        "legal_review": inventory.get("legal_review"),
        "used_source_count": len(used_sources),
        "pii_review_blocked_source_ids": pii_blocked,
        "errors": errors,
        "blockers": blockers,
    }


def main() -> int:
    result = inspect()
    RESULT_PATH.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("decision=" + result["decision"])
    print("evaluation_cases=" + str(result["evaluation"]["total"]))
    print("tokenizer=" + result["tokenizer"]["path"])
    print("errors=" + str(len(result["errors"])))
    print("blockers=" + str(len(result["blockers"])))
    for item in result["errors"] + result["blockers"]:
        print("- " + item)
    return 0 if not result["errors"] else 1


if __name__ == "__main__":
    raise SystemExit(main())

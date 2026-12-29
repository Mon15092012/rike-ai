"""Measure stated tokenizer requirements against the local Qwen2.5 tokenizer."""

from __future__ import annotations

import hashlib
import json
import platform
import time
import unicodedata
from collections import defaultdict
from pathlib import Path

from tokenizers import Tokenizer

ROOT = Path(__file__).resolve().parents[2]
TOKENIZER = ROOT / "training/tokenizer/vendor/qwen2.5/tokenizer.json"
CONFIG = ROOT / "training/tokenizer/vendor/qwen2.5/tokenizer_config.json"
FIXTURES = ROOT / "data/eval/tokenizer_fixtures.json"
EXTRA = ROOT / "data/eval/tokenizer_requirements_fixtures.json"
RESULT = ROOT / "data/eval/tokenizer_requirements_results.json"
UNSEEN = ["🙂", "東京", "👨‍👩‍👧‍👦", "a\u0001b", "\u0980"]
SPECIAL_NAMES = ["<|im_start|>", "<|im_end|>", "<|endoftext|>", "<tool_call>", "</tool_call>", "<tool_response>"]


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def measure(tokenizer: Tokenizer, item: dict) -> dict:
    text = item["text"]
    encoded = tokenizer.encode(text, add_special_tokens=False)
    decoded = tokenizer.decode(encoded.ids)
    return {
        "id": item["id"], "category": item["category"], "chars": len(text),
        "utf8_bytes": len(text.encode("utf-8")), "tokens": len(encoded.ids),
        "roundtrip_exact": decoded == text,
        "roundtrip_nfc": decoded == unicodedata.normalize("NFC", text),
        "unk_tokens": sum(token_id == tokenizer.token_to_id("[UNK]") for token_id in encoded.ids)
        if tokenizer.token_to_id("[UNK]") is not None else 0,
    }


def run() -> dict:
    started = time.perf_counter()
    tokenizer = Tokenizer.from_file(str(TOKENIZER))
    items = json.loads(FIXTURES.read_text(encoding="utf-8"))["fixtures"]
    items += json.loads(EXTRA.read_text(encoding="utf-8"))["fixtures"]
    rows = [measure(tokenizer, item) for item in items]
    grouped: dict[str, list[dict]] = defaultdict(list)
    for row in rows:
        grouped[row["category"]].append(row)
    categories = {}
    for name, values in sorted(grouped.items()):
        categories[name] = {
            "items": len(values), "tokens": sum(x["tokens"] for x in values),
            "chars": sum(x["chars"] for x in values),
            "tokens_per_char": sum(x["tokens"] for x in values) / sum(x["chars"] for x in values),
            "exact_roundtrip": sum(x["roundtrip_exact"] for x in values),
            "nfc_roundtrip": sum(x["roundtrip_nfc"] for x in values),
            "unk_tokens": sum(x["unk_tokens"] for x in values),
        }
    config = json.loads(CONFIG.read_text(encoding="utf-8"))
    added = config.get("added_tokens_decoder", {})
    by_content = {value["content"]: int(key) for key, value in added.items()}
    specials = []
    for token in SPECIAL_NAMES:
        encoded = tokenizer.encode(token, add_special_tokens=False)
        specials.append({"token": token, "configured_id": by_content.get(token),
                         "encoded_ids": encoded.ids,
                         "single_dedicated_token": len(encoded.ids) == 1 and encoded.ids[0] == by_content.get(token)})
    unknown_rows = [measure(tokenizer, {"id": f"unseen-{i+1}", "category": "unseen_unicode", "text": text}) for i, text in enumerate(UNSEEN)]
    elapsed = time.perf_counter() - started
    return {
        "step": 33,
        "criteria": {
            "REQ-01": "At least 4 fixtures each for Bengali, English, Banglish, numerals, punctuation, technical terms, code, and mixed text.",
            "REQ-02": "Every NFC fixture decodes exactly; non-NFC fixtures decode to NFC and exact preservation is reported separately.",
            "REQ-03": "Unknown-token policy is explicit and measured on five held-aside Unicode/control probes.",
            "REQ-04": "Configured chat/tool markers encode to their configured dedicated token IDs.",
            "REQ-05": "Qwen base compatibility requires tokenizer identity and matching vocabulary; no live tokenizer change is made.",
            "REQ-06": "Local-only measurement; zero model inference and zero hosted AI/API calls.",
        },
        "tokenizer": {"path": str(TOKENIZER.relative_to(ROOT)).replace("\\", "/"),
                      "sha256": sha256(TOKENIZER), "vocab_size": tokenizer.get_vocab_size(),
                      "unk_token": config.get("unk_token"), "normalizer": "as configured in tokenizer.json",
                      "model_max_length_config": config.get("model_max_length")},
        "categories": categories, "rows": rows,
        "unknown_policy": {"policy": "byte-level coverage; no unknown token configured", "probes": unknown_rows,
                           "all_roundtrip_nfc": all(r["roundtrip_nfc"] for r in unknown_rows),
                           "unk_tokens": sum(r["unk_tokens"] for r in unknown_rows)},
        "special_tokens": specials,
        "base_model_constraints": {"known_targets": ["Qwen2.5-1.5B-Instruct (local serving lineage)", "Qwen2.5-7B-Instruct (planned adaptation base)"],
                                   "compatibility_evidence": "Prompt 15 records identical tokenizer hashes for both official base tokenizer packages; this step rechecks the vendored hash.",
                                   "embedding_resize_required_for_vocab_change": True,
                                   "model_weights_or_hidden_size_inspected": False},
        "resource_record": {"python": platform.python_version(), "tokenizers": __import__("tokenizers").__version__,
                            "tokenizer_bytes": TOKENIZER.stat().st_size, "elapsed_seconds": elapsed,
                            "paid_cost": 0, "inference_calls": 0, "hosted_ai_api_calls": 0},
    }


def main() -> None:
    result = run()
    RESULT.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"fixtures={len(result['rows'])} categories={len(result['categories'])} elapsed_seconds={result['resource_record']['elapsed_seconds']:.6f}")
    print(f"nfc_roundtrip={sum(row['roundtrip_nfc'] for row in result['rows'])}/{len(result['rows'])} unknown_probe_nfc={sum(row['roundtrip_nfc'] for row in result['unknown_policy']['probes'])}/5")


if __name__ == "__main__":
    main()

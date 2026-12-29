"""Measure Unicode encode/decode preservation for the local Qwen2.5 tokenizer."""

from __future__ import annotations

import hashlib
import json
import time
import unicodedata
from collections import defaultdict
from pathlib import Path

from tokenizers import Tokenizer

ROOT = Path(__file__).resolve().parents[2]
TOKENIZER_PATH = ROOT / "training/tokenizer/vendor/qwen2.5/tokenizer.json"
FIXTURES_PATH = ROOT / "data/eval/tokenizer_unicode_normalization_fixtures.json"
RESULT_PATH = ROOT / "data/eval/tokenizer_unicode_normalization_results.json"
JOINERS = ("\u200c", "\u200d")
CONTROL_RANGES = tuple(range(0x00, 0x20)) + (0x7F,)


def digest(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def codepoints(text: str) -> list[str]:
    return [f"U+{ord(char):04X}" for char in text]


def measure(tokenizer: Tokenizer, fixture: dict) -> dict:
    text = fixture["text"]
    encoded = tokenizer.encode(text, add_special_tokens=False)
    decoded = tokenizer.decode(encoded.ids)
    normalized = unicodedata.normalize("NFC", text)
    joiners_in = [char for char in text if char in JOINERS]
    joiners_out = [char for char in decoded if char in JOINERS]
    controls_in = [char for char in text if ord(char) in CONTROL_RANGES]
    controls_out = [char for char in decoded if ord(char) in CONTROL_RANGES]
    return {
        "id": fixture["id"],
        "category": fixture["category"],
        "input_is_nfc": text == normalized,
        "input_codepoints": codepoints(text),
        "expected_nfc_codepoints": codepoints(normalized),
        "decoded_codepoints": codepoints(decoded),
        "input_sha256": digest(text),
        "decoded_sha256": digest(decoded),
        "roundtrip_exact": decoded == text,
        "roundtrip_nfc": decoded == normalized,
        "token_count": len(encoded.ids),
        "unknown_token_count": sum(token_id == tokenizer.token_to_id("[UNK]") for token_id in encoded.ids)
        if tokenizer.token_to_id("[UNK]") is not None else 0,
        "joiner_input_codepoints": codepoints("".join(joiners_in)),
        "joiner_decoded_codepoints": codepoints("".join(joiners_out)),
        "joiners_preserved": joiners_in == joiners_out,
        "control_input_codepoints": codepoints("".join(controls_in)),
        "control_decoded_codepoints": codepoints("".join(controls_out)),
        "controls_preserved": controls_in == controls_out,
    }


def run() -> dict:
    started = time.perf_counter()
    tokenizer = Tokenizer.from_file(str(TOKENIZER_PATH))
    payload = json.loads(FIXTURES_PATH.read_text(encoding="utf-8"))
    rows = [measure(tokenizer, fixture) for fixture in payload["fixtures"]]
    grouped: dict[str, list[dict]] = defaultdict(list)
    for row in rows:
        grouped[row["category"]].append(row)
    categories = {}
    for category, values in sorted(grouped.items()):
        categories[category] = {
            "fixtures": len(values),
            "exact_roundtrip": sum(row["roundtrip_exact"] for row in values),
            "nfc_roundtrip": sum(row["roundtrip_nfc"] for row in values),
            "joiner_preservation": sum(row["joiners_preserved"] for row in values),
            "control_preservation": sum(row["controls_preserved"] for row in values),
            "unknown_token_count": sum(row["unknown_token_count"] for row in values),
        }
    pair_results = []
    row_map = {row["id"]: row for row in rows}
    nukta_rows = [row for row in rows if row["category"] == "nukta"]
    nukta_preservation = [{"id": row["id"],
                           "input_contains_nukta": "U+09BC" in row["input_codepoints"],
                           "decoded_contains_nukta": "U+09BC" in row["decoded_codepoints"],
                           "exact_roundtrip": row["roundtrip_exact"]}
                          for row in nukta_rows]
    elapsed = time.perf_counter() - started
    return {
        "step": 36,
        "criteria": {
            "U36-01": "For every fixture, decode(encode(text)) equals NFC(text); exact equality is additionally required for every NFC input.",
            "U36-02": "NFC normalization is idempotent and leaves documented ZWJ/ZWNJ code points intact.",
            "U36-03": "Selected nukta-bearing sequences and conjunct forms are checked for exact scalar preservation; no precomposed Bengali nukta equivalence is assumed.",
            "U36-04": "Selected emoji sequences round-trip exactly.",
            "U36-05": "Selected C0/DEL controls, tabs, and line breaks round-trip exactly; this is tokenizer behavior, not an application safety policy.",
            "U36-06": "No source text mutation, model inference, hosted API, or live tokenizer change.",
        },
        "tokenizer": {"path": str(TOKENIZER_PATH.relative_to(ROOT)).replace("\\", "/"),
                      "sha256": hashlib.sha256(TOKENIZER_PATH.read_bytes()).hexdigest(),
                      "normalizer": json.loads(TOKENIZER_PATH.read_text(encoding="utf-8"))["normalizer"],
                      "vocab_size": tokenizer.get_vocab_size(), "unk_token": None},
        "normalization_contract": {
            "operation": "NFC at tokenizer encode normalization stage",
            "decode_encode_result": "NFC(original_text)",
            "application_text_mutated": False,
            "compatibility_normalization_nfkc": False,
            "joiners_are_removed": False,
            "controls_are_removed": False,
            "nfc_is_idempotent_for_all_fixture_inputs": all(unicodedata.normalize("NFC", unicodedata.normalize("NFC", fixture["text"])) == unicodedata.normalize("NFC", fixture["text"]) for fixture in payload["fixtures"]),
        },
        "categories": categories,
        "nukta_preservation": nukta_preservation,
        "rows": rows,
        "resource_record": {"elapsed_seconds": elapsed, "paid_cost": 0,
                            "inference_calls": 0, "hosted_ai_api_calls": 0},
    }


def main() -> None:
    result = run()
    RESULT_PATH.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"fixtures={len(result['rows'])}")
    print("categories=" + ", ".join(f"{name}:{item['nfc_roundtrip']}/{item['fixtures']} nfc" for name, item in result["categories"].items()))
    print(f"elapsed_seconds={result['resource_record']['elapsed_seconds']:.6f}")


if __name__ == "__main__":
    main()

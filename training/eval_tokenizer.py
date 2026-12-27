"""Measure Qwen2.5 tokenizer behavior on RIKE-AI multilingual fixtures.

This script encodes and decodes local text. It does not run model inference
and it does not call a hosted AI API.
"""

from __future__ import annotations

import hashlib
import json
import unicodedata
from collections import defaultdict
from pathlib import Path

from tokenizers import Tokenizer

ROOT = Path(__file__).resolve().parents[1]
FIXTURES = ROOT / "data" / "eval" / "tokenizer_fixtures.json"
RESULTS = ROOT / "data" / "eval" / "tokenizer_prompt15_results.json"
TOKENIZER_JSON = ROOT / "training" / "tokenizer" / "vendor" / "qwen2.5" / "tokenizer.json"
TOKENIZER_CONFIG = ROOT / "training" / "tokenizer" / "vendor" / "qwen2.5" / "tokenizer_config.json"
REQUIRED = [
    "bengali_script",
    "conjunct",
    "diacritic",
    "punctuation",
    "english",
    "code",
    "mixed",
]
EXTRA = ["banglish", "numerals"]


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def nfc(text: str) -> str:
    return unicodedata.normalize("NFC", text)


def word_count(text: str) -> int:
    return len([part for part in text.split() if part])


def bytes_to_unicode() -> dict[int, str]:
    visible = (
        list(range(ord("!"), ord("~") + 1))
        + list(range(ord("¡"), ord("¬") + 1))
        + list(range(ord("®"), ord("ÿ") + 1))
    )
    mapped = visible[:]
    extra = 0
    for byte in range(256):
        if byte not in visible:
            visible.append(byte)
            mapped.append(256 + extra)
            extra += 1
    return dict(zip(visible, (chr(code) for code in mapped)))


def decode_byte_level_piece(piece: str, inverse: dict[str, int]) -> str | None:
    try:
        return bytes(inverse[char] for char in piece).decode("utf-8")
    except (KeyError, UnicodeDecodeError):
        return None


def vocab_stats(tokenizer: Tokenizer) -> dict:
    vocab = tokenizer.get_vocab()
    inverse = {char: byte for byte, char in bytes_to_unicode().items()}
    bengali_pieces = []
    multi_char_bengali = []
    for token, token_id in vocab.items():
        if token.startswith("<|") or token.startswith("[PAD"):
            continue
        decoded = decode_byte_level_piece(token, inverse)
        if not decoded:
            continue
        if any("\u0980" <= char <= "\u09FF" for char in decoded):
            bengali_pieces.append((token_id, decoded))
            if sum(1 for char in decoded if "\u0980" <= char <= "\u09FF") >= 2:
                multi_char_bengali.append((token_id, decoded))
    return {
        "vocab_size": tokenizer.get_vocab_size(),
        "bengali_piece_count": len(bengali_pieces),
        "multi_char_bengali_piece_count": len(multi_char_bengali),
        "bengali_piece_sample": [
            {"id": token_id, "text": text} for token_id, text in bengali_pieces[:12]
        ],
        "multi_char_bengali_sample": [
            {"id": token_id, "text": text} for token_id, text in multi_char_bengali[:12]
        ],
    }


def measure_fixture(tokenizer: Tokenizer, fixture: dict) -> dict:
    text = fixture["text"]
    encoded = tokenizer.encode(text)
    decoded = tokenizer.decode(encoded.ids)
    chars = len(text)
    utf8_bytes = len(text.encode("utf-8"))
    tokens = len(encoded.ids)
    words = word_count(text)
    row = {
        "id": fixture["id"],
        "category": fixture["category"],
        "text": text,
        "chars": chars,
        "utf8_bytes": utf8_bytes,
        "tokens": tokens,
        "words": words,
        "tokens_per_char": (tokens / chars) if chars else None,
        "tokens_per_byte": (tokens / utf8_bytes) if utf8_bytes else None,
        "tokens_per_word": (tokens / words) if words else None,
        "input_is_nfc": text == nfc(text),
        "decoded": decoded,
        "roundtrip_exact": decoded == text,
        "roundtrip_nfc": decoded == nfc(text),
        "token_ids": encoded.ids,
    }
    if tokens <= 40:
        row["pieces"] = encoded.tokens
    return row


def category_summary(rows: list[dict]) -> dict:
    chars = sum(row["chars"] for row in rows)
    utf8_bytes = sum(row["utf8_bytes"] for row in rows)
    tokens = sum(row["tokens"] for row in rows)
    words = sum(row["words"] for row in rows)
    nfc_ok = sum(1 for row in rows if row["roundtrip_nfc"])
    exact_ok = sum(1 for row in rows if row["roundtrip_exact"])
    return {
        "fixtures": len(rows),
        "chars": chars,
        "utf8_bytes": utf8_bytes,
        "tokens": tokens,
        "words": words,
        "tokens_per_char": (tokens / chars) if chars else None,
        "tokens_per_byte": (tokens / utf8_bytes) if utf8_bytes else None,
        "tokens_per_word": (tokens / words) if words else None,
        "nfc_roundtrip_ok": nfc_ok,
        "exact_roundtrip_ok": exact_ok,
        "nfc_roundtrip_rate": (nfc_ok / len(rows)) if rows else None,
        "exact_roundtrip_rate": (exact_ok / len(rows)) if rows else None,
        "tokens_exceed_utf8_bytes": tokens > utf8_bytes,
    }


def recommend(categories: dict) -> dict:
    required_nfc_fail = []
    for name in REQUIRED:
        summary = categories[name]
        if summary["nfc_roundtrip_ok"] != summary["fixtures"]:
            required_nfc_fail.append(name)
    bengali_expand = categories["bengali_script"]["tokens_exceed_utf8_bytes"]
    conjunct_expand = categories["conjunct"]["tokens_exceed_utf8_bytes"]
    if required_nfc_fail:
        label = "integrity_fix_required"
        custom_needed = True
        reason = (
            "At least one required-category fixture failed NFC round-trip: "
            + ", ".join(required_nfc_fail)
        )
    elif bengali_expand or conjunct_expand:
        label = "custom_tokenizer_candidate_for_scratch_training"
        custom_needed = False
        reason = (
            "NFC round-trip passed, but Bengali-script or conjunct totals used "
            "more tokens than UTF-8 bytes. Keep the Qwen2.5 tokenizer for "
            "open-weight adaptation. Treat a custom tokenizer as a Phase 2 "
            "candidate only for a from-scratch model."
        )
    else:
        label = "custom_tokenizer_not_required_for_qwen_adaptation"
        custom_needed = False
        reason = (
            "NFC round-trip passed, and Bengali-script plus conjunct totals did "
            "not exceed UTF-8 byte counts. A custom tokenizer is not required "
            "to adapt the current Qwen2.5 base."
        )
    return {
        "label": label,
        "preliminary": True,
        "custom_tokenizer_required_now": custom_needed,
        "keep_qwen_tokenizer_for_adaptation": label != "integrity_fix_required",
        "freeze_in_this_step": False,
        "reason": reason,
        "required_nfc_failures": required_nfc_fail,
        "bengali_tokens_exceed_utf8_bytes": bengali_expand,
        "conjunct_tokens_exceed_utf8_bytes": conjunct_expand,
    }


def compare_with_english(categories: dict) -> dict:
    english = categories["english"]["tokens_per_char"]
    out = {}
    for name, summary in categories.items():
        ratio = None
        if english:
            ratio = summary["tokens_per_char"] / english
        out[name] = {
            "tokens_per_char": summary["tokens_per_char"],
            "english_tokens_per_char": english,
            "tokens_per_char_vs_english": ratio,
        }
    return out


def load_fixtures() -> dict:
    with FIXTURES.open(encoding="utf-8") as handle:
        return json.load(handle)


def run() -> dict:
    payload = load_fixtures()
    tokenizer = Tokenizer.from_file(str(TOKENIZER_JSON))
    rows = [measure_fixture(tokenizer, fixture) for fixture in payload["fixtures"]]
    grouped: dict[str, list[dict]] = defaultdict(list)
    for row in rows:
        grouped[row["category"]].append(row)
    categories = {name: category_summary(grouped[name]) for name in REQUIRED + EXTRA}
    recommendation = recommend(categories)
    result = {
        "step": 15,
        "date": "2026-12-28",
        "tokenizer": {
            "files": {
                "tokenizer.json": {
                    "path": "training/tokenizer/vendor/qwen2.5/tokenizer.json",
                    "sha256": sha256_file(TOKENIZER_JSON),
                    "bytes": TOKENIZER_JSON.stat().st_size,
                },
                "tokenizer_config.json": {
                    "path": "training/tokenizer/vendor/qwen2.5/tokenizer_config.json",
                    "sha256": sha256_file(TOKENIZER_CONFIG),
                    "bytes": TOKENIZER_CONFIG.stat().st_size,
                },
            },
            "source_repos": [
                "Qwen/Qwen2.5-1.5B-Instruct",
                "Qwen/Qwen2.5-7B-Instruct",
            ],
            "license": "Apache-2.0",
            "normalizer": "NFC",
            "unk_token": None,
            "add_special_tokens": False,
        },
        "vocab": vocab_stats(tokenizer),
        "fixture_count": len(rows),
        "rows": rows,
        "categories": categories,
        "vs_english": compare_with_english(categories),
        "recommendation": recommendation,
        "inference_calls": 0,
        "hosted_ai_api_calls": 0,
    }
    RESULTS.parent.mkdir(parents=True, exist_ok=True)
    with RESULTS.open("w", encoding="utf-8", newline="\n") as handle:
        json.dump(result, handle, ensure_ascii=False, indent=2)
        handle.write("\n")
    return result


def main() -> None:
    result = run()
    print(f"fixtures={result['fixture_count']}")
    print(f"recommendation={result['recommendation']['label']}")
    for name, summary in result["categories"].items():
        print(
            f"{name}: fixtures={summary['fixtures']} tokens={summary['tokens']} "
            f"chars={summary['chars']} bytes={summary['utf8_bytes']} "
            f"tok/char={summary['tokens_per_char']:.4f} "
            f"nfc={summary['nfc_roundtrip_ok']}/{summary['fixtures']}"
        )


if __name__ == "__main__":
    main()

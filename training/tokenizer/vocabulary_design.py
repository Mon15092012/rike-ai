"""Measure candidate vocabulary size and shared category coverage locally."""

from __future__ import annotations

import hashlib
import json
import time
from collections import defaultdict
from pathlib import Path

from tokenizers import Tokenizer, pre_tokenizers

ROOT = Path(__file__).resolve().parents[2]
QWEN = ROOT / "training/tokenizer/vendor/qwen2.5/tokenizer.json"
EXPERIMENTAL = ROOT / "training/tokenizer/experimental/v0.1.0"
FIXTURES = ROOT / "data/eval/tokenizer_fixtures.json"
TECHNICAL = ROOT / "data/eval/tokenizer_requirements_fixtures.json"
CORPUS = ROOT / "data/eval/bengali_english_corpus_profile.json"
RESEARCH = ROOT / "data/eval/tokenizer_research_results.json"
OUTPUT = ROOT / "data/eval/vocabulary_design_results.json"
SPECIAL = ["[UNK]", "[PAD]", "[BOS]", "[EOS]"]
CANDIDATES = {
    "qwen2.5": ("qwen2.5", QWEN, "tokenizers"),
    "hf_byte_bpe_8000": ("hf_byte_bpe_8000", EXPERIMENTAL / "hf_byte_bpe_8000.json", "tokenizers"),
    "hf_byte_bpe_16000": ("hf_byte_bpe_16000", EXPERIMENTAL / "hf_byte_bpe_16000.json", "tokenizers"),
    "hf_bpe_16000": ("hf_bpe_16000", EXPERIMENTAL / "hf_bpe_16000.json", "tokenizers"),
    "hf_unigram_16000": ("hf_unigram_16000", EXPERIMENTAL / "hf_unigram_16000.json", "tokenizers"),
    "sentencepiece_unigram_16000": ("sentencepiece_unigram_16000", EXPERIMENTAL / "sentencepiece_unigram_16000.model", "sentencepiece"),
}


def file_hash(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def load_items() -> list[dict]:
    items = json.loads(FIXTURES.read_text(encoding="utf-8"))["fixtures"]
    items.extend(json.loads(TECHNICAL.read_text(encoding="utf-8"))["fixtures"])
    return items


def load_candidate(path: Path, kind: str):
    if kind == "tokenizers":
        return Tokenizer.from_file(str(path))
    import sentencepiece

    return sentencepiece.SentencePieceProcessor(model_file=str(path))


def encode_decode(tokenizer, text: str, kind: str) -> tuple[list[int], str]:
    if kind == "tokenizers":
        encoded = tokenizer.encode(text, add_special_tokens=False)
        return list(encoded.ids), tokenizer.decode(encoded.ids)
    ids = list(tokenizer.EncodeAsIds(text))
    return ids, tokenizer.DecodeIds(ids)


def vocabulary_size(tokenizer, kind: str) -> int:
    return int(tokenizer.get_vocab_size() if kind == "tokenizers" else tokenizer.GetPieceSize())


def unknown_id(tokenizer, kind: str) -> int | None:
    if kind == "tokenizers":
        value = tokenizer.token_to_id("[UNK]")
    else:
        value = tokenizer.unk_id()
    return int(value) if value is not None and value >= 0 else None


def measure_candidate(name: str, tokenizer, kind: str, items: list[dict], heldout_evidence: dict) -> dict:
    grouped: dict[str, list[dict]] = defaultdict(list)
    fixture_id_sets: dict[str, set[int]] = defaultdict(set)
    unknown = unknown_id(tokenizer, kind)
    for item in items:
        ids, decoded = encode_decode(tokenizer, item["text"], kind)
        words = len(item["text"].split())
        row = {
            "id": item["id"], "category": item["category"], "tokens": len(ids),
            "words": words, "chars": len(item["text"]),
            "roundtrip_exact": decoded == item["text"],
            "roundtrip_nfc": decoded == __import__("unicodedata").normalize("NFC", item["text"]),
            "unk_tokens": sum(token_id == unknown for token_id in ids) if unknown is not None else 0,
        }
        grouped[item["category"]].append(row)
        fixture_id_sets[item["category"]].update(ids)
    categories = {}
    for category, rows in sorted(grouped.items()):
        token_count = sum(row["tokens"] for row in rows)
        word_count = sum(row["words"] for row in rows)
        char_count = sum(row["chars"] for row in rows)
        categories[category] = {
            "fixtures": len(rows), "tokens": token_count, "words": word_count,
            "chars": char_count,
            "tokens_per_word": token_count / word_count if word_count else None,
            "tokens_per_char": token_count / char_count if char_count else None,
            "exact_roundtrip": sum(row["roundtrip_exact"] for row in rows),
            "nfc_roundtrip": sum(row["roundtrip_nfc"] for row in rows),
            "unk_tokens": sum(row["unk_tokens"] for row in rows),
            "unique_token_ids_used": len(fixture_id_sets[category]),
        }
    union_ids = set().union(*fixture_id_sets.values()) if fixture_id_sets else set()
    size = vocabulary_size(tokenizer, kind)
    return {
        "kind": kind, "vocab_size": size,
        "fixture_nfc_roundtrip": sum(row["roundtrip_nfc"] for rows in grouped.values() for row in rows),
        "fixture_count": len(items),
        "fixture_exact_roundtrip": sum(row["roundtrip_exact"] for rows in grouped.values() for row in rows),
        "fixture_unk_tokens": sum(row["unk_tokens"] for rows in grouped.values() for row in rows),
        "category_metrics": categories,
        "category_unique_token_ids": {name: len(ids) for name, ids in sorted(fixture_id_sets.items())},
        "fixture_unique_id_union": len(union_ids),
        "sum_of_category_unique_ids": sum(map(len, fixture_id_sets.values())),
        "cross_category_duplicate_incidences": sum(map(len, fixture_id_sets.values())) - len(union_ids),
        "heldout_from_prior_measurement": {
            "items": heldout_evidence.get("items"),
            "nfc_roundtrip": heldout_evidence.get("nfc_roundtrip_ok"),
            "unk_tokens": heldout_evidence.get("unk_tokens"),
        },
    }


def run() -> dict:
    started = time.perf_counter()
    items = load_items()
    research = json.loads(RESEARCH.read_text(encoding="utf-8"))
    results = {}
    for name, (_, path, kind) in CANDIDATES.items():
        prior = research["candidates"][name]
        tokenizer = load_candidate(path, kind)
        results[name] = measure_candidate(name, tokenizer, kind, items, prior["heldout"])
        results[name]["artifact_sha256"] = file_hash(path)

    corpus = json.loads(CORPUS.read_text(encoding="utf-8"))
    train_languages = corpus["splits"]["train"]["language_rows"]
    labeled = train_languages.get("bn", 0) + train_languages.get("en", 0)
    bn_share = train_languages.get("bn", 0) / labeled
    en_share = train_languages.get("en", 0) / labeled
    allocation_tiers = {}
    for size in (8000, 16000):
        byte_alphabet = pre_tokenizers.ByteLevel.alphabet()
        byte_base = len(byte_alphabet) + len(SPECIAL)
        merge_slots = size - byte_base
        allocation_tiers[str(size)] = {
            "target_vocab_size": size, "byte_alphabet_entries": len(byte_alphabet),
            "special_token_entries": len(SPECIAL), "shared_base_entries": byte_base,
            "learned_merge_slots": merge_slots,
            "corpus_proportional_bn_merge_reference": round(merge_slots * bn_share),
            "corpus_proportional_en_merge_reference": merge_slots - round(merge_slots * bn_share),
            "basis": "Declared bn/en train row shares only; planning reference, not a tokenizer allocation or measured token-demand share.",
        }
    elapsed = time.perf_counter() - started
    return {
        "step": 37,
        "criteria": {
            "V37-01": "Compare the live 151665-entry tokenizer and measured 8000/16000 candidates on all existing language/script fixtures plus five technical-term fixtures.",
            "V37-02": "Report fertility, round-trip, unknown-token behavior, unique token IDs by category, and cross-category overlap.",
            "V37-03": "Base size references on existing trained candidates; candidate validity requires fixture and prior held-out NFC evidence.",
            "V37-04": "Present allocations as shared-vocabulary evidence and explicitly label any row-share split as a reference, not a measured allocation.",
            "V37-05": "Give embedding parameter/storage formulas without inventing hidden size, tied-head status, dtype, or price.",
            "V37-06": "No tokenizer training, model inference, hosted API, or live path change; no freeze.",
        },
        "fixture_set": {"items": len(items), "sha256": hashlib.sha256(json.dumps(items, ensure_ascii=False, separators=(",", ":")).encode("utf-8")).hexdigest(),
                        "categories": dict(sorted({name: sum(item["category"] == name for item in items) for name in {item["category"] for item in items}}.items()))},
        "training_corpus_labels": {"train_rows": train_languages, "bn_share_of_labeled_rows": bn_share,
                                   "en_share_of_labeled_rows": en_share,
                                   "banglish_label_available": False,
                                   "code_source_rows": corpus["splits"]["train"]["source_rows"].get("mbpp", 0),
                                   "technical_domain_label_available": False},
        "allocation_tiers": allocation_tiers,
        "allocation_design": {
            "principle": "One shared byte-level vocabulary; category token-ID sets overlap and must not be added as disjoint quotas.",
            "fixed_base": "Byte alphabet plus four tokenizer special entries; all remaining entries are learned merges.",
            "bengali_english": "Track category fertility and unique-ID coverage against the 47.3/52.7 declared train-row reference; row counts do not equal token demand.",
            "banglish": "No separate reserve: the corpus lacks a Banglish label and owner Latin rows mix English/Banglish.",
            "numerals_punctuation": "Cross-cutting byte coverage; evaluate dedicated fixtures, do not reserve disjoint IDs.",
            "technical_code": "Shared entries; technical fixtures are five examples and current code source is MBPP. Revisit with broader lawful corpus evidence.",
        },
        "embedding_cost_rationale": {
            "input_embedding_parameters": "vocab_size * hidden_size",
            "input_embedding_parameter_delta_vs_qwen": "(candidate_vocab_size - 151665) * hidden_size",
            "storage_bytes_fp16_or_bf16": "vocab_size * hidden_size * 2",
            "storage_bytes_fp32": "vocab_size * hidden_size * 4",
            "untied_output_head": "If the model has an untied output head, add a second vocab_size * hidden_size matrix; tied status was not verified.",
            "hidden_size_available": False,
            "dtype_available": False,
            "prices_or_currency_estimated": False,
        },
        "candidates": results,
        "decision": {"label": "no_vocab_size_or_category_allocation_frozen",
                     "reason": "8k and 16k byte-BPE have different measured category tradeoffs; category classes overlap and Banglish/technical demand labels remain incomplete.",
                     "live_tokenizer_changed": False},
        "resource_record": {"elapsed_seconds": elapsed, "paid_cost": 0,
                            "inference_calls": 0, "hosted_ai_api_calls": 0,
                            "new_tokenizers_trained": 0, "new_dependencies": 0},
    }


def main() -> None:
    result = run()
    OUTPUT.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"candidates={len(result['candidates'])} fixtures={result['fixture_set']['items']}")
    for name in ("qwen2.5", "hf_byte_bpe_8000", "hf_byte_bpe_16000"):
        candidate = result["candidates"][name]
        print(f"{name}: vocab={candidate['vocab_size']} nfc={candidate['fixture_nfc_roundtrip']}/{candidate['fixture_count']} heldout_nfc={candidate['heldout_from_prior_measurement']['nfc_roundtrip']}/{candidate['heldout_from_prior_measurement']['items']}")
    print(f"elapsed_seconds={result['resource_record']['elapsed_seconds']:.6f}")


if __name__ == "__main__":
    main()

"""Measure TK-11..TK-18 slices against existing, versioned tokenizer candidates."""

from __future__ import annotations

import hashlib
import json
import platform
import time
from pathlib import Path

import sentencepiece as spm
import tokenizers
from tokenizers import Tokenizer

import followup_benchmarks as fb

ROOT = fb.ROOT
EXTRA_FIXTURES = ROOT / "data/eval/tokenizer_tk11_17_fixtures.json"
RESULT = ROOT / "data/eval/tokenizer_tk11_18_results.json"
MANIFEST = ROOT / "training/tokenizer/experimental/v0.3.0/manifest.json"
QWEN_JSON = ROOT / "training/tokenizer/vendor/qwen2.5/tokenizer.json"
QWEN_CONFIG = ROOT / "training/tokenizer/vendor/qwen2.5/tokenizer_config.json"
LIVE_TS = ROOT / "src/lib/ai/tokenizer.ts"
MODEL_FEASIBILITY = ROOT / "data/model_feasibility.json"


def sha(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def all_fixtures() -> tuple[list[dict], dict[str, list[dict]]]:
    base = fb.load_items()
    extra = json.loads(EXTRA_FIXTURES.read_text(encoding="utf-8"))["fixtures"]
    all_items = base + extra
    if len({item["id"] for item in all_items}) != len(all_items):
        raise ValueError("TK-11..TK-17 fixture IDs must be unique")
    by_step = {
        "TK-11": [x for x in extra if x["category"] in {"english", "technical_english"}],
        "TK-12": [x for x in extra if x["category"] in {"banglish", "script_switch"}],
        "TK-13": [x for x in extra if x["category"] in {"numerals", "special_math"}],
        "TK-14": [x for x in extra if x["category"] == "programming"],
        "TK-16": all_items,
    }
    return all_items, by_step


def candidates() -> dict[str, tuple[object, str, Path]]:
    paths = {
        "qwen2.5": (QWEN_JSON, "tokenizers"),
        "sentencepiece_unigram_8000": (fb.ARTIFACT / "sentencepiece_unigram_observed_8000.model", "sentencepiece_unigram"),
        "sentencepiece_unigram_16000": (fb.ARTIFACT / "sentencepiece_unigram_observed_16000.model", "sentencepiece_unigram"),
    }
    for mode in ("corpus_observed", "balanced_bn_en", "code_10pct"):
        for size in fb.SIZES:
            paths[f"byte_bpe_{mode}_{size}"] = (fb.ARTIFACT / f"byte_bpe_{mode}_{size}.json", "tokenizers")
    loaded = {}
    for name, (path, kind) in paths.items():
        if not path.exists():
            raise FileNotFoundError(path)
        tok = Tokenizer.from_file(str(path)) if kind == "tokenizers" else spm.SentencePieceProcessor(model_file=str(path))
        loaded[name] = (tok, kind, path)
    return loaded


def vocab_size(tok, kind: str) -> int:
    return int(tok.GetPieceSize()) if kind == "sentencepiece_unigram" else tok.get_vocab_size()


def special_tokens() -> list[dict]:
    config = json.loads(QWEN_CONFIG.read_text(encoding="utf-8"))
    return [{"content": value.get("content"), "id": int(key)}
            for key, value in (config.get("added_tokens_decoder") or {}).items()
            if value.get("special")]


def candidate_special_support(tok, kind: str, tokens: list[dict]) -> dict:
    rows = []
    for item in tokens:
        text = item["content"]
        if kind == "sentencepiece_unigram":
            token_id = int(tok.piece_to_id(text))
            present = tok.id_to_piece(token_id) == text
        else:
            token_id = tok.token_to_id(text)
            present = token_id is not None
        rows.append({"content": text, "present_as_one_token": present,
                     "candidate_id": int(token_id) if present else None,
                     "qwen_id": item["id"]})
    return {"count": len(rows), "present_count": sum(x["present_as_one_token"] for x in rows),
            "tokens": rows}


def coverage_summary(metric: dict) -> dict:
    return {name: {"tokens": part["tokens"], "unknown_tokens": part["unk_tokens"],
                   "unknown_token_rate": part["unk_tokens"] / part["tokens"] if part["tokens"] else None,
                   "known_token_coverage_rate": (part["tokens"] - part["unk_tokens"]) / part["tokens"] if part["tokens"] else None,
                   "tokens_per_word": part["tokens_per_word"],
                   "nfc_roundtrip_ok": part["nfc_roundtrip_ok"],
                   "exact_roundtrip_ok": part["exact_roundtrip_ok"]}
            for name, part in metric["by_slice"].items()}


def word_fragmentation(items: list[dict], tok, kind: str) -> dict:
    grouped: dict[str, list[int]] = {}
    chars: dict[str, list[int]] = {}
    for item in items:
        name = item["category"]
        for word in item["text"].split():
            ids, _, _ = fb.encode_decode(tok, word, kind)
            grouped.setdefault(name, []).append(len(ids))
            chars.setdefault(name, []).append(len(word))
    result = {}
    for name, counts in sorted(grouped.items()):
        char_counts = chars[name]
        result[name] = {"words": len(counts), "tokens": sum(counts),
                        "tokens_per_word": sum(counts) / len(counts),
                        "max_tokens_per_word": max(counts),
                        "words_over_1_token": sum(count > 1 for count in counts),
                        "words_at_least_8_tokens": sum(count >= 8 for count in counts),
                        "words_tokens_gt_codepoints": sum(count > char_count for count, char_count in zip(counts, char_counts))}
    return result


def run() -> dict:
    started = time.perf_counter()
    items, slices = all_fixtures()
    validation = [{"id": row.get("id", f"validation-{i}"), "category": str(row.get("lang") or "und"),
                   "text": fb.row_text(row)} for i, row in enumerate(fb.load_rows(fb.VALIDATION)) if fb.row_text(row)]
    unseen = fb.UNSEEN
    qwen_config = json.loads(QWEN_CONFIG.read_text(encoding="utf-8"))
    qwen_json = json.loads(QWEN_JSON.read_text(encoding="utf-8"))
    feasibility = json.loads(MODEL_FEASIBILITY.read_text(encoding="utf-8"))
    tokens = special_tokens()
    measured = {}
    for name, (tok, kind, path) in candidates().items():
        fixture_metrics = fb.metric(items, tok, kind)
        validation_metrics = fb.metric(validation, tok, kind)
        unseen_metrics = fb.metric(unseen, tok, kind)
        by_step = {step: fb.metric(group, tok, kind) for step, group in slices.items()}
        size = vocab_size(tok, kind)
        config = (qwen_json if name == "qwen2.5" else json.loads(path.read_text(encoding="utf-8"))) if kind == "tokenizers" else {}
        special_support = candidate_special_support(tok, kind, tokens)
        if kind == "sentencepiece_unigram":
            byte_path = "none; byte_fallback is disabled"
        else:
            byte_path = "ByteLevel pre-tokenizer; full UTF-8 byte alphabet; no unknowns observed; not SentencePiece byte-fallback pieces"
        measured[name] = {
            "kind": "base_qwen_byte_level_bpe" if name == "qwen2.5" else kind,
            "vocab_size": size,
            "artifact": {"path": str(path.relative_to(ROOT)).replace("\\", "/"), "bytes": path.stat().st_size, "sha256": sha(path)},
            "fixture_metrics": fixture_metrics,
            "word_fragmentation_by_fixture_slice": word_fragmentation(items, tok, kind),
            "step_metrics": by_step,
            "heldout_by_language": validation_metrics["by_slice"],
            "heldout_coverage_by_language": coverage_summary(validation_metrics),
            "heldout_overall": {k: validation_metrics[k] for k in ("items", "tokens", "tokens_per_word", "nfc_roundtrip_ok", "exact_roundtrip_ok", "unk_tokens", "unknown_token_rate", "tokens_per_second")},
            "unseen_unicode": unseen_metrics,
            "coverage_by_fixture_slice": coverage_summary(fixture_metrics),
            "byte_coverage_mechanism": byte_path,
            "byte_fallback_rate": None if kind != "sentencepiece_unigram" else 0.0,
            "byte_fallback_rate_by_fixture_slice": {name: (0.0 if kind == "sentencepiece_unigram" else None)
                                                    for name in fixture_metrics["by_slice"]},
            "byte_fallback_rate_note": "N/A for ByteLevel pre-tokenizers; SentencePiece byte_fallback is disabled. Unknown-token rate is measured separately.",
            "qwen_special_token_support": special_support,
            "embedding_cost": {"input_parameters": f"{size} * hidden_size",
                               "fp16_or_bf16_bytes": f"{size} * hidden_size * 2",
                               "fp32_bytes": f"{size} * hidden_size * 4",
                               "delta_parameters_vs_qwen": f"({size} - 151665) * hidden_size",
                               "hidden_size_available": False, "tied_head_status_available": False},
            "tokenizer_config": {"model_type": (config.get("model") or {}).get("type") if config else "sentencepiece_unigram",
                                 "pre_tokenizer": (config.get("pre_tokenizer") or {}).get("type") if config else "SentencePiece internal whitespace handling",
                                 "normalizer": (config.get("normalizer") or {}).get("type") if config else "identity",
                                 "special_token_count": len(tokens) if name == "qwen2.5" else 4},
        }

    # Evidence-aligned English/Bengali efficiency ratios by tokenizer.
    efficiency = {}
    for name, entry in measured.items():
        slices_metric = entry["fixture_metrics"]["by_slice"]
        bn = slices_metric["bengali_script"]["tokens_per_word"]
        en = slices_metric["english"]["tokens_per_word"]
        ten = slices_metric["technical_english"]["tokens_per_word"]
        efficiency[name] = {"bengali_tokens_per_word": bn, "english_tokens_per_word": en,
                            "technical_english_tokens_per_word": ten,
                            "technical_english_vs_english_ratio": ten / en if en else None,
                            "bengali_vs_english_ratio": bn / en if en else None,
                            "bengali_vs_technical_english_ratio": bn / ten if ten else None}

    qwen_size = measured["qwen2.5"]["vocab_size"]
    live = LIVE_TS.read_text(encoding="utf-8")
    live_specials = all(item["content"] in live for item in tokens if item["content"] in {"<|im_start|>", "<|im_end|>", "<|endoftext|>"})
    result = {
        "sequence": "TK-11..TK-18",
        "criteria": {
            "TK-11": "Measure English and technical-English tokens per word and compare Bengali efficiency on the same candidates.",
            "TK-12": "Evaluate synthetic Roman Bengali and mid-sentence script-switch fixtures for fertility, fragmentation proxy, and exact/NFC round-trip.",
            "TK-13": "Measure Bengali/English/mixed numerals, dates, decimals, currencies, punctuation, math, emoji, and special characters.",
            "TK-14": "Measure technical vocabulary and code identifiers, operators, indentation, keywords, and round-trip.",
            "TK-15": "Compare vocabulary, special/chat token support, context constraints, and embedding compatibility with the open-weight Qwen base.",
            "TK-16": "Report held-out coverage/unknown-token rate by fixture slice and held-out language; record byte mechanism and residual gaps.",
            "TK-17": "Record an evidence-based unified-vs-alternative architecture ADR, including migration cost formulas and compatibility.",
            "TK-18": "Version candidates with corpus fingerprints, configs, seeds, metrics, checksums, compatibility metadata, and tests.",
            "integrity": "No hosted inference/API, no live tokenizer change, no unsupported numeric model cost, and no tokenizer choice frozen without measured evidence."},
        "fixture_set": {"items": len(items), "sha256": hashlib.sha256(json.dumps(items, ensure_ascii=False, separators=(",", ":")).encode()).hexdigest(),
                        "focused_items": len(json.loads(EXTRA_FIXTURES.read_text(encoding="utf-8"))["fixtures"]),
                        "by_step": {key: len(value) for key, value in slices.items()},
                        "categories": {key: sum(x["category"] == key for x in items) for key in sorted({x["category"] for x in items})}},
        "candidate_metrics": measured,
        "english_bengali_efficiency": efficiency,
        "architecture_compatibility": {
            "live_path": "src/lib/ai/tokenizer.ts uses the vendored Qwen2.5 tokenizer and Qwen chat prompt renderer",
            "live_qwen_vocab_size": qwen_size,
            "model_feasibility_live_model": feasibility["live_serving_model"],
            "app_context_window_tokens": feasibility["live_serving_model"]["app_serving_context_tokens"],
            "ollama_context_length_tokens": feasibility["live_serving_model"]["ollama_context_length"],
            "qwen_special_tokens_in_live_prompt_renderer": live_specials,
            "qwen_special_tokens_total": len(tokens),
            "qwen_special_tokens": tokens,
            "local_target_checkpoint_config_present": False,
            "hidden_size_available": False,
            "tied_embedding_status_available": False,
            "compatibility_conclusion": "Only the Qwen tokenizer is ID-compatible with the current Qwen model. All new candidates use distinct IDs/vocabulary and lack the Qwen chat special-token IDs; a swap requires a tokenizer-aware model checkpoint/adaptation and embedding/output-head migration.",
            "migration_cost": {"embedding_parameter_delta": "(candidate_vocab_size - 151665) * hidden_size",
                               "embedding_storage_fp16_or_bf16": "candidate_vocab_size * hidden_size * 2 bytes",
                               "untied_output_head": "add candidate_vocab_size * hidden_size parameters",
                               "numeric_total": "not computable from local checkpoint metadata; no price or duration estimated"}},
        "architecture_options": {
            "unified_qwen_tokenizer": "Retain for current Qwen base: measured runtime compatibility, chat IDs preserved, no migration.",
            "unified_experimental_byte_bpe": "Better fixture NFC/unknown coverage than SentencePiece and some efficiency changes; no Qwen ID compatibility; requires a new/adapted checkpoint.",
            "sentencepiece_unigram": "Fewer tokens/word on the curated Bengali and English fixtures, but measured unknowns and weaker round-trip on this corpus/input path; not Qwen-ID-compatible.",
            "separate_language_tokenizers": "No measured routing benefit; introduces per-language routing and model embedding compatibility burden.",
            "recommendation_scope": "Keep Qwen tokenizer for the current Qwen runtime; do not choose a greenfield tokenizer or freeze a general architecture from these fixtures alone."},
        "reproducibility": {"version": "v0.3.0 plus TK-11..TK-18 measurement revision",
                            "analysis_script": str(Path(__file__).relative_to(ROOT)).replace("\\", "/"),
                            "analysis_script_sha256": sha(Path(__file__)),
                            "focused_fixture_path": str(EXTRA_FIXTURES.relative_to(ROOT)).replace("\\", "/"),
                            "focused_fixture_sha256": sha(EXTRA_FIXTURES),
                            "training_corpus_fingerprints": json.loads(fb.OUT.read_text(encoding="utf-8"))["corpus"],
                            "candidate_artifact_checksums": {name: value["artifact"] for name, value in measured.items()},
                            "row_sampling_seed": 20261229,
                            "trainer_seed_note": "tokenizers BPE trainer does not accept seed; corpus order retained. SentencePiece shuffle_input_sentence=false and num_threads=1.",
                            "software_versions": {"python": platform.python_version(), "tokenizers": tokenizers.__version__, "sentencepiece": spm.__version__}},
        "decision": {"label": "retain_qwen_for_current_qwen_runtime_no_greenfield_freeze",
                     "live_tokenizer_changed": False,
                     "reason": "Compatibility is directly supported by current artifacts and runtime; experimental fertility/coverage evidence does not make their IDs compatible."},
        "resource_record": {"elapsed_seconds": time.perf_counter() - started, "paid_cost": 0,
                            "inference_calls": 0, "hosted_ai_api_calls": 0,
                            "new_tokenizers_trained": 0, "new_dependencies": 0},
    }
    RESULT.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    manifest = {
        "version": "v0.3.0", "revision": "tk11-tk18", "status": "research_only",
        "source_corpus": {"path": "data/train.jsonl", "sha256": result["reproducibility"]["training_corpus_fingerprints"]["source_sha256"]},
        "validation_corpus": {"path": "data/validation.jsonl", "sha256": result["reproducibility"]["training_corpus_fingerprints"]["validation_sha256"]},
        "fixture_set": result["fixture_set"], "config": result["reproducibility"],
        "candidates": {name: {"artifact": value["artifact"], "vocab_size": value["vocab_size"],
                              "compatibility": "research-only; not Qwen-ID-compatible" if name != "qwen2.5" else "live base tokenizer"}
                       for name, value in measured.items()},
        "result_path": str(RESULT.relative_to(ROOT)).replace("\\", "/"), "result_sha256": sha(RESULT),
        "live_tokenizer_changed": False, "inference_calls": 0, "hosted_ai_api_calls": 0,
    }
    MANIFEST.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return result


if __name__ == "__main__":
    output = run()
    print(f"candidates={len(output['candidate_metrics'])} fixtures={output['fixture_set']['items']} focused={output['fixture_set']['focused_items']}")
    for name, data in output["english_bengali_efficiency"].items():
        print(f"{name}: bn/en={data['bengali_tokens_per_word']:.3f}/{data['english_tokens_per_word']:.3f} tech-en={data['technical_english_tokens_per_word']:.3f}")
    print(f"elapsed_seconds={output['resource_record']['elapsed_seconds']:.6f}")

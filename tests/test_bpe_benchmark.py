"""Prompt 38 BPE training and benchmark evidence checks."""

from __future__ import annotations

import hashlib
import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "training/tokenizer"))
import bpe_benchmark as benchmark  # noqa: E402
from tokenizers import Tokenizer

RESULT = ROOT / "data/eval/bpe_benchmark_results.json"
MANIFEST = ROOT / "training/tokenizer/experimental/v0.2.0/manifest.json"
ARTIFACT_DIR = ROOT / "training/tokenizer/experimental/v0.2.0"
LIVE = ROOT / "src/lib/ai/tokenizer.ts"
REQUIRED_SLICES = {"bengali_script", "english", "banglish", "numerals", "punctuation", "technical_terms", "code", "mixed"}


class BpeBenchmarkTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.result = json.loads(RESULT.read_text(encoding="utf-8"))
        cls.manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))

    def test_four_bpe_candidates_and_artifact_checksums(self) -> None:
        self.assertEqual(set(self.result["candidates"]), {
            "bpe_whitespace_8000", "bpe_whitespace_16000", "bpe_byte_level_8000", "bpe_byte_level_16000",
        })
        self.assertEqual(self.manifest["version"], "v0.2.0")
        for name, candidate in self.result["candidates"].items():
            path = ARTIFACT_DIR / f"{name}.json"
            self.assertTrue(path.exists(), name)
            self.assertEqual(hashlib.sha256(path.read_bytes()).hexdigest(), candidate["artifact_sha256"])
            self.assertEqual(candidate["artifact_sha256"], self.manifest["candidates"][name]["sha256"])
            self.assertEqual(candidate["vocab_size"], candidate["target_vocab_size"])

    def test_all_requested_slices_and_validation_languages_are_recorded(self) -> None:
        for candidate in self.result["candidates"].values():
            self.assertTrue(REQUIRED_SLICES.issubset(candidate["fixtures_by_slice"]))
            self.assertEqual(set(candidate["validation_by_language"]), {"bn", "en", "und"})
            self.assertEqual(candidate["validation_overall"]["items"], 6454)
            for metric in (candidate["fixtures_overall"], *candidate["fixtures_by_slice"].values(),
                           candidate["validation_overall"], *candidate["validation_by_language"].values()):
                for key in ("token_coverage_rate", "tokens_per_word", "tokens_per_char", "tokens_per_utf8_byte",
                            "tokens_per_second", "fragmentation", "nfc_roundtrip_ok", "exact_roundtrip_ok", "unk_tokens"):
                    self.assertIn(key, metric)

    def test_byte_level_integrity_gate_and_whitespace_failure_are_visible(self) -> None:
        for name in ("bpe_byte_level_8000", "bpe_byte_level_16000"):
            candidate = self.result["candidates"][name]
            self.assertEqual(candidate["fixtures_overall"]["nfc_roundtrip_ok"], 72)
            self.assertEqual(candidate["validation_overall"]["nfc_roundtrip_ok"], 6454)
            self.assertEqual(candidate["validation_overall"]["unk_tokens"], 0)
        for name in ("bpe_whitespace_8000", "bpe_whitespace_16000"):
            self.assertLess(self.result["candidates"][name]["fixtures_overall"]["nfc_roundtrip_ok"], 72)
            self.assertEqual(self.result["candidates"][name]["validation_overall"]["nfc_roundtrip_ok"], 0)

    def test_fixture_metrics_recompute_from_candidate_artifacts(self) -> None:
        fixtures = benchmark.load_fixtures()
        for name in self.result["candidates"]:
            tokenizer = Tokenizer.from_file(str(ARTIFACT_DIR / f"{name}.json"))
            for category, items in benchmark.group_items(fixtures).items():
                recomputed = benchmark.measure(items, tokenizer)
                recorded = self.result["candidates"][name]["fixtures_by_slice"][category]
                for key in ("items", "tokens", "words", "chars", "utf8_bytes", "nfc_roundtrip_ok",
                            "exact_roundtrip_ok", "unk_tokens", "fragmentation"):
                    self.assertEqual(recomputed[key], recorded[key], f"{name}:{category}:{key}")

    def test_benchmark_is_research_only_and_live_path_is_unchanged(self) -> None:
        self.assertEqual(self.result["decision"]["label"], "no_bpe_candidate_or_vocab_size_frozen")
        self.assertFalse(self.result["decision"]["live_tokenizer_changed"])
        self.assertEqual(self.result["resource_record"]["inference_calls"], 0)
        self.assertEqual(self.result["resource_record"]["hosted_ai_api_calls"], 0)
        self.assertIn("training/tokenizer/vendor/qwen2.5/tokenizer.json", LIVE.read_text(encoding="utf-8"))
        self.assertNotIn("v0.2.0", LIVE.read_text(encoding="utf-8"))
        self.assertEqual(self.result["fixture_set"]["count"], 72)


if __name__ == "__main__":
    unittest.main()

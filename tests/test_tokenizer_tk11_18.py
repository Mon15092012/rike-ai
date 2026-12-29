"""Recorded evidence checks for TK-11 through TK-18."""

from __future__ import annotations

import hashlib
import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RESULT_PATH = ROOT / "data/eval/tokenizer_tk11_18_results.json"
MANIFEST_PATH = ROOT / "training/tokenizer/experimental/v0.3.0/manifest.json"
LIVE = ROOT / "src/lib/ai/tokenizer.ts"


class TokenizerTk11To18Tests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.result = json.loads(RESULT_PATH.read_text(encoding="utf-8"))
        cls.manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))

    def test_all_steps_and_focus_slices_are_measured(self):
        self.assertEqual(set(self.result["criteria"]), {f"TK-{n}" for n in range(11, 19)} | {"integrity"})
        self.assertEqual(self.result["fixture_set"]["focused_items"], 58)
        self.assertEqual(self.result["fixture_set"]["items"], 130)
        self.assertEqual(set(self.result["candidate_metrics"]), {
            "qwen2.5", "sentencepiece_unigram_8000", "sentencepiece_unigram_16000",
            "byte_bpe_corpus_observed_8000", "byte_bpe_corpus_observed_16000",
            "byte_bpe_balanced_bn_en_8000", "byte_bpe_balanced_bn_en_16000",
            "byte_bpe_code_10pct_8000", "byte_bpe_code_10pct_16000"})
        for step in ("TK-11", "TK-12", "TK-13", "TK-14", "TK-16"):
            self.assertIn(step, self.result["candidate_metrics"]["qwen2.5"]["step_metrics"])

    def test_efficiency_coverage_fragmentation_and_compatibility_are_recorded(self):
        for candidate in self.result["candidate_metrics"].values():
            self.assertIn("technical_english", candidate["fixture_metrics"]["by_slice"])
            self.assertIn("banglish", candidate["fixture_metrics"]["by_slice"])
            self.assertIn("script_switch", candidate["fixture_metrics"]["by_slice"])
            self.assertIn("programming", candidate["fixture_metrics"]["by_slice"])
            self.assertIn("numerals", candidate["coverage_by_fixture_slice"])
            for category in ("banglish", "script_switch", "numerals", "special_math", "programming"):
                self.assertIn(category, candidate["word_fragmentation_by_fixture_slice"])
                self.assertIn("max_tokens_per_word", candidate["word_fragmentation_by_fixture_slice"][category])
            self.assertIn("bn", candidate["heldout_coverage_by_language"])
            self.assertIn("byte_fallback_rate_by_fixture_slice", candidate)
            self.assertIn("qwen_special_token_support", candidate)
            self.assertIn("embedding_cost", candidate)
        arch = self.result["architecture_compatibility"]
        self.assertFalse(arch["local_target_checkpoint_config_present"])
        self.assertFalse(arch["hidden_size_available"])
        self.assertEqual(arch["qwen_special_tokens_total"], 14)
        self.assertFalse(self.result["decision"]["live_tokenizer_changed"])

    def test_version_manifest_fingerprints_and_checksums(self):
        self.assertEqual(self.manifest["version"], "v0.3.0")
        self.assertEqual(self.manifest["revision"], "tk11-tk18")
        for name, entry in self.result["candidate_metrics"].items():
            path = ROOT / entry["artifact"]["path"]
            self.assertEqual(hashlib.sha256(path.read_bytes()).hexdigest(), entry["artifact"]["sha256"], name)
            self.assertEqual(self.manifest["candidates"][name]["artifact"]["sha256"], entry["artifact"]["sha256"])
        result_hash = hashlib.sha256(RESULT_PATH.read_bytes()).hexdigest()
        self.assertEqual(self.manifest["result_sha256"], result_hash)
        self.assertIn("sha256", self.manifest["source_corpus"])
        self.assertIn("sha256", self.manifest["validation_corpus"])
        self.assertEqual(self.result["resource_record"]["hosted_ai_api_calls"], 0)

    def test_live_tokenizer_path_remains_qwen(self):
        live = LIVE.read_text(encoding="utf-8")
        self.assertIn("training/tokenizer/vendor/qwen2.5/tokenizer.json", live)
        self.assertNotIn("v0.3.0", live)

    def test_phase2_completion_is_not_confused_with_prompt90(self):
        audit = (ROOT / "docs/TOKENIZER_SEQUENCE_AUDIT.md").read_text(encoding="utf-8")
        baseline = (ROOT / "docs/TOKENIZATION.md").read_text(encoding="utf-8")
        self.assertIn("Prompt 90", audit)
        self.assertIn("no Prompt 90 record exists", audit)
        self.assertIn("Prompt 90 re-verification milestone remains pending", baseline)


if __name__ == "__main__":
    unittest.main()

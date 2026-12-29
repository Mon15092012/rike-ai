"""Recorded evidence checks for tokenizer prompts TK-06 through TK-10."""

from __future__ import annotations

import hashlib
import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RESULT = ROOT / "data/eval/tokenizer_followup_results.json"
ARTIFACTS = ROOT / "training/tokenizer/experimental/v0.3.0"
LIVE = ROOT / "src/lib/ai/tokenizer.ts"


class TokenizerFollowupTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.result = json.loads(RESULT.read_text(encoding="utf-8"))

    def test_all_five_prompts_have_measured_candidates(self):
        self.assertEqual(set(self.result["criteria"]), {"TK-06", "TK-07", "TK-08", "TK-09", "TK-10", "integrity"})
        candidates = self.result["candidates"]
        self.assertEqual(len(candidates), 8)
        self.assertEqual({c["target_vocab_size"] for c in candidates.values()}, {8000, 16000})
        self.assertIn("sentencepiece_unigram_8000", candidates)
        self.assertIn("sentencepiece_unigram_16000", candidates)
        self.assertIn("byte_bpe_balanced_bn_en_8000", candidates)
        self.assertIn("byte_bpe_code_10pct_16000", candidates)

    def test_same_fixture_validation_and_unseen_metrics_exist(self):
        for name, candidate in self.result["candidates"].items():
            self.assertEqual(candidate["fixtures"]["items"], self.result["fixture_set"]["items"], name)
            self.assertEqual(candidate["unseen_unicode"]["items"], 6, name)
            self.assertEqual(candidate["validation"]["items"], 6454, name)
            for metric in (candidate["fixtures"], candidate["validation"], candidate["unseen_unicode"]):
                for field in ("tokens_per_word", "tokens_per_char", "tokens_per_utf8_byte", "nfc_roundtrip_ok",
                              "exact_roundtrip_ok", "unk_tokens", "tokens_per_second", "by_slice"):
                    self.assertIn(field, metric, f"{name}:{field}")

    def test_vocabulary_allocation_and_bengali_fragmentation_are_recorded(self):
        self.assertEqual(set(self.result["corpus"]["allocations"]), {"corpus_observed", "balanced_bn_en", "code_10pct"})
        for candidate in self.result["candidates"].values():
            fragmentation = candidate["bengali_fragmentation"]
            self.assertEqual(fragmentation["word_overall"]["words"], 30)
            self.assertIn("inflection", fragmentation["word_by_class"])
            self.assertIn("conjunct", fragmentation["word_by_class"])
            self.assertEqual(fragmentation["sentence_context"]["serving_window_reference"], 4096)
            embedding = candidate["embedding_cost"]
            self.assertEqual(embedding["vocabulary_entries"], candidate["vocab_size"])
            self.assertFalse(embedding["hidden_size_available"])
            self.assertFalse(embedding["numeric_embedding_cost_claimed"])

    def test_artifact_hashes_and_research_only_live_path(self):
        for candidate in self.result["candidates"].values():
            path = ROOT / candidate["artifact"]["path"]
            self.assertEqual(hashlib.sha256(path.read_bytes()).hexdigest(), candidate["artifact"]["sha256"])
        live = LIVE.read_text(encoding="utf-8")
        self.assertIn("training/tokenizer/vendor/qwen2.5/tokenizer.json", live)
        self.assertNotIn("v0.3.0", live)
        self.assertFalse(self.result["decision"]["live_tokenizer_changed"])
        self.assertEqual(self.result["resource_record"]["hosted_ai_api_calls"], 0)


if __name__ == "__main__":
    unittest.main()

"""Prompt 37 vocabulary size and category allocation measurements."""

from __future__ import annotations

import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "training/tokenizer"))
import vocabulary_design as design  # noqa: E402

RESULT = ROOT / "data/eval/vocabulary_design_results.json"
REQUIRED = {"bengali_script", "english", "banglish", "numerals", "punctuation", "technical_terms", "code", "mixed"}


class VocabularyDesignTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.result = json.loads(RESULT.read_text(encoding="utf-8"))

    def test_candidate_sizes_and_requested_categories_are_recorded(self) -> None:
        candidates = self.result["candidates"]
        self.assertEqual(candidates["qwen2.5"]["vocab_size"], 151665)
        self.assertEqual(candidates["hf_byte_bpe_8000"]["vocab_size"], 8000)
        self.assertEqual(candidates["hf_byte_bpe_16000"]["vocab_size"], 16000)
        for candidate in candidates.values():
            self.assertTrue(REQUIRED.issubset(candidate["category_metrics"]))
            self.assertEqual(candidate["fixture_count"], self.result["fixture_set"]["items"])

    def test_roundtrip_and_heldout_evidence_gate_candidates(self) -> None:
        for name in ("qwen2.5", "hf_byte_bpe_8000", "hf_byte_bpe_16000"):
            candidate = self.result["candidates"][name]
            self.assertEqual(candidate["fixture_nfc_roundtrip"], candidate["fixture_count"])
            self.assertEqual(candidate["fixture_unk_tokens"], 0)
            self.assertEqual(candidate["heldout_from_prior_measurement"]["nfc_roundtrip"], 6454)
            self.assertEqual(candidate["heldout_from_prior_measurement"]["unk_tokens"], 0)

    def test_allocation_tiers_reserve_shared_base_then_merges(self) -> None:
        for size in (8000, 16000):
            tier = self.result["allocation_tiers"][str(size)]
            self.assertEqual(tier["shared_base_entries"], tier["byte_alphabet_entries"] + tier["special_token_entries"])
            self.assertEqual(tier["shared_base_entries"] + tier["learned_merge_slots"], size)
            self.assertEqual(tier["corpus_proportional_bn_merge_reference"] + tier["corpus_proportional_en_merge_reference"], tier["learned_merge_slots"])

    def test_category_coverage_is_shared_and_cross_cutting(self) -> None:
        candidate = self.result["candidates"]["hf_byte_bpe_16000"]
        self.assertGreater(candidate["sum_of_category_unique_ids"], candidate["fixture_unique_id_union"])
        self.assertGreater(candidate["cross_category_duplicate_incidences"], 0)
        self.assertFalse(self.result["training_corpus_labels"]["banglish_label_available"])
        self.assertFalse(self.result["training_corpus_labels"]["technical_domain_label_available"])

    def test_embedding_cost_stays_symbolic_and_no_decision_is_frozen(self) -> None:
        cost = self.result["embedding_cost_rationale"]
        self.assertEqual(cost["input_embedding_parameters"], "vocab_size * hidden_size")
        self.assertFalse(cost["hidden_size_available"])
        self.assertFalse(cost["dtype_available"])
        self.assertFalse(cost["prices_or_currency_estimated"])
        self.assertEqual(self.result["decision"]["label"], "no_vocab_size_or_category_allocation_frozen")
        self.assertFalse(self.result["decision"]["live_tokenizer_changed"])
        self.assertEqual(self.result["resource_record"]["inference_calls"], 0)

    def test_result_recomputes_from_local_artifacts(self) -> None:
        measured = design.run()
        self.assertEqual(measured["fixture_set"], self.result["fixture_set"])
        self.assertEqual(measured["training_corpus_labels"], self.result["training_corpus_labels"])
        self.assertEqual(measured["allocation_tiers"], self.result["allocation_tiers"])
        for name in self.result["candidates"]:
            self.assertEqual(measured["candidates"][name], self.result["candidates"][name])


if __name__ == "__main__":
    unittest.main()

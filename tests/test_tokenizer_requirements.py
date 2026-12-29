"""Prompt 33 measurable tokenizer requirement checks."""

from __future__ import annotations

import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RESULT = ROOT / "data/eval/tokenizer_requirements_results.json"
FIXTURES = ROOT / "data/eval/tokenizer_fixtures.json"
EXTRA = ROOT / "data/eval/tokenizer_requirements_fixtures.json"
SCRIPT = ROOT / "training/tokenizer/requirements_analysis.py"


def load(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


class TokenizerRequirementsTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.result = load(RESULT)

    def test_required_slices_have_minimum_fixture_counts(self) -> None:
        for category in ("bengali_script", "english", "banglish", "numerals", "punctuation", "technical_terms", "code", "mixed"):
            self.assertGreaterEqual(self.result["categories"][category]["items"], 4, category)

    def test_integrity_and_unknown_policy_measurements(self) -> None:
        self.assertTrue(all(row["roundtrip_nfc"] for row in self.result["rows"]))
        unknown = self.result["unknown_policy"]
        self.assertEqual(len(unknown["probes"]), 5)
        self.assertTrue(unknown["all_roundtrip_nfc"])
        self.assertEqual(unknown["unk_tokens"], 0)
        self.assertIsNone(self.result["tokenizer"]["unk_token"])

    def test_chat_and_tool_marker_identity_is_explicit(self) -> None:
        markers = {row["token"]: row for row in self.result["special_tokens"]}
        for marker in ("<|im_start|>", "<|im_end|>", "<|endoftext|>", "<tool_call>", "</tool_call>"):
            self.assertTrue(markers[marker]["single_dedicated_token"], marker)
        self.assertFalse(markers["<tool_response>"]["single_dedicated_token"])

    def test_base_constraints_and_no_inference(self) -> None:
        self.assertEqual(self.result["tokenizer"]["vocab_size"], 151665)
        constraints = self.result["base_model_constraints"]
        self.assertTrue(constraints["embedding_resize_required_for_vocab_change"])
        self.assertFalse(constraints["model_weights_or_hidden_size_inspected"])
        resource = self.result["resource_record"]
        self.assertEqual(resource["inference_calls"], 0)
        self.assertEqual(resource["hosted_ai_api_calls"], 0)
        self.assertEqual(resource["paid_cost"], 0)

    def test_result_is_reproducible_from_local_inputs(self) -> None:
        import sys

        sys.path.insert(0, str(ROOT / "training/tokenizer"))
        import requirements_analysis

        recomputed = requirements_analysis.run()
        self.assertEqual(recomputed["tokenizer"], self.result["tokenizer"])
        self.assertEqual(recomputed["categories"], self.result["categories"])
        self.assertEqual(recomputed["rows"], self.result["rows"])
        self.assertEqual(recomputed["special_tokens"], self.result["special_tokens"])

    def test_inputs_and_runner_are_documented_local_artifacts(self) -> None:
        self.assertTrue(FIXTURES.exists())
        self.assertTrue(EXTRA.exists())
        self.assertIn("local Qwen2.5 tokenizer", SCRIPT.read_text(encoding="utf-8"))


if __name__ == "__main__":
    unittest.main()

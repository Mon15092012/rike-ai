"""Prompt 36 Unicode normalization preservation tests."""

from __future__ import annotations

import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "training/tokenizer"))
import unicode_normalization as normalization  # noqa: E402

FIXTURES = ROOT / "data/eval/tokenizer_unicode_normalization_fixtures.json"
RESULT = ROOT / "data/eval/tokenizer_unicode_normalization_results.json"
LIVE = ROOT / "src/lib/ai/tokenizer.ts"


class TokenizerUnicodeNormalizationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.fixtures = json.loads(FIXTURES.read_text(encoding="utf-8"))["fixtures"]
        cls.result = json.loads(RESULT.read_text(encoding="utf-8"))
        cls.rows = {row["id"]: row for row in cls.result["rows"]}

    def test_every_fixture_round_trips_to_nfc_and_nfc_inputs_exactly(self) -> None:
        self.assertEqual(len(self.fixtures), 19)
        self.assertEqual(set(self.rows), {fixture["id"] for fixture in self.fixtures})
        self.assertTrue(all(row["roundtrip_nfc"] for row in self.rows.values()))
        for row in self.rows.values():
            if row["input_is_nfc"]:
                self.assertTrue(row["roundtrip_exact"], row["id"])
        decomposed = self.rows["norm-decomposed-01"]
        self.assertFalse(decomposed["roundtrip_exact"])
        self.assertTrue(decomposed["roundtrip_nfc"])
        self.assertTrue(self.result["normalization_contract"]["nfc_is_idempotent_for_all_fixture_inputs"])

    def test_zwj_zwnj_and_nukta_sequences_are_preserved(self) -> None:
        for fixture_id in ("joiner-zwj-01", "joiner-zwnj-01", "joiner-bn-word-01"):
            row = self.rows[fixture_id]
            self.assertTrue(row["joiners_preserved"], fixture_id)
            self.assertTrue(row["roundtrip_exact"], fixture_id)
        self.assertTrue(all(row["input_contains_nukta"] and row["decoded_contains_nukta"] and row["exact_roundtrip"]
                            for row in self.result["nukta_preservation"]))

    def test_conjunct_emoji_and_controls_round_trip_exactly(self) -> None:
        for row in self.rows.values():
            if row["category"] in {"conjunct", "emoji", "control"}:
                self.assertTrue(row["roundtrip_exact"], row["id"])
                self.assertTrue(row["controls_preserved"], row["id"])

    def test_recorded_measurements_recompute_from_local_tokenizer(self) -> None:
        recomputed = normalization.run()
        self.assertEqual(recomputed["tokenizer"], self.result["tokenizer"])
        self.assertEqual(recomputed["categories"], self.result["categories"])
        self.assertEqual(recomputed["nukta_preservation"], self.result["nukta_preservation"])
        self.assertEqual(recomputed["rows"], self.result["rows"])
        resource = self.result["resource_record"]
        self.assertEqual(resource["inference_calls"], 0)
        self.assertEqual(resource["hosted_ai_api_calls"], 0)
        self.assertEqual(resource["paid_cost"], 0)

    def test_application_tokenizer_does_not_rewrite_text(self) -> None:
        source = LIVE.read_text(encoding="utf-8")
        self.assertIn("tokenizer.encode(text", source)
        self.assertNotIn("normalize(", source)


if __name__ == "__main__":
    unittest.main()

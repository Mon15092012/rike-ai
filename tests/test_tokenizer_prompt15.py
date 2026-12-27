"""Prompt 15 tokenizer fixture and measurement checks."""

from __future__ import annotations

import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FIXTURES = ROOT / "data" / "eval" / "tokenizer_fixtures.json"
RESULTS = ROOT / "data" / "eval" / "tokenizer_prompt15_results.json"
DOC = ROOT / "docs" / "TOKENIZATION.md"
EVAL = ROOT / "training" / "eval_tokenizer.py"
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


def load_json(path: Path) -> dict:
    with path.open(encoding="utf-8") as handle:
        return json.load(handle)


class TokenizerPrompt15Tests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.fixtures = load_json(FIXTURES)
        cls.results = load_json(RESULTS)

    def test_fixture_coverage(self) -> None:
        rows = self.fixtures["fixtures"]
        ids = [row["id"] for row in rows]
        self.assertEqual(len(ids), len(set(ids)))
        counts: dict[str, int] = {}
        for row in rows:
            counts[row["category"]] = counts.get(row["category"], 0) + 1
            self.assertTrue(row["text"])
        for category in REQUIRED:
            self.assertGreaterEqual(counts.get(category, 0), 4, category)
        for category in EXTRA:
            self.assertGreaterEqual(counts.get(category, 0), 3, category)

    def test_eval_script_has_no_hosted_ai_api(self) -> None:
        source = EVAL.read_text(encoding="utf-8")
        forbidden = [
            "api.openai.com",
            "openai.com/v1",
            "anthropic.com",
            "generativelanguage.googleapis.com",
            "api.groq.com",
            "openrouter.ai",
            "huggingface.co/api/inference",
        ]
        for item in forbidden:
            self.assertNotIn(item, source)
        self.assertIn("does not call a hosted AI API", source)

    def test_every_fixture_is_measured(self) -> None:
        fixture_ids = [row["id"] for row in self.fixtures["fixtures"]]
        result_ids = [row["id"] for row in self.results["rows"]]
        self.assertEqual(fixture_ids, result_ids)
        self.assertEqual(self.results["fixture_count"], len(fixture_ids))
        self.assertEqual(self.results["inference_calls"], 0)
        self.assertEqual(self.results["hosted_ai_api_calls"], 0)
        for row in self.results["rows"]:
            self.assertIn("tokens", row)
            self.assertIn("chars", row)
            self.assertIn("utf8_bytes", row)
            self.assertIn("decoded", row)
            self.assertIn("roundtrip_exact", row)
            self.assertIn("roundtrip_nfc", row)
            self.assertGreater(row["tokens"], 0)
            self.assertEqual(row["chars"], len(row["text"]))
            self.assertEqual(row["utf8_bytes"], len(row["text"].encode("utf-8")))

    def test_recompute_matches_recorded_results(self) -> None:
        import sys

        sys.path.insert(0, str(ROOT / "training"))
        import eval_tokenizer

        recomputed_rows = []
        tokenizer = eval_tokenizer.Tokenizer.from_file(str(eval_tokenizer.TOKENIZER_JSON))
        for fixture in self.fixtures["fixtures"]:
            recomputed_rows.append(eval_tokenizer.measure_fixture(tokenizer, fixture))
        self.assertEqual(len(recomputed_rows), len(self.results["rows"]))
        for left, right in zip(recomputed_rows, self.results["rows"], strict=True):
            self.assertEqual(left["id"], right["id"])
            self.assertEqual(left["tokens"], right["tokens"])
            self.assertEqual(left["token_ids"], right["token_ids"])
            self.assertEqual(left["decoded"], right["decoded"])
            self.assertEqual(left["roundtrip_exact"], right["roundtrip_exact"])
            self.assertEqual(left["roundtrip_nfc"], right["roundtrip_nfc"])

        grouped: dict[str, list[dict]] = {}
        for row in recomputed_rows:
            grouped.setdefault(row["category"], []).append(row)
        categories = {
            name: eval_tokenizer.category_summary(grouped[name])
            for name in REQUIRED + EXTRA
        }
        recommendation = eval_tokenizer.recommend(categories)
        self.assertEqual(categories, self.results["categories"])
        self.assertEqual(recommendation, self.results["recommendation"])
        self.assertTrue(recommendation["preliminary"])
        self.assertFalse(recommendation["freeze_in_this_step"])

    def test_required_categories_have_efficiency_and_integrity_fields(self) -> None:
        for category in REQUIRED:
            summary = self.results["categories"][category]
            self.assertGreaterEqual(summary["fixtures"], 4)
            self.assertIsNotNone(summary["tokens_per_char"])
            self.assertIsNotNone(summary["tokens_per_byte"])
            self.assertIn("nfc_roundtrip_rate", summary)
            vs_english = self.results["vs_english"][category]
            self.assertIsNotNone(vs_english["tokens_per_char_vs_english"])

    def test_document_records_criteria_and_recommendation(self) -> None:
        text = DOC.read_text(encoding="utf-8")
        for criterion in [
            "P15-01",
            "P15-02",
            "P15-03",
            "P15-04",
            "P15-05",
            "P15-06",
            "P15-07",
            "P15-08",
            "P15-09",
        ]:
            self.assertIn(criterion, text)
        label = self.results["recommendation"]["label"]
        self.assertIn(label, text)
        self.assertIn("preliminary", text.lower())


if __name__ == "__main__":
    unittest.main()

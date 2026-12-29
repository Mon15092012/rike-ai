"""Prompt 35 corpus profile criteria and safe aggregation tests."""

from __future__ import annotations

import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "training"))
import corpus_profile as profile  # noqa: E402

REPORT = ROOT / "data/eval/bengali_english_corpus_profile.json"


class CorpusProfileTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.report = json.loads(REPORT.read_text(encoding="utf-8"))

    def test_measurement_has_size_language_script_and_unicode_features(self) -> None:
        for split in ("train", "validation", "test"):
            if split not in self.report["splits"]:
                continue
            item = self.report["splits"][split]
            self.assertGreater(item["totals"]["rows"], 0)
            self.assertGreater(item["totals"]["utf8_bytes"], 0)
            self.assertIn("bn", item["language_rows"])
            self.assertIn("en", item["language_rows"])
            self.assertIn("mixed_bengali_latin", item["script_rows"])
            self.assertIn("bengali_mark_codepoints", item["totals"])
            self.assertIn("bengali_conjunct_marker_count", item["totals"])

    def test_domain_code_and_technical_metrics_keep_proxy_scope(self) -> None:
        train = self.report["splits"]["train"]
        self.assertGreater(train["source_profile"]["mbpp"]["rows"], 0)
        self.assertGreater(train["totals"]["code_syntax_proxy_rows"], 0)
        self.assertGreater(train["totals"]["technical_keyword_proxy_rows"], 0)
        self.assertEqual(self.report["domain_semantics"].split(";")[0], "Counts are row memberships by each inventory source domain")
        self.assertTrue(any("Banglish cannot" in gap for gap in self.report["profile_limits"]))

    def test_spelling_and_regional_gaps_are_not_overclaimed(self) -> None:
        pairs = self.report["splits"]["train"]["spelling_pair_surface_counts"]
        self.assertEqual(len(pairs), 4)
        self.assertTrue(any("Spelling variation covers four" in gap for gap in self.report["profile_limits"]))
        self.assertTrue(any("regional coverage is unmeasured" in gap for gap in self.report["profile_limits"]))

    def test_report_is_aggregate_only_and_keeps_legal_and_api_status(self) -> None:
        serialized = json.dumps(self.report, ensure_ascii=False)
        self.assertNotIn("messages", serialized)
        self.assertEqual(self.report["lawful_scope"]["inventory_legal_review"], "not_done")
        self.assertFalse(self.report["lawful_scope"]["excluded_sources_added"])
        self.assertEqual(self.report["lawful_scope"]["inference_calls"], 0)
        self.assertEqual(self.report["lawful_scope"]["hosted_ai_api_calls"], 0)

    def test_profile_functions_preserve_script_marks_and_conjunct_counts(self) -> None:
        self.assertEqual(profile.script_class("বাংলা code"), "mixed_bengali_latin")
        measured = profile.measure_rows([
            {"lang": "bn", "source": "user", "messages": [{"role": "user", "content": "ক্ষ কা café"}]},
        ], {"user": {"domains": ["bengali"]}})
        self.assertEqual(measured["totals"]["rows_with_conjunct_marker"], 1)
        self.assertGreater(measured["totals"]["bengali_mark_codepoints"], 0)
        self.assertEqual(measured["domain_row_memberships_by_source_label"], {"bengali": 1})


if __name__ == "__main__":
    unittest.main()

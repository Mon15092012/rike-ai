"""Prompt 29 deterministic dataset-quality and deduplication tests."""

from __future__ import annotations

import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "training"))
import dataset_quality  # noqa: E402


def row(row_id: str, source: str, lang: str, prompt: str, answer: str) -> dict:
    return {
        "id": row_id,
        "source": source,
        "lang": lang,
        "messages": [
            {"role": "user", "content": prompt},
            {"role": "assistant", "content": answer},
        ],
    }


class DatasetQualityTests(unittest.TestCase):
    def test_normalization_is_unicode_aware_and_repeatable(self) -> None:
        self.assertEqual(dataset_quality.normalize("  Ｈello\n WORLD  "), "hello world")
        self.assertEqual(dataset_quality.normalize("same text"), dataset_quality.normalize("same text"))

    def test_exact_content_key_matches_pipeline_first_user_last_assistant_contract(self) -> None:
        item = {
            "messages": [
                {"role": "user", "content": "first prompt"},
                {"role": "assistant", "content": "intermediate answer"},
                {"role": "user", "content": "follow-up prompt"},
                {"role": "assistant", "content": "final answer"},
            ]
        }
        self.assertEqual(dataset_quality.normalized_content(item), "first prompt||final answer")

    def test_language_script_signal_handles_bn_en_mixed_and_short(self) -> None:
        self.assertEqual(dataset_quality.language_signal("বাংলাদেশের রাজধানী ঢাকা শহর"), "bn")
        self.assertEqual(dataset_quality.language_signal("The capital of Bangladesh is Dhaka city"), "en")
        self.assertEqual(dataset_quality.language_signal("বাংলা বাংলা বাংলা বাংলা mixed language text sample"), "mixed")
        self.assertEqual(dataset_quality.language_signal("Hi!"), "unknown")

    def test_quality_flags_are_review_only_and_cover_spam_signals(self) -> None:
        flags = dataset_quality.quality_flags("!!!!!!!!!!!!!")
        self.assertIn("repeated_character", flags)
        self.assertIn("symbol_heavy", flags)
        self.assertIn("too_short", dataset_quality.quality_flags("!!!!"))
        self.assertIn("repeated_word", dataset_quality.quality_flags("spam " * 10))
        self.assertIn("url_only", dataset_quality.quality_flags("https://example.test"))

    def test_audit_reports_lineage_stats_duplicates_and_contamination_without_text(self) -> None:
        train_a = row("a", "source-a", "en", "How does gravity affect objects on Earth?", "It pulls them toward the ground.")
        train_b = row("b", "source-b", "bn", "বাংলাদেশের রাজধানী কোনটি?", "বাংলাদেশের রাজধানী ঢাকা।")
        test_a = row("c", "source-c", "en", "  HOW does gravity affect objects on Earth? ", "It pulls them toward the ground.")
        report = dataset_quality.audit({"train": [train_a, train_b], "test": [test_a]})
        self.assertEqual(report["split_summary"]["train"]["rows_by_source"], {"source-a": 1, "source-b": 1})
        self.assertEqual(report["cross_split_exact_duplicate_rows"]["train_test"], 1)
        self.assertIn("cross_split_near_duplicate_candidate_pairs", report)
        self.assertEqual(report["hosted_ai_api_calls"], 0)
        serialized = json.dumps(report, ensure_ascii=False)
        self.assertNotIn("How does gravity", serialized)
        self.assertNotIn('"id":', serialized)
        self.assertEqual(report["audit_policy"], "review-only; source rows and evaluation split are unchanged")

    def test_simhash_candidate_detection_is_deterministic(self) -> None:
        first = "the quick brown fox jumps over the sleeping dog near the river bank"
        second = "the quick brown fox jumps over the sleeping dog near the river bank."
        self.assertEqual(dataset_quality.simhash(first), dataset_quality.simhash(first))
        self.assertLessEqual((dataset_quality.simhash(first) ^ dataset_quality.simhash(second)).bit_count(), 3)


if __name__ == "__main__":
    unittest.main()

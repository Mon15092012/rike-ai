"""Prompt 42 preliminary preference-data checks."""

from __future__ import annotations

import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DOC = ROOT / "docs" / "PREFERENCE_DATA.md"
SCRIPT = ROOT / "training" / "preference_workflow.py"
SCHEMA = ROOT / "data" / "preference_schema.json"
RESULTS = ROOT / "data" / "eval" / "preference_data_results.json"
FIXTURES = ROOT / "tests" / "fixtures" / "preference"


def load_json(path: Path) -> dict:
    with path.open(encoding="utf-8") as handle:
        return json.load(handle)


class PreferenceDataTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.doc = DOC.read_text(encoding="utf-8")
        cls.script = SCRIPT.read_text(encoding="utf-8")
        cls.schema = load_json(SCHEMA)
        cls.results = load_json(RESULTS)

    def test_criteria_oversight_and_preliminary_label_are_documented(self) -> None:
        for index in range(1, 12):
            self.assertIn(f"P42-{index:02d}", self.doc)
        self.assertIn("preliminary", self.doc.lower())
        self.assertIn("human oversight", self.doc.lower())
        self.assertTrue(self.results["preliminary"])
        self.assertFalse(self.results["final_preference_optimization"])
        self.assertTrue(self.schema["preliminary"])

    def test_script_has_no_hosted_ai_api(self) -> None:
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
            self.assertNotIn(item, self.script)
        self.assertIn("does not call a hosted AI API", self.script)
        self.assertEqual(self.results["hosted_ai_api_calls"], 0)
        self.assertEqual(self.results["inference_calls"], 0)

    def test_recorded_study_blocks_training_and_unsafe_capture(self) -> None:
        self.assertFalse(self.results["preference_optimization_ran"])
        self.assertFalse(self.results["oasst2_used_as_preference_train"])
        self.assertFalse(self.results["live_chat_capture_enabled"])
        self.assertEqual(self.results["decision"], "do_not_run_preference_optimization")
        self.assertEqual(self.results["lawful_reviewed_pairs"], 0)
        self.assertEqual(self.results["fixture_accepted"], 1)
        self.assertEqual(self.results["fixture_rejected"], 6)
        self.assertGreaterEqual(self.results["oasst2"]["messages"], 0)
        for method in self.results["methods"]:
            self.assertFalse(method["suitable_now"])
            self.assertTrue(method["blockers"])

    def test_fixture_gates_match_schema(self) -> None:
        import sys

        sys.path.insert(0, str(ROOT / "training"))
        import preference_workflow as workflow

        accepted = 0
        rejected = 0
        for path in sorted(FIXTURES.glob("*.json")):
            row = load_json(path)
            errors = workflow.validate_pair(row, self.schema)
            if errors:
                rejected += 1
            else:
                accepted += 1
        self.assertEqual(accepted, 1)
        self.assertEqual(rejected, 6)
        valid = load_json(FIXTURES / "valid_accepted.json")
        self.assertTrue(workflow.candidate_ok(valid, self.schema))
        missing = load_json(FIXTURES / "missing_consent.json")
        self.assertIn("consent required", workflow.validate_pair(missing, self.schema))


if __name__ == "__main__":
    unittest.main()

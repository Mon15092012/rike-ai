"""Phase 6 conversation preparation and evaluation-only data checks."""

from __future__ import annotations

import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "training"))
import phase6_readiness as phase6  # noqa: E402


class Phase6ReadinessTests(unittest.TestCase):
    def test_prompt_suite_has_required_coverage_and_no_answers(self) -> None:
        payload = json.loads(phase6.PROMPTS_PATH.read_text(encoding="utf-8"))
        errors, profile = phase6.scan_prompts(payload)
        self.assertEqual(errors, [])
        self.assertGreaterEqual(profile["total"], 200)
        self.assertEqual(set(profile["language_counts"]), {"bn", "en", "mixed"})
        self.assertFalse(profile["answer_text_included"])
        self.assertGreaterEqual(profile["multi_turn_cases"], 20)

    def test_prompt_validator_rejects_answer_fields_and_short_suite(self) -> None:
        payload = {
            "answer_text_included": False,
            "cases": [
                {
                    "id": "bad-1",
                    "lang": "en",
                    "category": "qa",
                    "prompt": "A question?",
                    "behavior": "answer",
                    "expected_answer": "An answer",
                }
            ],
        }
        errors, _ = phase6.scan_prompts(payload)
        self.assertTrue(any("answer text is forbidden" in error for error in errors))
        self.assertTrue(any("at least 200" in error for error in errors))

    def test_plan_uses_one_random_init_model_and_ordered_shared_data(self) -> None:
        plan = phase6.read_json(phase6.PLAN_PATH)
        self.assertEqual(plan["model"]["initialization"], "random")
        self.assertFalse(plan["model"]["pretrained_weights_allowed"])
        self.assertTrue(plan["model"]["single_model_for_all_languages"])
        self.assertEqual(
            [stage["name"] for stage in plan["stages"]],
            ["pretraining", "conversation_sft"],
        )
        self.assertTrue(all(stage["input_split"] == "train" for stage in plan["stages"]))
        self.assertEqual(plan["chat_data"]["schema_path"], "data/schemas/chat_example.schema.json")

    def test_readiness_reports_real_gates_without_claiming_training(self) -> None:
        report = phase6.inspect()
        self.assertEqual(report["decision"], "prepared_with_gates_open")
        self.assertFalse(report["training_started"])
        self.assertFalse(report["weights_downloaded"])
        self.assertIn("dataset legal review is not approved", report["blockers"])
        self.assertEqual(report["evaluation"]["total"], 210)
        self.assertEqual(report["errors"], [])


if __name__ == "__main__":
    unittest.main()

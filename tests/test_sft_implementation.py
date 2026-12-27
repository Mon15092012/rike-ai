"""Prompt 40 preliminary supervised fine-tuning checks."""

from __future__ import annotations

import json
import math
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DOC = ROOT / "docs" / "SFT_IMPLEMENTATION.md"
SCRIPT = ROOT / "training" / "sft_preliminary.py"
CONFIG = ROOT / "training" / "sft_preliminary_config.json"
RESULTS = ROOT / "data" / "eval" / "sft_implementation_results.json"


def load_json(path: Path) -> dict:
    with path.open(encoding="utf-8") as handle:
        return json.load(handle)


class SftImplementationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.doc = DOC.read_text(encoding="utf-8")
        cls.script = SCRIPT.read_text(encoding="utf-8")
        cls.config = load_json(CONFIG)
        cls.results = load_json(RESULTS)

    def test_criteria_intent_and_preliminary_label_are_documented(self) -> None:
        for index in range(1, 12):
            self.assertIn(f"P40-{index:02d}", self.doc)
        self.assertIn("preliminary", self.doc.lower())
        self.assertIn("cannot guarantee", self.doc.lower())
        self.assertIn("production intelligence", self.doc.lower())
        self.assertTrue(self.results["preliminary"])
        self.assertFalse(self.results["final_sft"])
        self.assertFalse(self.results["production_intelligence_claimed"])
        self.assertTrue(self.config["preliminary"])
        self.assertFalse(self.config["final_sft"])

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

    def test_recorded_run_tracks_eval_early_stop_and_regression(self) -> None:
        self.assertTrue(self.results["finite_losses"])
        self.assertFalse(self.results["test_split_used"])
        self.assertGreater(self.results["packs_read"], 0)
        self.assertGreater(self.results["supervised_tokens"], 0)
        self.assertGreaterEqual(len(self.results["eval_history"]), 2)
        self.assertTrue(math.isfinite(self.results["initial_validation_loss"]))
        self.assertTrue(math.isfinite(self.results["best_validation_loss"]))
        self.assertTrue(math.isfinite(self.results["final_validation_loss"]))
        self.assertIsInstance(self.results["stopped_early"], bool)
        self.assertIsInstance(self.results["best_better_than_initial"], bool)
        self.assertGreaterEqual(len(self.results["checkpoints"]), 2)
        self.assertEqual(self.results["checkpoints"][0]["step"], 0)
        self.assertEqual(self.results["early_stopping_patience"], 2)
        self.assertEqual(self.results["config"]["ignore_label"], -100)

    def test_synthetic_sft_loss_ignores_prompt_labels(self) -> None:
        try:
            import torch
        except ImportError:
            self.skipTest("torch is not installed")
        import sys

        sys.path.insert(0, str(ROOT / "training"))
        import sft_preliminary as sft

        config = {
            "seed": 20261228,
            "vocab_size": 128,
            "hidden": 16,
            "layers": 1,
            "heads": 2,
            "max_seq": 16,
            "ignore_label": -100,
        }
        model = sft.make_model(config)
        input_ids = torch.randint(0, 128, (1, 8))
        labels = input_ids.clone()
        labels[:, :4] = -100
        loss, supervised = sft.sft_loss(model, input_ids, labels, -100)
        self.assertTrue(torch.isfinite(loss))
        self.assertEqual(supervised, 4)
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "eval.pt"
            optimizer = torch.optim.AdamW(model.parameters(), lr=0.001)
            saved = sft.save_checkpoint(path, model, optimizer, 0, config)
            self.assertEqual(saved["step"], 0)
            payload = torch.load(path, map_location="cpu", weights_only=False)
            self.assertTrue(payload["preliminary"])
            self.assertFalse(payload["final_sft"])


if __name__ == "__main__":
    unittest.main()

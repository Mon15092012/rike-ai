"""Prompt 35 pretraining prototype checks."""

from __future__ import annotations

import json
import math
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DOC = ROOT / "docs" / "PRETRAINING_PROTOTYPE.md"
SCRIPT = ROOT / "training" / "pretrain_prototype.py"
RESULTS = ROOT / "data" / "eval" / "pretrain_prototype_results.json"


def load_json(path: Path) -> dict:
    with path.open(encoding="utf-8") as handle:
        return json.load(handle)


class PretrainPrototypeTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.doc = DOC.read_text(encoding="utf-8")
        cls.script = SCRIPT.read_text(encoding="utf-8")
        cls.results = load_json(RESULTS)

    def test_criteria_and_prototype_label_are_documented(self) -> None:
        for criterion in [f"P35-0{index}" for index in range(1, 10)]:
            self.assertIn(criterion, self.doc)
        self.assertIn("prototype", self.doc.lower())
        self.assertIn("production intelligence", self.doc.lower())
        self.assertTrue(self.results["prototype"])
        self.assertFalse(self.results["production_intelligence_claimed"])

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

    def test_recorded_run_has_loss_throughput_and_resume(self) -> None:
        self.assertTrue(self.results["finite_losses"])
        self.assertEqual(len(self.results["step_losses"]), 20)
        self.assertTrue(math.isfinite(self.results["mean_train_loss"]))
        self.assertGreater(self.results["tokens_seen"], 0)
        self.assertGreater(self.results["train_seconds"], 0)
        self.assertGreater(self.results["tokens_per_second"], 0)
        self.assertTrue(self.results["resume_ok"])
        self.assertEqual(self.results["resumed_from_step"], 10)
        self.assertEqual(self.results["resumed_final_step"], 20)
        self.assertFalse(self.results["test_split_used"])
        self.assertIn("distributed", self.results)
        self.assertEqual(self.results["distributed"]["attempted_world_size"], 2)

    def test_synthetic_checkpoint_and_resume(self) -> None:
        try:
            import torch
        except ImportError:
            self.skipTest("torch is not installed")
        import sys

        sys.path.insert(0, str(ROOT / "training"))
        import pretrain_prototype as proto

        proto.set_seed(20261228)
        model = proto.TinyDecoderLM(vocab_size=128, hidden=16, layers=1, heads=2, max_seq=16)
        optimizer = torch.optim.AdamW(model.parameters(), lr=0.001)
        batch = torch.randint(0, 128, (1, 16))
        loss = proto.causal_loss(model, batch)
        self.assertTrue(torch.isfinite(loss))
        loss.backward()
        optimizer.step()
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "step.pt"
            proto.ROOT = Path(tmp)
            saved = proto.save_checkpoint(path, model, optimizer, 1)
            self.assertEqual(saved["step"], 1)
            restored = proto.TinyDecoderLM(vocab_size=128, hidden=16, layers=1, heads=2, max_seq=16)
            restored_opt = torch.optim.AdamW(restored.parameters(), lr=0.001)
            step = proto.load_checkpoint(path, restored, restored_opt)
            self.assertEqual(step, 1)
            next_loss = proto.causal_loss(restored, batch)
            self.assertTrue(torch.isfinite(next_loss))


if __name__ == "__main__":
    unittest.main()

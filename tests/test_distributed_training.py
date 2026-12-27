"""Prompt 36 distributed training and optimization checks."""

from __future__ import annotations

import json
import math
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DOC = ROOT / "docs" / "DISTRIBUTED_TRAINING.md"
SCRIPT = ROOT / "training" / "distributed_optimize.py"
CONFIG = ROOT / "training" / "distributed_optimize_config.json"
RESULTS = ROOT / "data" / "eval" / "distributed_training_results.json"


def load_json(path: Path) -> dict:
    with path.open(encoding="utf-8") as handle:
        return json.load(handle)


class DistributedTrainingTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.doc = DOC.read_text(encoding="utf-8")
        cls.script = SCRIPT.read_text(encoding="utf-8")
        cls.config = load_json(CONFIG)
        cls.results = load_json(RESULTS)

    def test_criteria_and_prototype_label_are_documented(self) -> None:
        for index in range(1, 13):
            self.assertIn(f"P36-{index:02d}", self.doc)
        self.assertIn("prototype", self.doc.lower())
        self.assertIn("production intelligence", self.doc.lower())
        self.assertTrue(self.results["prototype"])
        self.assertFalse(self.results["production_intelligence_claimed"])
        self.assertTrue(self.config["prototype"])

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

    def test_recorded_bakeoff_covers_required_measurements(self) -> None:
        self.assertTrue(self.results["baseline_losses_match"])
        self.assertEqual(self.results["baseline_losses"], self.results["baseline_repeat_losses"])
        self.assertFalse(self.results["test_split_used"])
        self.assertFalse(self.results["multi_gpu_claimed"])
        self.assertTrue(self.results["ddp"]["finished"])
        self.assertEqual(self.results["ddp"]["world_size"], 2)
        self.assertIn("finished", self.results["fsdp"])
        if not self.results["fsdp"]["finished"]:
            self.assertTrue(self.results["fsdp"]["error"])
        self.assertTrue(self.results["failure_recovery"]["resume_ok"])
        self.assertEqual(self.results["failure_recovery"]["child_exit_status"], 17)
        self.assertEqual(self.results["failure_recovery"]["recovered_final_step"], 4)
        self.assertEqual(self.results["checkpoint"]["step"], 4)
        self.assertGreater(self.results["checkpoint"]["bytes"], 0)
        for name in (
            "baseline_fp32_adamw_accum1",
            "fp32_adamw_accum2",
            "fp32_adam",
            "fp32_sgd",
        ):
            variant = self.results["variants"][name]
            self.assertTrue(variant["finite_losses"])
            self.assertTrue(math.isfinite(variant["tokens_per_second"]))
            self.assertGreater(variant["peak_wset_bytes"], 0)
        for name in ("amp_bf16_adamw", "amp_fp16_adamw"):
            variant = self.results["variants"][name]
            self.assertTrue(variant.get("finished") or variant.get("error"))

    def test_synthetic_accumulation_and_checkpoint(self) -> None:
        try:
            import torch
        except ImportError:
            self.skipTest("torch is not installed")
        import sys

        sys.path.insert(0, str(ROOT / "training"))
        import distributed_optimize as distopt
        import pretrain_prototype as proto

        config = {
            "seed": 20261228,
            "vocab_size": 128,
            "hidden": 16,
            "layers": 1,
            "heads": 2,
            "max_seq": 16,
            "lr": 0.001,
        }
        proto.set_seed(config["seed"])
        model = distopt.make_model(config)
        optimizer = distopt.make_optimizer("AdamW", model, config["lr"])
        batch = torch.randint(0, 128, (1, 16))
        loss = proto.causal_loss(model, batch)
        self.assertTrue(torch.isfinite(loss))
        loss.backward()
        optimizer.step()
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "step.pt"
            saved = distopt.save_checkpoint(path, model, optimizer, 1, config)
            self.assertEqual(saved["step"], 1)
            restored = distopt.make_model(config)
            restored_opt = distopt.make_optimizer("AdamW", restored, config["lr"])
            step = distopt.load_checkpoint(path, restored, restored_opt)
            self.assertEqual(step, 1)
            next_loss = proto.causal_loss(restored, batch)
            self.assertTrue(torch.isfinite(next_loss))


if __name__ == "__main__":
    unittest.main()

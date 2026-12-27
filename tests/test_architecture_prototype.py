"""Prompt 33 tiny decoder architecture validation tests."""

from __future__ import annotations

import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DOC = ROOT / "docs" / "MODEL_ARCHITECTURE_RESEARCH.md"
RESULTS = ROOT / "data" / "eval" / "architecture_prototype_results.json"
sys.path.insert(0, str(ROOT / "training"))
import architecture_prototype as prototype  # noqa: E402


class ArchitecturePrototypeTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.doc = DOC.read_text(encoding="utf-8")
        cls.result = json.loads(RESULTS.read_text(encoding="utf-8"))

    def test_preregistered_criteria_and_prototype_label(self) -> None:
        for criterion in [f"P33-0{index}" for index in range(1, 9)]:
            self.assertIn(criterion, self.doc)
        self.assertTrue(self.result["prototype"])
        self.assertFalse(self.result["production_intelligence_claimed"])
        self.assertTrue(self.result["synthetic_data_only"])
        self.assertEqual(self.result["hosted_ai_api_calls"], 0)

    def test_shapes_tied_embeddings_and_gqa_configuration(self) -> None:
        model = prototype.SmallDecoderLM()
        tokens = prototype.torch.randint(0, prototype.CONFIG["vocab_size"], (2, 32))
        logits = model(tokens)
        self.assertEqual(tuple(logits.shape), (2, 32, 256))
        self.assertIs(model.lm_head.weight, model.token_embedding.weight)
        attention = model.blocks[0].attn
        self.assertEqual(attention.query_heads, 4)
        self.assertEqual(attention.kv_heads, 2)
        self.assertEqual(prototype.count_parameters(model), self.result["parameter_count"])

    def test_future_tokens_do_not_change_past_logits(self) -> None:
        torch = prototype.torch
        torch.manual_seed(5)
        model = prototype.SmallDecoderLM().eval()
        tokens = torch.randint(0, 256, (1, 12))
        changed = tokens.clone()
        changed[:, 8:] = (changed[:, 8:] + 1) % 256
        with torch.no_grad():
            original_logits = model(tokens)[:, :8]
            changed_logits = model(changed)[:, :8]
        self.assertTrue(torch.allclose(original_logits, changed_logits, atol=1e-6, rtol=0.0))

    def test_context_limit_and_rope_dimension_validation(self) -> None:
        model = prototype.SmallDecoderLM()
        with self.assertRaisesRegex(ValueError, "max_context"):
            model(prototype.torch.zeros((1, 129), dtype=prototype.torch.long))
        with self.assertRaisesRegex(ValueError, "even head dimension"):
            prototype.apply_rope(prototype.torch.zeros((1, 1, 4, 3)), prototype.torch.arange(4))

    def test_recorded_multiseed_stability_probe_is_finite(self) -> None:
        probe = self.result["stability_probe"]
        self.assertTrue(probe["all_runs_finite"])
        self.assertEqual(len(probe["seeds"]), 3)
        self.assertTrue(all(seed["finite_losses"] and seed["finite_gradient_norms"] for seed in probe["seeds"]))
        self.assertTrue(self.result["causal_future_token_invariance"])
        self.assertTrue(self.result["context_overflow_rejected"])


if __name__ == "__main__":
    unittest.main()

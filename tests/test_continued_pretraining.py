from __future__ import annotations

import hashlib
import json
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "training"))
import continued_pretraining as cpt  # noqa: E402


class ContinuedPretrainingTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temp = tempfile.TemporaryDirectory(dir=ROOT / "tests")
        self.base = Path(self.temp.name) / "base"
        self.base.mkdir()
        (self.base / "LICENSE").write_text("Approved synthetic test license", encoding="utf-8")
        self.data = Path(self.temp.name) / "data-manifest.json"
        self.data.write_text(json.dumps({"decision": "pipeline_ready", "leakage": {"total_leakage_events": 0}}), encoding="utf-8")
        self.tokenizer = Path(self.temp.name) / "tokenizer.json"
        self.tokenizer.write_text("synthetic tokenizer", encoding="utf-8")
        self.config = {
            "training_mode": "continued_pretraining", "trained_from_scratch": False,
            "base_model_id": "fixture/base", "base_revision": "deadbeef", "base_weights_sha256": "a" * 64,
            "base_license_file": "LICENSE", "base_license_review_status": "approved",
            "training_data_review_status": "approved", "resource_approval_status": "approved",
            "data_manifest_sha256": cpt.sha256(self.data), "tokenizer_path": str(self.tokenizer),
            "tokenizer_sha256": hashlib.sha256(self.tokenizer.read_bytes()).hexdigest(),
            "optimizer": "AdamW", "learning_rate": 1e-5, "max_seq_len": 128,
        }

    def tearDown(self) -> None:
        self.temp.cleanup()

    def test_lineage_and_approvals_are_required(self) -> None:
        lineage = cpt.verify_plan(self.config, self.base, self.data)
        self.assertFalse(lineage["trained_from_scratch"])
        self.assertEqual(lineage["training_mode"], "continued_pretraining")

    def test_unapproved_license_or_resource_fails_closed(self) -> None:
        changed = {**self.config, "base_license_review_status": "pending"}
        with self.assertRaisesRegex(ValueError, "license review"):
            cpt.verify_plan(changed, self.base, self.data)
        changed = {**self.config, "resource_approval_status": "pending"}
        with self.assertRaisesRegex(ValueError, "resource plan"):
            cpt.verify_plan(changed, self.base, self.data)

    def test_data_and_tokenizer_checksum_mismatch_fail_closed(self) -> None:
        changed = {**self.config, "data_manifest_sha256": "0" * 64}
        with self.assertRaisesRegex(ValueError, "manifest checksum"):
            cpt.verify_plan(changed, self.base, self.data)
        changed = {**self.config, "tokenizer_sha256": "0" * 64}
        with self.assertRaisesRegex(ValueError, "tokenizer"):
            cpt.verify_plan(changed, self.base, self.data)

    def test_random_init_label_is_rejected(self) -> None:
        changed = {**self.config, "trained_from_scratch": True}
        with self.assertRaisesRegex(ValueError, "trained_from_scratch=false"):
            cpt.verify_plan(changed, self.base, self.data)


if __name__ == "__main__":
    unittest.main()

"""Immutable checkpoint integrity, compatibility, and retention tests."""

from __future__ import annotations

import shutil
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "training"))
import checkpoint_store as store  # noqa: E402


class CheckpointStoreTests(unittest.TestCase):
    def setUp(self) -> None:
        self.root = ROOT / "tests" / ".checkpoint-store-test"
        if self.root.exists():
            self._make_writable(self.root)
            shutil.rmtree(self.root)
        self.root.mkdir(parents=True)
        self.compatibility = {
            "model_config": {"hidden": 8, "layers": 1},
            "model_config_sha256": store.canonical_hash({"hidden": 8, "layers": 1}),
            "tokenizer_sha256": "a" * 64,
            "training_data_sha256": "b" * 64,
        }

    def tearDown(self) -> None:
        if self.root.exists():
            self._make_writable(self.root)
            shutil.rmtree(self.root, ignore_errors=True)

    @staticmethod
    def _make_writable(path: Path) -> None:
        for child in path.rglob("*"):
            try:
                child.chmod(0o755 if child.is_dir() else 0o644)
            except OSError:
                pass
        path.chmod(0o755)

    def save(self, step: int) -> dict:
        return store.save_checkpoint(
            self.root,
            "arch-probe-001",
            step,
            {"model": {"weight": store.torch.tensor([1.0, 2.0])}, "optimizer": {"step": step}},
            self.compatibility,
            {"loss": 0.5 + step / 100, "tokens_seen": step * 16},
        )

    def test_checkpoint_is_immutable_checksummed_and_restores_state(self) -> None:
        saved = self.save(4)
        checkpoint = Path(saved["path"])
        self.assertEqual(saved["artifact_bytes"], checkpoint.with_suffix(".pt").stat().st_size)
        self.assertEqual(saved["artifact_sha256"], store.sha256_file(checkpoint.with_suffix(".pt")))
        with self.assertRaises(store.CheckpointError):
            self.save(4)
        payload, manifest = store.restore_checkpoint(checkpoint, self.compatibility)
        self.assertEqual(manifest["step"], 4)
        self.assertEqual(payload["optimizer"]["step"], 4)
        self.assertEqual(payload["model"]["weight"].tolist(), [1.0, 2.0])

    def test_restore_rejects_model_tokenizer_or_data_mismatch(self) -> None:
        saved = self.save(1)
        mismatch = {**self.compatibility, "tokenizer_sha256": "c" * 64}
        with self.assertRaisesRegex(store.CheckpointError, "incompatible"):
            store.restore_checkpoint(Path(saved["path"]), mismatch)

    def test_restore_rejects_artifact_tampering(self) -> None:
        saved = self.save(2)
        artifact = Path(saved["path"]).with_suffix(".pt")
        artifact.chmod(0o644)
        artifact.write_bytes(artifact.read_bytes() + b"tamper")
        with self.assertRaisesRegex(store.CheckpointError, "size mismatch|checksum mismatch"):
            store.restore_checkpoint(Path(saved["path"]), self.compatibility)

    def test_retention_plan_keeps_latest_without_deleting_immutable_history(self) -> None:
        first = self.save(1)
        second = self.save(2)
        third = self.save(3)
        plan = store.retention_plan(self.root, "arch-probe-001", keep_latest=2)
        self.assertEqual([item["step"] for item in plan["retained"]], [3, 2])
        self.assertEqual([item["step"] for item in plan["retention_candidates"]], [1])
        self.assertFalse(plan["deletion_performed"])
        self.assertTrue(Path(first["path"]).exists())
        self.assertTrue(Path(second["path"]).exists())
        self.assertTrue(Path(third["path"]).exists())

    def test_experiment_ids_are_path_safe(self) -> None:
        with self.assertRaises(ValueError):
            store.validate_experiment_id("../escape")


if __name__ == "__main__":
    unittest.main()

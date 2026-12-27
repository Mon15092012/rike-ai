"""Measure and validate checkpoint storage using a tiny synthetic payload."""

from __future__ import annotations

import hashlib
import json
import shutil
from pathlib import Path

import torch

from checkpoint_store import save_checkpoint, restore_checkpoint, retention_plan, canonical_hash

ROOT = Path(__file__).resolve().parents[1]
TEST_STORE = ROOT / "tests" / ".checkpoint-store-demo"
RESULTS = ROOT / "data" / "eval" / "checkpoint_tracking_results.json"
TOKENIZER = ROOT / "training" / "tokenizer" / "vendor" / "qwen2.5" / "tokenizer.json"
DATA_MANIFEST = ROOT / "data" / "dataset_pipeline_manifest.json"


def run() -> dict:
    if TEST_STORE.exists():
        for path in TEST_STORE.rglob("*"):
            try:
                path.chmod(0o755 if path.is_dir() else 0o644)
            except OSError:
                pass
        TEST_STORE.chmod(0o755)
        shutil.rmtree(TEST_STORE)
    compatibility = {
        "model_config": {"architecture": "synthetic-checkpoint-smoke", "hidden": 8, "layers": 1},
        "model_config_sha256": canonical_hash({"architecture": "synthetic-checkpoint-smoke", "hidden": 8, "layers": 1}),
        "tokenizer_sha256": hashlib.sha256(TOKENIZER.read_bytes()).hexdigest(),
        "training_data_manifest_sha256": hashlib.sha256(DATA_MANIFEST.read_bytes()).hexdigest(),
    }
    try:
        saved = save_checkpoint(
            TEST_STORE,
            "checkpoint-smoke-001",
            12,
            {"model": {"weight": torch.arange(32, dtype=torch.float32)}, "optimizer": {"step": 12}},
            compatibility,
            {"train_loss": 0.25, "tokens_seen": 384},
        )
        payload, manifest = restore_checkpoint(Path(saved["path"]), compatibility)
        plan = retention_plan(TEST_STORE, "checkpoint-smoke-001", keep_latest=3)
        result = {
            "prototype": True,
            "hosted_ai_api_calls": 0,
            "experiment_id": saved["experiment_id"],
            "step": saved["step"],
            "artifact_bytes": saved["artifact_bytes"],
            "manifest_bytes": Path(saved["path"]).stat().st_size,
            "checkpoint_total_bytes": saved["checkpoint_bytes"],
            "artifact_sha256": saved["artifact_sha256"],
            "compatibility_sha256": saved["compatibility_sha256"],
            "restore_ok": payload["optimizer"]["step"] == manifest["step"] == 12,
            "retention_plan_deletes_nothing": plan["deletion_performed"] is False,
            "storage_policy_keep_latest": plan["policy_keep_latest"],
            "synthetic_payload_only": True,
        }
        RESULTS.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
        return result
    finally:
        if TEST_STORE.exists():
            for path in TEST_STORE.rglob("*"):
                try:
                    path.chmod(0o755 if path.is_dir() else 0o644)
                except OSError:
                    pass
            TEST_STORE.chmod(0o755)
            shutil.rmtree(TEST_STORE, ignore_errors=True)


if __name__ == "__main__":
    print(json.dumps(run()))

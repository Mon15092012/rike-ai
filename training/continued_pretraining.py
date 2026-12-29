"""Gated local continued-pretraining workflow; never a from-scratch trainer."""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_CONFIG = ROOT / "training" / "continued_pretraining_config.json"


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def verify_plan(config: dict, base_dir: Path, data_manifest_path: Path) -> dict:
    if config.get("training_mode") != "continued_pretraining":
        raise ValueError("training_mode must be continued_pretraining")
    if config.get("trained_from_scratch") is not False:
        raise ValueError("adapted checkpoints must explicitly say trained_from_scratch=false")
    license_path = base_dir / config["base_license_file"]
    if not license_path.is_file():
        raise FileNotFoundError("exact base license/notice file is required")
    if not config.get("base_model_id") or not config.get("base_revision"):
        raise ValueError("base model ID and immutable revision are required")
    if not config.get("base_weights_sha256"):
        raise ValueError("base weights checksum is required")
    if not data_manifest_path.is_file():
        raise FileNotFoundError("pinned training data manifest is required")
    data_manifest = json.loads(data_manifest_path.read_text(encoding="utf-8"))
    if data_manifest.get("decision") != "pipeline_ready":
        raise ValueError("data manifest is not pipeline_ready")
    if data_manifest.get("leakage", {}).get("total_leakage_events") != 0:
        raise ValueError("data manifest contains leakage events")
    if config.get("data_manifest_sha256") != sha256(data_manifest_path):
        raise ValueError("training data manifest checksum mismatch")
    tokenizer_path = Path(config["tokenizer_path"])
    if not tokenizer_path.is_absolute():
        tokenizer_path = ROOT / tokenizer_path
    if not tokenizer_path.is_file() or sha256(tokenizer_path) != config.get("tokenizer_sha256"):
        raise ValueError("tokenizer file/checksum mismatch")
    if config.get("base_license_review_status") != "approved":
        raise ValueError("exact base license review is not approved")
    if config.get("training_data_review_status") != "approved":
        raise ValueError("training data rights/privacy review is not approved")
    if config.get("resource_approval_status") != "approved":
        raise ValueError("resource plan has not been approved")
    return {
        "training_mode": "continued_pretraining",
        "trained_from_scratch": False,
        "base_model_id": config["base_model_id"],
        "base_revision": config["base_revision"],
        "base_weights_sha256": config["base_weights_sha256"],
        "base_license_sha256": sha256(license_path),
        "data_manifest_sha256": sha256(data_manifest_path),
        "tokenizer_sha256": config["tokenizer_sha256"],
        "optimizer": config["optimizer"],
        "learning_rate": config["learning_rate"],
        "max_seq_len": config["max_seq_len"],
        "approval_gates": {
            "base_license": config["base_license_review_status"],
            "training_data": config["training_data_review_status"],
            "resources": config["resource_approval_status"],
        },
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--config", type=Path, default=DEFAULT_CONFIG)
    parser.add_argument("--base-dir", type=Path, required=True)
    parser.add_argument("--data-manifest", type=Path, default=ROOT / "data" / "dataset_pipeline_manifest.json")
    parser.add_argument("--validate-only", action="store_true")
    args = parser.parse_args()
    config = json.loads(args.config.read_text(encoding="utf-8"))
    lineage = verify_plan(config, args.base_dir, args.data_manifest)
    print(json.dumps({"plan_valid": True, "lineage": lineage, "training_started": False}, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

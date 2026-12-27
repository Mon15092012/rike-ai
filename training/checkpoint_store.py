"""Immutable, checksummed local checkpoint storage with compatibility checks."""

from __future__ import annotations

import hashlib
import io
import json
import os
import re
import tempfile
from datetime import datetime, timezone
from pathlib import Path

import torch

SCHEMA_VERSION = "checkpoint-manifest-v1"
EXPERIMENT_ID_RE = re.compile(r"^[a-zA-Z0-9][a-zA-Z0-9._-]{2,79}$")
DEFAULT_KEEP_LATEST = 3


class CheckpointError(RuntimeError):
    pass


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def canonical_hash(value: dict) -> str:
    encoded = json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    return hashlib.sha256(encoded).hexdigest()


def validate_experiment_id(experiment_id: str) -> None:
    if not EXPERIMENT_ID_RE.fullmatch(experiment_id):
        raise ValueError("experiment_id must be 3-80 safe filename characters")


def _make_read_only(path: Path, is_directory: bool = False) -> None:
    # POSIX mode bits and Windows read-only attribute provide an accidental-write
    # guard. Filesystem ACLs are still required against privileged users.
    path.chmod(0o555 if is_directory else 0o444)


def save_checkpoint(
    root: Path,
    experiment_id: str,
    step: int,
    payload: dict,
    compatibility: dict,
    metrics: dict,
) -> dict:
    validate_experiment_id(experiment_id)
    if step < 0:
        raise ValueError("step must be non-negative")
    if not isinstance(payload, dict) or not isinstance(compatibility, dict) or not isinstance(metrics, dict):
        raise TypeError("payload, compatibility, and metrics must be objects")
    root = Path(root)
    root.mkdir(parents=True, exist_ok=True)
    experiment_dir = root / experiment_id
    experiment_dir.mkdir(exist_ok=True)
    if experiment_dir.is_symlink():
        raise CheckpointError("experiment directory cannot be a symlink")

    buffer = io.BytesIO()
    torch.save(payload, buffer)
    artifact_data = buffer.getvalue()
    artifact_hash = hashlib.sha256(artifact_data).hexdigest()
    stem = f"step-{step:09d}-{artifact_hash[:16]}"
    artifact_path = experiment_dir / f"{stem}.pt"
    manifest_path = experiment_dir / f"{stem}.json"
    if artifact_path.exists() or manifest_path.exists():
        raise CheckpointError(f"immutable checkpoint already exists: {stem}")
    manifest = {
            "schema_version": SCHEMA_VERSION,
            "experiment_id": experiment_id,
            "step": int(step),
            "created_at_utc": datetime.now(timezone.utc).isoformat(),
            "artifact": artifact_path.name,
            "artifact_bytes": len(artifact_data),
            "artifact_sha256": artifact_hash,
            "compatibility": compatibility,
            "compatibility_sha256": canonical_hash(compatibility),
            "metrics": metrics,
            "payload_format": "torch_state_dict_payload",
        }
    _atomic_write(artifact_path, artifact_data)
    manifest_bytes = (json.dumps(manifest, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
    _atomic_write(manifest_path, manifest_bytes)
    _make_read_only(artifact_path)
    _make_read_only(manifest_path)
    return {**manifest, "path": str(manifest_path), "checkpoint_bytes": artifact_path.stat().st_size + manifest_path.stat().st_size}


def _atomic_write(destination: Path, data: bytes) -> None:
    temporary_name = None
    try:
        with tempfile.NamedTemporaryFile(prefix=".pending-", dir=destination.parent, delete=False) as handle:
            temporary_name = handle.name
            handle.write(data)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(temporary_name, destination)
    finally:
        if temporary_name and os.path.exists(temporary_name):
            os.unlink(temporary_name)


def verify_checkpoint(manifest_path: Path, expected_compatibility: dict | None = None) -> dict:
    manifest_path = Path(manifest_path)
    if manifest_path.is_symlink() or not manifest_path.is_file():
        raise CheckpointError("checkpoint manifest is missing or unsafe")
    artifact_path = manifest_path.with_suffix(".pt")
    if artifact_path.is_symlink():
        raise CheckpointError("checkpoint files cannot be symlinks")
    try:
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise CheckpointError("checkpoint manifest is unreadable") from exc
    if manifest.get("schema_version") != SCHEMA_VERSION:
        raise CheckpointError("unsupported checkpoint manifest schema")
    if not artifact_path.is_file():
        raise CheckpointError("checkpoint artifact is missing")
    if artifact_path.stat().st_size != manifest.get("artifact_bytes"):
        raise CheckpointError("checkpoint artifact size mismatch")
    if sha256_file(artifact_path) != manifest.get("artifact_sha256"):
        raise CheckpointError("checkpoint artifact checksum mismatch")
    compatibility = manifest.get("compatibility")
    if canonical_hash(compatibility) != manifest.get("compatibility_sha256"):
        raise CheckpointError("checkpoint compatibility metadata checksum mismatch")
    if expected_compatibility is not None and canonical_hash(expected_compatibility) != manifest["compatibility_sha256"]:
        raise CheckpointError("checkpoint is incompatible with requested model/tokenizer/data")
    if manifest_path.stem != f"step-{int(manifest['step']):09d}-{manifest['artifact_sha256'][:16]}":
        raise CheckpointError("checkpoint path does not match immutable manifest identity")
    return manifest


def restore_checkpoint(manifest_path: Path, expected_compatibility: dict | None = None) -> tuple[dict, dict]:
    manifest_path = Path(manifest_path)
    manifest = verify_checkpoint(manifest_path, expected_compatibility)
    try:
        payload = torch.load(manifest_path.with_suffix(".pt"), map_location="cpu", weights_only=True)
    except Exception as exc:  # noqa: BLE001 - restore errors are reported without loading unverified bytes
        raise CheckpointError(f"checkpoint restore failed: {type(exc).__name__}") from exc
    if not isinstance(payload, dict):
        raise CheckpointError("checkpoint payload must be an object")
    return payload, manifest


def retention_plan(root: Path, experiment_id: str, keep_latest: int = DEFAULT_KEEP_LATEST) -> dict:
    validate_experiment_id(experiment_id)
    if keep_latest < 1:
        raise ValueError("keep_latest must be at least 1")
    experiment_dir = Path(root) / experiment_id
    valid = []
    invalid = []
    if experiment_dir.exists():
        for child in experiment_dir.glob("step-*.json"):
            if not child.is_file():
                continue
            try:
                manifest = verify_checkpoint(child)
                valid.append((int(manifest["step"]), child, int(manifest["artifact_bytes"] + child.stat().st_size)))
            except CheckpointError:
                invalid.append(child.name)
    valid.sort(key=lambda item: (item[0], item[1].name), reverse=True)
    retained = valid[:keep_latest]
    candidates = valid[keep_latest:]
    return {
        "experiment_id": experiment_id,
        "policy_keep_latest": keep_latest,
        "retained": [{"step": step, "path": str(path), "bytes": size} for step, path, size in retained],
        "retention_candidates": [{"step": step, "path": str(path), "bytes": size} for step, path, size in candidates],
        "invalid_checkpoint_directories": invalid,
        "bytes_retained": sum(item[2] for item in retained),
        "bytes_candidate_for_operator_review": sum(item[2] for item in candidates),
        "deletion_performed": False,
    }

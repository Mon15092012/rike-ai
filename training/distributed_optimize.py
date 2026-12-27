"""Prompt 36 distributed training and optimization bake-off.

This is a randomly initialized tiny prototype. It measures mixed precision,
gradient accumulation, checkpointing, optimizer choices, DDP, sharded
training, and failure recovery on the local machine. It is not a production
model and does not call a hosted AI API.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import os
import platform
import sys
import time
from pathlib import Path

import psutil
import torch
from torch.nn.parallel import DistributedDataParallel

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT / "training") not in sys.path:
    sys.path.insert(0, str(ROOT / "training"))

import pretrain_prototype as proto  # noqa: E402

CONFIG_PATH = ROOT / "training" / "distributed_optimize_config.json"
CKPT_DIR = ROOT / "training" / "optimize" / "checkpoints"
RESULTS = ROOT / "data" / "eval" / "distributed_training_results.json"
PACKED_TRAIN = ROOT / "data" / "packed" / "train"


def load_config(path: Path = CONFIG_PATH) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def config_sha256(path: Path = CONFIG_PATH) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def memory_snapshot() -> dict:
    info = psutil.Process().memory_info()
    return {
        "rss_bytes": int(info.rss),
        "peak_wset_bytes": int(info.peak_wset),
    }


def make_model(config: dict) -> proto.TinyDecoderLM:
    return proto.TinyDecoderLM(
        vocab_size=config["vocab_size"],
        hidden=config["hidden"],
        layers=config["layers"],
        heads=config["heads"],
        max_seq=config["max_seq"],
    )


def make_optimizer(name: str, model: torch.nn.Module, lr: float) -> torch.optim.Optimizer:
    params = [param for param in model.parameters() if param.requires_grad]
    if name == "AdamW":
        return torch.optim.AdamW(params, lr=lr)
    if name == "Adam":
        return torch.optim.Adam(params, lr=lr)
    if name == "SGD":
        return torch.optim.SGD(params, lr=lr)
    raise SystemExit(f"Unknown optimizer {name}")


def save_checkpoint(
    path: Path,
    model: torch.nn.Module,
    optimizer: torch.optim.Optimizer,
    step: int,
    config: dict,
) -> dict:
    path.parent.mkdir(parents=True, exist_ok=True)
    module = model.module if hasattr(model, "module") else model
    payload = {
        "prototype": True,
        "step": step,
        "seed": config["seed"],
        "config": config,
        "model": module.state_dict(),
        "optimizer": optimizer.state_dict(),
    }
    torch.save(payload, path)
    relative = (
        str(path.relative_to(ROOT)).replace("\\", "/")
        if path.is_relative_to(ROOT)
        else str(path).replace("\\", "/")
    )
    return {"path": relative, "bytes": path.stat().st_size, "step": step}


def load_checkpoint(
    path: Path,
    model: torch.nn.Module,
    optimizer: torch.optim.Optimizer,
) -> int:
    payload = torch.load(path, map_location="cpu", weights_only=False)
    if not payload.get("prototype"):
        raise SystemExit("Checkpoint is not labeled prototype")
    module = model.module if hasattr(model, "module") else model
    module.load_state_dict(payload["model"])
    optimizer.load_state_dict(payload["optimizer"])
    return int(payload["step"])


def skip_rows(iterator, count: int):
    for _ in range(count):
        next(iterator)
    return iterator


def train_variant(
    config: dict,
    packed_dir: Path,
    *,
    optimizer_name: str,
    accum: int,
    amp_dtype: torch.dtype | None,
    steps: int,
    start_step: int = 0,
    model: torch.nn.Module | None = None,
    optimizer: torch.optim.Optimizer | None = None,
    iterator=None,
    rank: int = 0,
    world_size: int = 1,
) -> dict:
    proto.set_seed(config["seed"] + rank)
    if model is None:
        model = make_model(config)
    if optimizer is None:
        optimizer = make_optimizer(optimizer_name, model, config["lr"])
    if iterator is None:
        iterator = proto.iter_packed_rows(packed_dir)
        if rank:
            skip_rows(iterator, rank)
    scaler = None
    if amp_dtype is torch.float16:
        scaler = torch.amp.GradScaler("cpu")
    records = []
    tokens_seen = 0
    packs_read = 0
    micro_batches = 0
    model.train()
    started = time.perf_counter()
    for step in range(start_step + 1, steps + 1):
        optimizer.zero_grad(set_to_none=True)
        step_loss = 0.0
        for micro in range(accum):
            input_ids, _row = proto.next_batch(iterator, config["max_seq"])
            if world_size > 1:
                for _ in range(world_size - 1):
                    try:
                        next(iterator)
                    except StopIteration:
                        break
            if amp_dtype is None:
                loss = proto.causal_loss(model, input_ids)
            else:
                with torch.amp.autocast("cpu", dtype=amp_dtype):
                    loss = proto.causal_loss(model, input_ids)
            if not torch.isfinite(loss):
                raise SystemExit(f"Non-finite loss at step {step} micro {micro}")
            scaled = loss / accum
            if scaler is None:
                scaled.backward()
            else:
                scaler.scale(scaled).backward()
            step_loss += float(loss.detach().item())
            tokens_seen += int(input_ids.numel())
            packs_read += 1
            micro_batches += 1
        if scaler is None:
            optimizer.step()
        else:
            scaler.step(optimizer)
            scaler.update()
        records.append(
            {
                "step": step,
                "loss": step_loss / accum,
                "tokens": tokens_seen,
            }
        )
    train_seconds = time.perf_counter() - started
    memory = memory_snapshot()
    return {
        "optimizer": optimizer_name,
        "accum": accum,
        "amp_dtype": None if amp_dtype is None else str(amp_dtype).replace("torch.", ""),
        "optimizer_steps": len(records),
        "micro_batches": micro_batches,
        "packs_read": packs_read,
        "tokens_seen": tokens_seen,
        "step_losses": records,
        "first_step_loss": records[0]["loss"] if records else None,
        "final_step_loss": records[-1]["loss"] if records else None,
        "mean_train_loss": (
            sum(item["loss"] for item in records) / len(records) if records else None
        ),
        "train_seconds": train_seconds,
        "tokens_per_second": (tokens_seen / train_seconds) if train_seconds else None,
        "finite_losses": all(math.isfinite(item["loss"]) for item in records),
        "rss_bytes": memory["rss_bytes"],
        "peak_wset_bytes": memory["peak_wset_bytes"],
        "model": model,
        "optimizer_obj": optimizer,
        "iterator": iterator,
    }


def public_variant(result: dict) -> dict:
    return {key: value for key, value in result.items() if key not in {"model", "optimizer_obj", "iterator"}}


def run_single_variants(config: dict, packed_dir: Path, ckpt_dir: Path) -> dict:
    variants = {}

    baseline = train_variant(
        config,
        packed_dir,
        optimizer_name="AdamW",
        accum=1,
        amp_dtype=None,
        steps=config["optimizer_steps"],
    )
    variants["baseline_fp32_adamw_accum1"] = public_variant(baseline)
    ckpt = save_checkpoint(
        ckpt_dir / "baseline-step-0004.pt",
        baseline["model"],
        baseline["optimizer_obj"],
        config["optimizer_steps"],
        config,
    )

    repeat = train_variant(
        config,
        packed_dir,
        optimizer_name="AdamW",
        accum=1,
        amp_dtype=None,
        steps=config["optimizer_steps"],
    )
    variants["baseline_fp32_adamw_accum1_repeat"] = public_variant(repeat)
    losses_a = [item["loss"] for item in baseline["step_losses"]]
    losses_b = [item["loss"] for item in repeat["step_losses"]]

    for name, dtype in (("amp_bf16_adamw", torch.bfloat16), ("amp_fp16_adamw", torch.float16)):
        try:
            measured = train_variant(
                config,
                packed_dir,
                optimizer_name="AdamW",
                accum=1,
                amp_dtype=dtype,
                steps=config["optimizer_steps"],
            )
            payload = public_variant(measured)
            payload["finished"] = True
            payload["error"] = None
            variants[name] = payload
        except Exception as exc:  # noqa: BLE001 - record the measured variant failure
            variants[name] = {
                "finished": False,
                "error": f"{type(exc).__name__}: {exc}",
                "amp_dtype": str(dtype).replace("torch.", ""),
            }

    accum2 = train_variant(
        config,
        packed_dir,
        optimizer_name="AdamW",
        accum=2,
        amp_dtype=None,
        steps=config["optimizer_steps"],
    )
    variants["fp32_adamw_accum2"] = public_variant(accum2)

    adam = train_variant(
        config,
        packed_dir,
        optimizer_name="Adam",
        accum=1,
        amp_dtype=None,
        steps=config["optimizer_steps"],
    )
    variants["fp32_adam"] = public_variant(adam)

    sgd = train_variant(
        config,
        packed_dir,
        optimizer_name="SGD",
        accum=1,
        amp_dtype=None,
        steps=config["optimizer_steps"],
    )
    variants["fp32_sgd"] = public_variant(sgd)

    return {
        "variants": variants,
        "checkpoint": ckpt,
        "baseline_losses_match": losses_a == losses_b,
        "baseline_losses": losses_a,
        "baseline_repeat_losses": losses_b,
    }


def _init_group(rank: int, world_size: int, config: dict) -> None:
    os.environ["MASTER_ADDR"] = config["master_addr"]
    os.environ["MASTER_PORT"] = config["master_port"]
    torch.distributed.init_process_group(
        backend=config["backend"],
        rank=rank,
        world_size=world_size,
    )


def _ddp_worker(rank: int, world_size: int, config: dict, packed_dir: str, queue) -> None:
    try:
        _init_group(rank, world_size, config)
        proto.set_seed(config["seed"] + rank)
        model = DistributedDataParallel(make_model(config))
        optimizer = make_optimizer("AdamW", model, config["lr"])
        iterator = proto.iter_packed_rows(Path(packed_dir))
        if rank:
            skip_rows(iterator, rank)
        measured = train_variant(
            config,
            Path(packed_dir),
            optimizer_name="AdamW",
            accum=1,
            amp_dtype=None,
            steps=config["optimizer_steps"],
            model=model,
            optimizer=optimizer,
            iterator=iterator,
            rank=rank,
            world_size=world_size,
        )
        payload = public_variant(measured)
        payload["ok"] = True
        payload["rank"] = rank
        queue.put(payload)
        torch.distributed.destroy_process_group()
    except Exception as exc:  # noqa: BLE001 - record the measured probe failure
        queue.put({"ok": False, "rank": rank, "error": f"{type(exc).__name__}: {exc}"})
        if torch.distributed.is_initialized():
            torch.distributed.destroy_process_group()


def _fsdp_worker(rank: int, world_size: int, config: dict, packed_dir: str, queue) -> None:
    try:
        from torch.distributed.fsdp import FullyShardedDataParallel as FSDP

        _init_group(rank, world_size, config)
        proto.set_seed(config["seed"] + rank)
        model = FSDP(make_model(config))
        optimizer = make_optimizer("AdamW", model, config["lr"])
        iterator = proto.iter_packed_rows(Path(packed_dir))
        if rank:
            skip_rows(iterator, rank)
        measured = train_variant(
            config,
            Path(packed_dir),
            optimizer_name="AdamW",
            accum=1,
            amp_dtype=None,
            steps=config["optimizer_steps"],
            model=model,
            optimizer=optimizer,
            iterator=iterator,
            rank=rank,
            world_size=world_size,
        )
        payload = public_variant(measured)
        payload["ok"] = True
        payload["rank"] = rank
        queue.put(payload)
        torch.distributed.destroy_process_group()
    except Exception as exc:  # noqa: BLE001 - record the measured probe failure
        queue.put({"ok": False, "rank": rank, "error": f"{type(exc).__name__}: {exc}"})
        if torch.distributed.is_initialized():
            torch.distributed.destroy_process_group()


def run_multiprocess(kind: str, config: dict, packed_dir: Path) -> dict:
    world_size = int(config["world_size"])
    started = time.perf_counter()
    context = torch.multiprocessing.get_context("spawn")
    queue = context.Queue()
    target = _ddp_worker if kind == "ddp" else _fsdp_worker
    workers = [
        context.Process(
            target=target,
            args=(rank, world_size, config, str(packed_dir), queue),
        )
        for rank in range(world_size)
    ]
    for worker in workers:
        worker.start()
    reports = [queue.get(timeout=180) for _ in workers]
    for worker in workers:
        worker.join(timeout=180)
    wall_seconds = time.perf_counter() - started
    finished = all(item.get("ok") for item in reports)
    return {
        "kind": kind,
        "backend": config["backend"],
        "world_size": world_size,
        "finished": finished,
        "wall_seconds": wall_seconds,
        "worker_reports": reports,
        "error": None if finished else json.dumps(reports),
        "cuda_available": bool(torch.cuda.is_available()),
        "cuda_device_count": int(torch.cuda.device_count()),
        "multi_gpu_claimed": False,
    }


def _recovery_child(config: dict, packed_dir: str, ckpt_path: str) -> None:
    proto.set_seed(config["seed"])
    model = make_model(config)
    optimizer = make_optimizer("AdamW", model, config["lr"])
    iterator = proto.iter_packed_rows(Path(packed_dir))
    train_variant(
        config,
        Path(packed_dir),
        optimizer_name="AdamW",
        accum=1,
        amp_dtype=None,
        steps=config["checkpoint_at"],
        model=model,
        optimizer=optimizer,
        iterator=iterator,
    )
    save_checkpoint(Path(ckpt_path), model, optimizer, config["checkpoint_at"], config)
    os._exit(int(config["recovery_exit_status"]))


def run_failure_recovery(config: dict, packed_dir: Path, ckpt_dir: Path) -> dict:
    ckpt_path = ckpt_dir / "recovery-step-0002.pt"
    if ckpt_path.exists():
        ckpt_path.unlink()
    context = torch.multiprocessing.get_context("spawn")
    child = context.Process(
        target=_recovery_child,
        args=(config, str(packed_dir), str(ckpt_path)),
    )
    started = time.perf_counter()
    child.start()
    child.join(timeout=180)
    child_status = child.exitcode
    if not ckpt_path.exists():
        return {
            "finished": False,
            "child_exit_status": child_status,
            "error": "recovery checkpoint missing",
            "wall_seconds": time.perf_counter() - started,
        }
    model = make_model(config)
    optimizer = make_optimizer("AdamW", model, config["lr"])
    loaded_step = load_checkpoint(ckpt_path, model, optimizer)
    iterator = proto.iter_packed_rows(packed_dir)
    skip_rows(iterator, loaded_step)
    resumed = train_variant(
        config,
        packed_dir,
        optimizer_name="AdamW",
        accum=1,
        amp_dtype=None,
        steps=config["optimizer_steps"],
        start_step=loaded_step,
        model=model,
        optimizer=optimizer,
        iterator=iterator,
    )
    final_ckpt = save_checkpoint(
        ckpt_dir / "recovery-step-0004.pt",
        model,
        optimizer,
        config["optimizer_steps"],
        config,
    )
    wall_seconds = time.perf_counter() - started
    recovered_final = resumed["step_losses"][-1]["step"] if resumed["step_losses"] else None
    return {
        "finished": True,
        "child_exit_status": child_status,
        "expected_child_exit_status": config["recovery_exit_status"],
        "checkpoint": {
            "path": str(ckpt_path.relative_to(ROOT)).replace("\\", "/"),
            "bytes": ckpt_path.stat().st_size,
            "step": loaded_step,
        },
        "resumed_from_step": loaded_step,
        "recovered_final_step": recovered_final,
        "resume_ok": (
            child_status == config["recovery_exit_status"]
            and loaded_step == config["checkpoint_at"]
            and recovered_final == config["optimizer_steps"]
        ),
        "final_checkpoint": final_ckpt,
        "resume_metrics": public_variant(resumed),
        "wall_seconds": wall_seconds,
        "error": None,
    }


def amp_dtype_probe() -> dict:
    probe = {}
    left = torch.randn(8, 8)
    right = torch.randn(8, 8)
    for name, dtype in (("bfloat16", torch.bfloat16), ("float16", torch.float16)):
        try:
            with torch.amp.autocast("cpu", dtype=dtype):
                product = left @ right
            probe[name] = {"ran": True, "matmul_dtype": str(product.dtype).replace("torch.", ""), "error": None}
        except Exception as exc:  # noqa: BLE001 - record the measured probe failure
            probe[name] = {"ran": False, "matmul_dtype": None, "error": f"{type(exc).__name__}: {exc}"}
    return probe


def run_bakeoff(packed_dir: Path, ckpt_dir: Path, results_path: Path, config_path: Path) -> dict:
    config = load_config(config_path)
    ckpt_dir.mkdir(parents=True, exist_ok=True)
    started = time.perf_counter()
    single = run_single_variants(config, packed_dir, ckpt_dir)
    ddp = run_multiprocess("ddp", config, packed_dir)
    fsdp = run_multiprocess("fsdp", config, packed_dir)
    recovery = run_failure_recovery(config, packed_dir, ckpt_dir)
    wall_seconds = time.perf_counter() - started
    result = {
        "step": 36,
        "date": "2026-12-28",
        "prototype": True,
        "production_intelligence_claimed": False,
        "inference_calls": 0,
        "hosted_ai_api_calls": 0,
        "python_version": sys.version,
        "platform": platform.platform(),
        "torch_version": torch.__version__,
        "device": "cpu",
        "cuda_available": bool(torch.cuda.is_available()),
        "cuda_device_count": int(torch.cuda.device_count()),
        "cpu_count": os.cpu_count(),
        "torch_threads": torch.get_num_threads(),
        "ram_bytes": int(psutil.virtual_memory().total),
        "config_path": "training/distributed_optimize_config.json",
        "config_sha256": config_sha256(config_path),
        "config": config,
        "parameter_count": proto.count_parameters(make_model(config)),
        "amp_dtype_probe": amp_dtype_probe(),
        "variants": single["variants"],
        "checkpoint": single["checkpoint"],
        "baseline_losses_match": single["baseline_losses_match"],
        "baseline_losses": single["baseline_losses"],
        "baseline_repeat_losses": single["baseline_repeat_losses"],
        "ddp": ddp,
        "fsdp": fsdp,
        "failure_recovery": recovery,
        "test_split_used": False,
        "multi_gpu_claimed": False,
        "wall_seconds": wall_seconds,
        "memory_end": memory_snapshot(),
    }
    results_path.parent.mkdir(parents=True, exist_ok=True)
    results_path.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return result


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser()
    parser.add_argument("--packed-train", type=Path, default=PACKED_TRAIN)
    parser.add_argument("--ckpt-dir", type=Path, default=CKPT_DIR)
    parser.add_argument("--results", type=Path, default=RESULTS)
    parser.add_argument("--config", type=Path, default=CONFIG_PATH)
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    if not proto.TOKENIZER_JSON.exists():
        raise SystemExit("Missing vendored Qwen2.5 tokenizer")
    result = run_bakeoff(args.packed_train, args.ckpt_dir, args.results, args.config)
    print("prototype=true")
    print(f"config_sha256={result['config_sha256']}")
    print(f"parameter_count={result['parameter_count']}")
    print(f"baseline_losses_match={result['baseline_losses_match']}")
    baseline = result["variants"]["baseline_fp32_adamw_accum1"]
    print(f"baseline_tokens_per_second={baseline['tokens_per_second']}")
    print(f"baseline_peak_wset_bytes={baseline['peak_wset_bytes']}")
    print(f"amp_bf16_finished={result['variants']['amp_bf16_adamw'].get('finished')}")
    print(f"amp_fp16_finished={result['variants']['amp_fp16_adamw'].get('finished')}")
    print(f"ddp_finished={result['ddp']['finished']}")
    print(f"fsdp_finished={result['fsdp']['finished']}")
    print(f"recovery_resume_ok={result['failure_recovery'].get('resume_ok')}")
    print(f"recovery_child_exit_status={result['failure_recovery'].get('child_exit_status')}")
    print(f"wall_seconds={result['wall_seconds']}")


if __name__ == "__main__":
    torch.multiprocessing.freeze_support()
    main()

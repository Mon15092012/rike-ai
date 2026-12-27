"""Preliminary supervised fine-tuning experiment for RIKE-AI.

This is a randomly initialized tiny prototype. It validates a reproducible
SFT loop, evaluation checkpoints, loss tracking, early stopping, and
regression comparison. It is not final SFT, not a production model, and
does not call a hosted AI API.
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
from torch.nn import functional as F

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT / "training") not in sys.path:
    sys.path.insert(0, str(ROOT / "training"))

import pretrain_prototype as proto  # noqa: E402

CONFIG_PATH = ROOT / "training" / "sft_preliminary_config.json"
CKPT_DIR = ROOT / "training" / "sft" / "checkpoints"
RESULTS = ROOT / "data" / "eval" / "sft_implementation_results.json"
PACKED_TRAIN = ROOT / "data" / "packed" / "train"
PACKED_VALIDATION = ROOT / "data" / "packed" / "validation"
TOKENIZER_JSON = ROOT / "training" / "tokenizer" / "vendor" / "qwen2.5" / "tokenizer.json"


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


def iter_packed_rows(packed_dir: Path):
    shards = sorted(packed_dir.glob("shard-*.jsonl"))
    if not shards:
        raise SystemExit(f"Missing packed shards in {packed_dir}")
    for shard in shards:
        with shard.open(encoding="utf-8") as handle:
            for line in handle:
                if line.strip():
                    yield json.loads(line)


def usable_batch(row: dict, max_seq: int, ignore_label: int) -> tuple[torch.Tensor, torch.Tensor] | None:
    ids = list(row["input_ids"])[:max_seq]
    labels = list(row["labels"])[:max_seq]
    if len(ids) < 2 or len(labels) != len(ids):
        return None
    if all(label == ignore_label for label in labels[1:]):
        return None
    input_ids = torch.tensor([ids], dtype=torch.long)
    label_ids = torch.tensor([labels], dtype=torch.long)
    return input_ids, label_ids


def next_sft_batch(iterator, max_seq: int, ignore_label: int) -> tuple[torch.Tensor, torch.Tensor, dict]:
    while True:
        try:
            row = next(iterator)
        except StopIteration as exc:
            raise SystemExit("Packed shards exhausted before the SFT experiment finished") from exc
        batch = usable_batch(row, max_seq, ignore_label)
        if batch is None:
            continue
        return batch[0], batch[1], row


def sft_loss(
    model: proto.TinyDecoderLM,
    input_ids: torch.Tensor,
    labels: torch.Tensor,
    ignore_label: int,
) -> tuple[torch.Tensor, int]:
    logits = model(input_ids)
    shift_logits = logits[:, :-1, :].reshape(-1, logits.size(-1))
    shift_labels = labels[:, 1:].reshape(-1)
    supervised = int((shift_labels != ignore_label).sum().item())
    if supervised == 0:
        raise SystemExit("SFT batch has no supervised target")
    loss = F.cross_entropy(shift_logits, shift_labels, ignore_index=ignore_label)
    return loss, supervised


def save_checkpoint(
    path: Path,
    model: torch.nn.Module,
    optimizer: torch.optim.Optimizer,
    step: int,
    config: dict,
) -> dict:
    path.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "prototype": True,
        "preliminary": True,
        "final_sft": False,
        "step": step,
        "seed": config["seed"],
        "config": config,
        "model": model.state_dict(),
        "optimizer": optimizer.state_dict(),
    }
    torch.save(payload, path)
    relative = (
        str(path.relative_to(ROOT)).replace("\\", "/")
        if path.is_relative_to(ROOT)
        else str(path).replace("\\", "/")
    )
    return {"path": relative, "bytes": path.stat().st_size, "step": step}


def evaluate(
    model: proto.TinyDecoderLM,
    packed_dir: Path,
    config: dict,
) -> dict:
    model.eval()
    iterator = iter_packed_rows(packed_dir)
    losses = []
    supervised_tokens = 0
    packs_read = 0
    with torch.no_grad():
        while packs_read < config["eval_packs"]:
            input_ids, labels, _row = next_sft_batch(
                iterator, config["max_seq"], config["ignore_label"]
            )
            loss, supervised = sft_loss(model, input_ids, labels, config["ignore_label"])
            if not torch.isfinite(loss):
                raise SystemExit("Non-finite validation loss")
            losses.append(float(loss.item()))
            supervised_tokens += supervised
            packs_read += 1
    model.train()
    mean_loss = sum(losses) / len(losses)
    return {
        "packs_read": packs_read,
        "supervised_tokens": supervised_tokens,
        "losses": losses,
        "mean_loss": mean_loss,
        "finite": all(math.isfinite(item) for item in losses),
    }


def run_experiment(
    packed_train: Path,
    packed_validation: Path,
    ckpt_dir: Path,
    results_path: Path,
    config_path: Path,
) -> dict:
    config = load_config(config_path)
    proto.set_seed(config["seed"])
    model = make_model(config)
    optimizer = torch.optim.AdamW(model.parameters(), lr=config["lr"])
    ckpt_dir.mkdir(parents=True, exist_ok=True)

    initial_eval = evaluate(model, packed_validation, config)
    checkpoints = [
        save_checkpoint(ckpt_dir / "eval-step-0000.pt", model, optimizer, 0, config)
    ]
    eval_history = [{"step": 0, **{k: v for k, v in initial_eval.items() if k != "losses"}, "losses": initial_eval["losses"]}]

    iterator = iter_packed_rows(packed_train)
    train_losses = []
    packs_read = 0
    supervised_tokens = 0
    best_val = initial_eval["mean_loss"]
    best_step = 0
    bad_evals = 0
    stopped_early = False
    stop_step = config["max_steps"]
    model.train()
    started = time.perf_counter()
    step = 0
    while step < config["max_steps"]:
        step += 1
        input_ids, labels, _row = next_sft_batch(
            iterator, config["max_seq"], config["ignore_label"]
        )
        optimizer.zero_grad(set_to_none=True)
        loss, supervised = sft_loss(model, input_ids, labels, config["ignore_label"])
        if not torch.isfinite(loss):
            raise SystemExit(f"Non-finite train loss at step {step}")
        loss.backward()
        optimizer.step()
        packs_read += 1
        supervised_tokens += supervised
        train_losses.append(
            {
                "step": step,
                "loss": float(loss.item()),
                "supervised_tokens": supervised,
            }
        )
        if step % config["eval_every"] == 0 or step == config["max_steps"]:
            measured = evaluate(model, packed_validation, config)
            eval_history.append(
                {
                    "step": step,
                    "packs_read": measured["packs_read"],
                    "supervised_tokens": measured["supervised_tokens"],
                    "mean_loss": measured["mean_loss"],
                    "finite": measured["finite"],
                    "losses": measured["losses"],
                }
            )
            checkpoints.append(
                save_checkpoint(
                    ckpt_dir / f"eval-step-{step:04d}.pt",
                    model,
                    optimizer,
                    step,
                    config,
                )
            )
            improved = measured["mean_loss"] < (
                best_val - config["early_stopping_min_delta"]
            )
            if improved:
                best_val = measured["mean_loss"]
                best_step = step
                bad_evals = 0
            else:
                bad_evals += 1
                if bad_evals >= config["early_stopping_patience"]:
                    stopped_early = True
                    stop_step = step
                    break
    train_seconds = time.perf_counter() - started
    final_eval = eval_history[-1]
    result = {
        "step": 40,
        "date": "2026-12-28",
        "prototype": True,
        "preliminary": True,
        "final_sft": False,
        "production_intelligence_claimed": False,
        "inference_calls": 0,
        "hosted_ai_api_calls": 0,
        "python_version": sys.version,
        "platform": platform.platform(),
        "torch_version": torch.__version__,
        "device": "cpu",
        "cuda_available": bool(torch.cuda.is_available()),
        "cpu_count": os.cpu_count(),
        "torch_threads": torch.get_num_threads(),
        "config_path": "training/sft_preliminary_config.json",
        "config_sha256": config_sha256(config_path),
        "config": config,
        "parameter_count": proto.count_parameters(model),
        "packs_read": packs_read,
        "supervised_tokens": supervised_tokens,
        "train_losses": train_losses,
        "first_train_loss": train_losses[0]["loss"],
        "final_train_loss": train_losses[-1]["loss"],
        "mean_train_loss": sum(item["loss"] for item in train_losses) / len(train_losses),
        "eval_history": eval_history,
        "initial_validation_loss": initial_eval["mean_loss"],
        "best_validation_loss": best_val,
        "best_validation_step": best_step,
        "final_validation_loss": final_eval["mean_loss"],
        "best_better_than_initial": best_val < initial_eval["mean_loss"],
        "early_stopping_patience": config["early_stopping_patience"],
        "early_stopping_min_delta": config["early_stopping_min_delta"],
        "stopped_early": stopped_early,
        "stop_step": stop_step,
        "optimizer_steps": step,
        "checkpoints": checkpoints,
        "train_seconds": train_seconds,
        "tokens_per_second": (supervised_tokens / train_seconds) if train_seconds else None,
        "finite_losses": all(math.isfinite(item["loss"]) for item in train_losses)
        and all(item["finite"] for item in eval_history),
        "test_split_used": False,
        "memory": memory_snapshot(),
    }
    results_path.parent.mkdir(parents=True, exist_ok=True)
    results_path.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return result


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser()
    parser.add_argument("--packed-train", type=Path, default=PACKED_TRAIN)
    parser.add_argument("--packed-validation", type=Path, default=PACKED_VALIDATION)
    parser.add_argument("--ckpt-dir", type=Path, default=CKPT_DIR)
    parser.add_argument("--results", type=Path, default=RESULTS)
    parser.add_argument("--config", type=Path, default=CONFIG_PATH)
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    if not TOKENIZER_JSON.exists():
        raise SystemExit("Missing vendored Qwen2.5 tokenizer")
    result = run_experiment(
        args.packed_train,
        args.packed_validation,
        args.ckpt_dir,
        args.results,
        args.config,
    )
    print("prototype=true")
    print("preliminary=true")
    print("final_sft=false")
    print(f"config_sha256={result['config_sha256']}")
    print(f"parameter_count={result['parameter_count']}")
    print(f"packs_read={result['packs_read']}")
    print(f"supervised_tokens={result['supervised_tokens']}")
    print(f"first_train_loss={result['first_train_loss']}")
    print(f"final_train_loss={result['final_train_loss']}")
    print(f"mean_train_loss={result['mean_train_loss']}")
    print(f"initial_validation_loss={result['initial_validation_loss']}")
    print(f"best_validation_loss={result['best_validation_loss']}")
    print(f"final_validation_loss={result['final_validation_loss']}")
    print(f"best_better_than_initial={result['best_better_than_initial']}")
    print(f"stopped_early={result['stopped_early']}")
    print(f"stop_step={result['stop_step']}")
    print(f"optimizer_steps={result['optimizer_steps']}")
    print(f"train_seconds={result['train_seconds']}")
    print(f"tokens_per_second={result['tokens_per_second']}")


if __name__ == "__main__":
    main()

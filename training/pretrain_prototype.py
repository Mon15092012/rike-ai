"""Prototype pretraining loop for RIKE-AI.

This is a randomly initialized tiny model. It validates the packed-data
pipeline, loss computation, checkpointing, and resumption. It is not a
production model and does not call a hosted AI API.
"""

from __future__ import annotations

import argparse
import json
import math
import os
import platform
import sys
import time
from pathlib import Path

import torch
from torch import nn
from torch.nn import functional as F

ROOT = Path(__file__).resolve().parents[1]
PACKED_TRAIN = ROOT / "data" / "packed" / "train"
TOKENIZER_JSON = ROOT / "training" / "tokenizer" / "vendor" / "qwen2.5" / "tokenizer.json"
MANIFEST = ROOT / "data" / "dataset_pipeline_manifest.json"
CKPT_DIR = ROOT / "training" / "prototype" / "checkpoints"
RESULTS = ROOT / "data" / "eval" / "pretrain_prototype_results.json"

SEED = 20261228
VOCAB_SIZE = 151665
HIDDEN = 64
LAYERS = 2
HEADS = 4
MAX_SEQ = 128
STEPS = 20
CHECKPOINT_AT = 10
BATCH = 1
LR = 0.001
IGNORE_SHORT = 2


class TinyDecoderLM(nn.Module):
    def __init__(
        self,
        vocab_size: int = VOCAB_SIZE,
        hidden: int = HIDDEN,
        layers: int = LAYERS,
        heads: int = HEADS,
        max_seq: int = MAX_SEQ,
    ) -> None:
        super().__init__()
        self.max_seq = max_seq
        self.token = nn.Embedding(vocab_size, hidden)
        self.position = nn.Embedding(max_seq, hidden)
        encoder_layer = nn.TransformerEncoderLayer(
            d_model=hidden,
            nhead=heads,
            dim_feedforward=hidden * 4,
            batch_first=True,
            dropout=0.0,
        )
        self.encoder = nn.TransformerEncoder(encoder_layer, num_layers=layers)
        self.norm = nn.LayerNorm(hidden)
        self.head = nn.Linear(hidden, vocab_size, bias=False)
        self.head.weight = self.token.weight

    def forward(self, input_ids: torch.Tensor) -> torch.Tensor:
        batch, seq = input_ids.shape
        if seq > self.max_seq:
            raise ValueError("sequence longer than prototype max_seq")
        positions = torch.arange(seq, device=input_ids.device).unsqueeze(0).expand(batch, seq)
        hidden = self.token(input_ids) + self.position(positions)
        causal = torch.triu(
            torch.ones(seq, seq, device=input_ids.device, dtype=torch.bool),
            diagonal=1,
        )
        encoded = self.encoder(hidden, mask=causal)
        return self.head(self.norm(encoded))


def set_seed(seed: int) -> None:
    torch.manual_seed(seed)


def count_parameters(model: nn.Module) -> int:
    return sum(param.numel() for param in model.parameters())


def iter_packed_rows(packed_dir: Path):
    shards = sorted(packed_dir.glob("shard-*.jsonl"))
    if not shards:
        raise SystemExit(f"Missing packed train shards in {packed_dir}")
    for shard in shards:
        with shard.open(encoding="utf-8") as handle:
            for line in handle:
                if line.strip():
                    yield json.loads(line)


def next_batch(iterator, max_seq: int) -> tuple[torch.Tensor, dict]:
    while True:
        try:
            row = next(iterator)
        except StopIteration as exc:
            raise SystemExit("Packed train shards exhausted before the prototype finished") from exc
        ids = list(row["input_ids"])[:max_seq]
        if len(ids) < IGNORE_SHORT:
            continue
        tensor = torch.tensor([ids], dtype=torch.long)
        return tensor, row


def causal_loss(model: TinyDecoderLM, input_ids: torch.Tensor) -> torch.Tensor:
    logits = model(input_ids)
    return F.cross_entropy(
        logits[:, :-1, :].reshape(-1, logits.size(-1)),
        input_ids[:, 1:].reshape(-1),
    )


def save_checkpoint(path: Path, model: nn.Module, optimizer: torch.optim.Optimizer, step: int) -> dict:
    path.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "prototype": True,
        "step": step,
        "seed": SEED,
        "config": prototype_config(),
        "model": model.state_dict(),
        "optimizer": optimizer.state_dict(),
    }
    torch.save(payload, path)
    return {
        "path": str(path.relative_to(ROOT)).replace("\\", "/")
        if path.is_relative_to(ROOT)
        else str(path).replace("\\", "/"),
        "bytes": path.stat().st_size,
        "step": step,
    }


def load_checkpoint(path: Path, model: nn.Module, optimizer: torch.optim.Optimizer) -> int:
    payload = torch.load(path, map_location="cpu", weights_only=False)
    if not payload.get("prototype"):
        raise SystemExit("Checkpoint is not labeled prototype")
    model.load_state_dict(payload["model"])
    optimizer.load_state_dict(payload["optimizer"])
    return int(payload["step"])


def prototype_config() -> dict:
    return {
        "prototype": True,
        "vocab_size": VOCAB_SIZE,
        "hidden": HIDDEN,
        "layers": LAYERS,
        "heads": HEADS,
        "max_seq": MAX_SEQ,
        "steps": STEPS,
        "checkpoint_at": CHECKPOINT_AT,
        "batch": BATCH,
        "lr": LR,
        "seed": SEED,
        "optimizer": "AdamW",
        "device": "cpu",
    }


def train_steps(
    model: TinyDecoderLM,
    optimizer: torch.optim.Optimizer,
    iterator,
    start_step: int,
    end_step: int,
) -> tuple[list[dict], int, int]:
    records = []
    tokens_seen = 0
    packs_read = 0
    model.train()
    for step in range(start_step + 1, end_step + 1):
        input_ids, _row = next_batch(iterator, model.max_seq)
        optimizer.zero_grad(set_to_none=True)
        loss = causal_loss(model, input_ids)
        if not torch.isfinite(loss):
            raise SystemExit(f"Non-finite loss at step {step}")
        loss.backward()
        optimizer.step()
        token_count = int(input_ids.numel())
        tokens_seen += token_count
        packs_read += 1
        records.append(
            {
                "step": step,
                "loss": float(loss.item()),
                "tokens": token_count,
            }
        )
    return records, packs_read, tokens_seen


def probe_distributed() -> dict:
    result = {
        "torch_distributed_available": bool(torch.distributed.is_available()),
        "cuda_available": bool(torch.cuda.is_available()),
        "cuda_device_count": int(torch.cuda.device_count()),
        "attempted_backend": "gloo",
        "attempted_world_size": 2,
        "multiprocess_ran": False,
        "world_size": 1,
        "backend": None,
        "error": None,
    }
    if not torch.distributed.is_available():
        result["error"] = "torch.distributed is not available"
        return result

    master_port = "29551"
    os.environ.setdefault("MASTER_ADDR", "127.0.0.1")
    os.environ["MASTER_PORT"] = master_port
    try:
        torch.distributed.init_process_group(
            backend="gloo",
            rank=0,
            world_size=1,
        )
        result["backend"] = "gloo"
        result["world_size"] = int(torch.distributed.get_world_size())
        tensor = torch.tensor([1.0])
        torch.distributed.all_reduce(tensor)
        result["single_process_all_reduce"] = float(tensor.item())
        torch.distributed.destroy_process_group()
    except Exception as exc:  # noqa: BLE001 - record the measured probe failure
        result["error"] = f"{type(exc).__name__}: {exc}"
        if torch.distributed.is_initialized():
            torch.distributed.destroy_process_group()
        return result

    try:
        context = torch.multiprocessing.get_context("spawn")
        queue = context.Queue()
        workers = [
            context.Process(target=_ddp_worker, args=(rank, 2, master_port, queue))
            for rank in range(2)
        ]
        for worker in workers:
            worker.start()
        reports = [queue.get(timeout=60) for _ in workers]
        for worker in workers:
            worker.join(timeout=60)
        if all(item.get("ok") for item in reports):
            result["multiprocess_ran"] = True
            result["world_size"] = 2
            result["worker_reports"] = reports
        else:
            result["error"] = json.dumps(reports)
            result["worker_reports"] = reports
    except Exception as exc:  # noqa: BLE001 - record the measured probe failure
        result["error"] = f"{type(exc).__name__}: {exc}"
    return result


def _ddp_worker(rank: int, world_size: int, master_port: str, queue) -> None:
    try:
        os.environ["MASTER_ADDR"] = "127.0.0.1"
        os.environ["MASTER_PORT"] = master_port
        torch.distributed.init_process_group(backend="gloo", rank=rank, world_size=world_size)
        tensor = torch.tensor([float(rank + 1)])
        torch.distributed.all_reduce(tensor)
        queue.put({"ok": True, "rank": rank, "all_reduce": float(tensor.item())})
        torch.distributed.destroy_process_group()
    except Exception as exc:  # noqa: BLE001 - record the measured probe failure
        queue.put({"ok": False, "rank": rank, "error": f"{type(exc).__name__}: {exc}"})


def run_prototype(packed_dir: Path, ckpt_dir: Path, results_path: Path) -> dict:
    set_seed(SEED)
    device = torch.device("cpu")
    model = TinyDecoderLM().to(device)
    optimizer = torch.optim.AdamW(model.parameters(), lr=LR)
    iterator = iter_packed_rows(packed_dir)

    started = time.perf_counter()
    first_records, first_packs, first_tokens = train_steps(
        model, optimizer, iterator, 0, CHECKPOINT_AT
    )
    ckpt10 = save_checkpoint(ckpt_dir / "step-0010.pt", model, optimizer, CHECKPOINT_AT)

    resumed = TinyDecoderLM().to(device)
    resumed_optimizer = torch.optim.AdamW(resumed.parameters(), lr=LR)
    loaded_step = load_checkpoint(ckpt_dir / "step-0010.pt", resumed, resumed_optimizer)
    second_records, second_packs, second_tokens = train_steps(
        resumed, resumed_optimizer, iterator, loaded_step, STEPS
    )
    ckpt20 = save_checkpoint(ckpt_dir / "step-0020.pt", resumed, resumed_optimizer, STEPS)
    train_seconds = time.perf_counter() - started

    distributed = probe_distributed()
    step_losses = first_records + second_records
    tokens_seen = first_tokens + second_tokens
    packs_read = first_packs + second_packs
    mean_loss = sum(item["loss"] for item in step_losses) / len(step_losses)
    result = {
        "step": 35,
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
        "config": prototype_config(),
        "parameter_count": count_parameters(model),
        "packs_read": packs_read,
        "tokens_seen": tokens_seen,
        "step_losses": step_losses,
        "first_step_loss": step_losses[0]["loss"],
        "final_step_loss": step_losses[-1]["loss"],
        "mean_train_loss": mean_loss,
        "train_seconds": train_seconds,
        "tokens_per_second": (tokens_seen / train_seconds) if train_seconds else None,
        "checkpoint_step_10": ckpt10,
        "checkpoint_step_20": ckpt20,
        "resumed_from_step": loaded_step,
        "resumed_final_step": STEPS,
        "resume_ok": loaded_step == CHECKPOINT_AT and step_losses[-1]["step"] == STEPS,
        "test_split_used": False,
        "distributed": distributed,
        "tokenizer_path": "training/tokenizer/vendor/qwen2.5/tokenizer.json",
        "packed_train_dir": "data/packed/train",
        "finite_losses": all(math.isfinite(item["loss"]) for item in step_losses),
    }
    results_path.parent.mkdir(parents=True, exist_ok=True)
    results_path.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return result


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser()
    parser.add_argument("--packed-train", type=Path, default=PACKED_TRAIN)
    parser.add_argument("--ckpt-dir", type=Path, default=CKPT_DIR)
    parser.add_argument("--results", type=Path, default=RESULTS)
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    if not TOKENIZER_JSON.exists():
        raise SystemExit("Missing vendored Qwen2.5 tokenizer")
    if MANIFEST.exists():
        manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
        if manifest.get("tokenizer", {}).get("sha256") != (
            "c0382117ea329cdf097041132f6d735924b697924d6f6fc3945713e96ce87539"
        ):
            raise SystemExit("Packed pipeline tokenizer hash does not match the live Qwen2.5 file")
    result = run_prototype(args.packed_train, args.ckpt_dir, args.results)
    print("prototype=true")
    print(f"parameter_count={result['parameter_count']}")
    print(f"packs_read={result['packs_read']}")
    print(f"tokens_seen={result['tokens_seen']}")
    print(f"first_step_loss={result['first_step_loss']}")
    print(f"final_step_loss={result['final_step_loss']}")
    print(f"mean_train_loss={result['mean_train_loss']}")
    print(f"train_seconds={result['train_seconds']}")
    print(f"tokens_per_second={result['tokens_per_second']}")
    print(f"resume_ok={result['resume_ok']}")
    print(f"distributed_multiprocess_ran={result['distributed']['multiprocess_ran']}")
    print(f"distributed_world_size={result['distributed']['world_size']}")
    if result["distributed"].get("error"):
        print(f"distributed_error={result['distributed']['error']}")


if __name__ == "__main__":
    torch.multiprocessing.freeze_support()
    main()

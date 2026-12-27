"""Small from-scratch decoder architecture smoke test (not a language model)."""

from __future__ import annotations

import argparse
import json
import math
import time
from pathlib import Path

import torch
from torch import nn
from torch.nn import functional as F

ROOT = Path(__file__).resolve().parents[1]
RESULTS = ROOT / "data" / "eval" / "architecture_prototype_results.json"

CONFIG = {
    "prototype": True,
    "synthetic_data_only": True,
    "vocab_size": 256,
    "hidden_size": 32,
    "layers": 2,
    "query_heads": 4,
    "kv_heads": 2,
    "ffn_size": 64,
    "max_context": 128,
    "norm": "pre-norm RMSNorm",
    "position": "RoPE on query and key",
    "attention": "causal grouped-query attention through PyTorch SDPA",
    "ffn": "SwiGLU",
    "embedding": "tied input/output embedding",
    "optimizer": "AdamW",
    "learning_rate": 0.001,
    "steps_per_seed": 8,
    "seeds": [17, 31, 77],
    "gradient_clip_norm": 1.0,
}


class RMSNorm(nn.Module):
    def __init__(self, size: int, eps: float = 1e-6) -> None:
        super().__init__()
        self.weight = nn.Parameter(torch.ones(size))
        self.eps = eps

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        rms = torch.rsqrt(x.float().pow(2).mean(dim=-1, keepdim=True) + self.eps).to(x.dtype)
        return x * rms * self.weight


def apply_rope(x: torch.Tensor, positions: torch.Tensor, base: float = 10000.0) -> torch.Tensor:
    """Apply RoPE to [batch, heads, sequence, even_head_dim] tensors."""
    head_dim = x.shape[-1]
    if head_dim % 2:
        raise ValueError("RoPE requires an even head dimension")
    inv_freq = 1.0 / (base ** (torch.arange(0, head_dim, 2, device=x.device, dtype=torch.float32) / head_dim))
    angles = torch.outer(positions.to(torch.float32), inv_freq).to(x.dtype)[None, None, :, :]
    even, odd = x[..., ::2], x[..., 1::2]
    rotated = torch.stack((-odd, even), dim=-1).flatten(-2)
    cos = angles.cos().repeat_interleave(2, dim=-1)
    sin = angles.sin().repeat_interleave(2, dim=-1)
    return x * cos + rotated * sin


class CausalGQAttention(nn.Module):
    def __init__(self, hidden_size: int, query_heads: int, kv_heads: int) -> None:
        super().__init__()
        if hidden_size % query_heads:
            raise ValueError("hidden_size must be divisible by query_heads")
        if query_heads % kv_heads:
            raise ValueError("query_heads must be divisible by kv_heads")
        self.hidden_size = hidden_size
        self.query_heads = query_heads
        self.kv_heads = kv_heads
        self.head_dim = hidden_size // query_heads
        if self.head_dim % 2:
            raise ValueError("head_dim must be even for RoPE")
        self.q_proj = nn.Linear(hidden_size, query_heads * self.head_dim, bias=False)
        self.k_proj = nn.Linear(hidden_size, kv_heads * self.head_dim, bias=False)
        self.v_proj = nn.Linear(hidden_size, kv_heads * self.head_dim, bias=False)
        self.out_proj = nn.Linear(hidden_size, hidden_size, bias=False)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        batch, seq, _ = x.shape
        positions = torch.arange(seq, device=x.device)
        query = self.q_proj(x).view(batch, seq, self.query_heads, self.head_dim).transpose(1, 2)
        key = self.k_proj(x).view(batch, seq, self.kv_heads, self.head_dim).transpose(1, 2)
        value = self.v_proj(x).view(batch, seq, self.kv_heads, self.head_dim).transpose(1, 2)
        query = apply_rope(query, positions)
        key = apply_rope(key, positions)
        repeats = self.query_heads // self.kv_heads
        if repeats > 1:
            key = key.repeat_interleave(repeats, dim=1)
            value = value.repeat_interleave(repeats, dim=1)
        attended = F.scaled_dot_product_attention(query, key, value, is_causal=True, dropout_p=0.0)
        attended = attended.transpose(1, 2).contiguous().view(batch, seq, self.hidden_size)
        return self.out_proj(attended)


class SwiGLU(nn.Module):
    def __init__(self, hidden_size: int, ffn_size: int) -> None:
        super().__init__()
        self.gate = nn.Linear(hidden_size, ffn_size, bias=False)
        self.up = nn.Linear(hidden_size, ffn_size, bias=False)
        self.down = nn.Linear(ffn_size, hidden_size, bias=False)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return self.down(F.silu(self.gate(x)) * self.up(x))


class DecoderBlock(nn.Module):
    def __init__(self, config: dict) -> None:
        super().__init__()
        hidden = int(config["hidden_size"])
        self.attn_norm = RMSNorm(hidden)
        self.attn = CausalGQAttention(hidden, int(config["query_heads"]), int(config["kv_heads"]))
        self.ffn_norm = RMSNorm(hidden)
        self.ffn = SwiGLU(hidden, int(config["ffn_size"]))

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        x = x + self.attn(self.attn_norm(x))
        return x + self.ffn(self.ffn_norm(x))


class SmallDecoderLM(nn.Module):
    """Inspectable reference prototype; not for deployment or quality claims."""

    def __init__(self, config: dict | None = None) -> None:
        super().__init__()
        self.config = dict(CONFIG if config is None else config)
        self.max_context = int(self.config["max_context"])
        self.token_embedding = nn.Embedding(int(self.config["vocab_size"]), int(self.config["hidden_size"]))
        self.blocks = nn.ModuleList(DecoderBlock(self.config) for _ in range(int(self.config["layers"])))
        self.final_norm = RMSNorm(int(self.config["hidden_size"]))
        self.lm_head = nn.Linear(int(self.config["hidden_size"]), int(self.config["vocab_size"]), bias=False)
        self.lm_head.weight = self.token_embedding.weight

    def forward(self, input_ids: torch.Tensor) -> torch.Tensor:
        if input_ids.ndim != 2:
            raise ValueError("input_ids must have shape [batch, sequence]")
        if input_ids.shape[1] > self.max_context:
            raise ValueError("sequence longer than prototype max_context")
        hidden = self.token_embedding(input_ids)
        for block in self.blocks:
            hidden = block(hidden)
        return self.lm_head(self.final_norm(hidden))


def count_parameters(model: nn.Module) -> int:
    return sum(parameter.numel() for parameter in model.parameters())


def next_token_loss(model: SmallDecoderLM, input_ids: torch.Tensor) -> torch.Tensor:
    logits = model(input_ids)
    return F.cross_entropy(logits[:, :-1].reshape(-1, logits.shape[-1]), input_ids[:, 1:].reshape(-1))


def stability_probe(config: dict = CONFIG) -> dict:
    records = []
    for seed in config["seeds"]:
        torch.manual_seed(int(seed))
        model = SmallDecoderLM(config)
        optimizer = torch.optim.AdamW(model.parameters(), lr=float(config["learning_rate"]))
        batch = torch.randint(0, int(config["vocab_size"]), (2, 32))
        losses, norms, clipped_steps = [], [], 0
        for _ in range(int(config["steps_per_seed"])):
            optimizer.zero_grad(set_to_none=True)
            loss = next_token_loss(model, batch)
            if not torch.isfinite(loss):
                raise RuntimeError(f"non-finite loss for seed {seed}")
            loss.backward()
            norm = torch.nn.utils.clip_grad_norm_(model.parameters(), float(config["gradient_clip_norm"]))
            if not torch.isfinite(norm):
                raise RuntimeError(f"non-finite gradient norm for seed {seed}")
            norms.append(float(norm.item()))
            clipped_steps += int(float(norm.item()) > float(config["gradient_clip_norm"]))
            optimizer.step()
            losses.append(float(loss.detach().item()))
        records.append({
            "seed": int(seed),
            "steps": len(losses),
            "finite_losses": all(math.isfinite(value) for value in losses),
            "finite_gradient_norms": all(math.isfinite(value) for value in norms),
            "initial_loss": losses[0],
            "final_loss": losses[-1],
            "maximum_preclip_gradient_norm": max(norms),
            "clipped_step_count": clipped_steps,
        })
    return {"seeds": records, "all_runs_finite": all(item["finite_losses"] and item["finite_gradient_norms"] for item in records)}


def run_probe(results_path: Path = RESULTS) -> dict:
    started = time.perf_counter()
    torch.manual_seed(int(CONFIG["seeds"][0]))
    model = SmallDecoderLM()
    sample = torch.randint(0, int(CONFIG["vocab_size"]), (2, 32))
    logits = model(sample)
    loss = next_token_loss(model, sample)
    stability = stability_probe()
    result = {
        "prototype": True,
        "production_intelligence_claimed": False,
        "synthetic_data_only": True,
        "hosted_ai_api_calls": 0,
        "torch_version": torch.__version__,
        "device": "cpu",
        "cuda_available": bool(torch.cuda.is_available()),
        "config": CONFIG,
        "parameter_count": count_parameters(model),
        "output_shape": list(logits.shape),
        "finite_initial_loss": bool(torch.isfinite(loss)),
        "initial_loss": float(loss.detach().item()),
        "stability_probe": stability,
        "causal_future_token_invariance": None,
        "context_overflow_rejected": False,
        "context_length_probe": int(CONFIG["max_context"]),
    }
    model.eval()
    with torch.no_grad():
        original = torch.randint(0, int(CONFIG["vocab_size"]), (1, 12))
        changed = original.clone()
        changed[:, 8:] = (changed[:, 8:] + 1) % int(CONFIG["vocab_size"])
        result["causal_future_token_invariance"] = bool(torch.allclose(model(original)[:, :8], model(changed)[:, :8], atol=1e-6, rtol=0.0))
        try:
            model(torch.zeros((1, int(CONFIG["max_context"]) + 1), dtype=torch.long))
        except ValueError:
            result["context_overflow_rejected"] = True
    result["elapsed_seconds"] = round(time.perf_counter() - started, 6)
    result["accepted"] = bool(
        result["finite_initial_loss"]
        and stability["all_runs_finite"]
        and result["causal_future_token_invariance"]
        and result["context_overflow_rejected"]
    )
    results_path.parent.mkdir(parents=True, exist_ok=True)
    results_path.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    return result


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--results", type=Path, default=RESULTS)
    args = parser.parse_args()
    result = run_probe(args.results)
    print(json.dumps({
        "accepted": result["accepted"],
        "parameter_count": result["parameter_count"],
        "output_shape": result["output_shape"],
        "stability_runs": result["stability_probe"]["seeds"],
        "causal_future_token_invariance": result["causal_future_token_invariance"],
        "context_overflow_rejected": result["context_overflow_rejected"],
        "elapsed_seconds": result["elapsed_seconds"],
    }))
    return 0 if result["accepted"] else 1


if __name__ == "__main__":
    raise SystemExit(main())

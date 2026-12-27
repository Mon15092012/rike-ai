# Model architecture research and prototype

This report compares design choices for a possible randomly initialized RIKE-AI
decoder and records a tiny validated implementation. It does not commit the
project to foundation-model scale. The current live Qwen model and the
separately planned 7B open-weight adaptation remain separate decisions.

## P33 pre-stated criteria

| ID | Criterion | Pass evidence |
| --- | --- | --- |
| P33-01 | Compare decoder-only design and alternatives for positional encoding, normalization, attention, context, scale, and stability. | This decision report |
| P33-02 | Keep measured prototype facts separate from research and future scale scenarios. | Report plus result JSON |
| P33-03 | A tiny local decoder emits correctly shaped next-token logits. | Unit test and recorded result |
| P33-04 | Causal masking prevents future-token changes from affecting earlier logits. | Unit test and recorded invariance probe |
| P33-05 | RoPE, GQA head shapes, tied weights, and the context limit are validated. | Unit tests |
| P33-06 | Three fixed-seed synthetic training probes produce finite loss and gradient norms. | Result JSON and tests |
| P33-07 | Prototype is clearly labeled and calls no hosted inference API. | Report and test |
| P33-08 | Existing architecture/pretraining and pipeline checks are run and outcomes recorded. | Verification record |

## Design comparison

### Decoder layout

| Choice | Strengths | Costs and risks | Decision for RIKE-AI |
| --- | --- | --- | --- |
| Decoder-only causal Transformer | Direct next-token objective; parallel training over positions; fits chat generation and the existing packed causal objective. | Dense attention cost grows with sequence length; autoregressive generation is sequential. | Use as the research baseline. The original Transformer paper established attention-based sequence models; decoder causal masking is tested locally. |
| Encoder-decoder | Natural separation between source and generated target; can be a good translation or conditional-generation fit. | More moving parts and cross-attention; not aligned with the current single-stream packed training setup. | Do not start here. Revisit only if translation/document-to-answer evaluation justifies it. |
| Encoder-only | Bidirectional context is useful for classification and retrieval representations. | Not a direct autoregressive chat generator. | Not selected for the foundation-model path. |

### Position encoding

| Choice | Trade-off | Decision |
| --- | --- | --- |
| Learned absolute embeddings | Simple and direct; position table bounds learned positions to its trained length. | Poor fit for length extension without special handling. Keep only as the old prototype comparison. |
| Sinusoidal absolute embeddings | Adds no learned position table. | Longer-length generalization is not guaranteed. |
| RoPE | Rotates query/key features by position and expresses relative-position structure in attention; used by the small prototype. | Extrapolation beyond trained lengths still needs evaluation. Candidate for the first serious run. |
| ALiBi | Adds distance-dependent linear attention-score biases; one published study demonstrated a train-short/test-long setup. | Different inductive bias and attention-bias implementation; do not infer that longer context works for this corpus without tests. Keep as a comparison candidate. |

### Normalization and stability

| Choice | Trade-off | Decision |
| --- | --- | --- |
| Post-LayerNorm | Familiar baseline used by the existing Prompt 35 prototype. | Research found early gradients can be large and warmup is important for the studied Post-LN setup. |
| Pre-LayerNorm | Keeps a direct residual path and has research evidence of easier early optimization in studied settings. | Still requires learning-rate and depth validation. Candidate default. |
| RMSNorm | Removes mean-centering while preserving RMS scaling; prior experiments report comparable results with lower normalization cost on their tasks. | Use in the tiny architecture probe; measure on RIKE-AI data before freezing. |

Stability policy for larger experiments: start from a conservative learning
rate, use a warmup schedule, measure loss and gradient norms at every step,
clip only with a recorded threshold, and stop on non-finite loss/gradients.
Compare more than one seed and evaluate held-out loss. This prototype uses
AdamW and norm clipping only to validate code paths; it does not tune a
production schedule. Its gradient norm exceeded the clipping threshold on all
8 steps for each seed, so clipping is active throughout this smoke run.

### Attention and feed-forward choices

| Choice | KV heads | Trade-off | Recommendation |
| --- | --- | --- | --- |
| MHA | One K/V head per query head | Strong reference and straightforward implementation; larger KV cache. | Keep as the quality/reference ablation. |
| MQA | One shared K/V head | Smallest KV cache; published GQA work notes quality and training-stability concerns can arise. | Do not choose as the first from-scratch default. |
| GQA | A smaller group of K/V heads shared by query heads | Intermediate cache size and model structure; exact quality/runtime depend on model and hardware. | The prototype validates two KV heads for four query heads, but it does not measure cache or throughput gains. Benchmark against MHA before choosing. |

Use PyTorch scaled dot-product attention with an explicit causal flag as the
initial implementation. PyTorch may dispatch to an optimized backend when
device, dtype, and shape permit; this CPU run does not claim that a Flash
Attention GPU kernel ran. SwiGLU is the small prototype feed-forward choice;
GELU remains a simple baseline for later ablation. Tied token/output weights
reduce duplicate embedding parameters but should be compared against untied
weights if training loss or output quality suggests a problem.

### Context and parameter scale

| Evidence or scenario | Status | Use |
| --- | --- | --- |
| Prototype max context: 128 | Measured in this test | Code and causal-mask smoke test only. |
| Packed training sequence: 1,024 | Existing project pipeline setting | A sensible first research context because it matches current packed data; it is not an evaluated long-context capability. |
| Live Ollama loaded context: 4,096 | Existing local measurement in `docs/CONTEXT_ASSEMBLY.md` | Serving fact for the current model only, not a from-scratch target. |
| 9,814,848 parameters | Existing Prompt 35 tiny random-init model with the production tokenizer vocabulary | Pipeline/checkpoint prototype, not a usable model. |
| 26,784 parameters | This architecture probe, vocabulary 256, hidden 32, two layers | A synthetic unit-scale architecture validation, not comparable in capacity to the production-vocabulary prototype. |
| 100M–1B from-scratch pilot | Future scenario, unmeasured | Requires a reviewed corpus, compute budget, multi-seed quality results, and serving plan before selection. |
| 7B open-weight adaptation | Separate project strategy in `docs/MODEL.md` | Do not call this a from-scratch scale result. |

Longer dense-attention sequences increase training work and activation
pressure. Do not set context from a model-card maximum alone. Start any real
from-scratch comparison at the existing 1,024-token pack length, then evaluate
longer inputs with task-based tests such as retrieval and multi-span reasoning
before raising it. RULER reports that nominal long context and useful context
can differ. No GPU memory or speed measurement for 1,024/4,096 was produced in
this CPU prototype.

Scale remains open. The project has roughly 30.8M packed train tokens in the
recorded SFT pipeline, and those rows are not a clean, large foundation
pretraining corpus. Compute-optimal research finds model size and training
tokens should be considered together; it does not justify selecting a large
model from parameter count alone. A 100M–1B random-init run is a future
scenario, not an approved or measured capability. The 7B adaptation path is a
different ownership, license, and compute plan.

## Prototype implementation and measured result

`training/architecture_prototype.py` implements a 26,784-parameter decoder
with 256 synthetic token IDs, hidden size 32, two pre-norm RMSNorm blocks,
RoPE, four query heads/two K/V heads, SwiGLU, tied embeddings, and PyTorch
causal SDPA. It trained the same small generated batch for 8 steps under each
of seeds 17, 31, and 77. It did not read the corpus or test split.

| Measurement | Result |
| --- | ---: |
| Output shape | `[2, 32, 256]` |
| Parameters | 26,784 |
| Finite loss and gradient norms | 3/3 seeds |
| Final loss by seed | 28.3216495513916; 27.71651268005371; 27.2855339050293 |
| Maximum pre-clip gradient norm by seed | 7.162874221801758; 7.104621410369873; 6.825313568115234 |
| Causal future-token invariance | Pass |
| Context overflow rejected | Pass |
| Measured local elapsed time | 2.009327 seconds |

These results validate shapes, causal behavior, finite arithmetic, and the
small optimizer path only. Repeated-batch loss movement is not a benchmark or
evidence of language ability. The architecture vocabulary of 256 is synthetic
and differs from the production Qwen tokenizer vocabulary.

## Research references

- [Attention Is All You Need](https://papers.neurips.cc/paper/7181-attention-is-all-you-need) — Transformer foundations.
- [On Layer Normalization in the Transformer Architecture](https://proceedings.mlr.press/v119/xiong20b.html) — Pre-LN/Post-LN optimization analysis.
- [Root Mean Square Layer Normalization](https://arxiv.org/abs/1910.07467) — RMSNorm.
- [RoFormer: Rotary Position Embedding](https://arxiv.org/abs/2104.09864) — RoPE.
- [Train Short, Test Long: ALiBi](https://arxiv.org/abs/2108.12409) — linear attention biases and length extrapolation experiment.
- [GQA: Training Generalized Multi-Query Transformer Models](https://arxiv.org/abs/2305.13245) — MHA/MQA/GQA trade-offs and uptraining.
- [FlashAttention-2](https://arxiv.org/abs/2307.08691) and [PyTorch SDPA documentation](https://docs.pytorch.org/docs/stable/generated/torch.nn.functional.scaled_dot_product_attention) — exact attention implementation and backend constraints.
- [RULER](https://arxiv.org/abs/2404.06654) — task-based long-context evaluation.
- [Training Compute-Optimal Large Language Models](https://arxiv.org/abs/2203.15556) — joint model/data scaling analysis.

## Security, privacy, and limits

The probe uses generated integer tokens only and writes an aggregate result
JSON. It makes zero hosted inference calls and does not access user or
licensed text. The architecture module adds no project dependency. It does not
implement KV caching, checkpointing, distributed training, mixed precision,
FlashAttention kernel selection, or a tokenizer. It has no quality benchmark,
large-context test, or scale feasibility measurement. Those checks are
required before any model architecture or size is frozen.

## Reproduction and verification

```powershell
npm run prototype:architecture
npm run check:architecture-prototype
npm run test:architecture-prototype
```

See the end-of-prompt report for exact commands and outcomes.

### Recorded verification

| Command | Outcome |
| --- | --- |
| `npm.cmd run prototype:architecture` | Pass. 26,784 parameters; 3/3 finite 8-step seeds; causal invariance and context rejection pass; measured elapsed 2.009327 seconds. |
| `npm.cmd run check:architecture-prototype` | Pass. |
| `npm.cmd run test:architecture-prototype` | Pass: 5 tests. |
| `npx.cmd prettier --check package.json scripts/check-architecture-prototype.mjs docs/MODEL_ARCHITECTURE_RESEARCH.md data/eval/architecture_prototype_results.json` | Pass. |
| `npm.cmd run lint` | Pass. |
| `npm.cmd run check:pretrain-prototype` | Pass. |
| `npm.cmd run test:pretrain-prototype` | 3/4 pass; checkpoint fixture fails because Windows cannot access the Python temporary directory. |
| `npm.cmd run check:training-pipeline` | Pass. |
| `npm.cmd run test:training-pipeline` | 7/8 pass; one fixture fails on Windows temporary `packed/filtered` directory permissions. |

The repository-wide `npm.cmd run format:check` is blocked by an existing
inaccessible `.tmp` subdirectory. The targeted Prettier command above checks
the changed JSON, JavaScript, Markdown, and result files successfully.

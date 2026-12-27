# RIKE-AI base model

RIKE-AI did not train a model from scratch.

## Borrowed weights

All weights used or planned here are **borrowed upstream open-weight models**.
They are not original RIKE-AI weights. The live model `qwen2.5:1.5b` is
borrowed `Qwen2.5-1.5B-Instruct` weights. The planned fine-tune base
`Qwen2.5-7B-Instruct` is also borrowed. A future adapter would be a derivative
of a borrowed base, not an original RIKE-AI base model. See
[Model feasibility](MODEL_FEASIBILITY.md) for the license, provenance,
hardware, context, and Bengali evidence review (2026-12-28) and the
recommendation to keep `qwen2.5:1.5b` live while trialing `Qwen3.5-2B`.

The separate ownership and strategy decision compares random-init foundation
training with legal open-weight adaptation. See [Model strategy and ownership
decision](MODEL_STRATEGY.md); the two paths are not conflated.

## Fine-tune base

- Name: **Qwen2.5-7B-Instruct**
- Publisher: Alibaba Cloud / Qwen
- License: **Apache License 2.0**
- Why this size: free Google Colab often gives a T4 GPU with about 16 GB memory. QLoRA on a 7B instruct model fits that GPU.
- Money: do not buy Colab Pro or a paid GPU unless you ask first and approve the cost.

## Not used as the product base

- **Qwen2.5-3B-Instruct** uses the Qwen Research License. That license is non-commercial, so it is not used for this product.
- **Llama 3.1 8B** uses the Llama 3.1 Community License. Bengali is not an officially supported Llama 3.1 language.

## What the live app uses today

This PC has no NVIDIA GPU. Local serving currently uses Ollama **`qwen2.5:1.5b`**, which is also Apache-2.0.
That 1.5B model is a temporary live backend. It is not the planned fine-tune base.
Live token counts use `training/tokenizer/vendor/qwen2.5/tokenizer.json`. Prompt 32
kept that tokenizer. See `docs/TOKENIZER_RESEARCH.md` and `docs/adr/ADR-008-tokenizer.md`.

## Serving rule

Chat replies must come from a self-hosted open-weight model.
Third-party AI APIs are not used to serve RIKE-AI or to write training answers.

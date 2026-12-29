# ADR-010 — Phase 6 shared tokenizer and chat data contract

Status: Accepted for Phase 6 preparation; final training remains gated  
Date: 2026-12-28

## Decision

For the new model initialized from random weights, use one 16,000-entry
balanced Bengali/English byte-level BPE vocabulary across Bengali, English,
Banglish, and mixed text. Pin the current measured artifact by SHA-256 in
`training/phase6_training_plan.json`. Do not use this vocabulary with the
existing Qwen model or alter the live tokenizer.

Both pretraining and conversation SFT use the existing JSONL chat-example
contract: `id`, `source`, `lang`, and ordered `messages`. Source/license and
consent metadata stay in the dataset inventory keyed by `source`. Store text
as provided; NFC is applied by the tokenizer during encoding.

The training order is random initialization, multilingual pretraining, then
conversation SFT from that checkpoint. One model and one tokenizer serve all
three language modes. Evaluation prompts live in a separate eval-only file
with no target answers and never enter a training split.

## Evidence and limits

The selected candidate is the one shared byte-BPE result measured in
`data/eval/tokenizer_tk11_18_results.json`: 130/130 fixtures and 6,454/6,454
held-out rows passed NFC round-trip, with zero unknown tokens. Existing
measurements have limited Banglish/mixed-language representation. A tokenizer
round-trip does not prove language quality.

This is a new-model compatibility decision only. Existing training sources
still require legal and PII approval. The Phase 6 plan prepares a future
one-time training sequence but does not load weights, start training, or
authorize paid resources. Final training remains subject to the repository
master plan's requirement that Gates 1–3 pass first. Revisit the vocabulary
if a broader lawful corpus or a quality evaluation contradicts the current
measurements.

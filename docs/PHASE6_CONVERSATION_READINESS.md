# Phase 6 — Bengali, English, and mixed-language conversation preparation

Status: Preparation artifacts and deterministic checks are in place. Model
training has not started. This is a preparation gate, not a fine-tune result.

## Shared tokenizer and data contract

The Phase 6 random-init model uses one shared 16,000-entry byte-level BPE
candidate for Bengali, English, Banglish, and code-switched text:

- Artifact: `training/tokenizer/experimental/v0.3.0/byte_bpe_balanced_bn_en_16000.json`
- SHA-256: `4b191da063d8cddbce10e8810a8163858bebe4e1f33a3bc8f4162a323645751a`
- Vocabulary: 16,000 entries
- Research evidence: 130/130 tokenizer fixtures and 6,454/6,454 held-out
  validation rows passed NFC round-trip; the measured candidate reported zero
  unknown tokens. These are tokenizer integrity results, not model quality.
- This vocabulary is incompatible with Qwen IDs and is only for a new model
  initialized from random weights. The live Ollama chat tokenizer is unchanged.

The tokenizer was trained on a balanced Bengali/English version of the
existing source corpus. That corpus has sparse Banglish and mixed-language
coverage, so the tokenizer is a measured starting point; future tokenizer
changes require broader lawful data and a rerun of the same integrity checks.

Both training stages use the existing `data/schemas/chat_example.schema.json`
and JSONL row shape:

```json
{"id":"example-id","source":"inventory-source-id","lang":"bn","messages":[{"role":"user","content":"প্রশ্ন"},{"role":"assistant","content":"মানব-লিখিত উত্তর"}]}
```

`source` joins to `data/dataset_inventory.json` for rights and provenance.
Roles are `system`, `user`, and `assistant`; languages are `bn`, `en`, `mixed`,
and `und`. Preserve stored Unicode text. The tokenizer applies NFC internally
when encoding; the application/data builder must not silently rewrite input.

The 210 cases in `data/eval/phase6_conversation_prompts.json` contain prompts,
behavior labels, and short authored dialogue context for follow-up cases. They
are evaluation-only and must never be merged into pretraining or conversation
SFT. They cover Bengali, English, and mixed text, including multi-turn
follow-up probes, uncertainty, clarification, and harmful requests. The
suite is a fixture-coverage check; it does not claim the model passed those
behaviors. Context replies exist only to make follow-up evaluation meaningful;
they are not training examples.

## One eventual training run

The planned order is:

1. Initialize one decoder model with random weights and the shared tokenizer.
2. Pretrain on the approved training split using the prepared Bengali,
   English, and mixed-language corpus. Do not use validation or test text for
   optimization.
3. Continue from that checkpoint with conversation SFT on the same model and
   tokenizer. The existing message schema keeps full conversation order;
   assistant messages are the supervised targets.
4. Evaluate the resulting checkpoint on the held-out prompt suite and the
   existing validation/test splits. Record language and behavior slices,
   unknown/clarification/refusal outcomes, loss, checkpoint lineage, and
   tokenizer/data hashes. Do not use evaluation prompts for training.

This plan is not a trainer and no model weights, data, or paid compute were
downloaded or run. The local Phase 6 readiness command checks preparation
contracts only.

## Gates still open

The current dataset inventory records `legal_review: not_done`; sources also
have unresolved PII review. Therefore the data is not approved for the final
training run yet. The corpus assessment records only 40 owner-provided CSV
rows and sparse Banglish/mixed coverage; more owner-written examples may be
added if the owner chooses. The prompt fixtures are not substitutes for
training answers and will not be used to fill that gap.

Before the future one-time run, the owner must have an approved source/PII
review, an updated leakage-free train/validation/test manifest, enough lawful
conversation data for each target language, a measured compute/resource plan,
and a fully specified random-init model size/configuration that fits that
approved resource. The repository master plan also puts final training after
Phases 1, 2, and 3 pass Gates 1–3; this preparation does not waive those gates.
No paid service or compute should be selected without approval. Until then,
the readiness report must remain blocked.

## Checks

```powershell
python training/phase6_readiness.py
python -m unittest tests.test_phase6_readiness
```

The readiness command may exit successfully while reporting `prepared_with_gates_open`;
that means the contracts are valid and blockers are truthfully recorded, not
that training is authorized or ready to run.

## Limits

- No base model or pretrained weights are used by the Phase 6 plan.
- No pretraining or SFT run was performed.
- No model response quality, safety, or language proficiency is claimed.
- Prompt fixtures have no answer key, so they do not automatically grade
  generated responses. Model evaluation needs a separately reviewed rubric or
  owner-approved human ratings before the one-time training run.
- Dataset legal and PII review remain blockers.
- The exact model architecture, parameter count, compute requirement, and
  training duration are not measured or asserted.

# ADR-008 — Tokenizer for Qwen adaptation and experimental research

Status: Accepted
Date: 2026-12-28
Scope: Live serving tokenizer, Qwen2.5 open-weight adaptation, and experimental
tokenizer research artifacts

## Context

RIKE-AI serves chat through local Ollama `qwen2.5:1.5b`. The planned fine-tune
base is `Qwen2.5-7B-Instruct`. Both use the same Qwen2.5 byte-level BPE
tokenizer. Prompt 15 measured that tokenizer on 48 fixtures and left the freeze
to TK-01–TK-18.

Prompt 32 trained unified experimental tokenizers on local `data/train.jsonl`
text and measured fertility, coverage, round-trip, and throughput against the
vendored Qwen2.5 tokenizer. Separate Bengali and English tokenizers were not
created.

Measured facts used by this decision:

- Qwen2.5 fixture NFC round-trip: 48/48. Held-out NFC round-trip: 6454/6454.
- Qwen2.5 has no unk token. Unseen Unicode probes round-tripped 5/5.
- Experimental Hugging Face whitespace BPE and Unigram failed held-out NFC
  round-trip 0/6454.
- Experimental SentencePiece Unigram failed held-out NFC round-trip 0/6454 and
  produced unk tokens on every held-out text.
- Experimental byte-level BPE passed fixture NFC 48/48 and held-out NFC
  6454/6454. It improved Bengali fixture fertility versus Qwen2.5, and it
  worsened English held-out fertility versus Qwen2.5.
- Live chat loads `training/tokenizer/vendor/qwen2.5/tokenizer.json`.
- Hidden size is not present in local model config files, so embedding
  parameter count was not computed.

## Options

| Option | Pros | Cons |
| --- | --- | --- |
| A. Keep the Qwen2.5 tokenizer for live serving and adaptation (chosen) | Matches the current model vocab and chat special tokens. NFC round-trip passed. No embedding resize. | Bengali fertility stays worse than the measured experimental candidates. |
| B. Swap live serving to an experimental tokenizer now | Some candidates use fewer Bengali tokens per word. | Vocab and merges differ. Chat special tokens differ. Embedding resize and retraining would be required. Whitespace and SentencePiece candidates failed held-out round-trip. |
| C. Separate Bengali and English tokenizers | Could specialize each language. | Not required by the measurements. Adds routing and compatibility cost. Forbidden as an automatic choice. |

## Decision

Use option A.

- Label: `retain_qwen_tokenizer_for_adaptation`.
- Keep the vendored Qwen2.5 tokenizer on the live chat path.
- Keep experimental tokenizers as research artifacts under
  `training/tokenizer/experimental/v0.1.0/`, `v0.2.0/`, and `v0.3.0/`.
- Do not load experimental tokenizers in chat.
- Do not create separate Bengali and English tokenizers.
- If a later from-scratch path is approved, `hf_byte_bpe_16000` is the
  measured experimental candidate that kept NFC round-trip and unseen-Unicode
  coverage. Fertility alone is not a reason to swap the live tokenizer.
- Never replace a tokenizer after training without embedding, compatibility,
  and retraining analysis.

## Consequences

- Live token counts stay compatible with the current Qwen2.5 runtime.
- Bengali sequences remain longer than English sequences on the live
  tokenizer. Context assembly must keep using tokenizer counts, not character
  length.
- Experimental artifacts need checksums and a version manifest. They are not
  a serving dependency.
- A future tokenizer swap is a model migration, not a config flag.

## Failure domain

- Live tokenizer file missing or hash-changed: token counts and context
  assembly fail or drift. Keep the vendored file and checksum.
- Experimental tokenizer loaded by chat: token IDs would not match the served
  model. Tests and the research check reject that path.
- Tokenizer swap without retraining: the model reads the wrong pieces. Do not
  deploy.

## Migration path

1. Keep the Qwen2.5 tokenizer through open-weight adaptation.
2. Re-verify this decision at Prompt 90.
3. If from-scratch training is later approved, start from the versioned
   experimental byte-level BPE candidate and remeasure before any freeze.
4. Any vocab change requires a new model artifact, embedding analysis, and a
   new ADR.

## Related requirements

`FR-01`, `NFR-15`. Prompt 15, Prompt 16, Prompt 32, TK-01–TK-18, Prompt 90.
The later TK-11–TK-18 evidence and scoped compatibility addendum are in
`docs/adr/ADR-009-tokenizer-architecture.md`. Prompt 90 re-verification is
still pending.

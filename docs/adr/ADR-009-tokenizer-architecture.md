# ADR-009 — Tokenizer architecture under measured multilingual evidence

Status: Accepted for the current Qwen runtime; no greenfield tokenizer frozen  
Date: 2026-12-28  
Scope: TK-11–TK-18 tokenizer evidence and compatibility decision

## Context and measured evidence

TK-11–TK-18 evaluated the live Qwen2.5 tokenizer, SentencePiece Unigram at
8k/16k, and six byte-BPE candidates from three corpus-share conditions. The
shared evaluation used 130 fixtures, 6,454 held-out rows, and six unseen
Unicode probes. Full metrics are in
`data/eval/tokenizer_tk11_18_results.json`.

| Candidate | Bengali fixture tokens/word | English | Technical English | Fixture NFC | Held-out NFC | Held-out unknowns | Unseen NFC |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Live Qwen2.5 | 6.188 | 1.168 | 1.309 | 130/130 | 6454/6454 | 0 | 6/6 |
| SentencePiece Unigram 8k | 1.938 | 1.644 | 3.109 | 107/130 | 0/6454 | 28,346 | 2/6 |
| SentencePiece Unigram 16k | 1.750 | 1.327 | 2.382 | 107/130 | 0/6454 | 28,346 | 2/6 |
| Byte-BPE observed shares 8k | 4.438 | 1.406 | 2.582 | 130/130 | 6454/6454 | 0 | 6/6 |
| Byte-BPE observed shares 16k | 4.438 | 1.238 | 2.073 | 130/130 | 6454/6454 | 0 | 6/6 |

The other four byte-BPE share candidates have equivalent integrity counts;
their detailed fertility and code/English/Bengali differences are recorded in
the result artifact. The fixture set is synthetic and does not predict
production language proportions.

The vendored Qwen tokenizer has 151,665 entries and all 14 Qwen special tokens
as dedicated IDs. The current chat renderer uses Qwen prompt markers. The
experimental tokenizers expose 0/14 of those strings as dedicated tokens.
The app context budget is 4,096 tokens; local Ollama's configured context is
32,768. A lower token count per fixture does not make candidate IDs compatible
with Qwen model weights.

## Options

| Option | Evidence and trade-offs | Migration cost |
| --- | --- | --- |
| A. Retain Qwen2.5 tokenizer for current Qwen model | Existing runtime compatibility; all measured fixture/held-out NFC gates and unseen probes pass. Bengali fixture fertility is higher than byte BPE; English and technical English are lower. | No tokenizer migration. Keep current embedding/output-head rows, chat IDs, and context accounting. |
| B. Replace tokenizer with unified byte-BPE | 130/130 fixture NFC, 6454/6454 held-out NFC, 6/6 unseen probes, zero unknowns; Bengali fixture fertility improves versus Qwen, English/technical English fertility increases. | Requires new/adapted checkpoint and new embedding/output-head mapping or retraining; special IDs and tokenizer hashes change; revalidate prompt template and context budgets. |
| C. Replace tokenizer with SentencePiece Unigram | Lower tokens/word on these fixtures. | Measured unknown and round-trip failures; also requires model/tokenizer adaptation. Not acceptable for this input path without fixing and remeasuring failures. |
| D. Use separate Bengali and English tokenizers | No tested routing experiment demonstrates a gain. | Adds language routing and distinct ID/embedding compatibility paths; not supported by current evidence. |

## Decision

Choose A for the current Qwen runtime. Do not freeze a general-purpose or
greenfield tokenizer architecture from these finite fixtures. Keep all
experimental models in research storage. A future from-scratch model can
evaluate byte-BPE again with representative lawful data, but must pass its own
coverage, Unicode, code, and model-quality gates.

## Migration cost and unknowns

For vocabulary size `V` and hidden size `H`, input embedding parameters are
`V * H`; candidate delta from Qwen is `(V - 151665) * H`. fp16/bf16 storage is
`V * H * 2` bytes and fp32 storage is `V * H * 4` bytes. If the output head is
untied, add another `V * H` parameters. For 8k and 16k candidates, the delta
formulas are `-143665 * H` and `-135665 * H` respectively. The local repository
does not contain the target checkpoint config, hidden size, or tied-head
status, so numeric memory totals, prices, or durations are unknown and not
estimated. Vocabulary resizing alone cannot preserve the meaning of pretrained
token IDs; it needs a mapped/retrained checkpoint and optimizer-state plan.

## Consequences and verification

- The app's live tokenizer path remains the vendored Qwen2.5 file.
- Candidate chat/tool strings are not compatible special-token IDs.
- Context assembly keeps using token IDs from the model-compatible tokenizer.
- No database migration is involved.
- No third-party inference/agent API was introduced.
- `npm.cmd run test:tokenizer-tk11-18`, the combined Python tokenizer suite,
  and `npm.cmd run test:context` must pass before a future compatibility change.

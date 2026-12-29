# Tokenizer analysis TK-11 through TK-18

## Pre-stated criteria

| Step | Criterion | Evidence required |
| --- | --- | --- |
| TK-11 | English and technical-English efficiency vs Bengali. | Tokens/word for English, technical English, Bengali, and conjunct slices on each candidate; include ratios, not a winner threshold. |
| TK-12 | Banglish and code-mixed evaluation. | Roman Bengali and mid-sentence script-switch fixtures; fertility, exact/NFC round-trip, and token-split proxy. |
| TK-13 | Numerals and special characters. | Bengali/English/mixed digits, dates, decimals, currencies, punctuation, math symbols, emoji, and joiners. |
| TK-14 | Technical/programming evaluation. | Technical terms, identifiers, operators, indentation, keywords, and per-slice round-trip/fertility. |
| TK-15 | Tokenizer/model architecture compatibility. | Actual vocab/special-token checks, live context values, runtime path, available checkpoint metadata, and symbolic embedding migration cost. |
| TK-16 | Held-out coverage and unknown analysis. | Unknown counts/rates, effective known-token coverage, and byte handling by fixture slice and held-out language. |
| TK-17 | Unified vs alternatives. | Evidence-linked ADR covering current Qwen tokenizer, experimental unified candidates, separate tokenizer routing, and migration cost. |
| TK-18 | Reproducibility/versioning. | Version manifest with corpus/config/software/seed fingerprints, candidate/result hashes, compatibility metadata, and tests. |
| Integrity | Preserve app behavior. | No live tokenizer edit, no hosted inference/API, existing runtime and corpus regression tests pass. |

## Run and recorded results

Command: `python training/tokenizer/tk11_18_analysis.py` — exit 0, 9 candidates
measured, 130 total fixtures, 6,454 held-out rows, 52.927223 seconds. This
reuses the trained TK-06–TK-10 artifacts and does not retrain tokenizers.

| Candidate | Bengali tokens/word | English | Technical English | Fixture NFC | Fixture unk | Held-out NFC | Held-out unk | Unseen NFC | Qwen special IDs present |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Qwen2.5 | 6.188 | 1.168 | 1.309 | 130/130 | 0 | 6454/6454 | 0 | 6/6 | 14/14 |
| SentencePiece Unigram 8k | 1.938 | 1.644 | 3.109 | 107/130 | 37 | 0/6454 | 28,346 | 2/6 | 0/14 |
| SentencePiece Unigram 16k | 1.750 | 1.327 | 2.382 | 107/130 | 37 | 0/6454 | 28,346 | 2/6 | 0/14 |
| Byte-BPE observed 8k | 4.438 | 1.406 | 2.582 | 130/130 | 0 | 6454/6454 | 0 | 6/6 | 0/14 |
| Byte-BPE observed 16k | 4.438 | 1.238 | 2.073 | 130/130 | 0 | 6454/6454 | 0 | 6/6 | 0/14 |
| Byte-BPE balanced 8k | 4.438 | 1.436 | 2.618 | 130/130 | 0 | 6454/6454 | 0 | 6/6 | 0/14 |
| Byte-BPE balanced 16k | 4.438 | 1.297 | 2.127 | 130/130 | 0 | 6454/6454 | 0 | 6/6 | 0/14 |
| Byte-BPE code 10% 8k | 4.438 | 1.446 | 2.491 | 130/130 | 0 | 6454/6454 | 0 | 6/6 | 0/14 |
| Byte-BPE code 10% 16k | 4.438 | 1.248 | 2.091 | 130/130 | 0 | 6454/6454 | 0 | 6/6 | 0/14 |

Word-level split counts, maximum tokens per word, and words over the 8-token
descriptive flag are recorded by each fixture slice. Focused Banglish
fertility was 1.932 tokens/word for Qwen and 2.205 for
observed-share byte BPE 16k; script-switch fertility was 2.904 and 2.058.
Numeral fertility was 5.421 and 3.439; special-math fertility was 2.345 and
2.724. Programming fertility was 1.952 and 2.651. These are synthetic fixture
measurements. SentencePiece 16k had lower fertility on some slices, but 37
fixture unknowns, 28,346 held-out unknowns, and 2/6 unseen Unicode NFC
round-trips. ByteLevel candidates had zero unknowns and use a complete UTF-8
byte alphabet; this is not SentencePiece byte-fallback pieces.

The result artifact contains per-slice and per-language metrics, special-token
support, compatibility checks, cost formulas, and checksums:

- `data/eval/tokenizer_tk11_17_fixtures.json`
- `data/eval/tokenizer_tk11_18_results.json`
- `training/tokenizer/experimental/v0.3.0/manifest.json`
- `docs/adr/ADR-009-tokenizer-architecture.md`

Run `npm.cmd run test:tokenizer-tk11-18` to check criteria, measurements,
candidate checksums, manifest/result checksums, and live-path compatibility.
Run the broader tokenizer, corpus, and context regression suites before
accepting any future tokenizer or model migration.

English and Bengali ratios are fixture observations. The available training
corpus does not have reliable Banglish or technical-domain labels, so those
groups are evaluated with committed synthetic fixtures and not represented as
held-out corpus rates. Coverage reports distinguish unknown tokens from
byte-level encoding: ByteLevel tokenizers use the complete UTF-8 byte
alphabet, whereas the tested SentencePiece models have byte fallback disabled.

## Architecture and migration evidence

The current runtime loads the vendored Qwen2.5 tokenizer. It has 151,665
entries and the current prompt renderer uses Qwen chat markers. The app's
context budget is 4,096 tokens; the recorded local Ollama context setting is
32,768 tokens. The experimental 8k/16k vocabularies and special tokens have
different IDs and cannot be swapped into the current Qwen model by changing a
file path.

Embedding migration is recorded symbolically: parameter delta is
`(candidate_vocab_size - 151665) * hidden_size`; fp16/bf16 storage is
`candidate_vocab_size * hidden_size * 2` bytes, with an additional output
matrix if embeddings are untied. No target checkpoint config, hidden size, or
tied-head status is present in this local repository, so no numeric memory,
price, or migration duration is claimed.

## Privacy, cost, and limitations

The 58 focused strings are synthetic. Existing held-out corpus text is read
locally; output contains aggregate metrics and hashes, not row text. Paid cost,
model inference/API calls, and dependencies added by this step are 0. The
fixture set is finite, and technical/Banglish demand labels remain incomplete.
The results cannot establish complete dialect, codebase, or Unicode coverage
or general model quality. No tokenizer choice is frozen for a greenfield
model; retaining Qwen is scoped to the current Qwen runtime's measured ID
compatibility.

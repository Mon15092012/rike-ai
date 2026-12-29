# Tokenizer follow-up benchmarks: TK-06 through TK-10

## Pre-stated criteria

| ID | Measurement | Acceptance evidence |
| --- | --- | --- |
| TK-06 | Train SentencePiece Unigram at 8k and 16k. | Same prepared observed corpus, fixture set, held-out split, fertility, unknown, exact/NFC, and throughput schema as byte BPE. |
| TK-07 | Train byte-level BPE at 8k and 16k. | Same preprocessing and evaluation as TK-06, plus six explicit unseen Unicode/control probes. |
| TK-08 | Vary language/code row shares and vocabulary size. | Byte BPE at both sizes on observed rows, 50/50 Bengali/English rows, and 45/45/10 Bengali/English/MBPP-code rows; actual shares, corpus hashes, and metrics recorded. |
| TK-09 | Measure token fertility. | Tokens per whitespace word, character, and UTF-8 byte overall, by fixture slice, and by held-out language for every candidate. |
| TK-10 | Measure Bengali fragmentation. | 30 curated words across common, conjunct, inflection, long compound, diacritic, and nukta classes; report 8+ token words, max splits, and sentence token counts against the 4096-token serving-window reference. |
| Compatibility | Preserve existing behavior. | Research artifacts only; live Qwen tokenizer path unchanged; prior tokenizer and context regression tests pass. |

The 8-token Bengali word marker is a descriptive flag, not a tokenizer
selection gate. SentencePiece and byte BPE use the same NFC-prepared observed
training rows after excluding rows longer than 4192 Unicode code points; this
keeps the training inputs comparable with SentencePiece's sentence limit.
SentencePiece uses identity normalization over that NFC input. Evaluation
uses the same 72 tokenizer fixtures, 6,454 validation rows, and six unseen
Unicode probes for all candidates. Allocation experiments deterministically
resample rows with replacement to the declared shares; they are sensitivity
experiments, not a claim about token demand.

## Recorded results

Command: `python training/tokenizer/followup_benchmarks.py`. The run wrote
aggregate metrics to `data/eval/tokenizer_followup_results.json` and research
tokenizer files under `training/tokenizer/experimental/v0.3.0/`. It processed
72 fixtures, 6,454 validation rows, six unseen Unicode probes, and 30 Bengali
words. End-to-end time was 323.553564 seconds. Per-candidate measurements:

| Candidate | Vocab | Train seconds | Fixture tokens/word | Fixture NFC | Fixture unk | Unseen NFC | Unseen unk | Validation tokens/word bn / en / und | Bengali 8+ token words | Max Bengali word tokens | Max sentence tokens |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | ---: | ---: | ---: |
| SentencePiece Unigram | 8,000 | 120.56 | 2.388 | 54/72 | 29 | 2/6 | 5 | 2.03 / 1.93 / 3.47 | 0/30 | 6 | 15 |
| SentencePiece Unigram | 16,000 | 108.11 | 2.082 | 54/72 | 29 | 2/6 | 5 | 1.70 / 1.65 / 3.18 | 0/30 | 4 | 13 |
| Byte-BPE, observed shares | 8,000 | 9.04 | 2.971 | 72/72 | 0 | 6/6 | 0 | 4.94 / 1.74 / 3.29 | 15/30 | 16 | 53 |
| Byte-BPE, observed shares | 16,000 | 8.64 | 2.774 | 72/72 | 0 | 6/6 | 0 | 4.90 / 1.57 / 2.82 | 15/30 | 16 | 53 |
| Byte-BPE, balanced bn/en | 8,000 | 7.71 | 2.976 | 72/72 | 0 | 6/6 | 0 | 4.94 / 1.75 / 3.24 | 15/30 | 16 | 53 |
| Byte-BPE, balanced bn/en | 16,000 | 7.99 | 2.797 | 72/72 | 0 | 6/6 | 0 | 4.90 / 1.58 / 3.06 | 15/30 | 16 | 53 |
| Byte-BPE, code 10% | 8,000 | 7.22 | 2.941 | 72/72 | 0 | 6/6 | 0 | 4.94 / 1.75 / 3.29 | 15/30 | 16 | 53 |
| Byte-BPE, code 10% | 16,000 | 7.45 | 2.771 | 72/72 | 0 | 6/6 | 0 | 4.90 / 1.58 / 2.82 | 15/30 | 16 | 53 |

The observed prepared corpus had row shares 47.71% bn, 51.56% en, and 0.73%
MBPP code (28,756 rows after the common sentence-length filter). The balanced
experiment used 50% bn / 50% en. The code-enriched experiment used 45% bn /
45% en / 10% MBPP, oversampling source rows with a fixed recorded seed. The
common filter retained 57,511 rows and excluded 567 overlength rows. Fixture
code fertility at 8k / 16k was 2.763 / 2.447 on observed shares, 2.789 / 2.474
balanced, and 2.632 / 2.447 code-enriched. Bengali-script fixture fertility
was 4.438 across the six BPE runs. These are finite fixture observations.

SentencePiece's lower token counts do not pass the same integrity/coverage
observations: 29 fixture unknown tokens, only 2/6 unseen probes round-trip in
NFC, and 28,346 validation unknown tokens (9,692 bn, 18,652 en, 2 und).
Evaluation preserves message line breaks while training flattens them to
spaces; identity-normalized SentencePiece does not represent some such input
characters. The results report this real input behavior rather than silently
normalizing validation text. Byte-level BPE had zero unknowns in these tests.
The curated Bengali words are diagnostic fixtures, not natural-language
frequency estimates. All three diagnostic sentences were far below the
4,096-token reference (maximum 53 tokens for byte BPE).

The result records
corpus hashes and row shares, candidate hashes and sizes, train/encode times,
fertility, round-trip, unknown counts, unseen Unicode behavior, Bengali word
splits, sentence context counts, and local resource observations.
The artifact also records vocabulary-derived embedding parameter/storage
formulas for each candidate. Numeric parameter or byte totals are unavailable
because no target checkpoint hidden size or tied-output-head metadata was
found; the report does not invent them.

Run `python -m unittest tests.test_tokenizer_followup` to check the recorded
evidence and artifact hashes. Candidate measurements do not establish model compatibility;
the production Qwen2.5 tokenizer path stays unchanged and no vocabulary size
or allocation is frozen.

## Privacy, cost, and limits

All training is local. Training reads existing local data, which may contain
personal text; result JSON contains aggregates, hashes, and fixture IDs only.
No hosted inference or agent API is called and paid cost is recorded as zero.
Wall time and throughput are machine-specific observations. Language/code
shares are row-level proxies, MBPP is the available code source, and the
curated Bengali fixture is finite. These results do not establish exhaustive
Unicode behavior, full dialect coverage, or production model quality.

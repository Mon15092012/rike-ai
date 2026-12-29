# Vocabulary size and allocation design

Prompt 37 compares existing measured tokenizer sizes and category coverage.
It does not train a new tokenizer, change the live Qwen2.5 tokenizer, or
freeze a vocabulary size. Detailed measurements are in
`data/eval/vocabulary_design_results.json`.

## Pre-stated criteria

| ID | Criterion | Pass condition |
| --- | --- | --- |
| V37-01 | Compare sizes on required categories. | Measure the current 151,665-entry tokenizer and the trained 8,000/16,000 candidates on Bengali, English, Banglish, numerals, punctuation, technical terms, code, and mixed fixtures. |
| V37-02 | Report category efficiency and shared-vocabulary evidence. | Record tokens per word/character, round-trip, unknown IDs, unique IDs used by category, and overlap between category ID sets. |
| V37-03 | Keep comparison tied to valid candidates. | Record existing held-out NFC/unknown results; do not present failed-round-trip candidates as viable choices. |
| V37-04 | State allocation basis honestly. | Separate measured category usage from any corpus-row-share reference; label cross-cutting categories as overlapping, not additive quotas. |
| V37-05 | Explain embedding cost without invented model facts. | Give parameter and storage formulas; do not assume hidden size, dtype, tied embeddings, or price. |
| V37-06 | Preserve existing behavior. | No training, model inference, hosted API, or live tokenizer change; keep prior tokenizer checks passing. |

## Evidence and category allocation

The candidate set is the vendored Qwen2.5 tokenizer plus previously trained
8,000 and 16,000 byte-level BPE artifacts. Other 16,000-entry candidates are
included as integrity comparators. The runner adds the five technical-term
fixtures from the prior requirements step to the 48 existing language and
script fixtures. Candidate/category metrics and unique-token-ID intersections
are computed from this same set.

The corpus has declared train labels bn 27,450, en 30,590, and und 38. Among
the 58,040 labeled bn/en rows, the row-share reference is about 47.3% bn and
52.7% en. This is a row-count reference, not token demand: row lengths and
category labels differ. Banglish is not a corpus label; the owner CSV's
Latin-only rows mix English and Banglish. Current code-domain rows come from
418 MBPP records. Technical terms do not have their own corpus label.

The proposed design to evaluate is one shared byte-level vocabulary. Its
trainer starts with a byte alphabet and four configured special entries; the
rest are learned merges. Bengali/English, Banglish, numerals, punctuation,
technical terms, and code are evaluation slices whose token-ID sets overlap.
The measured unique-token-ID coverage in the result artifact demonstrates
that overlap. Do not sum these category counts as disjoint reservations.

The artifact gives a row-proportional Bengali/English split of available merge
slots as a comparison reference for each measured size. It is not a committed
allocation. Cross-cutting punctuation and numerals remain in the shared byte
base; no separate Banglish or technical/code reserve is supported by the
current labels. Any later reserve needs broader lawful data and another
measurement run.

For context, the mechanically row-proportional references are 3,661 bn and
4,079 en merge slots at 8k, or 7,444 bn and 8,296 en at 16k. These numbers
only partition the merge-slot counts by the labeled row shares; they are not
measured token demand and do not include an independent quota for the
overlapping categories below.

| Fixture slice | Qwen tokens/word | 8k byte-BPE | 16k byte-BPE | 16k unique IDs used in slice |
| --- | ---: | ---: | ---: | ---: |
| Bengali script | 6.1875 | 4.4375 | 4.4375 | 37 |
| English | 1.2500 | 1.5556 | 1.3056 | 41 |
| Banglish | 1.9565 | 2.5217 | 2.3913 | 41 |
| Numerals | 4.4737 | 2.2632 | 2.2105 | 33 |
| Punctuation | 4.4348 | 3.4348 | 3.3043 | 45 |
| Technical terms | 2.5455 | 2.8636 | 2.5000 | 88 |
| Code | 1.8947 | 2.7368 | 2.4211 | 65 |
| Mixed text | 3.1739 | 2.6739 | 2.4348 | 80 |

Each row comes from the fixture set, not a population-level estimate. On all
53 fixtures, Qwen and both byte-BPE sizes passed NFC round-trip with zero
unknown tokens. Prior validation evidence also has 6454/6454 NFC and zero
unknown tokens for these three. The other 16k candidates failed validation
NFC in the prior corpus run, so their smaller target size does not make them
eligible. On the 16k byte-BPE candidate, all 10 measured fixture categories use 535 token-ID
incidences in total but only 377 distinct IDs in their union; 158 incidences
are cross-category overlap. This is why “unique IDs used by category” is
coverage evidence, not space to sum into a vocabulary allocation.

## Candidate sizes and rationale

| Candidate | Status | Size rationale |
| --- | --- | --- |
| Qwen2.5 | Live/base-compatible reference | 151,665 entries. Keep for live serving and Qwen adaptation because its IDs match the base model. |
| Byte-BPE 8k | Measured research candidate | Compact comparison. Existing results show 4.4375 Bengali fixture tokens/word, 1.5556 English, and 2.7368 code. |
| Byte-BPE 16k | Measured research candidate | Larger shared merge pool. Existing results show the same 4.4375 Bengali fixture tokens/word, 1.3056 English, and 2.4211 code. |
| 32k and larger custom sizes | Unmeasured | No training or performance claim in this step. Add only if data and context measurements justify a new experiment. |

The values in the table summarize the prior fixture run; this step's result
artifact also reports all eight requested category slices, including the
technical fixtures. Neither 8k nor 16k dominates every category. The size
choice remains open. The 151,665-entry tokenizer is not an interchangeable
candidate: it is the current base-compatible tokenizer.

## Embedding cost rationale

For hidden size `H`, a single input embedding matrix uses
`vocab_size * H` parameters. Relative to Qwen2.5, an 8,000-entry candidate
changes input embedding parameters by `(8000 - 151665) * H`; a 16,000-entry
candidate changes them by `(16000 - 151665) * H`. Storage is parameter count
times bytes per parameter: 2 for fp16/bf16 or 4 for fp32. An untied output
head adds another vocabulary-by-hidden-size matrix; tied status must be
verified for the target model.

This repository does not contain the target checkpoint hidden size or a
verified tied-head/dtype setting in the inspected local config. The report
therefore keeps these formulas symbolic and gives no fabricated parameter
count, memory total, price, or training-duration estimate. A tokenizer swap
also changes token IDs, so smaller embeddings alone do not make it compatible
with existing model weights.

For scale-only algebra, 8k has `143665 * H` fewer input embedding parameters
than 151,665; 16k has `135665 * H` fewer. The gap between the 16k and 8k
candidate is `8000 * H` parameters (at two bytes each, `16000 * H` bytes for
one matrix). These remain formulas until `H`, tying, and dtype are verified.

## Resource, privacy, and limitations

The run reuses local tokenizer artifacts, synthetic fixtures, and aggregate
corpus labels. It trains no tokenizer and reads no user conversation history.
The result records measured local runtime, paid cost 0, zero inference/API
calls, zero new dependencies, and candidate artifact hashes. Fixture coverage
is small, technical examples number five, Banglish is not separately labeled,
and category token-ID incidence does not measure semantic quality. No price
or cloud resource estimate is made.

Recorded command: `npm.cmd run measure:vocabulary-design`. It
measured six candidates and 53 fixtures in 0.569270 seconds. The 8k/16k
byte-BPE candidates had fixture NFC 53/53 and prior held-out NFC 6454/6454.
Existing whitespace BPE and Unigram candidates had fixture NFC 7/53 and
held-out NFC 0/6454; SentencePiece Unigram had 43/53 and 0/6454. Their
measured unknown counts are retained in the result artifact.

## Verification

- `python training/tokenizer/vocabulary_design.py` — generate the comparison.
- `python -m unittest tests.test_vocabulary_design tests.test_tokenizer_prompt15 tests.test_tokenizer_research tests.test_tokenizer_requirements tests.test_tokenizer_unicode_normalization` — **33 tests passed**.
- `node scripts/check-tokenizer-research.mjs` — passed; live artifact compatibility check reports Qwen NFC 48/48.
- `git diff --check` on scoped files — passed.

## End-of-prompt report

Files added: this design, `training/tokenizer/vocabulary_design.py`,
`data/eval/vocabulary_design_results.json`, and
`tests/test_vocabulary_design.py`. `package.json` adds
`measure:vocabulary-design` and `test:vocabulary-design`.

Behavior delivered: measured size and category-coverage comparisons, a
shared-vocabulary allocation model, and symbolic embedding-cost rationale.
No size/allocation decision is frozen, and live behavior remains unchanged.
Next-prompt readiness: if the owner wants another experiment, use broader
lawful category-labeled data and target checkpoint metadata before selecting
any vocabulary size or reserve.

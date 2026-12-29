# BPE benchmark

Prompt 38 defines a fresh local BPE training and evaluation run. Candidates
will be trained from the current lawful `data/train.jsonl` user/assistant
text, then measured on committed synthetic language/Unicode fixtures and the
held-out `data/validation.jsonl` split. Artifacts are versioned under
`training/tokenizer/experimental/v0.2.0/`; the live tokenizer remains the
vendored Qwen2.5 artifact.

## Pre-stated criteria

| ID | Criterion | Pass condition |
| --- | --- | --- |
| B38-01 | Train comparable BPE candidates. | Whitespace and byte-level BPE are trained at target sizes 8,000 and 16,000 on the same corpus text, order, normalizer, and special-token set; actual vocab sizes are recorded. |
| B38-02 | Cover requested slices. | Measure Bengali, English, Banglish, numerals, punctuation, technical terms, code, and mixed text, plus existing conjunct, diacritic, Unicode, and control fixtures. |
| B38-03 | Report coverage and round-trip. | Per slice and held-out declared language, record unknown-token counts, exact and NFC round-trip counts, and non-unknown token coverage. |
| B38-04 | Report fertility and fragmentation. | Per slice and held-out language, record tokens/word, tokens/character, tokens/UTF-8 byte, max tokens/word, and words whose token count exceeds character or byte length. |
| B38-05 | Measure throughput. | Record candidate train seconds plus measured fixture and held-out encode seconds, items/second, bytes/second, and tokens/second. Do not interpret a single local run as a service guarantee. |
| B38-06 | Protect existing behavior and corpus privacy. | No source-data rewrite, no live path change, no model inference/hosted API, and previous tokenizer regression checks pass. Fixture and held-out reports contain aggregates only. |

No fertility cutoff chooses a winner. NFC fixture round-trip is an integrity
gate. Held-out results and all other measurements inform later experiments;
this step freezes no BPE algorithm, vocabulary size, or allocation.

## Candidate setup

The four candidates share a byte-for-byte identical training text file built
from non-system messages, with message newlines flattened to spaces. Each uses
NFC, four specials (`[UNK]`, `[PAD]`, `[BOS]`, `[EOS]`), and corpus file order.
Whitespace BPE uses the whitespace pre-tokenizer and `[UNK]`; byte-level BPE
uses the byte alphabet, ByteLevel decoder, and no prefix space. Training is
local with the installed `tokenizers` package. No model is loaded or called.

## Recorded results

Command: `python training/tokenizer/bpe_benchmark.py`. The run trained four
candidates on 58,078 rows and measured 72 fixtures plus 6,454 validation rows.
The recorded end-to-end run time was 125.687228 seconds; individual train
times below exclude evaluation.

| Candidate | Actual vocab | Train seconds | Artifact bytes | Fixture NFC | Validation NFC | Validation exact | Validation unk | Fixture tokens/s | Validation tokens/s |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Whitespace BPE 8k | 8,000 | 3.489 | 463,963 | 9/72 | 0/6454 | 0/6454 | 182 | 339,367 | 771,206 |
| Whitespace BPE 16k | 16,000 | 3.648 | 1,092,367 | 12/72 | 0/6454 | 0/6454 | 182 | 319,618 | 654,764 |
| Byte-level BPE 8k | 8,000 | 7.892 | 555,409 | 72/72 | 6454/6454 | 6098/6454 | 0 | 271,814 | 496,198 |
| Byte-level BPE 16k | 16,000 | 8.341 | 1,145,721 | 72/72 | 6454/6454 | 6098/6454 | 0 | 347,466 | 477,253 |

NFC is the integrity gate. The whitespace candidates fail it despite their
lower fertility on some slices. Byte-level candidates have 100% non-unknown
token coverage on fixtures and validation. Byte-level exact fixture
round-trip is 64/72; the remaining eight inputs normalize to NFC and pass the
stated NFC round-trip contract. Validation exact-round-trip and per-language
exact counts are in the result JSON.

### Fixture fertility and round-trip by slice

Tokens/word is aggregate tokens divided by whitespace words. `NFC` is
round-tripped fixtures / fixtures in that slice.

| Slice | Whitespace 8k tok/word (NFC) | Whitespace 16k tok/word (NFC) | Byte-level 8k tok/word (NFC) | Byte-level 16k tok/word (NFC) |
| --- | ---: | ---: | ---: | ---: |
| Bengali script | 1.625 (2/5) | 1.438 (2/5) | 4.438 (5/5) | 4.438 (5/5) |
| English | 1.778 (0/5) | 1.444 (0/5) | 1.556 (5/5) | 1.306 (5/5) |
| Banglish | 2.435 (0/4) | 2.261 (0/4) | 2.522 (4/4) | 2.391 (4/4) |
| Numerals | 1.895 (2/4) | 1.737 (2/4) | 2.263 (4/4) | 2.211 (4/4) |
| Punctuation | 2.217 (0/6) | 1.957 (0/6) | 3.435 (6/6) | 3.304 (6/6) |
| Technical terms | 2.705 (0/5) | 2.318 (0/5) | 2.864 (5/5) | 2.500 (5/5) |
| Code | 2.395 (0/5) | 2.184 (0/5) | 2.737 (5/5) | 2.421 (5/5) |
| Mixed text | 2.217 (0/6) | 1.761 (0/6) | 2.674 (6/6) | 2.435 (6/6) |

### Held-out fertility and fragmentation by language label

| Candidate | bn tokens/word | en tokens/word | und tokens/word | bn max tokens/word | en max tokens/word | bn words > chars | en words > chars |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Whitespace 8k | 1.900 | 1.808 | 3.118 | 39 | 194 | 0 | 0 |
| Whitespace 16k | 1.590 | 1.566 | 2.529 | 37 | 179 | 0 | 0 |
| Byte-level 8k | 4.946 | 1.737 | 3.412 | 42 | 191 | 655 | 557 |
| Byte-level 16k | 4.908 | 1.569 | 2.765 | 42 | 173 | 526 | 420 |

Per-language NFC/exact/unknown results are recorded in the artifact. Both
byte-level candidates pass NFC at bn 3048/3048, en 3404/3404, und 2/2, with
zero unknowns; exact results are bn 2692/3048, en 3404/3404, und 2/2. The
difference is NFC normalization on Bengali rows. Both whitespace candidates
fail NFC and exact round-trip on all three language groups and have 26 bn plus
156 en unknown tokens. Byte-level fragmentation can exceed a word's character
count because Bengali characters are encoded from UTF-8 bytes; this is
reported separately from round-trip coverage.

Throughput is encode-only and measured with the local process timer. Fixture
and validation tokens/second differ between sizes; one run is not a stable
speed ranking. Training and evaluation configuration, corpus fingerprints,
candidate hashes, per-slice character/byte fertility, exact counts, unknown
rates, and full fragmentation totals are recorded in the result JSON.

## Artifacts, security, and limits

The result JSON records corpus and validation hashes, fixture coverage,
trainer settings, candidate artifact hashes/sizes, detailed per-slice metrics,
and measured resource values. The manifest points only to research artifacts.
Training reads local corpus text, which can contain user or dataset personal
text; it does not publish example text or IDs in benchmark results. The
fixtures are synthetic. No third-party inference or agent API is introduced.

The fixture set is finite and small; held-out language labels are source
labels, not a full Banglish/technical taxonomy. Throughput is machine- and
run-dependent. No model hidden size, embedding cost, price, or deployment
latency is inferred here. Whitespace BPE may fail round-trip and is retained
as a measured comparison even if it fails the integrity gate.

## Verification

- `python training/tokenizer/bpe_benchmark.py` — train, evaluate, and write the v0.2.0 artifacts.
- `npm.cmd run test:bpe-benchmark` — **5 tests passed**.
- `npm.cmd run test:tokenizer`, `npm.cmd run test:tokenizer-requirements`, `npm.cmd run test:tokenizer-research`, `npm.cmd run test:unicode-normalization`, and `npm.cmd run test:vocabulary-design` — **33 regression tests passed**.
- `npm.cmd run check:tokenizer-research` — passed; prior live Qwen artifact remains valid.
- `git diff --check` on scoped files — passed.
- `python -m unittest tests.test_tokenizer_prompt15 tests.test_tokenizer_research tests.test_tokenizer_requirements tests.test_tokenizer_unicode_normalization tests.test_vocabulary_design` — tokenizer regression suite.
- `node scripts/check-tokenizer-research.mjs` — ensure the existing live path and v0.1.0 research artifacts remain valid.

## End-of-prompt report

Files added: this document, the benchmark runner, the recorded result,
`training/tokenizer/experimental/v0.2.0/manifest.json`, the four trained
candidate files, and `tests/test_bpe_benchmark.py`. `package.json` adds
benchmark and test scripts.

Behavior delivered: local BPE training and per-slice/held-out measurement.
No BPE candidate is deployed and no choice is frozen. Next-prompt readiness:
use these measured outcomes to decide whether another corpus or size
experiment is justified, then recheck model/tokenizer compatibility before
any adaptation.

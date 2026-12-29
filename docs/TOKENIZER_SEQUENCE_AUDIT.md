# Tokenizer and corpus sequence audit

This audit covers the original five steps plus TK-06 through TK-18:
SentencePiece Unigram, byte-level BPE, vocabulary allocation, token fertility,
Bengali fragmentation, English/code efficiency, special characters,
architecture compatibility, unknown-token coverage, and reproducibility.
Deliverables and pre-stated criteria are recorded in each step report and JSON
result artifact. All 18 tokenizer steps have analysis/benchmark evidence and
regression checks; the current Qwen runtime choice is compatibility-scoped,
while no greenfield tokenizer is frozen.

## Step-by-step status

| Step | Evidence | Audit status |
| --- | --- | --- |
| Tokenizer requirements | `docs/TOKENIZER_REQUIREMENTS.md`, `data/eval/tokenizer_requirements_results.json` | Pass. 53/53 NFC fixture round-trips, five unseen Unicode/control probes, and chat/tool markers recorded. `<tool_response>` remains ordinary text in the tokenizer config. |
| Bengali/English corpora | `docs/BENGALI_ENGLISH_CORPUS_PROFILE.md`, `data/eval/bengali_english_corpus_profile.json` | Pass. Size, script, Unicode marks/conjunct markers, spelling sample, source/domain labels, and heuristic gaps recorded. Banglish and technical labels remain incomplete. |
| Unicode normalization | `docs/UNICODE_NORMALIZATION.md`, `data/eval/tokenizer_unicode_normalization_results.json` | Pass. 19/19 NFC, 18/18 exact for already-NFC inputs; ZWJ/ZWNJ, nukta, conjunct, emoji, and selected controls tested. |
| Vocabulary design | `docs/VOCABULARY_DESIGN.md`, `data/eval/vocabulary_design_results.json` | Pass. Live 151,665 and byte-BPE 8k/16k measured on 53 fixtures; overlap and symbolic embedding formulas recorded. No allocation frozen. |
| BPE benchmark | `docs/BPE_BENCHMARK.md`, `data/eval/bpe_benchmark_results.json`, `training/tokenizer/experimental/v0.2.0/manifest.json` | Pass as a benchmark. Four BPE candidates trained and measured. Byte-level sizes pass NFC; whitespace sizes fail the integrity gate, fully reported. No candidate deployed. |
| TK-06–TK-10 follow-up | `docs/TOKENIZER_FOLLOWUP_TK06_TK10.md`, `data/eval/tokenizer_followup_results.json`, `training/tokenizer/experimental/v0.3.0/` | Pass as comparative measurements. Two SentencePiece Unigram and six byte-BPE candidates trained; 6 unseen Unicode probes, three allocation mixes, per-slice fertility, and 30 Bengali word fixtures recorded. No tokenizer deployed. |
| TK-11–TK-18 follow-up | `docs/TOKENIZER_TK11_TK18.md`, `data/eval/tokenizer_tk11_18_results.json`, `docs/adr/ADR-009-tokenizer-architecture.md`, v0.3.0 manifest | Pass as measured analysis. Nine candidates compared over 130 fixtures and 6,454 held-out rows; English, technical English, Banglish, code-mixed, numeral, special-character, programming, coverage, architecture, and versioning evidence recorded. Current Qwen path retained for ID compatibility. |

## Regression and compatibility checks

| Exact command | Outcome |
| --- | --- |
| `python -m unittest tests.test_corpus_profile tests.test_english_code_assessment tests.test_tokenizer_prompt15 tests.test_tokenizer_research tests.test_tokenizer_requirements tests.test_tokenizer_unicode_normalization tests.test_vocabulary_design tests.test_bpe_benchmark` | Exit 0; 48 tests passed. |
| `python -m unittest tests.test_tokenizer_followup tests.test_bpe_benchmark tests.test_vocabulary_design tests.test_tokenizer_research tests.test_tokenizer_requirements tests.test_tokenizer_unicode_normalization tests.test_tokenizer_prompt15` | Exit 0; 42 tests passed, including artifact hashes and all TK-06–TK-10 recorded criteria. |
| `python -m unittest tests.test_corpus_profile tests.test_english_code_assessment tests.test_tokenizer_prompt15 tests.test_tokenizer_research tests.test_tokenizer_requirements tests.test_tokenizer_unicode_normalization tests.test_vocabulary_design tests.test_bpe_benchmark tests.test_tokenizer_followup tests.test_tokenizer_tk11_18` | Exit 0; 57 tests passed across tokenizer, corpus, versioning, and architecture evidence. |
| `npm.cmd run test:tokenizer-tk11-18` | Exit 0; 5 tests passed, covering TK-11–TK-18 evidence, checksums, live-path compatibility, and the pending Prompt 90 milestone. |
| `npm.cmd run test:context` | Exit 0; 11 tests passed, including measured prompt budgeting and the chat route's local Ollama context-window wiring. |
| `npm.cmd run test:bengali-corpus` | Exit 0; 5 tests passed. |
| `npm.cmd run test:dataset-governance` | Exit 0; 6 tests passed. |
| `npm.cmd run test:english-code` | Exit 0; 5 tests passed. |
| `npm.cmd run check:bengali-corpus` | Exit 0; train bn 27,450, validation bn 3,048, owner CSV 40. |
| `npm.cmd run check:dataset-governance` | Exit 0; 24 sources, 10 used, 13 excluded. |
| `npm.cmd run check:english-code` | Exit 0; train 58,078, validation 6,454, test 6,190; zero hard-exclusion candidates. |
| `node scripts/check-tokenizer-research.mjs` | Exit 0; live Qwen NFC 48/48. |
| `git diff --check` on scoped files | Exit 0. |

The earlier corpus checks failed in this sandbox because their test scripts
spawned nested Node/Python processes and received `EPERM`. The Bengali checker
now compares report counts to local files directly and is imported directly
by its unit test. The governance unit test checks its entry-point contract;
the standalone governance command was run independently and passed.

## Resource, privacy, and remaining limits

Every recorded measurement result reports paid cost 0 and zero inference/API
calls. Individual measured runtimes include 0.317019 s for requirements,
28.053395 s for the corpus profile, 0.268071 s for Unicode, 0.569270 s for
vocabulary design, and 125.687228 s for the full BPE train/evaluate run. These
are recorded observations from separate commands, not a combined duration.
No new dependency was added.

Corpus text stayed local. The BPE run writes the derived training corpus to
the ignored local tokenizer work directory; result files contain aggregate
metrics and hashes, not message bodies or row IDs. Source data may contain
personal text and retains its existing access controls. Dataset legal review
and several consent/passage/PII caveats remain unresolved.

The live app continues to count with the vendored Qwen2.5 tokenizer and the
context assembly regression suite passes. The measured BPE candidates are
research artifacts; substituting one into the live Qwen2.5 path would require
a model checkpoint trained or adapted for that tokenizer vocabulary. No such
checkpoint or its embedding metadata is present in the inspected local model
artifacts. There was no migration to run, so no desktop migration window was
opened.

TK-06–TK-10 adds 323.553564 seconds of measured local train/evaluation time;
recorded paid cost, inference calls, and hosted AI API calls are 0. At 8k and
16k, SentencePiece Unigram had 29 fixture unknowns and only 2/6 unseen Unicode
NFC round-trips. Byte-level BPE had 0 fixture/validation/unseen unknowns and
passed 72/72 fixtures plus 6/6 unseen probes. On the 30 curated Bengali words,
byte BPE flagged 15 words at 8+ tokens (maximum 16); SentencePiece flagged
none (maximum 6 at 8k, 4 at 16k). The three diagnostic sentences reached at
most 53 tokens, well under the 4096-token reference. Exact metrics and
allocation shares are in the follow-up result artifact.
It also reports per-candidate embedding parameter/storage formulas; numeric
totals remain unavailable because the target checkpoint hidden size and tied
head status are not present locally.

TK-11–TK-18 took 52.927223 seconds to evaluate already-trained candidates;
paid cost, inference/API calls, newly trained tokenizers, and new dependencies
were 0. Qwen had 130/130 fixture NFC, 6454/6454 held-out NFC, 0 unknowns, and
14/14 Qwen special IDs. Byte-BPE variants had the same NFC/unknown counts but
0/14 Qwen special IDs. SentencePiece had 37 fixture unknowns, 28,346 held-out
unknowns, and 2/6 unseen NFC round-trips. The detailed result includes
unknown-token rates by fixture slice and held-out language, embedding formulas,
context values, and version/checksum metadata.

The measurement limits are not implementation gaps: Banglish is not a
complete corpus label, technical coverage uses only five added fixtures,
regional dialects are unmeasured, Unicode fixtures are targeted rather than
exhaustive, and checkpoint hidden size/tied-head/dtype are unknown. The
whitespace BPE candidates fail the measured NFC gate. Byte-level BPE passes
the recorded gate but is not established as a model-compatible replacement
for Qwen2.5.

## Next-prompt readiness

All 18 supplied steps are ready for review. The supplement also names a
separate Prompt 90 re-verification; no Prompt 90 record exists in this
repository, so that future milestone is not claimed complete here. Any future vocabulary allocation
or model adaptation needs broader lawful category labels and target checkpoint
metadata, plus a fresh compatibility measurement. No live tokenizer path was
changed during this sequence.

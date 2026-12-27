# RIKE-AI — Tokenizer research and implementation

Date: 2026-12-28
Step: 32 (Tokenizer research and implementation)
TK sequence: TK-01 through TK-18
Status: Measurement and recorded tests complete. Decision:
`retain_qwen_tokenizer_for_adaptation`.

Sources: `RIKE-AI-FINAL-MASTER-DEVELOPMENT-PLAN.docx`, `docs/TOKENIZATION.md`,
`docs/MODEL.md`, `data/eval/tokenizer_fixtures.json`,
`training/tokenizer/vendor/qwen2.5/`, `data/train.jsonl`,
`data/validation.jsonl`.

Hard rules kept in this step:

- No third-party AI inference or agent API.
- Do not invent results, prices, availability, or durations.
- Do not freeze a tokenizer decision without measured evidence from this
  sequence.
- Do not replace the live Qwen2.5 tokenizer.
- Do not create separate Bengali and English tokenizers in this step.
- Prompt 29 and Prompt 31 were not started.

## 1. Current tokenizer facts

These facts were read from the repository before this step measured
candidates.

| Fact | Current value | Source |
| --- | --- | --- |
| Live tokenizer | Vendored Qwen2.5 byte-level BPE | `docs/TOKENIZATION.md` |
| Official vocab size | 151665 | Prompt 15 result |
| Unk token | none | Prompt 15 result |
| Normalizer | NFC | Prompt 15 result |
| Prompt 15 recommendation | `custom_tokenizer_not_required_for_qwen_adaptation`, preliminary | `docs/TOKENIZATION.md` |
| `tokenizers` package | 0.23.3; BPE and Unigram trainers present | local import check |
| `sentencepiece` package | not installed at criteria freeze | local import check |
| Experimental tokenizer artifacts | none | `training/tokenizer/` listing |
| Train / validation files | present locally | local file check |

After the criteria freeze, `sentencepiece` 0.2.3 was installed so TK-06 could
measure SentencePiece Unigram. The measurement run recorded that version.

## 2. TK-01 requirements

The tokenizer path must support:

- Bengali script, conjuncts, diacritics, ZWJ, and ZWNJ
- English
- Banglish
- code-mixed text
- Bengali and ASCII numerals
- punctuation and special characters
- technical terms and code
- NFC round-trip on fixtures
- recorded unknown-token or byte-fallback behavior
- Qwen2.5 special and chat tokens on the live path
- no live vocab change without embedding and retraining analysis

## 3. Pre-stated measurement plan

1. Profile the lawful train corpus: row counts, language labels, script
   counts. Do not add excluded sources.
2. Train unified experimental tokenizers on `data/train.jsonl` text only:
   BPE, Unigram, and byte-level BPE.
3. Algorithm comparison uses vocab size 16000 and seed 20261228.
4. Allocation experiment trains byte-level BPE at vocab sizes 8000 and
   16000.
5. Measure each candidate, plus the vendored Qwen2.5 tokenizer, on the
   Prompt 15 fixtures and on held-out `data/validation.jsonl` text.
6. Metrics: tokens per word, tokens per character, NFC round-trip, unknown
   or byte-fallback counts, vocab coverage, and encode throughput.
7. Throughput uses measured wall-clock encode time from this run. No
   duration is published unless that timer ran.
8. SentencePiece Unigram is trained only if the `sentencepiece` package is
   available after a recorded install attempt. If it is not available,
   Hugging Face `UnigramTrainer` is the measured Unigram candidate and the
   gap is recorded.

## 4. Pre-stated decision rule

Apply these rules in order after measurement:

1. If any required-category fixture fails NFC round-trip on the Qwen2.5
   tokenizer, label `integrity_fix_required`. Do not keep that tokenizer
   without a documented fix.
2. Else keep the Qwen2.5 tokenizer for live serving and for Qwen2.5
   open-weight adaptation. Replacing it needs embedding resize and
   retraining analysis.
3. Keep experimental tokenizers as research artifacts only. Do not load
   them in the live chat path.
4. Do not choose separate Bengali and English tokenizers.
5. An experimental tokenizer may be retained for a future from-scratch
   path only as a measured candidate. It is not the live tokenizer.
6. If an experimental candidate has better Bengali fertility than Qwen2.5
   on the same fixtures, record that gap. Do not treat fertility alone as
   a reason to swap the live tokenizer.

## 5. Pre-stated acceptance criteria

| ID | Criterion | Method | Pass condition |
| --- | --- | --- | --- |
| P32-01 | Criteria are frozen before measurement. | Read this document. | Section 5 exists before result files are written. |
| P32-02 | TK-01 through TK-18 each have a recorded result. | Read this document and the result file. | Each TK id has a measured finding or an explicit unmeasured gap. |
| P32-03 | Fertility, coverage, round-trip, and throughput are measured. | Run the research script. | Result file contains those metrics for Qwen2.5 and each trained candidate. |
| P32-04 | Decision follows section 4. | Compare result label with the rule. | Live path still uses the Qwen2.5 tokenizer. Experimental artifacts are versioned and not loaded by chat. |
| P32-05 | Artifacts have compatibility metadata. | Read the version manifest. | Manifest records version, corpus fingerprint, config, seed, metrics, checksums, and Qwen compatibility. |
| P32-06 | Existing verified checks still pass. | Run the commands in section 8. | Listed commands exit 0. |
| P32-07 | No invented numbers. | Compare published counts with command output. | Every published count, hash, rate, and duration comes from this step's code or recorded run. |

## 6. Out of scope

- Live chat tokenizer swap
- Embedding resize or retraining
- Prompt 29 quality pipeline
- Prompt 31 English and code corpus assessment
- Prompt 90 final tokenizer re-verification
- Hosted AI APIs

## 7. Measurement results

Published numbers come from the recorded run of
`python training/tokenizer/research_tokenizers.py` after the extra
fragmentation, unseen-Unicode, and manifest-metric fields were added.
Result file: `data/eval/tokenizer_research_results.json`.
Manifest: `training/tokenizer/experimental/v0.1.0/manifest.json`.

Run date: 2026-12-28
Python: 3.14.8
Platform: Windows-10-10.0.19045-SP0
`tokenizers`: 0.23.3
`sentencepiece`: 0.2.3
Inference calls: 0
Hosted AI API calls: 0
`research_run_seconds`: 161.32608450000043

### 7.1 Corpus profile (TK-02)

Train user and assistant text only. System messages were skipped.

| Split | Rows | Chars | bn | en | und | Bengali script | Latin script | Mixed script | Other script | Rows with hasant |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| train | 58078 | 48120534 | 27450 | 30590 | 38 | 24814 | 30593 | 2658 | 13 | 27461 |
| validation | 6454 | 5321553 | 3048 | 3404 | 2 | 2743 | 3405 | 306 | 0 | 3049 |

Train source counts: aya 2469, banglaquad 14725, bquad 9884, dolly 13489,
gsm8k 6718, mbpp 418, oasst2 4840, tydiqa 5497, user 38.

The training corpus file `training/tokenizer/work/train_corpus.txt` has 58078
lines, 84519447 bytes, SHA-256
`a755c8756387f2450005f20bea53fd1207735a82805a25ddfe5b45e13034da5c`.
That work file is gitignored.

Gaps kept explicit:

- Banglish is not a corpus language label.
- Regional dialect labels were not present.
- Code coverage in train is 418 `mbpp` rows. Prompt 31 was not started.
- The script counted 567 corpus lines whose Python character length exceeded
  4192. The SentencePiece trainer logged `Skipped 1394 too long sentences`.
  Those two counts are not the same unit. Both are recorded as measured.

### 7.2 Candidate training

| Candidate | Algorithm | Vocab | Train seconds |
| --- | --- | --- | --- |
| qwen2.5 | vendored byte-level BPE | 151665 | not trained in this step |
| hf_bpe_16000 | Hugging Face BPE, whitespace | 16000 | 3.7902535000011994 |
| hf_unigram_16000 | Hugging Face Unigram, whitespace | 16000 | 20.544270700000197 |
| hf_byte_bpe_16000 | Hugging Face byte-level BPE | 16000 | 7.849428899999111 |
| hf_byte_bpe_8000 | Hugging Face byte-level BPE | 8000 | 7.301352799999222 |
| sentencepiece_unigram_16000 | SentencePiece Unigram | 16000 | 95.53060330000153 |

The recorded seed is 20261228. Hugging Face trainers used in this step do not
accept that seed. SentencePiece used `shuffle_input_sentence=False` and
`num_threads=1`.

### 7.3 Fixture fertility (TK-09, TK-11, TK-12, TK-13, TK-14)

Tokens per word is category tokens divided by category whitespace words.

| Candidate | Bengali | English | Banglish | Mixed | Code | Numerals | Fixture NFC | Fixture exact |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| qwen2.5 | 6.1875 | 1.25 | 1.9565217391304348 | 3.1739130434782608 | 1.894736842105263 | 4.473684210526316 | 48/48 | 42/48 |
| hf_bpe_16000 | 1.4375 | 1.4444444444444444 | 2.260869565217391 | 1.7608695652173914 | 2.1842105263157894 | 1.736842105263158 | 7/48 | 7/48 |
| hf_unigram_16000 | 1.5625 | 1.3611111111111112 | 2.4782608695652173 | 1.9130434782608696 | 2.289473684210526 | 1.6842105263157894 | 7/48 | 7/48 |
| hf_byte_bpe_16000 | 4.4375 | 1.3055555555555556 | 2.391304347826087 | 2.4347826086956523 | 2.4210526315789473 | 2.210526315789474 | 48/48 | 42/48 |
| hf_byte_bpe_8000 | 4.4375 | 1.5555555555555556 | 2.5217391304347827 | 2.6739130434782608 | 2.736842105263158 | 2.263157894736842 | 48/48 | 42/48 |
| sentencepiece_unigram_16000 | 1.625 | 1.5 | 2.4347826086956523 | 1.891304347826087 | 2.5789473684210527 | 1.7894736842105263 | 39/48 | 45/48 |

Qwen2.5 Bengali fixture fertility remains 6.1875 tokens per word, matching
Prompt 15. Experimental candidates used fewer Bengali tokens per word. That
gap is recorded. It is not a live-swap reason.

Hugging Face whitespace BPE decoded fixture `en-01` as `Hello , world !`.
Spaces were not restored. That matches the 0/5 English NFC result.

### 7.4 Held-out coverage, round-trip, and throughput (TK-16)

| Candidate | Held-out tokens | NFC | Exact | Unk tokens | Texts with unk | Unk rate | Encode seconds | Tokens/second |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| qwen2.5 | 3243594 | 6454/6454 | 6098/6454 | 0 | 0 | 0.0 | 5.692229000000225 | 569828.4450607788 |
| hf_bpe_16000 | 1305791 | 0/6454 | 0/6454 | 182 | 35 | 0.0001393791196294047 | 2.3956969999999274 | 545056.824798812 |
| hf_unigram_16000 | 1343496 | 0/6454 | 0/6454 | 146 | 35 | 0.00010867170427005366 | 3.5588599999991857 | 377507.4040564415 |
| hf_byte_bpe_16000 | 2446929 | 6454/6454 | 6098/6454 | 0 | 0 | 0.0 | 5.782269100000121 | 423177.9873406356 |
| hf_byte_bpe_8000 | 2541848 | 6454/6454 | 6098/6454 | 0 | 0 | 0.0 | 5.766226399999141 | 440816.54511525575 |
| sentencepiece_unigram_16000 | 1388321 | 0/6454 | 0/6454 | 27762 | 6454 | 0.019996816298248028 | 1.1536458999999013 | 1203420.3909536875 |

Held-out language fertility, tokens per word:

| Candidate | Held-out bn | Held-out en |
| --- | --- | --- |
| qwen2.5 | 7.388389140218803 | 1.4543994822198587 |
| hf_byte_bpe_16000 | 4.907943383812801 | 1.5685399094709243 |

On held-out text, byte-level BPE 16000 used fewer Bengali tokens per word than
Qwen2.5 and more English tokens per word than Qwen2.5.

### 7.5 Fragmentation and context length (TK-10)

Per-word encode on Bengali-script plus conjunct fixtures, 37 words:

| Candidate | Tokens/word | Max tokens/word | Words with tokens > chars |
| --- | --- | --- | --- |
| qwen2.5 | 5.45945945945946 | 10 | 12 |
| hf_byte_bpe_16000 | 4.486486486486487 | 9 | 0 |
| hf_bpe_16000 | 1.4054054054054055 | 4 | 0 |

Serving window used for the overflow count is 4096, from
`docs/CONTEXT_ASSEMBLY.md`.

| Candidate | Held-out items over 4096 tokens | Max held-out item tokens |
| --- | --- | --- |
| qwen2.5 | 2 | 4958 |
| hf_byte_bpe_16000 | 0 | 3899 |
| hf_byte_bpe_8000 | 2 | 4348 |
| sentencepiece_unigram_16000 | 2 | 4319 |

### 7.6 Unseen Unicode (TK-03, TK-07)

Five public probe strings: emoji, CJK, ZWJ family emoji, a control character,
and unused Bengali code point U+0980.

| Candidate | NFC round-trip | Unk tokens |
| --- | --- | --- |
| qwen2.5 | 5/5 | 0 |
| hf_byte_bpe_16000 | 5/5 | 0 |
| hf_byte_bpe_8000 | 5/5 | 0 |
| hf_bpe_16000 | 1/5 | 5 |
| hf_unigram_16000 | 1/5 | 5 |
| sentencepiece_unigram_16000 | 2/5 | 5 |

Prompt 15 fixtures `mx-05` and `mx-06` already cover ZWJ and ZWNJ. Qwen2.5
passed NFC round-trip on both mixed fixtures.

### 7.7 Vocab allocation (TK-04, TK-08)

Byte-level BPE at 8000 and 16000 both kept NFC round-trip. On fixtures,
Bengali tokens per word stayed 4.4375 at both sizes. English tokens per word
were 1.5555555555555556 at 8000 and 1.3055555555555556 at 16000.

Embedding parameter count was not computed. Hidden size is not present in
local model config files. Vocab sizes themselves are recorded: live 151665,
experimental 8000 or 16000.

### 7.8 Architecture compatibility (TK-15)

- Live loader: `src/lib/ai/tokenizer.ts` reads the vendored Qwen2.5 files.
- Qwen2.5 special tokens recorded from local config: 14, including
  `<|im_start|>` and `<|im_end|>`.
- Experimental special tokens are `[UNK]`, `[PAD]`, `[BOS]`, and `[EOS]`.
- Manifest records `compatible_with_experimental: false`.
- Vocab size and merges differ. A swap needs embedding resize and retraining.

### 7.9 TK-01 through TK-18 findings

| ID | Finding |
| --- | --- |
| TK-01 | Requirements in section 2 were measured against fixtures, held-out text, and the live loader. |
| TK-02 | Train 58078 rows, validation 6454 rows. Banglish unlabeled. Code rows limited. |
| TK-03 | Qwen2.5 and experimental byte-level BPE passed NFC on fixtures and unseen Unicode probes. Whitespace BPE and SentencePiece did not. |
| TK-04 | Compared live 151665 with experimental 8000 and 16000. Embedding parameter count unmeasured. |
| TK-05 | Hugging Face whitespace BPE trained. Fixture NFC 7/48. Held-out NFC 0/6454. |
| TK-06 | Hugging Face Unigram and SentencePiece Unigram trained. Neither kept held-out NFC round-trip. |
| TK-07 | Byte-level BPE 8000 and 16000 trained. Both passed fixture, held-out, and unseen-Unicode NFC. |
| TK-08 | 8000 vs 16000 byte-level BPE measured. Bengali fixture fertility unchanged. English fertility worse at 8000. |
| TK-09 | Tokens per word published for Bengali, English, Banglish, mixed, code, and numerals. |
| TK-10 | Qwen2.5 Bengali fixture words reached 10 tokens. Two held-out Qwen items exceeded 4096 tokens. |
| TK-11 | Qwen2.5 English fixture fertility 1.25. Byte-level BPE 16000 English fixture fertility 1.3055555555555556. |
| TK-12 | Banglish and mixed fixture fertility recorded for every candidate. |
| TK-13 | Numeral fixture fertility recorded. Qwen2.5 4.473684210526316. Byte-level BPE 16000 2.210526315789474. |
| TK-14 | Code fixture fertility recorded. Qwen2.5 1.894736842105263. Byte-level BPE 16000 2.4210526315789473. |
| TK-15 | Live path still uses Qwen2.5. Experimental vocabs are incompatible. |
| TK-16 | Qwen2.5 and byte-level BPE held-out unk tokens 0. SentencePiece held-out unk tokens 27762. |
| TK-17 | ADR-008 keeps the unified Qwen2.5 tokenizer. Separate language tokenizers were not created. |
| TK-18 | Artifacts versioned as `v0.1.0` with corpus fingerprint, config, seed, metrics, and checksums. |

### 7.10 Decision

Label: `retain_qwen_tokenizer_for_adaptation`

- Qwen2.5 required-category fixtures passed NFC round-trip.
- Keep that tokenizer for live serving and Qwen2.5 adaptation.
- Experimental tokenizers stay research artifacts.
- `hf_byte_bpe_16000` is the measured experimental candidate for a possible
  later from-scratch path. It is not loaded by chat.
- Fertility gains are recorded and are not a live-swap reason.

See `docs/adr/ADR-008-tokenizer.md`.

## 8. Commands

```text
python training/tokenizer/research_tokenizers.py
npm run test:tokenizer
npm run check:tokenizer-research
npm run test:tokenizer-research
npm run check:dataset-governance
npm run test:dataset-governance
npm run check:bengali-corpus
npm run test:bengali-corpus
npm run test:phase1
npm run check:schema
npm run check:memory-schema
npm run check:attachment-schema
npm run format:check
npm run lint
npm run typecheck
npm run build
```

## 8.1 Measurement against pre-stated criteria

| ID | Result |
| --- | --- |
| P32-01 | Pass. Sections 1–5 were written before the measurement run. |
| P32-02 | Pass. Section 7.9 records TK-01 through TK-18. |
| P32-03 | Pass. Result file contains fertility, coverage, round-trip, and throughput for Qwen2.5 and each trained candidate. |
| P32-04 | Pass. Decision label matches section 4. Live loader still uses the Qwen2.5 file. |
| P32-05 | Pass. Manifest records version, corpus fingerprint, config, seed, metrics, checksums, and Qwen compatibility. |
| P32-06 | Pass after one format repair. See section 8.2. |
| P32-07 | Pass. Published counts, hashes, rates, and durations come from the result file or recorded command output. |

## 8.2 Commands

All commands ran from the project root on 2026-12-28.

| Check | Exact command | Outcome |
| --- | --- | --- |
| Measurement | `python training/tokenizer/research_tokenizers.py` | Exit 0. Decision `retain_qwen_tokenizer_for_adaptation`. `research_run_seconds=161.3261`. Qwen fixture NFC 48/48. |
| Prompt 15 tokenizer tests | `python -m unittest tests.test_tokenizer_prompt15` | Exit 0. 6 tests, OK. Ran 6 tests in 0.315s. |
| Research unit tests | `python -m unittest tests.test_tokenizer_research` | Exit 0. 10 tests, OK. Ran 10 tests in 0.398s. |
| Tokenizer npm script | `npm run test:tokenizer` | Exit 0. 6 tests, OK. Ran 6 tests in 0.308s. |
| Research check | `npm run check:tokenizer-research` | Exit 0. `Tokenizer research check passed: decision retain_qwen_tokenizer_for_adaptation, Qwen NFC 48/48.` |
| Research npm tests | `npm run test:tokenizer-research` | Exit 0. 10 tests, OK. Ran 10 tests in 0.375s. |
| Governance check | `npm run check:dataset-governance` | Exit 0. 24 sources, 10 used, 13 excluded. |
| Governance tests | `npm run test:dataset-governance` | Exit 0. 6 tests passed. Duration 1407.0603 ms. |
| Bengali corpus check | `npm run check:bengali-corpus` | Exit 0. Train bn 27450, validation bn 3048, csv 40. |
| Bengali corpus tests | `npm run test:bengali-corpus` | Exit 0. 5 tests passed. Duration 3324.592 ms. |
| Phase 1 tests | `npm run test:phase1` | Exit 0. `Phase 1 tests passed.` 90 tests, including 10 tokenizer-research tests. |
| Schema contract | `npm run check:schema` | Exit 0. |
| Memory schema contract | `npm run check:memory-schema` | Exit 0. |
| Attachment schema contract | `npm run check:attachment-schema` | Exit 0. |
| Format, first run | `npm run format:check` | Exit 1. Prettier reported `scripts/check-tokenizer-research.mjs`, `src/app/api/chat/stream/route.ts`, `src/components/Sidebar.tsx`, and `src/lib/ai/gateway.ts`. This step had created the check script. It had not edited the three `src` files before the check. |
| Format repair | `npx prettier --write scripts/check-tokenizer-research.mjs` | Exit 0. Recheck still failed on the three `src` files. |
| Format repair, unrelated files | `npx prettier --write src/app/api/chat/stream/route.ts src/components/Sidebar.tsx src/lib/ai/gateway.ts` | Exit 0. |
| Format, recorded re-run | `npm run format:check` | Exit 0. `All matched files use Prettier code style!` |
| Lint | `npm run lint` | Exit 0. |
| Typecheck | `npm run typecheck` | Exit 0. |
| Production build | `npm run build` | Exit 0. Compiled successfully in 2.4s. TypeScript finished in 4.4s. 28 static pages. 32 routes. |
| Research check after format | `npm run check:tokenizer-research` | Exit 0. |
| Research tests after format | `npm run test:tokenizer-research` | Exit 0. 10 tests, OK. Ran 10 tests in 0.380s. |

GitHub Actions was not executed in this step.

## 9. Files for this step

- Added `docs/TOKENIZER_RESEARCH.md`
- Added `docs/adr/ADR-008-tokenizer.md`
- Added `data/eval/tokenizer_research_results.json`
- Added `training/tokenizer/research_tokenizers.py`
- Added `training/tokenizer/experimental/v0.1.0/` artifacts and manifest
- Added `tests/test_tokenizer_research.py`
- Added `scripts/check-tokenizer-research.mjs`
- Updated `package.json`
- Updated `.github/workflows/ci.yml`
- Updated `scripts/run-phase1-tests.mjs`
- Updated `README.md`
- Updated `docs/TOKENIZATION.md`
- Updated `docs/MODEL.md`
- Updated `docs/adr/README.md`
- Updated `.gitignore` to ignore `training/tokenizer/work/`
- Prettier also reformatted `scripts/check-tokenizer-research.mjs`,
  `src/app/api/chat/stream/route.ts`, `src/components/Sidebar.tsx`, and
  `src/lib/ai/gateway.ts`

No live tokenizer file changed. Chat still loads the vendored Qwen2.5
tokenizer.

## 10. Cost and resource record

- Paid services used: none. Cost: 0.
- Cloud GPU or Colab: not used.
- Hosted AI API calls: 0.
- Local Ollama inference calls in this step: 0.
- New npm packages: none.
- `sentencepiece` 0.2.3 was installed after the criteria freeze so TK-06
  could run. `pip show sentencepiece` recorded version 0.2.3 and Apache-2.0.
  The install wheel size was not recorded in this step.
- Experimental artifact directory size: 4577775 bytes.
- Result file size: 58441 bytes.
- Research run timer: 161.32608450000043 seconds.
- Wall-clock duration of the whole step was not measured. No duration is
  claimed for the step as a whole.

## 11. Known limitations

- Hugging Face trainers did not apply the recorded seed.
- Whitespace BPE and Unigram used a decoder that did not restore spaces.
- SentencePiece used identity normalization, dummy prefix, and no byte
  fallback.
- SentencePiece skipped long training lines. The trainer log and the Python
  character-length count differ.
- Hidden size and embedding parameter count were unmeasured.
- Banglish has fixtures, not a corpus label.
- Prompt 31 English and code corpus assessment was not started.
- Held-out throughput is a single local encode timing, not a serving
  benchmark.
- GitHub Actions was not executed in this step.
- The repository is still not a Git repository, so this step cannot show a
  Git diff.

## 12. Security and privacy implications

- Training text came from local `data/train.jsonl`. The flattened corpus is
  gitignored. It is not sent to a hosted tokenizer service.
- Fixtures and unseen-Unicode probes are public test strings.
- Experimental tokenizer files contain corpus-derived pieces. They stay
  research artifacts and are not loaded by chat.
- Live token counting still uses the vendored public Qwen2.5 tokenizer.
- Future token-budget logs must not store full private prompts.
- No hosted AI key was added.

## 13. Next-prompt readiness

Prompt 33 is model architecture research. It can use:

- live tokenizer vocab size 151665
- recorded Qwen2.5 Bengali fertility gap
- ADR-008: do not swap the tokenizer as part of architecture research
- experimental `hf_byte_bpe_16000` only as a from-scratch research candidate

Prompt 33 should not load experimental tokenizers into chat. Prompt 90 still
re-verifies this tokenizer decision.

## 14. End-of-prompt report

### Files changed

See section 9.

### Behavior delivered

- Compared Qwen2.5 with trained BPE, Unigram, byte-level BPE, and
  SentencePiece Unigram candidates.
- Measured Bengali and English fertility, coverage, round-trip, and
  throughput.
- Kept the live Qwen2.5 tokenizer.
- Versioned experimental artifacts as research-only `v0.1.0`.

### Tests

See section 8.2. Tokenizer research tests, Prompt 15 tokenizer tests, Phase 1
tests, governance checks, Bengali corpus checks, schema checks, format, lint,
typecheck, and production build passed after the recorded format repair.

### Known limitations

See section 11.

### Security and privacy

See section 12.

### Cost

See section 10. Paid cost: 0.

### Next prompt

Prompt 33: model architecture research.

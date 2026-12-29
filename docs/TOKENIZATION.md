# RIKE-AI — Tokenization and multilingual text handling

Date: 2026-12-28
Step: 15 (Tokenization and multilingual text handling)
Revision scope: Historical Prompt 15 baseline; superseded by measured TK-01–
TK-18 work in Phase 2, documented in `docs/TOKENIZER_SEQUENCE_AUDIT.md`.
Status: Prompt 15 was preliminary. TK-01–TK-18 are now measured and regression
checked. The separate Prompt 90 re-verification milestone remains pending; no
Prompt 90 record is present in this repository. The current Qwen runtime
compatibility decision is in `docs/adr/ADR-009-tokenizer-architecture.md`.

Sources: `RIKE-AI-FINAL-MASTER-DEVELOPMENT-PLAN.docx`, `docs/MODEL.md`,
`docs/adr/ADR-002-model-gateway-and-runtime.md`, local Ollama model metadata,
and tokenizer files named below.

Hard rules kept in this step:

- No third-party AI inference or agent API.
- Do not invent results, prices, availability, or durations.
- This historical Prompt 15 baseline did not freeze a tokenizer decision;
  later evidence and current-runtime scope are recorded in ADR-009.
- Keep the live chat path unchanged.

## 1. Purpose

This step measures how the tokenizer that RIKE-AI would actually use handles:

- Bengali script
- যুক্তাক্ষর (conjuncts)
- diacritics and related marks
- punctuation
- English
- code
- mixed-language text

It also records Banglish and numerals, because those are first-class RIKE-AI
inputs. The output is a preliminary recommendation on whether a custom
tokenizer is needed for the eventual model.

## 2. Tokenizer under test

| Item | Value |
| --- | --- |
| Live serving model | Ollama `qwen2.5:1.5b` |
| Planned fine-tune base | `Qwen2.5-7B-Instruct` |
| Tokenizer files used for encode/decode | `training/tokenizer/vendor/qwen2.5/tokenizer.json` |
| Tokenizer family | Qwen2 byte-level BPE, NFC normalizer, no `unk_token` |
| Why these files | Official `Qwen/Qwen2.5-1.5B-Instruct` and `Qwen/Qwen2.5-7B-Instruct` tokenizer files were downloaded for local encode/decode only. No model weights and no inference API were used. |

The live app does not tokenize text itself. Ollama tokenizes inside the local
runtime. This step measures the tokenizer, not reply quality.

## 3. Pre-stated acceptance criteria

These criteria were written before the measurement run.

| ID | Criterion | Method | Pass condition |
| --- | --- | --- | --- |
| P15-01 | Fixtures cover every required slice. | Load `data/eval/tokenizer_fixtures.json`. | Categories `bengali_script`, `conjunct`, `diacritic`, `punctuation`, `english`, `code`, and `mixed` each have at least 4 fixtures. Extra slices `banglish` and `numerals` each have at least 3 fixtures. Fixture IDs are unique. |
| P15-02 | Measurement uses a local tokenizer and no hosted inference. | Source review of the eval script and a local encode/decode run. | Encode/decode uses vendored tokenizer files or a local Ollama GGUF. The eval script does not call a hosted AI API. |
| P15-03 | Every fixture is measured. | Run `python training/eval_tokenizer.py`. | Result file contains one row per fixture, with token count, UTF-8 byte count, character count, decoded text, and integrity flags. No fixture is skipped. |
| P15-04 | Text integrity is recorded against NFC. | Compare `decode(encode(text))` with `NFC(text)`. | Measurement is complete for every fixture. The NFC round-trip rate is recorded. Exact original-text equality is recorded separately and is not required when the input is not already NFC. |
| P15-05 | Token efficiency is compared across slices. | Aggregate tokens, characters, UTF-8 bytes, and whitespace words. | Each required category has mean tokens per character, mean tokens per UTF-8 byte, and a comparison with the English category. |
| P15-06 | Recommendation follows the pre-stated rule in section 4. | Apply the rule to the recorded aggregates. | The result file and this document contain the same recommendation label. The label is marked preliminary. |
| P15-07 | Existing verified checks still pass. | Run the commands in section 10. | `python -m unittest tests.test_tokenizer_prompt15`, `npm run test:auth`, `npm run check:schema`, and `npx tsc --noEmit` exit 0. |
| P15-08 | No invented numbers. | Recompute results from fixtures and tokenizer files. | Every published count, rate, hash, and size matches the result file or a command run in this step. |
| P15-09 | No third-party AI inference or agent API is introduced. | Source review. | Chat still resolves to local Ollama. No hosted AI key is added. |

Step pass means P15-01 through P15-09 pass. A tokenizer integrity or efficiency
finding does not by itself fail the step, unless a criterion above says so.

## 4. Pre-stated recommendation rule

Apply these rules in order after measurement:

1. If any required-category fixture fails NFC round-trip, label
   `integrity_fix_required`. A custom tokenizer or a documented normalization
   step is required before any freeze.
2. Else if the Bengali-script category or the conjunct category uses more
   tokens than UTF-8 bytes in total, label
   `custom_tokenizer_candidate_for_scratch_training`. Keep the Qwen2.5
   tokenizer for open-weight adaptation unless TK-01–TK-18 later justify a
   change. Replacing that tokenizer needs embedding and retraining analysis.
3. Else label `custom_tokenizer_not_required_for_qwen_adaptation`.
4. In every case, mark the decision preliminary. Do not freeze it in this step.

This rule does not use an invented fertility cutoff such as “Bengali must stay
under N tokens per word”.

## 5. Metrics

For each fixture the eval records:

- Unicode character count
- UTF-8 byte count
- token count, without added special tokens
- tokens per character
- tokens per UTF-8 byte
- whitespace-word count and tokens per word, when the fixture has words
- whether the input is already NFC
- whether decode(encode(text)) equals the original text
- whether decode(encode(text)) equals NFC(text)
- token pieces, when the fixture produces 40 tokens or fewer

Category totals are sums, not averages of averages. Mean tokens per character
is total tokens divided by total characters.

Baselines used for comparison:

- English category on the same tokenizer
- UTF-8 byte count of the same text
- Unicode character count of the same text

## 6. Out of scope

- Training a new BPE, Unigram, or byte-level tokenizer
- Changing the live model or chat route
- TK-01–TK-18 freeze, vocabulary redesign, or embedding surgery
- Reply-quality scoring
- Prompt 16 context-window assembly

## 7. Measurement results

Run date: 2026-12-28
Command: `python training/eval_tokenizer.py`
Result file: `data/eval/tokenizer_prompt15_results.json`
Fixtures: 48
Inference calls: 0
Hosted AI API calls: 0

### 7.1 Tokenizer identity checks

| Check | Measured result |
| --- | --- |
| Vendored `tokenizer.json` SHA-256 | `c0382117ea329cdf097041132f6d735924b697924d6f6fc3945713e96ce87539` |
| `Qwen/Qwen2.5-1.5B-Instruct` vs `Qwen/Qwen2.5-7B-Instruct` tokenizer files | Identical SHA-256 for `tokenizer.json`, `tokenizer_config.json`, `vocab.json`, and `merges.txt` |
| Official tokenizer vocab size | 151665 |
| Local Ollama GGUF name | `Qwen2.5 1.5B Instruct` |
| Local GGUF file size | 986048512 bytes |
| GGUF token count, including pad tokens | 151936 |
| GGUF tokens 0–151664 vs official vocab | 151665 checked, 0 mismatches |
| Bengali pieces in official vocab after byte-level decode | 44 |
| Multi-character Bengali pieces in official vocab | 0 |

The live Ollama model and the planned 7B fine-tune base share this tokenizer.
The vocabulary stores single Bengali characters and marks. It does not store
multi-character Bengali words or conjuncts.

### 7.2 Category totals

Mean values are total tokens divided by the category total.

| Category | Fixtures | Tokens | Chars | UTF-8 bytes | Tokens/char | Tokens/byte | Tokens/word | NFC round-trip | Exact round-trip |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| bengali_script | 5 | 99 | 92 | 254 | 1.076086956521739 | 0.38976377952755903 | 6.1875 | 5/5 | 4/5 |
| conjunct | 6 | 128 | 122 | 336 | 1.0491803278688525 | 0.38095238095238093 | 6.095238095238095 | 6/6 | 6/6 |
| diacritic | 7 | 171 | 158 | 374 | 1.0822784810126582 | 0.4572192513368984 | 4.621621621621622 | 7/7 | 3/7 |
| punctuation | 6 | 102 | 117 | 267 | 0.8717948717948718 | 0.38202247191011235 | 4.434782608695652 | 6/6 | 6/6 |
| english | 5 | 45 | 216 | 216 | 0.20833333333333334 | 0.20833333333333334 | 1.25 | 5/5 | 5/5 |
| code | 5 | 72 | 219 | 219 | 0.3287671232876712 | 0.3287671232876712 | 1.894736842105263 | 5/5 | 5/5 |
| mixed | 6 | 146 | 258 | 416 | 0.5658914728682171 | 0.35096153846153844 | 3.1739130434782608 | 6/6 | 5/6 |
| banglish | 4 | 45 | 120 | 120 | 0.375 | 0.375 | 1.9565217391304348 | 4/4 | 4/4 |
| numerals | 4 | 85 | 74 | 138 | 1.1486486486486487 | 0.6159420289855072 | 4.473684210526316 | 4/4 | 4/4 |

All 48 fixtures passed NFC round-trip. Exact original-text round-trip failed
on 6 fixtures because the tokenizer NFC-normalizes input: `bn-05`, `dc-04`,
`dc-05`, `dc-06`, `dc-07`, and `mx-02`.

### 7.3 Efficiency versus English

| Category | Tokens/char vs English |
| --- | --- |
| bengali_script | 5.165217391304347 |
| conjunct | 5.036065573770492 |
| diacritic | 5.19493670886076 |
| punctuation | 4.184615384615385 |
| english | 1.0 |
| code | 1.5780821917808217 |
| mixed | 2.7162790697674417 |
| banglish | 1.7999999999999998 |
| numerals | 5.513513513513513 |

On this fixture set, Bengali script used about 5.17 times as many tokens per
character as English. That is an efficiency gap. It is not, by itself, a
reason to replace the Qwen2.5 tokenizer during open-weight adaptation.

### 7.4 Representative fixture notes

- `en-01` `Hello, world!` used 4 tokens: `Hello`, `,`, ` world`, `!`.
- `bn-03` `বাংলাদেশের রাজধানী ঢাকা।` used 25 tokens for 24 characters and 3
  words. Pieces split inside Bengali characters at the byte level.
- `cj-01` `ক্ষ` used 3 tokens for 3 characters. The conjunct was not one token.
- `cd-01` kept indentation as tokens, including a 3-space piece and a newline.
- `nm-01` Bengali digits `১২ + ৮ = ২০` used 14 tokens. `nm-02` ASCII
  `12 + 8 = 20` used 9 tokens.
- `dc-06` combining `e` + acute decoded to NFC `café`.
- `mx-05` kept the ZWJ character through NFC round-trip.
- `mx-06` kept the ZWNJ character through NFC round-trip.

Punctuation fixtures mixed Bengali danda, question mark, quotes, commas, and
English dashes. All 6 punctuation fixtures round-tripped exactly.

## 8. Custom tokenizer recommendation

Label: `custom_tokenizer_not_required_for_qwen_adaptation`

This label is preliminary. It is not a TK-17 freeze.

Measured basis:

- NFC round-trip passed for every required-category fixture.
- Bengali-script totals were 99 tokens and 254 UTF-8 bytes.
- Conjunct totals were 128 tokens and 336 UTF-8 bytes.
- Neither Bengali-script nor conjunct totals exceeded UTF-8 byte counts.
- The current live model and the planned 7B base use the same tokenizer.

Decision for this step:

- Do not build a custom tokenizer now.
- Keep the Qwen2.5 tokenizer if RIKE-AI adapts Qwen2.5-7B-Instruct.
- Do not swap that tokenizer after training without embedding and retraining
  analysis.
- Revisit a custom tokenizer in TK-01–TK-18 if Phase 2 chooses from-scratch
  training, or if later fertility and fragmentation measurements justify the
  compatibility cost.

The Bengali efficiency gap remains open evidence for TK-09 and TK-10. It does
not change the preliminary adaptation recommendation.

## 9. Files for this step

- `docs/TOKENIZATION.md` (this document)
- `data/eval/tokenizer_fixtures.json`
- `data/eval/tokenizer_prompt15_results.json`
- `training/eval_tokenizer.py`
- `training/tokenizer/vendor/qwen2.5/tokenizer.json`
- `training/tokenizer/vendor/qwen2.5/tokenizer_config.json`
- `training/tokenizer/vendor/qwen2.5/SOURCE.md`
- `tests/test_tokenizer_prompt15.py`
- `package.json` (`test:tokenizer` script)

## 10. Commands

```text
python training/eval_tokenizer.py
python -m unittest tests.test_tokenizer_prompt15
npm run test:tokenizer
npm run test:auth
npm run check:schema
npx tsc --noEmit
npm run build
```

## 11. Acceptance outcomes

| ID | Result | Evidence |
| --- | --- | --- |
| P15-01 | Pass | 48 fixtures. Required categories have 5, 6, 7, 6, 5, 5, and 6 fixtures. Extra categories have 4 and 4. |
| P15-02 | Pass | Encode/decode used vendored local files. Eval script records 0 hosted AI API calls. |
| P15-03 | Pass | Result file has 48 rows, one per fixture. |
| P15-04 | Pass | NFC round-trip recorded for every fixture: 48/48. Exact round-trip recorded: 42/48. |
| P15-05 | Pass | Section 7.2 and 7.3 record category efficiency and English comparison. |
| P15-06 | Pass | Result file and this document both use `custom_tokenizer_not_required_for_qwen_adaptation`. |
| P15-07 | Pass | Section 15 records the command outcomes. |
| P15-08 | Pass | Counts, hashes, and sizes above come from the result file or commands run in this step. |
| P15-09 | Pass | No chat-provider code changed. No hosted AI key added. |

## 12. Cost and resource record

- Paid services used: none. Cost: 0.
- Cloud GPU or Colab: not used.
- Model inference calls: 0.
- Hosted AI API calls: 0.
- Network use: tokenizer-file download only, from Hugging Face Hub, for
  `Qwen/Qwen2.5-1.5B-Instruct` and `Qwen/Qwen2.5-7B-Instruct`.
- Downloaded bytes: 22975244. That is
  (`tokenizer.json` 7031645 + `tokenizer_config.json` 7305 + `vocab.json`
  2776833 + `merges.txt` 1671839) for each of the two repositories.
- New Python packages installed: none. `tokenizers` 0.23.3 and
  `huggingface_hub` 2.7.0 were already present.
- Vendored files kept in the repo: `tokenizer.json` 7031645 bytes and
  `tokenizer_config.json` 7305 bytes.
- Wall-clock duration of this step was not measured. No duration is claimed.

## 13. Known limitations

- This is a preliminary fixture study, not TK-01–TK-18.
- 48 hand-written fixtures are not a corpus benchmark.
- Token counts exclude chat special tokens such as `<|im_start|>`.
- The eval script uses Hugging Face `tokenizers`, not Ollama's internal
  encoder. The local GGUF vocabulary matched the official vocab for IDs
  0–151664, but Ollama encode/decode was not executed as a second encoder.
- Reply quality was not measured.
- Hermes 3 / Llama 3.1 tokenizer encode comparison was not run.
- A from-scratch custom tokenizer was not trained, so this step cannot say
  how much fertility a new tokenizer would save.
- `docs/` still lacks completed artifacts for some earlier Phase 1 prompts.
  This step did not recreate those missing steps.
- The repository is still not a Git repository, so this step cannot show a
  Git diff.

## 14. Security and privacy implications

- Fixtures are public test strings. They are not user chats.
- The eval path does not send text to a hosted model.
- Tokenizer files are public Apache-2.0 artifacts. They contain no user data.
- Future token-budget logs must not store full private prompts.
- Dormant hosted-provider maps remain in `src/lib/ai/provider.ts`. This step
  did not enable them. `resolveProvider()` still returns local Ollama.
- NFC normalization can change stored text relative to user input. Context
  assembly must not assume byte-identical round-trip for non-NFC text.

## 15. Test commands and outcomes

All commands ran from the project root on 2026-12-28.

| Check | Exact command | Outcome |
| --- | --- | --- |
| Tokenizer measurement | `python training/eval_tokenizer.py` | Exit 0. 48 fixtures measured. Recommendation `custom_tokenizer_not_required_for_qwen_adaptation`. |
| Tokenizer unit tests | `python -m unittest tests.test_tokenizer_prompt15` | Exit 0. 6 tests, OK. |
| Tokenizer npm script | `npm run test:tokenizer` | Exit 0. 6 tests, OK. |
| Auth regression | `npm run test:auth` | Exit 0. 5 tests passed. Node warned that `package.json` has no `"type": "module"`. |
| Schema contract | `npm run check:schema` | Exit 0. `Schema contract passed: 10 tables have RLS; tenant keys and metadata-only storage checks present.` |
| TypeScript | `npx tsc --noEmit` | Exit 0. |
| Production build | `npm run build` | Exit 0. Compiled successfully in 36.9s. 20 routes generated. |

`npm run lint` was not rerun. The repository audit already recorded 2
pre-existing lint errors. This step did not change application TypeScript.

## 16. Next-prompt readiness

Prompt 16 is context window and conversation assembly. It can use:

- tokenizer path `training/tokenizer/vendor/qwen2.5/tokenizer.json`
- measured category costs in `data/eval/tokenizer_prompt15_results.json`
- the NFC round-trip rule recorded here

Prompt 16 should count tokens with this tokenizer, not with character length.
It should keep the live Ollama path unchanged. Prompt 32 completed TK-01–TK-18
and kept this tokenizer. See `docs/TOKENIZER_RESEARCH.md`.

## 17. End-of-prompt report

### Files changed

- Added `docs/TOKENIZATION.md`
- Added `data/eval/tokenizer_fixtures.json`
- Added `data/eval/tokenizer_prompt15_results.json`
- Added `training/eval_tokenizer.py`
- Added `training/tokenizer/vendor/qwen2.5/tokenizer.json`
- Added `training/tokenizer/vendor/qwen2.5/tokenizer_config.json`
- Added `training/tokenizer/vendor/qwen2.5/SOURCE.md`
- Added `tests/test_tokenizer_prompt15.py`
- Updated `package.json` with `test:tokenizer`

No chat route, provider, UI, or training-data file changed.

### Behavior delivered

- Local tokenizer measurement for Bengali script, conjuncts, diacritics,
  punctuation, English, code, mixed text, Banglish, and numerals.
- Recorded token efficiency and NFC / exact round-trip integrity.
- Preliminary recommendation: keep the Qwen2.5 tokenizer for adaptation. Do
  not build a custom tokenizer in this step.

### Tests

See section 15. Tokenizer tests, auth tests, schema check, typecheck, and
production build passed.

### Known limitations

See section 13.

### Security and privacy

See section 14.

### Cost

See section 12. Paid cost: 0.

### Next prompt

Prompt 16: context window and conversation assembly.

## 18. Unicode normalization design

Prompt 36 records the Unicode normalization and round-trip contract in
`docs/UNICODE_NORMALIZATION.md`. The tokenizer applies NFC internally;
ZWJ/ZWNJ, selected nukta/conjunct sequences, emoji, and control fixtures are
measured there. This does not rewrite stored message text.

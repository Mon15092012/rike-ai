# RIKE-AI — Training data format and pipeline

Date: 2026-12-28
Step: 34 (Training data format and pipeline)
Status: Measurement and recorded tests complete. Decision: `pipeline_ready`.

Sources: `RIKE-AI-FINAL-MASTER-DEVELOPMENT-PLAN.docx`,
`training/build_sft_data.py`, `training/prepare_licensed.py`,
`training/finetune_colab.py`, `docs/DATASET_GOVERNANCE.md`,
`docs/adr/ADR-004-data-and-training-plane.md`,
`docs/adr/ADR-008-tokenizer.md`, `data/processed/build_report.txt`.

Hard rules kept in this step:

- No third-party AI inference or agent API.
- Do not invent results, prices, availability, or durations.
- Do not add model-written training answers.
- Do not rebuild or reshuffle the current train and validation files.
- Do not swap the live Qwen2.5 tokenizer.
- Prompt 29, Prompt 31, and Prompt 33 were not started.

## 1. Current pipeline facts

These facts were read from the repository before this step measured the
pipeline.

| Fact | Current value | Source |
| --- | --- | --- |
| Train file | `data/train.jsonl`, 109255163 bytes | local file check |
| Validation file | `data/validation.jsonl`, 12066509 bytes | local file check |
| Held-out eval file | `data/eval/eval_full.jsonl`, 12168046 bytes | local file check |
| Build report | train 58078; validation 6454; eval held out 6190 | `data/processed/build_report.txt` |
| Split method | shuffle seed 42, 90/10 after eval hold-out | `training/build_sft_data.py` |
| Chat fields | `id`, `source`, `lang`, `messages` | first local train row |
| Packed sequences | none | repository listing |
| Dataset fingerprints | none | repository listing |
| Streaming packed loader | none | repository listing |
| Training max sequence | 1024 | `training/finetune_colab.py` |
| Live tokenizer | vendored Qwen2.5 | `docs/adr/ADR-008-tokenizer.md` |

## 2. Documented schemas

### 2.1 Chat example

Each train, validation, and test row is one JSON object:

- `id`: non-empty string, unique inside its split
- `source`: non-empty string
- `lang`: non-empty string
- `messages`: non-empty array of `{role, content}`
- `role` is one of `system`, `user`, `assistant`
- `content` is a string
- at least one `user` message and one `assistant` message

### 2.2 Packed sequence

Each packed row is one JSON object:

- `pack_id`: non-empty string
- `split`: `train`, `validation`, or `test`
- `input_ids`: array of token ids
- `labels`: array of the same length; prompt tokens use `-100`
- `token_count`: length of `input_ids`
- `example_ids`: source chat ids packed into the row
- `truncated_examples`: count of source examples cut to `max_seq_len`

### 2.3 Manifest

The committed manifest records schema version, tokenizer hash, source file
fingerprints, row counts, pack counts, shard counts, leakage counts, and
config. It does not store chat text.

## 3. Pre-stated pipeline plan

1. Validate every local train, validation, and test row against the chat
   schema.
2. Treat `data/eval/eval_full.jsonl` as the test split. Do not train on it.
3. Keep the current train and validation files. Do not reshuffle them.
4. Measure leakage three ways: shared `id`, shared normalized
   user-plus-assistant text, and eval ids still present in train or
   validation.
5. If any leakage count is above 0, keep the original split files unchanged.
   Drop overlapping validation rows that match train content, then drop
   overlapping test rows that match remaining train or validation content.
   Pack only the filtered views. If filtered leakage is still above 0, label
   `leakage_fix_required`.
6. Render each example with the Qwen chat tokens already used by the live
   assembler: `<|im_start|>` and `<|im_end|>`. Do not add a generation
   prompt. Encode with the vendored Qwen2.5 tokenizer and
   `add_special_tokens=false`.
7. Mask system and user tokens in `labels` with `-100`. Keep assistant
   tokens as labels.
8. Sort each split by `id`, then pack without mixing splits.
9. Pack length is 1024, matching `training/finetune_colab.py`.
10. If one example is longer than 1024 tokens, keep the first 1024 tokens
    and count it as truncated.
11. Keep a final short pack. Do not pad packed rows.
12. Write deterministic shards: train 8, validation 2, test 2. Shard index
    is pack index modulo shard count.
13. Provide streaming loaders that read JSONL and packed shards one row at
    a time.
14. Record SHA-256 fingerprints for source files, packed shards, and the
    tokenizer.
15. Run the pipeline twice. The second run must reproduce the same
    fingerprints.
16. CI tests must pass without `data/train.jsonl`. Full-corpus checks run
    only when the local split files exist.

## 4. Pre-stated acceptance criteria

| ID | Criterion | Method | Pass condition |
| --- | --- | --- | --- |
| P34-01 | Criteria are frozen before measurement. | Read this document. | Section 4 exists before the pipeline result file is written. |
| P34-02 | Chat and packed schemas are documented and checked. | Validate fixtures and local splits. | Invalid fixture rows fail. Valid local rows pass, or the local-file gap is recorded. |
| P34-03 | Train, validation, and test splits are explicit. | Read the manifest. | Test split is the held-out eval file. Train and validation stay the current files. |
| P34-04 | Leakage is measured. | Compare ids and normalized texts across splits. | Manifest records the three leakage counts. A zero-leakage result is required to pack. |
| P34-05 | Packed sequences, shards, and streaming loaders work. | Run the pipeline and tests. | Packed rows stay inside 1024 tokens. Shard assignment is deterministic. Loaders stream rows. |
| P34-06 | Fingerprints are recorded and reproducible. | Hash sources and shards, then rerun. | Second run matches the first fingerprints. |
| P34-07 | Existing verified checks still pass. | Run the commands in section 8. | Listed commands exit 0. |
| P34-08 | No invented numbers. | Compare published counts with command output. | Every published count, hash, and duration comes from this step's code or recorded run. |

## 5. Out of scope

- Rebuilding `data/train.jsonl` or `data/validation.jsonl`
- Prompt 29 quality pipeline
- Prompt 31 English and code corpus assessment
- Prompt 33 model architecture research
- Prompt 35 pretraining prototype
- Live chat tokenizer swap
- Hosted AI APIs
- Model training

## 6. Measurement results

Published numbers come from `python training/dataset_pipeline.py`.
Result file: `data/eval/training_pipeline_results.json`.
Manifest: `data/dataset_pipeline_manifest.json`.

Inference calls: 0
Hosted AI API calls: 0
`pipeline_run_seconds`: 86.9688941000004
Fingerprint rerun: match

### 6.1 Split counts and fingerprints

| Split | Path | Rows | Bytes | SHA-256 |
| --- | --- | --- | --- | --- |
| train | `data/train.jsonl` | 58078 | 109255163 | `35fb5fe9faa212aae8d2795e3c269160e706da2f8b347d0e5d5d79546c4f54fa` |
| validation | `data/validation.jsonl` | 6454 | 12066509 | `72b6e868537728188e0609277a0c24bbf22e6363e9cf3a7bd3afa7c2c15047c9` |
| test | `data/eval/eval_full.jsonl` | 6190 | 12168046 | `a2ff5d9606f40bd5b72996175e65487a9ab3bcc76d1550df92c1cd970d5fd608` |

Tokenizer SHA-256:
`c0382117ea329cdf097041132f6d735924b697924d6f6fc3945713e96ce87539`

The original train and validation files were not rewritten. Filtered train
and validation hashes match the original files. Filtered test SHA-256 is
`cdce0f78cc16acec865ddafea670ccab07d6ac5162903701ce65df5b13fcaa77`.

### 6.2 Schema

All local train, validation, and test rows passed the chat schema. Invalid
fixture rows failed as required.

### 6.3 Leakage

Raw split files had no shared ids. They did share normalized
user-plus-assistant text:

| Pair | Shared content keys |
| --- | --- |
| train / validation | 0 |
| train / test | 56 |
| validation / test | 6 |

Raw leakage events: 62. Overlapping test rows: 57 train matches and 6
validation matches. Most train/test overlaps were TyDi QA rows whose text
also appeared in BQuAD.

The pipeline dropped 63 test rows. Filtered train stayed 58078. Filtered
validation stayed 6454. Filtered test became 6127. Filtered leakage events:
0.

### 6.4 Packing and shards

| Split | Filtered rows | Packs | Truncated examples | Packed tokens |
| --- | --- | --- | --- | --- |
| train | 58078 | 36482 | 8504 | 30766043 |
| validation | 6454 | 4070 | 933 | 3412887 |
| test | 6127 | 4192 | 1217 | 3496500 |

Train shards: 8. Validation shards: 2. Test shards: 2. Packed directory
size: 595534021 bytes. Packed shards stay gitignored.

### 6.5 Decision

Label: `pipeline_ready`

Raw files leaked content into the held-out test split. The pipeline kept
those original files, packed only filtered views, and recorded both raw
and filtered leakage.

## 7. Files for this step

- Added `docs/TRAINING_DATA_PIPELINE.md`
- Added `data/schemas/chat_example.schema.json`
- Added `data/schemas/packed_sequence.schema.json`
- Added `training/dataset_pipeline.py`
- Added `data/dataset_pipeline_manifest.json`
- Added `data/eval/training_pipeline_results.json`
- Added `tests/test_training_pipeline.py`
- Added `tests/fixtures/training_pipeline/`
- Added `scripts/check-training-pipeline.mjs`
- Updated `package.json`
- Updated `.github/workflows/ci.yml`
- Updated `scripts/run-phase1-tests.mjs`
- Updated `README.md`
- Updated `docs/FINE_TUNING.md`
- Updated `.gitignore` to ignore `data/packed/`
- Prettier also reformatted `tests/conversation-contract.test.mjs`
- Typecheck repair added an explicit row type in
  `src/app/api/v1/conversations/route.ts`

Original `data/train.jsonl`, `data/validation.jsonl`, and
`data/eval/eval_full.jsonl` were not rewritten. Live chat did not change.

## 8. Commands

```text
python training/dataset_pipeline.py
python training/dataset_pipeline.py
npm run check:training-pipeline
npm run test:training-pipeline
npm run test:tokenizer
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
| P34-01 | Pass. Sections 1–4 were written before the first pipeline run. |
| P34-02 | Pass. Local rows passed schema checks. Invalid fixtures failed. |
| P34-03 | Pass. Test split is `data/eval/eval_full.jsonl`. Train and validation stayed the current files. |
| P34-04 | Pass. Raw leakage was 62 events. Filtered leakage was 0. |
| P34-05 | Pass. Packed rows stayed inside 1024 tokens. Shards and streaming loaders ran. |
| P34-06 | Pass. Second pipeline run matched the first fingerprints. |
| P34-07 | Pass after format and typecheck repairs. See section 8.2. |
| P34-08 | Pass. Published counts, hashes, and durations come from the result file or recorded command output. |

## 8.2 Commands

All commands ran from the project root on 2026-12-28.

| Check | Exact command | Outcome |
| --- | --- | --- |
| Pipeline run | `python training/dataset_pipeline.py` | Exit 0. Decision `pipeline_ready`. Raw leakage 62. Filtered leakage 0. `pipeline_run_seconds=86.9689`. Fingerprint rerun match. |
| Pipeline check | `npm run check:training-pipeline` | Exit 0. `Training pipeline check passed.` |
| Pipeline tests | `npm run test:training-pipeline` | Exit 0. 8 tests, OK. Ran 8 tests in 0.993s. |
| Tokenizer tests | `npm run test:tokenizer` | Exit 0. 6 tests, OK. Ran 6 tests in 0.308s. |
| Tokenizer research tests | `npm run test:tokenizer-research` | Exit 0. 10 tests, OK. Ran 10 tests in 0.454s. |
| Governance check | `npm run check:dataset-governance` | Exit 0. 24 sources, 10 used, 13 excluded. |
| Governance tests | `npm run test:dataset-governance` | Exit 0. 6 tests passed. Duration 1385.495 ms. |
| Bengali corpus check | `npm run check:bengali-corpus` | Exit 0. Train bn 27450, validation bn 3048, csv 40. |
| Bengali corpus tests | `npm run test:bengali-corpus` | Exit 0. 5 tests passed. Duration 3444.1187 ms. |
| Phase 1 tests | `npm run test:phase1` | Exit 0. `Phase 1 tests passed.` 98 tests, including 8 training-pipeline tests. |
| Schema contract | `npm run check:schema` | Exit 0. |
| Memory schema contract | `npm run check:memory-schema` | Exit 0. |
| Attachment schema contract | `npm run check:attachment-schema` | Exit 0. |
| Format, first run | `npm run format:check` | Exit 1. Prettier reported `tests/conversation-contract.test.mjs`. This step did not edit that file before the check. |
| Format repair | `npx prettier --write tests/conversation-contract.test.mjs` | Exit 0. |
| Format, recorded re-run | `npm run format:check` | Exit 0. `All matched files use Prettier code style!` |
| Lint | `npm run lint` | Exit 0. |
| Typecheck, first run | `npm run typecheck` | Exit 2. `src/app/api/v1/conversations/route.ts(66,27): error TS7006: Parameter 'row' implicitly has an 'any' type.` This step did not edit that file before the check. |
| Typecheck repair | Added an explicit row type in `src/app/api/v1/conversations/route.ts`. | |
| Typecheck, recorded re-run | `npm run typecheck` | Exit 0. |
| Conversation contract | `npm run test:conversation-contract` | Exit 0. 6 tests passed. Duration 12.448 ms. |
| Production build | `npm run build` | Exit 0. Compiled successfully in 1766ms. TypeScript finished in 2.2s. 28 static pages. 32 routes. |

GitHub Actions was not executed in this step.

## 9. Cost and resource record

- Paid services used: none. Cost: 0.
- Cloud GPU or Colab: not used.
- Hosted AI API calls: 0.
- Local Ollama inference calls in this step: 0.
- New npm packages: none.
- New Python packages: none. `tokenizers` 0.23.3 was already present.
- Packed directory size: 595534021 bytes.
- One recorded pipeline timer: 86.9688941000004 seconds. The command also
  reran packing to compare fingerprints. The whole-step duration was not
  measured.

## 10. Known limitations

- 8504 train examples were truncated to 1024 tokens.
- Content leakage was measured on normalized user-plus-assistant text only.
- Near-duplicate passages with different answers were not treated as leaks.
- Prompt 29 quality and dedup work was not started.
- Packed shards are local and gitignored. CI checks committed fingerprints
  and fixture packing.
- GitHub Actions was not executed in this step.
- The repository is still not a Git repository.

## 11. Security and privacy implications

- Split files contain licensed training text and user CSV answers.
- Packed shards can reconstruct that text with the tokenizer. They stay
  gitignored and out of the chat path.
- The committed manifest stores hashes and counts, not chat text.
- No hosted tokenizer or training API was called.
- User CSV answers were not rewritten.

## 12. Next-prompt readiness

Prompt 35 is the pretraining prototype. It can stream
`data/packed/train` shards and must keep the test split unused for
training. Prompt 33 was not started.

## 13. End-of-prompt report

### Files changed

See section 7.

### Behavior delivered

- Documented chat and packed-sequence schemas.
- Measured train, validation, and test splits.
- Found raw content leakage into the test split and packed filtered views
  only.
- Wrote deterministic packed shards, streaming loaders, and fingerprints.
- Reproduced fingerprints on a second run.

### Tests

See section 8.2.

### Known limitations

See section 10.

### Security and privacy

See section 11.

### Cost

See section 9. Paid cost: 0.

### Next prompt

Prompt 35: pretraining prototype.

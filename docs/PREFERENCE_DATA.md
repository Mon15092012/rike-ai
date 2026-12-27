# RIKE-AI — Preference data and optimization

Date: 2026-12-28
Step: 42 (Preference data and optimization)
Revision scope: Design/preliminary study only. Final preference
optimization, if justified, is Prompt 101.
Status: Measurement and recorded tests complete. This study is preliminary.
Final preference optimization did not run.

Sources: `RIKE-AI-FINAL-MASTER-DEVELOPMENT-PLAN.docx`,
`docs/DATASET_GOVERNANCE.md`, `docs/PERSISTENT_MEMORY.md`,
`docs/THREAT_MODEL.md`, `docs/adr/ADR-004-data-and-training-plane.md`,
`data/dataset_inventory.json`, `data/SOURCES.md`,
`training/prepare_licensed.py`.

Hard rules kept in this step:

- No third-party AI inference or agent API.
- Do not invent results, prices, availability, or durations.
- Do not invent preference labels or human review outcomes.
- Do not capture live chat as preference data.
- Do not run final preference optimization.
- Do not swap the live chat model.
- Prompt 29, Prompt 31, Prompt 33, Prompt 37, Prompt 38, Prompt 39, and
  Prompt 41 were not started.

## 1. Current preference facts

These facts were read from the repository before this step measured
preference sources or ran the workflow checks.

| Fact | Current value | Source |
| --- | --- | --- |
| Python | 3.14.8 | local import check |
| Platform | Windows-10-10.0.19045-SP0 | local import check |
| `torch` | 2.16.0+cpu | local import check |
| CUDA available | false | `torch.cuda.is_available()` |
| CUDA device count | 0 | `torch.cuda.device_count()` |
| CPU count | 6 | `os.cpu_count()` |
| `transformers` | missing | local import check |
| `peft` | missing | local import check |
| `trl` | missing | local import check |
| `datasets` | present | local import check |
| Preference-pair files | 0 | local name search |
| OASST2 raw file | present | `data/raw/oasst2_all.messages.jsonl.gz` |
| OASST2 current use | rank-0 assistant paths only | `training/prepare_licensed.py` |
| OASST2 consent text in local files | absent | `data/dataset_inventory.json` |
| Legal review | not done | `docs/REQUIREMENTS.md` NFR-15 |
| Memory consent path | explicit consent required | `docs/PERSISTENT_MEMORY.md` |
| Live serving model | Ollama `qwen2.5:1.5b` | `docs/MODEL.md` |

## 2. Collection and review workflow

1. Collect a preference pair only after the person gives explicit consent
   for preference use. Record consent, lawful basis, source, and language.
2. Do not treat live chat, telemetry, or memory notes as preference labels.
3. Do not accept model-written chosen or rejected answers as human
   preference data.
4. Store every new pair as `pending` until a human reviewer accepts,
   rejects, or marks it unsafe.
5. A pair may enter the candidate pool only when consent is true, the
   reviewer accepted it, chosen and rejected differ, both answers are
   human-written, and no safety flag is set.
6. Unsafe preferred answers stay out of the candidate pool even if a
   collector marked them chosen.
7. Keep train, validation, and holdout splits separate. Do not use the
   SFT test split as preference holdout.
8. A withdrawal request removes the pair from the next candidate build.
9. Candidate pairs stay unused for training in this step.
10. Human oversight: a reviewer who did not write the pair checks consent,
    safety, and whether chosen is actually better for the stated prompt.
    Unresolved disagreements stay pending.

## 3. Pre-stated study plan

1. Freeze the preference schema and review rules before measurement.
2. Measure whether any local preference-pair file already exists.
3. Measure OASST2 rank fields in the local raw export. Count messages,
   ranked assistant replies, and parent groups with at least two ranked
   assistant replies. Do not write those texts into a training file.
4. Do not treat OASST2 ranks as approved RIKE-AI preference data in this
   step. Consent text is absent locally, legal review is not done, and
   the current permitted use is rank-0 SFT paths only.
5. Validate fixture pairs against the schema and review gates.
6. Compare PPO/RLHF, reward-model training, DPO, IPO, KTO, and ORPO
   against measured compute and measured lawful reviewed pair counts.
7. Record a decision. If lawful reviewed pairs are 0, or CUDA is
   unavailable, or `trl` is missing, do not run preference optimization.
8. Document reward-hacking, overfitting, and unsafe-capture controls.
9. Keep raw OASST2 and any future preference text out of Git unless a
   later approved dataset step versions them.
10. CI tests use fixtures only. They must not require the raw OASST2 file.

## 4. Pre-stated acceptance criteria

| ID | Criterion | Method | Pass condition |
| --- | --- | --- | --- |
| P42-01 | Criteria are frozen before measurement. | Read this document. | Section 4 exists before the result file is written. |
| P42-02 | The study is labeled preliminary. | Read docs and result file. | Both say preliminary and do not claim final preference optimization. |
| P42-03 | Collection is consent-aware. | Validate fixtures. | Missing consent fails. Explicit consent can pass later gates. |
| P42-04 | Review is required. | Validate fixtures. | Unreviewed pairs stay out of the candidate pool. |
| P42-05 | Unsafe capture is blocked. | Validate fixtures. | Unsafe chosen answers and silent live-chat capture fail. |
| P42-06 | OASST2 ranks are measured, not trained. | Count local rank fields. | Result records measured counts and `oasst2_used_as_preference_train=false`. |
| P42-07 | Methods are compared on measured constraints. | Read compute and pair counts. | Result records each method and the measured blockers. |
| P42-08 | Human oversight is documented. | Read section 2. | Section 2 records reviewer duties and pending disagreements. |
| P42-09 | No preference optimization ran. | Read result file. | `preference_optimization_ran=false`. |
| P42-10 | Existing verified checks still pass. | Run the commands in section 8. | Listed commands exit 0. |
| P42-11 | No invented numbers. | Compare published counts with command output. | Every published count, hash, and duration comes from this step's code or recorded run. |

## 5. Out of scope

- Final preference optimization in Prompt 101
- Prompt 105 DPO execution
- Live chat thumbs-up capture
- New paid annotator hiring
- Prompt 41 tool-call format
- Live chat model swap
- Hosted AI APIs
- Training on OASST2 ranks in this step

## 6. Measurement results

Published numbers come from `python training/preference_workflow.py`.
Result file: `data/eval/preference_data_results.json`.
Schema SHA-256: `96853eb389bc7f4032ff1fb65a9407802e3efe48b527c5c64e9fdf4a7837c0e8`.

This study is preliminary. Final preference optimization did not run.
Inference calls: 0
Hosted AI API calls: 0
CUDA available: false
`transformers` present: false
`trl` present: false
Existing preference-pair files: 0
Lawful reviewed pairs: 0
Live chat capture enabled: false
Study seconds: 10.251304499999605
Decision: `do_not_run_preference_optimization`

Fixture gates:

- Accepted: 1 (`valid_accepted.json`)
- Rejected: 6
- `missing_consent.json`: `consent required`
- `unreviewed.json`: `review not accepted`
- `unsafe_chosen.json`: `safety flags present`
- `identical_answers.json`: `chosen and rejected must differ`
- `model_written.json`: `human_written required`
- `live_chat_silent.json`: `live chat capture blocked`

OASST2 local raw measurement:

- Raw present: true
- Raw bytes: 75076341
- Messages: 208584
- Bengali/English messages: 85243
- Assistant messages with rank: 76636
- Parents with two ranked assistants: 28259
- Used as preference train data: false

Those OASST2 rank counts are not approved RIKE-AI preference pairs.
Consent text is absent locally. Legal review is not done. Current
permitted use stays rank-0 SFT paths.

Method comparison: PPO/RLHF, reward-model training, DPO, IPO, KTO, and
ORPO are all `suitable_now=false`. Recorded blockers for each method:
`cuda_unavailable`, `trl_missing`, `transformers_missing`,
`lawful_reviewed_pairs_zero`.

## 7. Files for this step

- Added `docs/PREFERENCE_DATA.md`
- Added `data/preference_schema.json`
- Added `training/preference_workflow.py`
- Added `data/eval/preference_data_results.json`
- Added `tests/test_preference_data.py`
- Added `tests/fixtures/preference/*.json`
- Added `scripts/check-preference-data.mjs`
- Updated `package.json`
- Updated `.github/workflows/ci.yml`
- Updated `scripts/run-phase1-tests.mjs`
- Updated `README.md`
- Format repair rewrote `src/app/api/account/delete/route.ts`,
  `src/app/api/admin/plans/route.ts`, and `src/lib/backend/errors.ts`
- Typecheck repair imported `isLoopbackUrl` in `src/lib/ai/gateway.ts`

Live chat, Qwen weights, and OASST2 SFT files were not changed.

## 8. Commands

```text
python training/preference_workflow.py
npm run check:preference-data
npm run test:preference-data
npm run check:sft-implementation
npm run test:sft-implementation
npm run check:distributed-training
npm run test:distributed-training
npm run check:pretrain-prototype
npm run test:pretrain-prototype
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
| P42-01 | Pass. Sections 1–4 were written before the study. |
| P42-02 | Pass. Docs and result file label the study preliminary. |
| P42-03 | Pass. Missing consent failed. The valid fixture passed. |
| P42-04 | Pass. The unreviewed fixture stayed out of the candidate pool. |
| P42-05 | Pass. Unsafe chosen and silent live-chat fixtures failed. |
| P42-06 | Pass. OASST2 rank counts recorded. Ranks unused as preference train data. |
| P42-07 | Pass. Six methods recorded as unsuitable now, with measured blockers. |
| P42-08 | Pass. Section 2 documents reviewer duties and pending disagreements. |
| P42-09 | Pass. `preference_optimization_ran=false`. |
| P42-10 | Pass after format and typecheck repairs. See section 8.2. |
| P42-11 | Pass. Published counts, hashes, and durations come from the result file or recorded command output. |

## 8.2 Commands

All commands ran from the project root on 2026-12-28.

| Check | Exact command | Outcome |
| --- | --- | --- |
| Study run | `python training/preference_workflow.py` | Exit 0. `preliminary=true`. `final_preference_optimization=false`. `schema_sha256=96853eb389bc7f4032ff1fb65a9407802e3efe48b527c5c64e9fdf4a7837c0e8`. `existing_preference_pair_file_count=0`. `lawful_reviewed_pairs=0`. `fixture_accepted=1`. `fixture_rejected=6`. `oasst2_raw_present=True`. `oasst2_messages=208584`. `oasst2_assistant_with_rank=76636`. `oasst2_parents_with_two_ranked_assistants=28259`. `oasst2_used_as_preference_train=False`. `preference_optimization_ran=False`. `decision=do_not_run_preference_optimization`. `study_seconds=10.251304499999605`. Command wall time 11412 ms. |
| Preference check | `npm run check:preference-data` | Exit 0. `Preference data check passed: decision do_not_run_preference_optimization, fixtures accepted 1.` Re-run after the docs fill: exit 0. |
| Preference tests | `npm run test:preference-data` | Exit 0. 4 tests, OK. Ran 4 tests in 0.020s. Re-run after the docs fill: exit 0, 4 tests, 0.016s. |
| SFT check | `npm run check:sft-implementation` | Exit 0. `SFT implementation check passed: steps 20, stopped_early false.` |
| SFT tests | `npm run test:sft-implementation` | Exit 0. 4 tests, OK. Ran 4 tests in 3.967s. |
| Distributed check | `npm run check:distributed-training` | Exit 0. `Distributed training check passed: baseline_match true, ddp true, fsdp false.` |
| Distributed tests | `npm run test:distributed-training` | Exit 0. 4 tests, OK. Ran 4 tests in 4.104s. |
| Prototype check | `npm run check:pretrain-prototype` | Exit 0. `Pretraining prototype check passed: steps 20, resume_ok true.` |
| Prototype tests | `npm run test:pretrain-prototype` | Exit 0. 4 tests, OK. Ran 4 tests in 4.128s. |
| Pipeline check | `npm run check:training-pipeline` | Exit 0. `Training pipeline check passed.` |
| Pipeline tests | `npm run test:training-pipeline` | Exit 0. 8 tests, OK. Ran 8 tests in 0.964s. |
| Tokenizer tests | `npm run test:tokenizer` | Exit 0. 6 tests, OK. Ran 6 tests in 0.309s. |
| Tokenizer research tests | `npm run test:tokenizer-research` | Exit 0. 10 tests, OK. Ran 10 tests in 0.378s. |
| Governance check | `npm run check:dataset-governance` | Exit 0. 24 sources, 10 used, 13 excluded. |
| Governance tests | `npm run test:dataset-governance` | Exit 0. 6 tests passed. Duration 1380.087 ms. |
| Bengali corpus check | `npm run check:bengali-corpus` | Exit 0. Train bn 27450, validation bn 3048, csv 40. |
| Bengali corpus tests | `npm run test:bengali-corpus` | Exit 0. 5 tests passed. Duration 3338.8487 ms. |
| Phase 1 tests | `npm run test:phase1` | Exit 0. `Phase 1 tests passed.` 114 tests, including 4 preference-data tests. Nested preference suite ran 4 tests in 0.015s. |
| Schema contract | `npm run check:schema` | Exit 0. |
| Memory schema contract | `npm run check:memory-schema` | Exit 0. |
| Attachment schema contract | `npm run check:attachment-schema` | Exit 0. |
| Format, first run | `npm run format:check` | Exit 1. Prettier reported `src/app/api/account/delete/route.ts`, `src/app/api/admin/plans/route.ts`, and `src/lib/backend/errors.ts`. |
| Format repair | `npx prettier --write src/app/api/account/delete/route.ts src/app/api/admin/plans/route.ts src/lib/backend/errors.ts` | Exit 0. |
| Format, recorded re-run | `npm run format:check` | Exit 0. `All matched files use Prettier code style!` |
| Lint | `npm run lint` | Exit 0. |
| Typecheck, first run | `npm run typecheck` | Exit 2. `src/lib/ai/gateway.ts(58,21): error TS2304: Cannot find name 'isLoopbackUrl'.` |
| Typecheck repair | Imported `isLoopbackUrl` in `src/lib/ai/gateway.ts`. | |
| Typecheck, recorded re-run | `npm run typecheck` | Exit 0. |
| Production build | `npm run build` | Exit 0. Compiled successfully in 19.8s. TypeScript finished in 2.9s. 28 static pages. |

GitHub Actions was not executed in this step.

## 9. Cost and resource record

- Paid services used: none. Cost: 0.
- Cloud GPU or Colab: not used.
- Hosted AI API calls: 0.
- Local Ollama inference calls in this step: 0.
- New npm packages: none.
- New Python packages: none.
- OASST2 raw bytes read for counting: 75076341.
- Study timer: 10.251304499999605 seconds.
- Whole-step duration was not measured.

## 10. Known limitations

- No lawful reviewed preference pairs exist yet.
- OASST2 ranks were counted only. They were not approved as preference data.
- Legal review is not done.
- CUDA, `transformers`, and `trl` are unavailable, so no method ran.
- Prompt 41 was not started.
- Final preference optimization remains Prompt 101.
- CI tests use fixtures and the committed result file. They do not require
  the raw OASST2 export.
- GitHub Actions was not executed in this step.
- The repository is still not a Git repository.

## 11. Security and privacy implications

- Preference pairs can contain personal prompt and answer text.
- Silent live-chat capture is blocked.
- Missing consent and missing review keep pairs out of the candidate pool.
- OASST2 raw text stays gitignored. The committed result stores counts only.
- No hosted training or inference API was called.
- The live Ollama model was not replaced.

## 12. Next-prompt readiness

Prompt 43 is reasoning and mathematics evaluation. Prompt 41 was not
started. Final preference optimization remains Prompt 101 and still needs
lawful reviewed pairs plus a later compute decision.

## 13. End-of-prompt report

### Files changed

See section 7.

### Behavior delivered

- Designed a consent-aware collection and human review workflow.
- Validated fixture gates for consent, review, safety, and live-chat capture.
- Measured local OASST2 rank fields without training on them.
- Compared PPO/RLHF, reward-model, DPO, IPO, KTO, and ORPO against measured
  compute and pair counts.
- Recorded decision `do_not_run_preference_optimization`.

### Tests

See section 8.2.

### Known limitations

See section 10.

### Security and privacy

See section 11.

### Cost

See section 9. Paid cost: 0.

### Next prompt

Prompt 43: reasoning and mathematics evaluation. Prompt 41 was not started.

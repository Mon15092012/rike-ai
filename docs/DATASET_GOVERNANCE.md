# RIKE-AI — Dataset governance and sourcing

Date: 2026-12-28
Step: 28 (Dataset governance and sourcing)
Status: Implementation and recorded tests complete.

Sources: `RIKE-AI-FINAL-MASTER-DEVELOPMENT-PLAN.docx`, `data/SOURCES.md`,
`training/download_sources.py`, `training/prepare_licensed.py`,
`training/build_sft_data.py`, `datasets/english/README.md`,
`docs/adr/ADR-004-data-and-training-plane.md`.

Hard rules kept in this step:

- No third-party AI inference or agent API.
- Do not invent results, prices, availability, or durations.
- Do not invent a license. Record a license only from a local file or a
  fetched source page.
- Exclude sources with unclear rights.
- Do not use model-written training answers.
- Prompts 19, 21, 22, 25, 26, and 27 were not started.

## 1. Current data facts

These facts were read from the repository before this step changed code.

| Fact | Current value | Source |
| --- | --- | --- |
| Source list | `data/SOURCES.md` names used, unused, and rejected sources | `data/SOURCES.md` |
| Download date in source list | 2026-12-27 | `data/SOURCES.md` |
| Raw files present | 12 files under `data/raw/` | local directory listing |
| User CSV rows | 40 data rows | `data/my_examples.csv` recounted on 2026-12-28 |
| Built train/validation report | 58,078 train; 6,454 validation; 40 user rows kept | `data/processed/build_report.txt` |
| English synthetic rows | 10,271; `complete` false | `datasets/english/english_dataset_report.json` |
| Governance inventory | none | repository docs list |
| Legal review | not done | `docs/REQUIREMENTS.md` NFR-15 |

This step recounts the CSV and does not rebuild the training files. The
current CSV count matches the build-report user-row count.

## 2. Acquisition policy

1. A source may enter training only when license, permitted use,
   attribution, provenance, consent, collection date, PII risk, retention,
   and deletion process are recorded in `data/dataset_inventory.json`.
2. Unclear rights exclude the source.
3. Non-commercial licenses are excluded from product training.
4. Model-written, machine-translated, or AI-drafted answers are excluded.
5. User examples require the project owner's consent. The CSV is treated as
   owner-provided data.
6. Raw downloads stay in `data/raw/` and stay out of Git.
7. A deletion request removes the source rows from the next build and
   rebuilds train and validation files. Answers are not patched by hand.
8. English rule-based rows stay labeled `self-generated`. They are not
   human data. They are not in the current `data/train.jsonl` build.
9. Collection date is the recorded download or file date. This step does
   not invent a new download.
10. License values for used public sources come from fetched source pages
    or local license files. A license that was not re-verified stays
    excluded.
11. Wikipedia or other passage text inside a QA set needs legal review even
    when the dataset card states a dataset license.
12. Tokenizer files are not training data.

## 2.1 Domain coverage

| Domain | Used sources | Gap |
| --- | --- | --- |
| Bengali | OASST2, TyDi QA, Aya original-annotations, BQuAD, BanglaQuAD, user CSV | Banglish, typos, and follow-ups must come from the user CSV. |
| English | OASST2, Dolly, GSM8K, MBPP, TyDi QA, Aya, user CSV, English synthetic set | English synthetic set is incomplete and not in the current SFT build. |
| Code | MBPP; English synthetic code rows | Current SFT train files include MBPP only. |
| Math | GSM8K; English synthetic math rows | Current SFT train files include GSM8K only. |
| General knowledge | OASST2, Dolly, TyDi QA, Aya, BQuAD, BanglaQuAD, user CSV, English synthetic set | No separate encyclopedia dump is used. |

## 3. Pre-stated acceptance criteria

| ID | Criterion | Method | Pass condition |
| --- | --- | --- | --- |
| P28-01 | Every used source has the required governance fields. | Run the governance check. | Check exits 0. Each used source has license, permitted use, attribution, provenance, consent, collection date, PII risk, retention, and deletion. |
| P28-02 | Inventory covers Bengali, English, code, math, and general knowledge. | Read the inventory domains. | Each domain has at least one recorded source or an explicit gap. |
| P28-03 | Sources with unclear rights are excluded. | Read excluded and rejected rows. | Those sources are marked excluded. They are not in the used-for-training set. |
| P28-04 | License values match recorded source pages or local source notes. | Compare inventory licenses with fetched pages and `data/SOURCES.md`. | Each used-source license matches a recorded source. |
| P28-05 | Built train sources are a subset of the used inventory. | Count `source` labels in `data/train.jsonl`. | Every train label maps to a used inventory id. |
| P28-06 | Model-written sources stay out of training. | Check excluded CoT file and train labels. | Train labels do not include the excluded CoT source. |
| P28-07 | Existing verified checks still pass. | Run the commands in section 8. | Listed commands exit 0. |
| P28-08 | No invented numbers. | Compare published counts with command output. | Every published count and test outcome comes from this step's code or recorded run. |

## 4. Out of scope

- Prompt 29 dataset quality and deduplication
- Rebuilding train or validation files
- A new download of source datasets
- Legal counsel review
- Hosted AI APIs

## 5. Measurement results

Recorded on 2026-12-28 from local files and command output.

| ID | Result |
| --- | --- |
| P28-01 | Pass. `npm run check:dataset-governance` exited 0. Inventory has 24 sources. Every source has the required fields. |
| P28-02 | Pass. Domain coverage records Bengali, English, code, math, and general knowledge, each with used sources and a gap note. |
| P28-03 | Pass. 13 sources are excluded. Used sources do not have `rights_status` `unclear` or license `not_independently_verified`. |
| P28-04 | Pass. Used public-source licenses match fetched pages or local license files: OASST2 Apache-2.0, Dolly CC BY-SA 3.0, GSM8K MIT, MBPP CC-BY-4.0, TyDi QA Apache-2.0, Aya Apache-2.0, BQuAD MIT, BanglaQuAD MIT. User CSV is `owner-provided`. English synthetic set is `project-original`. |
| P28-05 | Pass. `data/train.jsonl` has 58,078 rows. Labels: aya 2469, banglaquad 14725, bquad 9884, dolly 13489, gsm8k 6718, mbpp 418, oasst2 4840, tydiqa 5497, user 38. `data/validation.jsonl` has 6,454 rows. Labels: aya 285, banglaquad 1627, bquad 1128, dolly 1506, gsm8k 755, mbpp 46, oasst2 517, tydiqa 588, user 2. |
| P28-06 | Pass. Train and validation labels do not include CoT. Local `cot_bangla.jsonl` recount: 22 rows, all `drafted_by=claude`. `download_sources.py` no longer lists that file. |
| P28-07 | Pass after one typecheck re-run. See section 8. |
| P28-08 | Pass. Published counts come from the recorded commands and file recounts in this step. |

Other measured facts:

- `data/my_examples.csv`: 40 data rows.
- `data/processed/build_report.txt`: user rows kept 40; licensed rows 66083; duplicates removed 1591; train 58078; validation 6454; eval held out 6190.
- English synthetic set: 10,271 rows, all `self-generated`. `complete` is false.
- Check output: `Dataset governance check passed: 24 sources, 10 used, 13 excluded.`

## 6. Files for this step

- Added `docs/DATASET_GOVERNANCE.md`
- Added `data/dataset_inventory.json`
- Added `scripts/check-dataset-governance.mjs`
- Added `tests/dataset-governance.test.mjs`
- Updated `data/SOURCES.md`
- Updated `training/download_sources.py`
- Updated `package.json`
- Updated `.github/workflows/ci.yml`
- Updated `README.md`
- Updated `docs/REQUIREMENTS.md`
- Updated `docs/FINE_TUNING.md`

## 7. Cost and resource record

- Paid services used: none. Cost: 0.
- Cloud GPU or Colab: not used.
- Hosted AI API calls: 0.
- Local Ollama inference calls in this step: 0.
- New npm packages: none.
- New dataset downloads in this step: none.
- Public license pages were fetched for verification. No price is recorded
  for those fetches.
- Wall-clock duration of the whole step was not measured. No duration is
  claimed for the step as a whole.
- `npm run build` reported `Compiled successfully in 1713ms`. TypeScript
  finished in 2.4s. 28 static pages. 32 routes.

## 8. Commands

All commands ran from the project root on 2026-12-28.

| Check | Exact command | Outcome |
| --- | --- | --- |
| Governance check | `npm run check:dataset-governance` | Exit 0. `Dataset governance check passed: 24 sources, 10 used, 13 excluded.` Train 58078. Validation 6454. English 10271. |
| Governance tests | `npm run test:dataset-governance` | Exit 0. 6 tests passed. Duration 1385.5708 ms. |
| Phase 1 tests | `npm run test:phase1` | Exit 0. `Phase 1 tests passed.` 80 tests. |
| Schema contract | `npm run check:schema` | Exit 0. |
| Memory schema contract | `npm run check:memory-schema` | Exit 0. |
| Attachment schema contract | `npm run check:attachment-schema` | Exit 0. |
| Format | `npm run format:check` | Exit 0. `All matched files use Prettier code style!` |
| Lint | `npm run lint` | Exit 0. |
| Typecheck, first run | `npm run typecheck` | Exit 1. `src/app/api/chat/stream/route.ts(224,21): error TS2554: Expected 1 arguments, but got 0.` This step did not edit that file. |
| Typecheck, immediate re-run | `npx tsc --noEmit --pretty false` | Exit 0. |
| Typecheck, recorded re-run | `npm run typecheck` | Exit 0. |
| Streaming transport | `npm run test:streaming-transport` | Exit 0. 4 tests passed. Duration 34.7539 ms. |
| Production build | `npm run build` | Exit 0. Compiled successfully in 1713ms. TypeScript finished in 2.4s. 28 static pages. 32 routes. |

GitHub Actions was not executed in this step.

## 9. Known limitations

- Legal counsel review is not done.
- TyDi QA, Dolly, BQuAD, and BanglaQuAD can contain Wikipedia or other
  passage text. Dataset licenses were verified. Passage copyright still
  needs legal review.
- BQuAD and BanglaQuAD README files do not name the passage source. This
  step did not match passages to Wikipedia pages.
- Consent forms for public datasets are not in the local files.
- No automated PII scan was run.
- No automated deletion job exists.
- Rejected source license pages were not all re-fetched. Those sources stay
  excluded.
- BanglaRQA license re-check failed: GitHub LICENSE and repository lookups
  returned HTTP 404. Hugging Face README fetch returned HTTP 401.
- A residual local `data/raw/cot_bangla.jsonl` may still exist. It is not
  downloaded by the current script and is not in train files.
- English synthetic set is incomplete and is not in `data/train.jsonl`.
- CI governance checks do not require gitignored train files. Local runs
  checked those files because they were present.
- The first `npm run typecheck` failed. Later typecheck runs passed. The
  cause of the first failure was not identified.
- GitHub Actions was not executed.

## 10. Security and privacy implications

- Raw training files stay in `data/raw/` and stay out of Git.
- OASST2 and Aya can contain personal text or annotator identifiers.
- User CSV rows were not scanned for personal data.
- The inventory records PII risk. It does not remove personal text.
- No third-party AI inference or agent API was added.
- Governance checks read local inventory and train labels. They do not send
  dataset text to a hosted model.

## 11. Next-prompt readiness

Prompt 29 is dataset quality and deduplication. This step did not start it.

Ready inputs for that step:

- used source labels in train and validation files
- excluded source list
- inventory retention and deletion fields
- measured train, validation, CSV, and English counts

Still open for later data work:

- legal review
- PII scan
- deletion job
- English dataset completion
- Prompt 29 quality and dedup measurements

## 12. Follow-up regression audit

The governance check and test were rerun during the later tokenizer sequence
audit. The standalone checker passed. Its unit test now checks the CLI entry
point contract directly instead of spawning a nested Node process, which is
denied with `EPERM` in this Windows sandbox.

| Exact command | Outcome |
| --- | --- |
| `npm.cmd run check:dataset-governance` | Exit 0. 24 sources, 10 used, 13 excluded. |
| `npm.cmd run test:dataset-governance` | Exit 0. 6 tests passed. |

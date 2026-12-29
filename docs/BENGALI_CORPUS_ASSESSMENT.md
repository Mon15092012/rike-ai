# RIKE-AI — Bengali corpus assessment

Date: 2026-12-28
Step: 30 (Bengali corpus assessment)
Status: Measurement and recorded tests complete.

Sources: `RIKE-AI-FINAL-MASTER-DEVELOPMENT-PLAN.docx`, `data/SOURCES.md`,
`data/dataset_inventory.json`, `docs/DATASET_GOVERNANCE.md`,
`data/train.jsonl`, `data/validation.jsonl`, `data/my_examples.csv`.

Hard rules kept in this step:

- No third-party AI inference or agent API.
- Do not invent results, prices, availability, or durations.
- Do not overstate coverage. A missing label is not counted as coverage.
- Do not add model-written or unlicensed answers to close a gap.
- Prompt 29 dataset quality and deduplication was not started.
- Prompts 19, 21, 22, 25, 26, and 27 were not started.

## 1. Current data facts

These facts were read from the repository before this step measured the
corpus.

| Fact | Current value | Source |
| --- | --- | --- |
| Used Bengali sources | OASST2, TyDi QA, Aya, BQuAD, BanglaQuAD, user CSV | `data/dataset_inventory.json` |
| Known gap note | Banglish, typos, and follow-ups must come from the user CSV | `data/SOURCES.md` |
| Train rows | 58,078 | Prompt 28 recorded count |
| Validation rows | 6,454 | Prompt 28 recorded count |
| User CSV rows | 40 | Prompt 28 recount |
| Dialect or region labels in inventory | none recorded | `data/dataset_inventory.json` |
| Bengali corpus assessment artifact | none | repository docs list |
| Prompt 29 quality pipeline | not started | master plan and this step |

## 2. Assessment axes

Each axis is assessed from local files only.

1. Standard Bengali: rows labeled `bn`, or user rows that contain Bengali
   script.
2. Regional variation: only if a source or row has a recorded region or
   dialect label. Absence of a label is recorded as unmeasured, not as
   coverage.
3. Spelling variation: measured only by recorded whole-token spelling
   pairs. No claim of full spelling coverage.
4. Transliteration / Banglish: Latin-script rows that are Bangla by label
   or by user CSV content with no Bengali script.
5. Code-switching: rows that contain both Bengali script and Latin letters.
6. Formal / informal registers: measured only by recorded markers such as
   আপনি / তুমি / তুই and English please / hey-style markers. No claim of
   full register coverage.
7. Domain diversity: source labels and, where present, recorded categories.
   QA, chat, instruction, math, and code are separate. A missing domain is
   a gap.

## 3. Pre-stated acceptance criteria

| ID | Criterion | Method | Pass condition |
| --- | --- | --- | --- |
| P30-01 | Criteria are frozen before measurement. | Read this document. | Section 3 exists before the measurement script writes results. |
| P30-02 | All seven axes are assessed. | Read the assessment artifact. | Each axis has a measured count or an explicit unmeasured/gap statement. |
| P30-03 | Counts come from local files. | Re-run the assessment script and tests. | Published counts match the recorded measurement output. |
| P30-04 | Coverage is not overstated. | Read gap and unmeasured fields. | Regional variation is not claimed unless a region label is measured. Missing axes stay gaps. |
| P30-05 | Improvement plan is lawful. | Read the plan. | Plan uses only inventory-used or owner-provided data. Excluded and unclear-rights sources stay excluded. No model-written answers. |
| P30-06 | Existing verified checks still pass. | Run the commands in section 8. | Listed commands exit 0. |
| P30-07 | No invented numbers. | Compare published counts with command output. | Every published count and test outcome comes from this step's code or recorded run. |

## 4. Out of scope

- Prompt 29 ingestion, dedup, and quality filtering
- Prompt 31 English and code corpus assessment
- Downloading new datasets
- Model-written gap filling
- Legal counsel review

## 5. Measurement results

Recorded on 2026-12-28 by `python training/assess_bengali_corpus.py`.
Artifact: `data/bengali_corpus_assessment.json`. System prompts were ignored.
No model was called.

| Split | Rows | bn | en | und |
| --- | --- | --- | --- | --- |
| Train | 58078 | 27450 | 30590 | 38 |
| Validation | 6454 | 3048 | 3404 | 2 |
| User CSV | 40 | not labeled | not labeled | 40 rows, lang not stored on CSV |

Train bn rows by source: banglaquad 14725, bquad 9884, tydiqa 2168, aya 649,
oasst2 24.

### Axis results

| Axis | Status | Measured result |
| --- | --- | --- |
| Standard Bengali | measured | Train bn 27450. Of those, 24801 are Bengali-script only. User CSV has 13 Bengali-script rows and 4 mixed-script rows. This is not a quality grade. |
| Regional variation | unmeasured | Train, validation, and CSV region-labeled rows: 0. Regional coverage is not claimed. |
| Spelling variation | partial token count | Train token counts: হয়েছে 6282 / হয়েছে 44; কি 6020 / কী 3619; করেছে 3318 / করছে 682; বাংলা 2665 / বাঙলা 21. Not a full spelling inventory. |
| Transliteration | measured proxy | Train bn Latin-only rows: 1. Validation bn Latin-only rows: 0. User CSV Latin-script rows: 23. Those 23 mix English and Banglish. |
| Code-switching | measured | Train bn mixed-script rows: 2648. Validation: 305. User CSV: 4. |
| Formal / informal registers | partial marker count | Train bn rows with আপনি-markers 160, তুমি-markers 81, তুই-markers 164. CSV: আপনি 2, তুমি 2, তুই 0. Not a full register label. |
| Domain diversity | measured by source | Train bn domains: reading_qa 26777, instruction 649, chat 24. No bn math or bn code source is in train. |

Other measured facts:

- Train bn rows with Bengali digits: 13765. Train bn rows with ASCII digits: 7289.
- User CSV follow-up marker rows: 6.
- User train rows are `lang=und`, so they are outside the bn count.

## 6. Gaps

- Regional variation is unmeasured. No dialect or region label exists.
- Bengali chat is small: 24 train OASST2 bn rows.
- bn-labeled train rows with Latin script only: 1.
- User CSV Latin-script rows mix English and Banglish.
- User train rows use `lang=und`.
- Reading QA dominates bn train rows: 26777 of 27450.
- No bn math or bn code source is in the train file.
- Register coverage is a pronoun-marker count only.
- Spelling coverage is four token pairs only.
- Reply quality in Bangla, Banglish, and mixed text is still unmeasured.

## 7. Lawful data improvement plan

1. Keep current used sources. Do not add excluded or unclear-rights sources.
2. Ask the project owner to add more `data/my_examples.csv` rows for
   Banglish, typos, follow-ups, informal and formal registers, and mixed
   Bengali-English. Do not rewrite those answers.
3. Add a new Bengali source only after `data/dataset_inventory.json` has
   license, permitted use, attribution, provenance, consent, collection
   date, PII risk, retention, and deletion, and the rights are clear.
4. Prefer licensed human Bengali chat over more reading-QA if a clear
   license is found. Do not use machine-translated or model-written chat.
5. Do not claim regional coverage until a licensed source records region or
   dialect labels.
6. Do not fill gaps with model-written answers.
7. Prompt 29 quality and dedup work can later measure duplicates and
   contamination. This step does not start that work.

Forbidden methods: model-written answers, machine-translated answers,
unclear-rights sources, non-commercial sources.

## 8. Commands

```text
python training/assess_bengali_corpus.py
npm run check:bengali-corpus
npm run test:bengali-corpus
npm run check:dataset-governance
npm run test:dataset-governance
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
| P30-01 | Pass. Section 3 was written before `python training/assess_bengali_corpus.py` ran. |
| P30-02 | Pass. All seven axes have a measured count or an explicit unmeasured statement. |
| P30-03 | Pass. `npm run check:bengali-corpus` recomputed the local files and exited 0. |
| P30-04 | Pass. Regional variation status is `unmeasured`. Region-labeled rows are 0. |
| P30-05 | Pass. The plan keeps excluded sources out and forbids model-written answers. |
| P30-06 | Pass after one format repair. See section 8.2. |
| P30-07 | Pass. Published counts come from the recorded measurement output. |

## 8.2 Commands

All commands ran from the project root on 2026-12-28.

| Check | Exact command | Outcome |
| --- | --- | --- |
| Measurement | `python training/assess_bengali_corpus.py` | Exit 0. Train 58078, bn 27450. Validation 6454, bn 3048. CSV 40. |
| Bengali corpus check | `npm run check:bengali-corpus` | Exit 0. `Bengali corpus check passed: train bn 27450, validation bn 3048, csv 40.` |
| Bengali corpus tests | `npm run test:bengali-corpus` | Exit 0. 5 tests passed. Duration 3407.9222 ms. |
| Governance check | `npm run check:dataset-governance` | Exit 0. 24 sources, 10 used, 13 excluded. |
| Governance tests | `npm run test:dataset-governance` | Exit 0. 6 tests passed. Duration 1355.7159 ms. |
| Phase 1 tests | `npm run test:phase1` | Exit 0. `Phase 1 tests passed.` 80 tests. |
| Schema contract | `npm run check:schema` | Exit 0. |
| Memory schema contract | `npm run check:memory-schema` | Exit 0. |
| Attachment schema contract | `npm run check:attachment-schema` | Exit 0. |
| Format, first run | `npm run format:check` | Exit 1. Prettier reported `src/components/auth/AccountSettings.tsx`. This step did not edit that file before the check. |
| Format repair | `npx prettier --write src/components/auth/AccountSettings.tsx` | Exit 0. |
| Format, recorded re-run | `npm run format:check` | Exit 0. `All matched files use Prettier code style!` |
| Lint | `npm run lint` | Exit 0. |
| Typecheck | `npm run typecheck` | Exit 0. |
| Streaming transport | `npm run test:streaming-transport` | Exit 0. 4 tests passed. Duration 35.3836 ms. |
| Production build | `npm run build` | Exit 0. Compiled successfully in 2.2s. TypeScript finished in 3.4s. 28 static pages. 32 routes. |

GitHub Actions was not executed in this step.

## 9. Files for this step

- Added `docs/BENGALI_CORPUS_ASSESSMENT.md`
- Added `data/bengali_corpus_assessment.json`
- Added `training/assess_bengali_corpus.py`
- Added `scripts/check-bengali-corpus.mjs`
- Added `tests/bengali-corpus.test.mjs`
- Updated `package.json`
- Updated `.github/workflows/ci.yml`
- Updated `README.md`
- Updated `data/SOURCES.md`
- Updated `docs/REQUIREMENTS.md`
- Prettier also reformatted `src/components/auth/AccountSettings.tsx`

## 10. Cost and resource record

- Paid services used: none. Cost: 0.
- Cloud GPU or Colab: not used.
- Hosted AI API calls: 0.
- Local Ollama inference calls in this step: 0.
- New npm packages: none.
- New dataset downloads in this step: none.
- Wall-clock duration of the whole step was not measured. No duration is
  claimed for the step as a whole.
- `npm run build` reported `Compiled successfully in 2.2s`. TypeScript
  finished in 3.4s. 28 static pages. 32 routes.

## 11. Known limitations

- Regional dialect coverage is unmeasured.
- Spelling counts cover four token pairs only.
- Register counts cover recorded pronouns only.
- CSV Latin-script rows are not split into English and Banglish.
- Mixed-script rows can include English names or code inside Bengali QA
  text. That count is not a Banglish conversation count.
- User train rows are `lang=und`.
- Prompt 29 quality and dedup was not started.
- Reply quality was not measured.
- Legal review is not done.
- GitHub Actions was not executed.
- The first format check failed on an unrelated file. A later format check
  passed after Prettier rewrote that file.

## 12. Security and privacy implications

- The assessment reads local train, validation, CSV, and inventory files.
- It does not send corpus text to a hosted model.
- User CSV and OASST2 rows can contain personal text. This step counted
  rows. It did not print row bodies into the report.
- No third-party AI inference or agent API was added.

## 13. Next-prompt readiness

Prompt 31 is English and code corpus assessment. This step did not start it.

Ready inputs:

- measured Bengali axis counts
- recorded gaps
- lawful improvement plan
- used and excluded source ids

Still open:

- Prompt 29 quality and dedup
- owner CSV additions
- any new licensed Bengali chat source
- reply-quality measurement

## 14. Follow-up regression audit

In the later tokenizer sequence audit, the Bengali check and test were
re-run on the current Windows sandbox. The old checker launched Python from
Node; sandbox process creation returned `EPERM`. The checker now compares
recorded row totals with local JSONL/CSV counts directly, and the test calls
that checker function without a nested process.

| Exact command | Outcome |
| --- | --- |
| `npm.cmd run check:bengali-corpus` | Exit 0. Train bn 27450, validation bn 3048, CSV 40. |
| `npm.cmd run test:bengali-corpus` | Exit 0. 5 tests passed. |

This follow-up does not change the training rows or assessment conclusions.

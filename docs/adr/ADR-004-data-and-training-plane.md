# ADR-004 — Data and training plane

Status: Accepted
Date: 2026-12-27
Scope: Data build, evaluation, training artifacts

## Context

Data work is offline Python tooling:

- `training/download_sources.py` and `prepare_licensed.py` build licensed
  human data.
- `training/build_sft_data.py` builds `data/train.jsonl` and
  `data/validation.jsonl`.
- `training/eval_base.py` runs a small local base-model check.
- `training/finetune_colab.py` and `finetune_rikeai.ipynb` are for planned
  Colab QLoRA training. They were not run in the audit.
- `datasets/english/pipeline/` is a rule-based synthetic English dataset
  pipeline.
- Measured artifacts: 58,078 train rows, 6,454 validation rows, 6,190 held-out
  eval rows, and 10,271 English rows (incomplete).

Known gaps: no Python lockfile, one hard-coded PDF path, an excluded source is
still in a download list, a user CSV answer has a placeholder, and the
English dataset is math-heavy. The data plane is not imported by the Next.js
runtime.

## Options

| Option | Pros | Cons |
| --- | --- | --- |
| A. Offline Python scripts + JSONL files (chosen) | Simple. No runtime dependency. Files are easy to inspect and hash. Works with the Colab notebook. | No manifest, lineage, lockfile, or job runner. Manual steps can drift. |
| B. Data pipeline in a database | Queryable lineage and scheduling. | Adds infrastructure and coupling for a small batch job. Not needed now. |
| C. Workflow orchestration platform | Retries, scheduling, and UI. | New service, cost, and operations before the data volume needs it. |

## Decision

Use option A. Keep the data and training plane separate from the runtime:

- The Next.js app must not import training scripts or read training JSONL files
  at request time.
- Training answers come only from licensed human data or user-written
  `data/my_examples.csv`. No model-written answers.
- Treat built datasets, evaluation reports, and adapters as versioned
  artifacts. Add a manifest with source list, row counts, date, script
  version, and checksum before scaling the data.
- Do not run final training until Phases 1–3 and Gates 1–3 pass. Preliminary
  experiments are allowed only as the master plan states.
- The English synthetic dataset stays labeled as rule-based and incomplete.
  It must not be presented as human data or as a finished 600,000-row set.
- No paid GPU, Colab Pro, or paid storage is used without approval and a cost
  record.

## Consequences

- A data build failure does not affect live chat.
- Live model updates depend on a manual release step. This is intended until
  evaluation and gates exist.
- Without a manifest and lockfile, two builds can differ without an easy
  audit. Fix this before more data work.
- License and personal-data review stay open for Dolly, OASST2, Aya, and user
  examples.

## Failure domain

- Bad source or build error: the build report should fail; live chat is not
  affected.
- Excluded or model-written data enters a build: training quality and policy
  are at risk. Validate source labels and review reports.
- Missing or corrupted artifact: training stops or uses wrong data. Use
  checksums and a manifest.
- Adapter with bad quality: do not deploy. Keep the current model and compare
  on a fixed probe set.
- Disk full or raw data loss: rebuild from sources. Keep raw data out of the
  app path.

## Migration path

1. Add a dataset manifest and checksums for each artifact.
2. Add a Python dependency lockfile and remove hard-coded paths.
3. Fix the excluded-source list and user CSV placeholder in a data step.
4. Add validation tests for source labels, duplicate handling, and row counts.
5. When scale needs it, move the build to a job runner. Keep the same JSONL
   contract and source rules.

## Related requirements

`FR-22`, `FR-23`, `NFR-15`, `AC-03`, `AC-20`.

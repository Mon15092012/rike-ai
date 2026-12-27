# Dataset quality, deduplication, and contamination audit

Prompt 29 adds a deterministic offline audit on top of the existing ingestion,
normalization, schema validation, source manifest, and exact split leakage
pipeline. It reads `data/train.jsonl`, `data/validation.jsonl`, and
`data/eval/eval_full.jsonl`. It never rewrites these files, the filtered packed
view, or the held-out evaluation set.

## Pre-stated acceptance criteria

| ID | Criterion | Evidence |
| --- | --- | --- |
| P29-01 | Unicode NFKC, casefolding, and whitespace collapse are deterministic. | Unit tests |
| P29-02 | Bengali, Latin, mixed-script, and short/unknown examples get the expected heuristic signal. | Unit tests; aggregate report |
| P29-03 | Exact normalized duplicates are counted within and across splits. | Unit tests; aggregate report |
| P29-04 | Near duplicates are found by deterministic 64-bit word-trigram SimHash candidates at Hamming distance <= 3. | Unit test; aggregate report |
| P29-05 | Empty/short/long, repeated-character/word, symbol-heavy, and URL-only signals are counted for review. | Unit tests; aggregate report |
| P29-06 | Report includes counts by source and declared/detected language, source file hashes, and config hash. | Check script; aggregate report |
| P29-07 | Report contains no example text or row IDs; no findings auto-delete rows. | Unit test; check script |
| P29-08 | No hosted inference API is called; the audit is local and adds no dependency. | Test and report field |

## Reproducible run

```powershell
npm run audit:dataset-quality
npm run check:dataset-quality
npm run test:dataset-quality
```

The aggregate output is `data/eval/dataset_quality_report.json`. It records the
exact source file SHA-256 values and row counts, configuration digest, audit
duration measured on the local run, per-split source/language/quality counts,
exact cross-split duplicate counts, and near-duplicate candidate pair counts.
It does not record message content, IDs, or per-row content hashes. Counts are
bound to the source hashes so reruns can be compared to the same input.

## Processing and review rules

- Existing ingestion builders remain the ingestion path. Each input row keeps
  its `id`, `source`, and `lang`; the audit groups by `source`, and fingerprints
  each split file. Source license/provenance/consent fields remain in
  `data/dataset_inventory.json` and are not inferred by this tool.
- Text normalization uses Unicode NFKC, Unicode casefold, and collapsed
  whitespace. Exact duplicate identity uses normalized user and assistant
  content together.
- Language is a script-ratio heuristic (`bn`, `en`, `mixed`, `other`, `unknown`),
  not a language model and not a quality judgment. Declared and heuristic
  counts are both preserved for review.
- Near-duplicate candidates use word trigrams and four 16-bit SimHash bands.
  Candidate generation is deterministic. The threshold is Hamming distance at
  most 3. Buckets over 8 rows compare the first 8 rows only and are counted
  in the dense-bucket fields; candidate counts are therefore conservative and
  incomplete for those buckets. It is a review signal, not semantic
  equivalence or proof of leakage.
- Quality and spam rules only flag rows. A human must review source rights,
  context, and usefulness before any exclusion. The audit does not mutate the
  training, validation, or test files.
- Exact cross-split repeats are contamination findings. Near candidates across
  splits are reported separately and need review because short/common prompts
  can collide or be legitimately similar.

## Cost, privacy, and limitations

This is a local CPU/Python operation. It adds no model calls, GPU work, network
traffic, cloud resources, or package dependency. `audit_elapsed_seconds` is a
measurement from the recorded run, not a promised runtime. No price is asserted.

The report stores aggregate counts and source file hashes only. Raw corpora
remain locally accessible under their existing controls; this audit does not
resolve the inventory's open legal review or source-level PII risks. A file
hash can identify a known corpus version, so the report should be handled as
internal dataset metadata. The script loads all three splits into memory and
uses band buckets for near-duplicate candidates. Dense buckets are capped at
8 rows per bucket and reported; candidate counts can miss pairs there. SimHash
and the script-ratio language signal are heuristics and require human review.
This audit does not establish source permission, remove personal information,
check every external benchmark for contamination, or guarantee semantic
duplicate detection. Inspect dense-bucket counters before interpreting a zero
near-candidate count.

## Recorded run

The recorded audit consumed the existing 58,078 train, 6,454 validation, and
6,190 test rows. It measured 1 train/validation, 56 train/test, and 7
validation/test exact normalized overlaps. It found 2,497, 110, and 12
cross-split near-candidate pairs for those same split pairs. Those near counts
are incomplete because 1,518 cross-split and 621 within-split dense buckets
exceeded the eight-row review cap. The report also records 1 exact duplicate
excess row in train and test each, plus quality review flags (train: 253
repeated-character, 8 repeated-word, 4 symbol-heavy; validation: 33
repeated-character; test: 115 repeated-character, 1 repeated-word).

The three input files total 70,722 rows. Their SHA-256 hashes and all source,
language, character-count, and flag counts are recorded in the JSON report.
The measured audit duration was 184.989 seconds on the local run. This is an
observed duration, not a service target or price estimate. The report showed
zero empty/whitespace messages in each split. The audit made no data changes;
the exact overlaps remain findings for the existing split-filtering workflow
to resolve and verify. Near candidates and spam signals remain review items.

The audit reads the original `eval_full.jsonl`; it does not replace the
existing pipeline's filtered test artifact. The reported exact overlaps are
source-split findings that the existing pipeline is expected to remove from
its derived view. Quality/spam flags are not automatically removed: applying
them without source review could discard valid examples. The accepted next
action is to review overlap and flagged-source counts, record approved
decisions, and rerun the audit/pipeline against pinned input hashes.

## Verification record

| Command | Outcome |
| --- | --- |
| `npm.cmd run test:dataset-quality` | Pass: 6 tests. |
| `npm.cmd run check:dataset-quality` | Pass; report loaded with 70,722 rows. |
| `npm.cmd run audit:dataset-quality` | Pass; report generated, measured 184.989 seconds. |
| `npm.cmd run check:training-pipeline` | Pass. |
| `npm.cmd run test:training-pipeline` | Blocked by Windows `PermissionError` creating/cleaning the test's temporary `packed/filtered` directory. |
| `npm.cmd run check:dataset-governance` | Pass: 24 sources, 10 used, 13 excluded. |
| `npm.cmd run test:dataset-governance` | 5/6 pass; the subprocess test receives `EPERM` (`spawnSync ... EACCES`), so the child exit code is `null`. Running the check command directly passes. |

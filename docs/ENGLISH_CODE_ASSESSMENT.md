# English and code corpus assessment

This assessment measures the current local `train`, `validation`, and
`eval_full` splits against `data/dataset_inventory.json`. It does not download
data, call a model, expose row text, or rewrite corpus files. Its report is
`data/eval/english_code_assessment.json`.

## Pre-stated criteria

| ID | Criterion | Pass evidence |
| --- | --- | --- |
| P31-01 | Every English/code training row maps to a currently approved inventory source; the separate synthetic set stays out of current SFT. | Aggregate report and check script |
| P31-02 | Source license, rights status, permitted use, attribution, provenance, consent note, PII risk, and local file lineage are visible for review. | Report source review table |
| P31-03 | English/general, technical/code, and problem-solving coverage is measured from source and declared-language labels. | Per-split source/language counts; benchmark source counts |
| P31-04 | GSM8K and MBPP held-out split IDs and ranges are checked against recorded inventory rules. | Benchmark ID audit |
| P31-05 | Exact overlap and near-duplicate findings are reported without exposing text or IDs. | Report and aggregate-only test |
| P31-06 | Structural, length, and high-confidence credential filters have fixed thresholds; weaker PII, code-risk, and spam indicators are review-only. | Policy object, tests, measured counts |
| P31-07 | No accepted source row is removed without a recorded finding; the source splits remain unchanged. | Report states removal count and source hashes |
| P31-08 | No hosted AI inference or additional package dependency is introduced. | Test and report field |

## Source and licensing assessment

The report carries these facts forward from the project inventory; it does
not independently re-license datasets:

| Source | Inventory license | Current role | Assessment note |
| --- | --- | --- | --- |
| Dolly | CC BY-SA 3.0 | English/general instruction | Attribution and share-alike obligations apply; confirm downstream model/product handling with counsel. |
| GSM8K | MIT | English math/problem solving | Inventory says train split trains and test split evaluates. Individual contractor consent forms are not local; PII risk is unknown. |
| MBPP | CC-BY-4.0 | Python tasks/code | Inventory records train task IDs 511–974 and eval IDs 11–510. Individual consent forms are not local. |
| OASST2 | Apache-2.0 | English and Bengali conversation | Medium PII risk; consent text is absent from local files. |
| TyDi QA | Apache-2.0 | English and Bengali reading QA | Inventory explicitly says Wikipedia passage text needs separate legal review. Hold passage-bearing rows for that review before treating rights as fully resolved. |
| Aya original annotations | Apache-2.0 | English and Bengali instruction | Use original annotations only; medium PII risk. |
| Owner CSV | owner-provided | English/Bengali/general examples | Owner-provided training permission; PII risk is recorded as unknown. |
| English synthetic set | project-original | Rule-based/self-generated | 10,271 verified rows, marked incomplete in its source report, and absent from current SFT. Keep labeled self-generated; do not represent it as human data or merge it until its generation provenance and policy status are reviewed. |

Licenses and consent notes are source-level records, not a legal opinion.
Inventory statuses and restrictions remain authoritative. A source with a
passage-rights caveat or unresolved consent/PII note must not be described as
fully cleared just because its dataset license field is populated.

## Filtering and safety policy

The assessment applies the same fixed thresholds to every split:

- Hard exclusion candidate: source is not `used_for_training`, missing user
  or assistant turn, empty user or assistant turn, user-plus-assistant text
  longer than 40,000 characters, or a high confidence credential/private-key pattern (AWS access key, GitHub token,
  `sk-` key pattern, private-key header, or long bearer token).
- Human-review flag: email/phone-like text, reverse-shell/download-and-execute
  or destructive-root command patterns, text shorter than 12 characters, a
  12-character repeated run, or a repeated word run of 8 or more. Short turns
  can be valid answers, so length alone does not auto-delete a row.
- Language script, topic, and technical keywords never trigger automatic
  removal. The small regex set cannot classify all unsafe content or prove
  that a command is harmful.
- Counts are by reason and source only. The report deliberately omits matched
  strings and row identifiers. If a hard candidate is found, the next derived
  training build must apply an approved, versioned decision list and be
  fingerprinted. The assessment itself never edits source or evaluation data.

## Benchmark and quality interpretation

The ID audit checks GSM8K source split components (`train` versus `test`) and
MBPP task ID ranges from the inventory. It also records exact English overlap
counts by source pair. The shared dataset-quality audit supplies near-duplicate
candidate counts; dense buckets are capped, so those counts are incomplete and
are not proof of semantic duplication. Existing Prompt 34 results separately
recorded 56 raw train/test and 6 raw validation/test exact overlaps, removed 63
test rows in the filtered view, and reported zero remaining exact leakage.
This assessment does not silently alter that derived test view.

The measured English source counts are train: Aya 1,820, Dolly 13,489,
GSM8K 6,718, MBPP 418, OASST2 4,816, TyDi QA 3,329; validation: Aya 216,
Dolly 1,506, GSM8K 755, MBPP 46, OASST2 514, TyDi QA 367; raw test: Aya 87,
GSM8K 1,319, MBPP 500, OASST2 233, TyDi QA 440. Owner CSV rows are `lang=und`
and are not counted as English. No dedicated code-documentation source is
recorded in the current training inventory; Python tasks come from MBPP,
problem-solving math from GSM8K, and technical/general instruction from the
other listed sources. This is source coverage, not a quality score.

GSM8K IDs matched the recorded train/test components with zero unexpected
rows. MBPP IDs matched the recorded train/validation range 511–974 and test
range 11–510, with zero IDs outside range and zero train/validation/test ID
intersections. The raw English exact source-pair audit found Aya 3 train/test
and 1 validation/test overlaps plus 1 MBPP train/test overlap. These were
handled by the existing exact-content filtering pipeline in its derived test
view; the source files remain unchanged.

Source labels identify what the corpus covers; they do not measure answer
correctness. GSM8K is problem-solving math, MBPP is Python, and general English
instruction/chat comes from the recorded English/general sources. Code-like
text is not treated as executed or correct here. Evaluation performance and
functional code execution remain separate measurements.

## Reproduction and resource record

```powershell
npm run assess:english-code
npm run check:english-code
npm run test:english-code
```

The report includes input SHA-256 hashes, inventory/source provenance, counts,
filter thresholds, benchmark ID checks, and the locally measured elapsed time.
This is a local CPU/Python pass with no new dependency, network request, hosted
inference, or GPU. No price is asserted. Report duration is an observation,
not a service guarantee.

## Security, privacy, and limitations

The report contains aggregate counts, source metadata, hashes, and no message
text or row IDs. Source hashes can identify known corpus versions. Raw datasets
retain their existing access controls and may contain personal information.
Regex detectors have false positives and false negatives; contact matches and
high-risk code patterns are review flags, not verified violations. The script
does not inspect every license obligation, establish consent, detect every
secret or unsafe instruction, prove code quality, measure general-domain
coverage beyond source labels, or run the benchmark. The inventory's legal
review and PII caveats remain open.

## Recorded run

Exact source counts, English rows by source, hard-exclusion candidates,
manual-review flags, source-ID range results, overlap counts, and duration are
recorded in `data/eval/english_code_assessment.json`. Test and check outcomes
are recorded in the end-of-prompt report for this step.

The local audit measured 58,078 train, 6,454 validation, and 6,190 raw test
rows in 22.973261 seconds. It found zero high-confidence hard-exclusion
candidates and zero credential/private-key pattern matches. It flagged 826
email/phone-like rows, 355 repeated-character rows, 7 repeated-word rows, and
3 rows shorter than 12 user-plus-assistant characters for manual review. The
email/phone pattern is intentionally conservative and likely catches ordinary
numbers in math problems; these are candidates, not confirmed personal data.
No source rows were removed in this assessment.

Recorded English rows by source were train: Aya 1,820, Dolly 13,489, GSM8K
6,718, MBPP 418, OASST2 4,816, TyDi QA 3,329; validation: 216, 1,506, 755,
46, 514, 367 respectively; raw test: 87 Aya, 1,319 GSM8K, 500 MBPP, 233
OASST2, and 440 TyDi QA. User rows remain `und`, not inferred as English.
Exact English source-pair overlaps were Aya 3 train/test and 1
validation/test, plus MBPP 1 train/test. GSM8K IDs followed their split
components, and MBPP ranges/intersections passed the recorded inventory rules.

| Command | Outcome |
| --- | --- |
| `npm.cmd run assess:english-code` | Pass; generated the report in 22.973261 seconds. |
| `npm.cmd run check:english-code` | Pass. |
| `npm.cmd run test:english-code` | Pass: 5 tests. |
| `npm.cmd run check:dataset-quality` | Pass. |
| `npm.cmd run test:dataset-quality` | Pass: 6 tests. |
| `npm.cmd run check:training-pipeline` | Pass. |
| `npm.cmd run test:training-pipeline` | Existing fixture test fails because Windows denies creation/cleanup of its temporary `packed/filtered` directory; 7 other tests pass. |

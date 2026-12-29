# Bengali and English corpus profile

Prompt 35 profiles the local current training, validation, and evaluation
corpora, plus the owner CSV, using source labels from `data/dataset_inventory.json`.
The detailed aggregate artifact is `data/eval/bengali_english_corpus_profile.json`.
No corpus content is written to the report.

## Pre-stated criteria

| ID | Criterion | Pass condition |
| --- | --- | --- |
| C35-01 | Record corpus size. | Present train/validation/test files have bytes, SHA-256, row counts, non-system text characters, and UTF-8 text bytes. |
| C35-02 | Profile language, script, conjuncts, and diacritics. | Declared language and script counts, Bengali/Latin character counts, NFC variation, Bengali mark code points, and U+09CD marker counts are recorded. |
| C35-03 | Profile spelling variation without overclaiming. | Four fixed Bengali spelling pairs are counted by token and marked as a partial surface sample. |
| C35-04 | Profile Banglish, mixed text, technical terms, code, and domains. | Mixed-script and Latin-only declared-language proxies, technical keyword and code syntax proxies, source domains, and code source rows are recorded with limitations. |
| C35-05 | Keep corpus scope lawful and gaps visible. | Only local inventory and built corpus files are read; excluded-source additions are zero; rights caveats and unmeasured axes are stated. |
| C35-06 | Protect data and preserve project behavior. | Aggregate-only report, zero inference/API calls, no source-file writes, and existing corpus/tokenizer regression checks pass. |

## Measurement method

The runner reads `data/train.jsonl`, `data/validation.jsonl`, the present
`data/eval/eval_full.jsonl`, `data/my_examples.csv`, and the source inventory.
System messages are left out of text totals. It records input file bytes and
SHA-256; counts row, language, script, and source distributions; counts
Bengali-block Unicode mark code points and U+09CD virama markers; and checks
four preselected spelling pairs. Source domains come from inventory metadata.

The code syntax regex and technical term list are deliberately surface
proxies. They are not semantic labels or code quality checks. Mixed Bengali
and Latin script is a script observation, not proof of Banglish. Latin-only
`lang=bn` and `lang=und` rows are reported separately; the owner CSV does not
label English and Banglish separately.

## Lawful scope and gaps

The report profiles already-built local splits and the owner-provided CSV. It
does not download or add data. Inventory exclusions remain excluded. The
inventory says legal review is not done and records passage-rights, consent,
and PII caveats for several sources; this measurement does not resolve those
items.

The current corpus records strong Bengali reading-QA coverage and English
general, math, and Python source domains. Existing Bengali assessment notes
that Bengali reading QA dominates, Bengali chat is small, no Bengali code or
math source is in train, regional labels are absent, and Banglish is not
reliably separated from English. The English/code assessment identifies MBPP
as the current code source and records no dedicated code-documentation source.
Technical keywords do not establish technical-domain depth. Spelling counts
cover four token pairs only. These remain measured gaps, not decisions to
change the tokenizer or training mix.

## Resource and security record

`data/eval/bengali_english_corpus_profile.json` records measured local runtime,
input sizes and hashes, paid cost 0, zero added dependencies, zero downloads,
and zero inference/API calls. The report contains aggregate metadata and
hashes, not row text or identifiers. Raw corpus files can contain personal
text and retain their existing access controls. Hashes can identify known
corpus versions. The tool reads local text in memory and does not mutate source
files.

## Recorded run

`python training/corpus_profile.py` completed in 28.053395 seconds. The report
measured 58,078 train rows (48,120,534 non-system text characters; 84,463,724
UTF-8 text bytes), 6,454 validation rows (5,321,553 characters; 9,312,896
UTF-8 bytes), and 6,190 evaluation rows (4,568,640 characters; 9,492,018
UTF-8 bytes). The train input file is 109,255,163 bytes. Declared train
language counts are bn 27,450, en 30,590, und 38. Train script classes are
24,814 Bengali-only, 30,593 Latin-only, 2,658 mixed Bengali/Latin, and 13
other. The scan counted 6,724,187 Bengali-block mark code points and
1,488,682 U+09CD virama markers in train text. These are surface counts, not
counts of linguistically valid conjuncts.

Train source labels include 418 MBPP rows and 6,718 GSM8K rows. Inventory
domain memberships are source-level: rows can carry more than one domain,
and those counts do not prove the text itself belongs to a domain. The owner
CSV has 40 rows; 23 are Latin-only with `lang=und`, so no Banglish/English
split is claimed.

| Exact command | Outcome |
| --- | --- |
| `python training/corpus_profile.py` | Exit 0; generated profile; 28.053395 seconds measured. |
| `python -m unittest tests.test_corpus_profile tests.test_english_code_assessment tests.test_tokenizer_requirements tests.test_tokenizer_prompt15 tests.test_tokenizer_research` | Exit 0; 32 tests passed. |
| `python training/assess_bengali_corpus.py` | Exit 0; train 58,078, Bengali 27,450; validation 6,454, Bengali 3,048; CSV 40. |
| `node tests/bengali-corpus.test.mjs` | 4 assertions passed; its child-process check failed because Node `spawnSync("python", ...)` returned `EPERM` in this Windows sandbox. |
| `node scripts/check-bengali-corpus.mjs` | The same nested Python spawn returned `EPERM`; aggregate measurement itself ran successfully when invoked directly. |
| `node scripts/check-dataset-governance.mjs` | Exit 0; 24 sources, 10 used, 13 excluded. |
| `node tests/dataset-governance.test.mjs` | 5 assertions passed; its nested `spawnSync` check returned `EPERM`. |
| `npm.cmd run test:english-code` | Exit 0; 5 tests passed. |
| `npm.cmd run check:english-code` | Exit 0. |
| `npm.cmd run test:corpus-profile` | Exit 0; 5 tests passed. |
| `python -m unittest tests.test_corpus_profile tests.test_english_code_assessment tests.test_tokenizer_requirements tests.test_tokenizer_prompt15 tests.test_tokenizer_research` | Exit 0; 32 tests passed. |
| `git diff --check` on scoped files | Exit 0. |

The Bengali and dataset-governance Node integration assertions are environment
limitations, not measurement mismatches: nested `spawnSync` process creation
returns `EPERM` in this Windows sandbox. The direct Python assessment and
standalone Node checks succeed. The two subprocess-based test assertions
remain failed regression checks for this run.

## Reproduction and regression commands

- `python training/corpus_profile.py` — regenerate the profile artifact.
- `python -m unittest tests.test_corpus_profile` — profile criteria and helper checks.
- `python -m unittest tests.test_english_code_assessment` — English/code regression checks.
- `node tests/bengali-corpus.test.mjs` — existing Bengali corpus regression checks.
- `python -m unittest tests.test_tokenizer_requirements tests.test_tokenizer_prompt15 tests.test_tokenizer_research` — tokenizer regression checks.

## End-of-prompt report

Files added: this report, `training/corpus_profile.py`,
`data/eval/bengali_english_corpus_profile.json`, and
`tests/test_corpus_profile.py`. `package.json` adds `profile:corpus` and
`test:corpus-profile`.

Behavior delivered: aggregate size, language/script, Unicode mark/conjunct,
spelling-surface, source/domain, and proxy technical/code measurements.
Existing Bengali and English/code assessments remain intact. No tokenizer,
dataset, or model decision is frozen.

Known limitations: see the gaps and proxy notes above. Security/privacy:
local-only aggregate processing; no model or hosted API calls; report omits
content. Next-prompt readiness: this profile can guide a later owner-approved
collection and quality plan, while the unresolved rights review and
classification gaps remain explicit.

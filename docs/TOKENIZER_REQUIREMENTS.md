# Tokenizer requirements analysis

Prompt 33 records measurable tokenizer requirements against the current vendored
Qwen2.5 tokenizer. This is a requirements baseline, not a tokenizer freeze or a
live-path change. The detailed per-fixture measurements are in
`data/eval/tokenizer_requirements_results.json`.

## Criteria written before measurement

| ID | Requirement | Pass condition |
| --- | --- | --- |
| REQ-01 | Cover Bengali script, English, Banglish, Bengali and ASCII numerals, punctuation, technical terms, code, and mixed text. | At least four nonempty fixtures in each slice, all measured. |
| REQ-02 | Preserve text through encode/decode. | Every NFC input decodes exactly; non-NFC input is separately compared with exact input and NFC. |
| REQ-03 | Define unknown-token behavior. | Five held-aside Unicode/control probes have zero unknown IDs and report NFC round-trip results. |
| REQ-04 | Check chat and tool marker identity. | Each configured marker is checked against its configured ID; markers absent from the added-token map are explicitly reported as ordinary text. |
| REQ-05 | Respect base-model compatibility. | Record tokenizer identity and vocabulary size. Any vocabulary change requires embedding and model compatibility analysis before use. |
| REQ-06 | Keep measurement local. | Zero model inference and hosted AI/API calls; report measured runtime and local artifact size. |

## Recorded measurement

Command: `python training/tokenizer/requirements_analysis.py`

The run measured 53 fixtures in 10 categories with the local tokenizer JSON.
All 53 passed NFC round-trip. The five held-aside Unicode/control probes also
passed 5/5, with zero unknown tokens. The tokenizer has 151,665 vocabulary
entries and no configured unknown token. Exact round-trip is recorded per row;
the tokenizer's NFC normalization means non-NFC inputs can normalize on decode.

The added technical-term slice contains five examples covering API/JSON/UTF-8,
programming languages and SQL, model-training vocabulary, and mixed Bengali/
English technical language. Category token counts and token-per-character
values are in the JSON artifact; they describe this fixture set and are not
general language quality claims.

`<|im_start|>`, `<|im_end|>`, `<|endoftext|>`, `<tool_call>`, and
`</tool_call>` each encode as their configured single token IDs.
`<tool_response>` appears in the tokenizer chat template but is not a dedicated
added token; its encoded IDs are recorded and it remains ordinary text under
this tokenizer. Whether future chat/tool behavior needs that marker to be
atomic remains an open requirement for later sequence evidence.

The base constraints recorded here are the current live Qwen2.5 tokenizer and
the planned Qwen2.5-7B-Instruct adaptation lineage. Prompt 15 recorded matching
tokenizer-file hashes for the 1.5B and 7B packages. Model weights and hidden
size were not inspected in this step. A different vocabulary is not compatible
by assumption: it needs embedding and training compatibility analysis.

## Resource, privacy, and limits

The measured run time and tokenizer file size are recorded in the result JSON.
Paid cost is 0. The script reads local fixtures and tokenizer files, performs
local encode/decode, and does not call an inference or agent API. It does not
read user chat history or training corpora. Fixture strings are synthetic
examples maintained in this repository.

This is a small fixed fixture set, not a representative corpus study. It does
not establish semantic quality, response quality, language coverage beyond the
listed slices, throughput under application load, model embedding dimensions,
or compatibility with an uninspected model checkpoint. No tokenizer decision
is frozen by this prompt; future choices require further measured evidence.

## Verification

- `python training/tokenizer/requirements_analysis.py` — generates the recorded measurement artifact.
- `python -m unittest tests.test_tokenizer_requirements` — checks the recorded criteria and recomputes stable measurements.
- `python -m unittest tests.test_tokenizer_prompt15 tests.test_tokenizer_research` — regression coverage for prior tokenizer findings.
- `node scripts/check-tokenizer-research.mjs` — verifies prior research artifact and live tokenizer separation.

## End-of-prompt report

Files added: this document, the technical-term fixture file, the local
measurement runner, the result JSON, and its test module. `package.json` adds
`analyze:tokenizer-requirements` and `test:tokenizer-requirements` scripts.

Behavior delivered: measurable coverage and round-trip, unknown-token,
special/tool marker, and base-vocabulary constraint records. Live chat keeps
using the vendored Qwen2.5 tokenizer. No decision has been frozen.

Known limitations: fixture scope and unavailable local checkpoint dimensions
are described above. Security/privacy implications: local-only processing;
there were zero model inference and hosted AI/API calls.

Next-prompt readiness: future tokenizer work can extend this baseline with
corpus-derived language/script distributions and actual checkpoint metadata;
the current results do not authorize a tokenizer swap.

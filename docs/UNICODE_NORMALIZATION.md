# Unicode normalization and tokenizer round-trip

Prompt 36 records the Unicode contract for the current vendored Qwen2.5
tokenizer. It does not change the live tokenizer or rewrite application text.
Measured fixture details are in
`data/eval/tokenizer_unicode_normalization_results.json`.

## Pre-stated criteria

| ID | Criterion | Pass condition |
| --- | --- | --- |
| U36-01 | Measure exact and normalized round-trip. | Every fixture satisfies `decode(encode(s)) == NFC(s)`; every already-NFC fixture also satisfies exact equality with `s`. NFC is idempotent across fixtures. |
| U36-02 | Preserve Bengali ZWJ/ZWNJ. | U+200D and U+200C occurrences in the joiner fixtures are present in decoded output in the same order and count. |
| U36-03 | Preserve Bengali nukta and conjunct sequences. | Selected U+09BC nukta sequences and U+09CD conjunct sequences round-trip exactly. Do not assume Bengali nukta has a precomposed scalar form. |
| U36-04 | Preserve selected emoji sequences. | Basic, family ZWJ, flag variation-selector, and skin-tone modifier fixtures round-trip exactly. |
| U36-05 | Preserve selected controls. | NUL, C0, DEL, tab, CRLF, and LF fixtures round-trip exactly. This measures tokenizer behavior only; it does not declare such controls safe for every application context. |
| U36-06 | Keep existing behavior and privacy boundary. | No application text mutation, source-data change, model inference, or hosted API; the existing tokenizer regression suite passes. |

## Normalization design

The vendored `tokenizer.json` declares an NFC normalizer. The local tokenizer
measurement contract is:

```text
decode(encode(text)) == NFC(text)
```

For already-NFC text, this also means exact equality. For a decomposed input
such as `cafe` plus U+0301, decode returns NFC `café`; exact code-point
identity with the decomposed input is not promised. NFC normalization is
idempotent. NFKC, compatibility folding, transliteration, spelling repair,
and whitespace cleanup are not part of this contract.

The application `countTokens` path passes the original string into the
tokenizer and returns a count; it does not assign normalized text back to the
message. NFC is tokenizer-internal for encoding. Storage, rendering, and
application input safety remain separate concerns.

ZWJ and ZWNJ are retained through NFC in the tested Bengali sequences. The
tests cover ordinary virama conjuncts plus virama+ZWJ and virama+ZWNJ forms.
They establish scalar preservation, not that the forms are linguistically
equivalent or that a renderer displays them identically.

In the tested Bengali strings, nukta U+09BC follows its base letter as a
separate scalar. These forms round-trip exactly. This design does not invent a
precomposed Bengali nukta equivalent or equate distinct spellings. Latin
`e`+U+0301 is included as an actual canonical NFC composition example.

Emoji coverage includes a basic emoji, a family sequence joined with ZWJ, a
rainbow flag using variation selector 16 and ZWJ, and a skin-tone modifier.
The controls fixtures cover NUL, U+0001, U+001F, DEL U+007F, tab, CRLF, and LF.
The tokenizer preserving these values does not override any input validation
or output escaping policy at an application boundary.

## Recorded measurement

Command: `python training/tokenizer/unicode_normalization.py`

The run measured 19 fixtures across six categories:

| Category | NFC round-trip | Exact round-trip | Relevant preservation |
| --- | ---: | ---: | --- |
| Normalization | 3/3 | 2/3 | Decomposed Latin acute normalizes to NFC. |
| Nukta | 3/3 | 3/3 | U+09BC sequences retained. |
| Conjunct | 2/2 | 2/2 | U+09CD sequences retained. |
| Joiner | 3/3 | 3/3 | U+200C/U+200D retained. |
| Emoji | 4/4 | 4/4 | All selected sequences exact. |
| Control | 4/4 | 4/4 | All selected controls and whitespace exact. |

The vendored tokenizer vocabulary remains 151,665 entries with no unknown
token configured. Its SHA-256 and per-fixture code points and output hashes
are recorded in the result JSON. No tokenizer or model decision is frozen by
this sequence.

## Resource, privacy, and limitations

Measured runtime was 0.268071 seconds on the recorded local run. Paid cost was 0;
model inference and hosted AI/API calls were 0. The runner reads only the
vendored tokenizer and the committed synthetic fixtures. It emits code-point
metadata, digests, and pass flags, not user corpus content. It adds no
dependency.

The fixture set is targeted, not exhaustive Unicode conformance testing. It
does not cover all combining-mark orderings, every control, malformed byte
sequences, all emoji sequences, every Bengali orthographic form, or behavior
of browsers/fonts. Tokenizer round-trip does not establish model comprehension
or UI rendering. Exact round-trip for decomposed strings is intentionally not
promised where NFC changes the scalar sequence.

## Verification

- `python training/tokenizer/unicode_normalization.py` — measured 19 fixtures.
- `python -m unittest tests.test_tokenizer_unicode_normalization tests.test_tokenizer_requirements tests.test_tokenizer_prompt15 tests.test_tokenizer_research` — 27 tests passed.
- `npm.cmd run measure:unicode-normalization` — measurement entry point.
- `npm.cmd run test:unicode-normalization` — test entry point.

## End-of-prompt report

Files added: this design, `data/eval/tokenizer_unicode_normalization_fixtures.json`,
`data/eval/tokenizer_unicode_normalization_results.json`,
`training/tokenizer/unicode_normalization.py`, and
`tests/test_tokenizer_unicode_normalization.py`. `package.json` adds the two
measurement/test scripts. `docs/TOKENIZATION.md` links this contract.

Behavior delivered: documented NFC round-trip expectations and recorded tests
for joiners, nukta, conjuncts, emoji, and selected controls. Live chat behavior
and existing storage/rendering paths remain unchanged. No third-party AI
inference or agent API was introduced.

Next-prompt readiness: this contract can be reused in tokenizer, storage, and
UI regression testing. Application-level control-character acceptance and
output escaping should be specified separately if those boundaries change.

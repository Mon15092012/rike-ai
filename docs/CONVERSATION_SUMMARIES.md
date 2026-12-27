# RIKE-AI — Conversation summaries and retrieval

Date: 2026-12-28
Step: 19 (Conversation summaries and retrieval)
Status: Implementation and recorded checks complete.

Sources: `RIKE-AI-FINAL-MASTER-DEVELOPMENT-PLAN.docx` (item 19),
`docs/CONTEXT_ASSEMBLY.md`, `docs/SHORT_TERM_MEMORY.md`,
`docs/PERSISTENT_MEMORY.md`, `src/lib/ai/assemble.ts`,
`src/app/api/chat/stream/route.ts`, `data/model_feasibility.json`.

Hard rules kept in this step:

- No third-party AI inference or agent API is introduced.
- No model is downloaded, pulled, swapped, or run in this step.
- No result, price, availability, or duration is invented.
- Summaries are derived from source messages. They are not persistent memory
  records and do not infer traits from chat.
- The default summary provider is deterministic and extractive. It calls no
  model.

## 1. Current facts before this step

| Fact | Value | Source |
| --- | --- | --- |
| Summary in chat request | Optional client string `summary` | `src/lib/services/chat.ts`, `docs/API.md` |
| Summary in assembler | Second system message `Conversation summary:` when supplied | `src/lib/ai/assemble.ts` |
| Summary generator | None before this step | repository search |
| Summary storage | None for chat summaries | repository search |
| Working memory | Derived conversation-scoped record, separate from summary | `src/lib/ai/workingMemory.ts` |
| Live model | Borrowed `qwen2.5:1.5b` through loopback Ollama | `docs/MODEL_FEASIBILITY.md` |
| Serving context | 4096 tokens | `docs/CONTEXT_ASSEMBLY.md` |

The live chat route still accepts a client `summary` string. This step adds an
internal, pluggable summary capability and does not change the route, model,
provider map, or prompt assembly. Wiring stored summaries into the live route
belongs to a later step.

## 2. Summary policy

1. Summary generation is an internal capability with a provider registry
   (`registerSummarizer`, `getSummarizer`, `listSummarizers`,
   `resetSummarizers`).
2. The default provider is `extractive-v1` with kind `extractive`. It is
   deterministic: the same sanitized messages give the same text, selected ids,
   and source digest.
3. The extractive provider copies complete sentences from source messages. It
   ranks sentences by repeated content-word frequency and keeps source order.
      It uses no model and no network call. Its disclosure says:
   "Deterministic extractive summary. Sentences are copied from source
   messages. No model is used."
4. A custom provider can be registered with kind `local_model`. A
   `local_model` provider must put "local model" in its disclosure string, or
   registration throws. Hosted providers are not an allowed kind.
5. Source messages need a non-empty `id`, role `user` or `assistant`, and
   non-empty text. Malformed turns are dropped. Messages without ids are
   dropped so provenance cannot be fabricated.
6. Every summary record stores `id`, `userId`, `conversationId`, `text`,
   `providerId`, `providerKind`, `disclosure`, `sourceMessageIds`,
   `sourceMessageCount`, `selectedMessageIds`, `sourceDigest`, and
   `generatedAt`.
7. `sourceMessageIds` lists every sanitized source message in source order.
   `selectedMessageIds` lists only messages that supplied selected sentences.
   `sourceDigest` is SHA-256 over the sanitized `[id, role, content]` list.
8. Freshness compares the stored digest and source ids with current sanitized
   messages. Added, edited, deleted, reordered, or replaced messages make the
   summary stale. Scope mismatch and malformed summaries are rejected.
9. Retrieval is user-scoped. It returns a summary only when it is fresh against
   the current messages for its own conversation. Missing current messages
   means the summary is not returned.
10. For stored summaries, retrieval relevance is measured by query-term
    coverage. Terms are lower-cased runs of letters, digits, or combining
    marks, with a small stopword list. Bengali vowel signs stay inside their
    word. Zero-overlap summaries are not returned. Ties break by matched term
    count, generated time, then id.
11. Summaries are derived records. They are not written to
    `user_memory_records`, are not saved memory notes, and do not replace
    working memory.
12. Empty input, malformed messages, unknown providers, empty provider output,
    and provider exceptions return a controlled error. They do not throw.

## 3. Pre-stated acceptance criteria

| ID | Criterion | Method | Pass condition |
| --- | --- | --- | --- |
| P19-01 | Summary generation is pluggable. | Register a custom provider, use it, reset the registry. | Default is `extractive-v1`; a registered provider is selected by id; reset removes it. |
| P19-02 | Default summaries are deterministic and extractive. | Generate twice from the same messages. | Records are deep-equal. Every summary sentence exists in source text. No model call is made. |
| P19-03 | Local model providers must be disclosed. | Register a `local_model` provider with and without disclosure, then generate. | Missing "local model" disclosure throws. Accepted summary stores kind, provider id, and disclosure. |
| P19-04 | Provenance links summaries to source messages. | Inspect created record; compare digest with current messages. | `sourceMessageIds` equals sanitized source ids in order; selected ids are a subset; `sourceDigest` is 64 hex characters. |
| P19-05 | Freshness detects source changes. | Check fresh record, then add, edit, delete, or reorder messages; change scope; tamper ids. | Fresh input returns `fresh`; changes return `stale_digest`, `stale_source_ids`, or `scope_mismatch`; malformed summary returns `invalid_summary`. |
| P19-06 | Malformed input and provider failures do not throw. | Pass null/empty history, bad turns, missing ids, unknown provider, blank output, throwing provider. | All return a controlled result or empty list. No exception escapes. |
| P19-07 | Retrieval relevance ranks matching summaries. | Retrieve with matching and non-matching summaries. | Matching summary is returned with score 1 and matched terms; zero-overlap query returns no hits. |
| P19-08 | Retrieval freshness and scope are enforced. | Include stale, other-user, other-conversation, and missing-message summaries. | All excluded. Fresh, in-scope, relevant summary is returned. |
| P19-09 | No hosted AI API or SDK is added. | Source, dependency, and script review in tests. | No hosted SDK dependency; summary modules have no hosted marker, no `fetch`, and no Ollama URL; disclosure states no model is used. |
| P19-10 | Documentation and regressions pass. | Run the commands in section 8. | All listed commands exit 0; this document records the real outcomes. |

## 4. Out of scope

- Wiring generated or stored summaries into `POST /api/chat/stream`
- Summary UI, summary API route, or summary database table
- Model-written summaries; the registry leaves a disclosed `local_model`
  provider point for a future step
- Changing the 4096 serving window, prompt assembly, or working-memory rules
- Search UI (Prompt 21)

## 5. Files for this step

- Added `docs/CONVERSATION_SUMMARIES.md`
- Added `src/lib/ai/summary.ts`
- Added `src/lib/ai/summaryRetrieval.ts`
- Added `tests/summary-retrieval.test.mjs`
- Updated `package.json` (`test:summary`)
- Updated `.github/workflows/ci.yml` (summary test step)
- Updated `README.md` (doc link and script)
- Updated `docs/API.md` (summary field note and link)

## 6. Cost and resource record

- Paid services used: none. No paid service was used. Cost: 0.
- Cloud GPU or Colab: not used.
- Hosted AI API calls: 0.
- Local Ollama inference calls in this step: 0.
- Model downloads: none. New npm or Python packages: none.
- Summary generation uses local CPU and Node `crypto` SHA-256 only. It does
  not write to disk or call the network.
- Network use: none in this step.
- The whole-step wall-clock time was not measured. No duration or latency is
  claimed for summary generation. Test runner durations in section 8 are
  local observations only.

## 7. Recorded checks

Recorded on 2026-12-28 after the files were written. Outcomes come from the
command output.

| Command | Outcome |
| --- | --- |
| `npm run test:summary` | Exit 0. 7 tests, 7 pass, 0 fail. |
| `npm run test:context` | Exit 0. 11 tests, 11 pass, 0 fail. |
| `npm run test:memory` | Exit 0. 7 tests, 7 pass, 0 fail. |
| `npm run test:prefs` | Exit 0. 8 tests, 8 pass, 0 fail. |
| `npm run test:adapter` | Exit 0. 12 tests, 12 pass, 0 fail. |
| `npm run test:backend` | Exit 0. 15 tests, 15 pass, 0 fail. |
| `npm run test:phase1` | Exit 0. All Python and Node test groups printed `OK`. |
| `npm run lint` | Exit 0. No lint output. |
| `npm run typecheck` | Exit 0. No type errors. |
| `npx prettier --check src/lib/ai/summary.ts src/lib/ai/summaryRetrieval.ts tests/summary-retrieval.test.mjs package.json .github/workflows/ci.yml README.md` | Exit 0. `All matched files use Prettier code style!` |
| `npm run build` | Exit 0. `Compiled successfully`; TypeScript finished; production build completed. |

The first summary test run had two failures: a tie-break expectation in the
retrieval test and a wrapped phrase in the document check. The test expectation
and document wording were corrected, then the full command set above ran and
passed.

A later verification run found a real gap: Bengali query tokens split at vowel
signs because combining marks were not in the token pattern. The pattern now
includes combining marks, and a Bengali retrieval regression test was added.
The recorded test count above reflects the 7-test run after that fix.

## 8. Known limitations

- The live chat route is not wired to this capability. The client `summary`
  string still goes to the assembler unchanged. A generated and stored summary
  is available through the internal functions only.
- Summaries are returned in memory to the caller. No summary table, durable
  store, or API route exists yet. A restart loses caller-held records.
- The extractive method is simple: sentence-frequency ranking, a small
  stopword list, defaults of 3 sentences and 280 characters, and no semantic
  model. It can miss paraphrases, pronouns, and meaning across sentences.
- Extractive summaries copy source text. They can carry personal data or
  sensitive content that was in the chat. Do not treat a summary as safe for
  logs or public output.
- Freshness uses exact digest and id checks. Whitespace-only changes collapse
  to the same content and do not make a summary stale. Attachment metadata and
  attachment extracted text are not part of the source message fields here.
- Retrieval is lexical term overlap, not embeddings. It does not match
  synonyms and does not rank by meaning.
- Retrieval requires current messages for each conversation. If the caller
  cannot provide them, the summary is not returned.
- The capability is not shown in the UI and has no browser path.
- The repository is not a Git repository, so the updated CI workflow has not
  run on GitHub.

## 9. Security and privacy implications

- No hosted AI inference or agent API is added. The summary modules have no
  hosted endpoint markers, no `fetch`, and no Ollama base URL.
- Generated summaries stay in process memory of the caller. This step adds no
  log line, localStorage write, or database write for summary text.
- Provenance is bound to `userId` and `conversationId`. Freshness checks reject
  a summary for a different user or conversation.
- Retrieval filters by the signed-in caller's `userId` and skips missing,
  stale, or foreign summaries. Another user's summary cannot enter the result.
- Summaries can copy user content. Future logs must not store summary text,
  source text, or matched query text.
- A future `local_model` provider must disclose itself in every summary record.
  Its runtime must keep the loopback-only rule from `docs/THREAT_MODEL.md` and
  the borrowed-weights disclosure rule from `docs/MODEL_FEASIBILITY.md`.
- Summaries are not saved memory records. They do not appear in
  `consentedMemoryNotes` and do not bypass memory consent rules.

## 10. Next-prompt readiness

The summary capability is ready to be wired into a later step:

1. Pass a stored summary and its provenance into the assembler only when
   `isSummaryFresh` is true for the signed-in user and conversation.
2. Add a server-side summary store or API route with user-scoped access
   control if summaries must survive a restart.
3. Keep summary text out of logs and out of persistent memory records.
4. Add a disclosed loopback `local_model` provider only after the model trial
   in `docs/MODEL_FEASIBILITY.md` and a tokenizer/adapter decision.
5. Prompt 21 (search and conversation management) can use
   `retrieveSummaries` as a lexical summary search source.

## 11. End-of-prompt report

### Files changed

See section 5.

### Behavior delivered

- Pluggable summary registry with deterministic extractive default provider
  and disclosed `local_model` extension point.
- Summary records with user, conversation, provider, disclosure, source
  message ids, selected ids, source digest, and timestamp.
- Freshness checks for added, edited, deleted, reordered, or replaced
  messages, plus scope and shape checks.
- User-scoped and freshness-filtered summary retrieval ranked by query-term
  coverage.
- Seven tests covering the pre-stated criteria and regressions, including Bengali query tokenization.

### Tests

See section 7.

### Cost

See section 6. Paid cost: 0.

### Known limitations

See section 8.

### Security and privacy

See section 9.

### Next prompt

Use `retrieveSummaries` in search and conversation management (Prompt 21), and
wire fresh summaries into the chat context path only with explicit provenance
and scope checks.

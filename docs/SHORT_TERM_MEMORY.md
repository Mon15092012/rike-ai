# RIKE-AI — Short-term memory

Date: 2026-12-28
Step: 17 (Short-term memory)
Status: Implementation and recorded tests complete.

Sources: `RIKE-AI-FINAL-MASTER-DEVELOPMENT-PLAN.docx`,
`docs/CONTEXT_ASSEMBLY.md`, `docs/adr/ADR-003-memory-and-storage.md`,
`src/lib/ai/assemble.ts`, `src/app/api/chat/stream/route.ts`.

Hard rules kept in this step:

- No third-party AI inference or agent API.
- Do not invent results, prices, availability, or durations.
- Keep chat on local Ollama.
- Working memory is derived. It is not a copy of raw chat history.
- One conversation's working memory must not enter another conversation or
  another user's assembled prompt.

## 1. Current memory facts

These facts were read from the repository before the working-memory store was
written.

| Fact | Current value | Source |
| --- | --- | --- |
| Raw chat history | Client `history` turns on `POST /api/chat/stream` | `src/lib/useRikeApp.ts`, chat route |
| Saved memory notes | Browser `localStorage` `rike.v1.memory` | `src/lib/services/localStore.ts` |
| Saved-note prompt label | `User memory notes:` | `src/lib/ai/prompt.ts` |
| Working-memory store | none at the start of this step | repository search |
| Server conversation store | none for the live chat path | ADR-003, Prompt 16 limitations |
| Context assembler | `assembleContext()` | `src/lib/ai/assemble.ts` |
| Serving window | 4096 | `docs/CONTEXT_ASSEMBLY.md` |

Prompt 18 owns persistent user-controlled memory records. This step does not
replace saved Settings notes.

## 2. Working-memory policy

These rules are the contract for the implementation.

1. Raw chat history is the sanitized turn list for the current request.
2. Saved memory notes are the existing user-managed `memory` strings. They stay
   in the first system prompt under `User memory notes:`.
3. Working memory is a derived record for one signed-in user and one
   conversation. It is not raw history and it is not a saved note.
4. The store key is `userId` plus `conversationId`. `userId` comes from the
   signed-in session. The client cannot choose another user's key.
5. The client cannot supply working-memory items. The server derives them.
6. Derivation uses only this request's sanitized history after Prompt 16
   foreign-turn dropping.
7. Derived items are:
   - `turn_count`: sanitized turn count
   - `last_user_goal`: latest user text, capped at 240 characters
   - `attachments`: unique attachment names from this history, at most 8 names
8. Derivation does not call a model. It does not copy the full turn list into
   working memory.
9. A new derivation replaces the previous record for that key. Edit and
   regenerate therefore cannot keep a stale last-user goal from discarded
   later turns, provided the request history is the edited prefix.
10. Retrieval returns items only for the exact `userId` and `conversationId`.
11. Retrieval never returns another conversation's items, another user's items,
    raw history, or saved notes.
12. Idle expiration is a policy constant: 1,800,000 ms after the last write.
    This is not a measured session length. If `now - updatedAtMs` is greater
    than that TTL, retrieval deletes the record and returns no items.
13. Missing `userId` or `conversationId` stores nothing and retrieves nothing.
14. Assembly inserts a separate system message labelled `Working memory:` when
    retrieved items exist. That message is not a history turn.
15. Assembly still uses Prompt 16 prompt-token budgeting and the 4096 window.
16. The working-memory store is process memory. It is not a process-wide raw
    history cache. A restart clears it.

Session scope in this step means the signed-in user identity plus the request
conversation id. The app has no separate server session-memory id.

## 3. Pre-stated acceptance criteria

| ID | Criterion | Method | Pass condition |
| --- | --- | --- | --- |
| P17-01 | Derivation is deterministic. | Derive the same history twice. | Items and text are identical. |
| P17-02 | Working memory is distinct from raw history. | Assemble a conversation with derived items. | History turns stay `user`/`assistant`. Working memory is a separate `Working memory:` system message. |
| P17-03 | Working memory is distinct from saved notes. | Assemble with saved notes and working memory. | First system prompt still contains `User memory notes:`. Working memory text is not written into that saved-note block. |
| P17-04 | Retrieval is conversation-scoped. | Write conversation A and conversation B, retrieve A. | A contains A's marker. A does not contain B's marker. |
| P17-05 | Retrieval is user-scoped. | Write user A and user B on the same conversation id, retrieve A. | A does not contain B's marker. |
| P17-06 | Irrelevant conversations are not mixed in assembly. | Assemble A after B was stored. | A's prompt does not contain B's last-user goal or attachment name. |
| P17-07 | Expiration drops idle records. | Write at `t0`, retrieve at `t0 + TTL`, then at `t0 + TTL + 1`. | TTL boundary still returns items. One millisecond later returns none. |
| P17-08 | Empty or malformed history does not throw. | Derive from `null`, bad roles, empty text. | Returns a valid item list or an empty list. No throw. |
| P17-09 | Client cannot inject working memory. | Source review of the chat route. | Route derives and retrieves with `user.id`. Route does not read a client `workingMemory` field. |
| P17-10 | Live path stays local Ollama and uses the assembler. | Source review of route and provider. | Route calls working-memory retrieve and `assembleContext`. `resolveProvider()` still returns Ollama. |
| P17-11 | Existing verified checks still pass. | Run the commands in section 8. | Listed commands exit 0. |
| P17-12 | No invented numbers. | Compare published counts with test or command output. | Every published count, TTL policy value, and test outcome comes from this step's code or recorded run. |

## 4. Out of scope

- Persistent memory product changes (Prompt 18)
- Summary generation (Prompt 19)
- Server-side conversation storage
- Cross-device working memory
- Model-written memory extraction
- Raising the 4096 serving window

## 5. Measurement results

Measured with
`node --experimental-strip-types --import ./tests/register-ts-resolve.mjs .tmp/measure_memory_prompt17.mjs`.

| Item | Value |
| --- | --- |
| Policy TTL | `WORKING_MEMORY_TTL_MS` = 1800000 |
| Hello derived items | `turn_count` = `1`, `last_user_goal` = `Hello` |
| Hello retrieved item count | 2 |
| Hello prompt tokens without working memory | 212 |
| Hello prompt tokens with working memory | 226 |
| Hello message count with working memory | 3 |
| `usedWorkingMemory` | true |

The 212-token Hello count matches the Prompt 16 measurement for the same
two-message prompt without working memory.

### Acceptance outcomes

| ID | Result | Evidence |
| --- | --- | --- |
| P17-01 | Pass | `derivation is deterministic` |
| P17-02 | Pass | `working memory stays distinct from raw history and saved notes` |
| P17-03 | Pass | same test: saved notes stay in the first system prompt |
| P17-04 | Pass | `retrieval is conversation-scoped and user-scoped` |
| P17-05 | Pass | same test: user B marker absent from user A retrieval |
| P17-06 | Pass | `irrelevant conversations are not mixed in assembly` |
| P17-07 | Pass | `expiration keeps the TTL boundary and drops the next millisecond` |
| P17-08 | Pass | `malformed history does not throw` |
| P17-09 | Pass | `chat route derives working memory for the signed-in user` |
| P17-10 | Pass | route calls `rememberWorkingMemory`, `retrieveWorkingMemory`, and `assembleContext`. Provider source contains `kind: "ollama"`. |
| P17-11 | Pass | Section 8 commands exited 0. |
| P17-12 | Pass | Published counts come from the measurement script, test output, or policy constants in `src/lib/ai/workingMemory.ts`. |

## 6. Files for this step

- Added `docs/SHORT_TERM_MEMORY.md`
- Added `src/lib/ai/workingMemory.ts`
- Added `src/lib/ai/history.ts`
- Added `tests/short-term-memory.test.mjs`
- Updated `src/lib/ai/assemble.ts`
- Updated `src/app/api/chat/stream/route.ts`
- Updated `docs/API.md`
- Updated `package.json`
- Updated `.github/workflows/ci.yml`

## 7. Cost and resource record

- Paid services used: none. Cost: 0.
- Cloud GPU or Colab: not used.
- Hosted AI API calls: 0.
- Local Ollama inference calls in this step: 0.
- New npm packages: none.
- Working-memory store: in-process `Map`. No disk write.
- Wall-clock duration of the whole step was not measured. No duration is
  claimed for the step as a whole.
- `npm run test:memory` reported duration 354.2338 ms on the recorded run.
- `npm run build` reported `Compiled successfully in 5.5s` and generated 22
  routes.

## 8. Commands

All commands ran from the project root on 2026-12-28.

| Check | Exact command | Outcome |
| --- | --- | --- |
| Short-term memory tests | `npm run test:memory` | Exit 0. 7 tests passed. Duration 354.2338 ms. |
| Context assembly tests | `npm run test:context` | Exit 0. 11 tests passed. Duration 6828.9371 ms. |
| Auth regression | `npm run test:auth` | Exit 0. 5 tests passed. |
| Tokenizer regression | `npm run test:tokenizer` | Exit 0. 6 tests, OK. |
| Conversation contract | `npm run test:conversation-contract` | Exit 0. 6 tests passed. |
| Chat shell contract | `npm run test:chat-shell` | Exit 0. 4 tests passed. |
| Schema contract | `npm run check:schema` | Exit 0. `Schema contract passed: 10 tables have RLS; tenant keys and metadata-only storage checks present.` |
| Format | `npm run format:check` | Exit 0. `All matched files use Prettier code style!` |
| Lint | `npm run lint` | Exit 0. ESLint reported 1 warning in `src/lib/conversations/server.ts`: `'request' is defined but never used`. This step did not edit that file. |
| Typecheck | `npm run typecheck` | Exit 0. |
| Production build | `npm run build` | Exit 0. Compiled successfully in 5.5s. 22 routes generated. |
| Working-memory measurement | `node --experimental-strip-types --import ./tests/register-ts-resolve.mjs .tmp/measure_memory_prompt17.mjs` | Exit 0. Values in section 5. |

Node warned that `package.json` has no `"type": "module"`. The tests still
passed.

## 9. Known limitations

- Working memory lives in one Next.js process. A restart or a second server
  instance does not share it.
- The live chat path still receives raw history from the client. Untagged
  turns from another conversation can still be assembled if the client sends
  them. Working memory itself stays keyed by signed-in user and conversation
  id.
- Conversation ids are still client-supplied. A signed-in user can write
  working memory under any conversation id they send.
- The 1,800,000 ms TTL is a policy constant. Session length was not measured.
- Last-user-goal capping uses 240 characters, not tokens.
- Working memory is derived from the current request history only. It does not
  recover turns the client omitted.
- Saved Settings notes remain browser-local and user-wide. They are still sent
  on every conversation. Prompt 18 owns persistent-memory product changes.
- A signed-in browser chat through `/api/chat/stream` was not exercised in
  this step. Route behavior was checked by source review and unit tests.
- CI now runs `npm run test:memory`. That workflow was not executed on GitHub
  in this step.
- The repository is still not a Git repository, so this step cannot show a
  Git diff.
- Production build generated 22 routes. Prompt 16 recorded 20. This step did
  not add those extra routes.

## 10. Security and privacy implications

- Working-memory keys use the signed-in `user.id`. The client cannot set
  another user's key.
- Retrieval for conversation A does not return conversation B items.
- The client cannot inject working-memory items.
- Derived last-user goals and attachment names are conversation text. They
  stay in process memory until TTL expiry or process restart.
- Working memory is not written to `localStorage` or logs by this step.
- Saved notes and raw history remain separate from derived working memory.
- Chat remains on local Ollama. No hosted AI key was added.
- Future logs must not store working-memory text or full prompts.

## 11. Next-prompt readiness

Prompt 18 is user preferences and persistent memory foundation. It can keep
working memory as the short-lived conversation record and add user-controlled
persistent records with provenance, consent, and edit/delete.

Prompt 18 must not treat derived working memory as a silent long-term profile.

## 12. End-of-prompt report

### Files changed

See section 6.

### Behavior delivered

- Conversation-scoped and user-scoped working memory with derivation,
  replacement, retrieval, and idle expiration.
- Raw history, saved notes, and derived working memory stay distinct in the
  assembled prompt.
- Tests prove irrelevant conversations and other users are not mixed.

### Tests

See section 8. Memory tests, listed regressions, format, lint, typecheck, and
production build passed.

### Known limitations

See section 9.

### Security and privacy

See section 10.

### Cost

See section 7. Paid cost: 0.

### Next prompt

Prompt 18: user preferences and persistent memory foundation.

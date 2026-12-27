# RIKE-AI — User preferences and persistent memory foundation

Date: 2026-12-28
Step: 18 (User preferences and persistent memory foundation)
Status: Implementation and recorded tests complete.

Sources: `RIKE-AI-FINAL-MASTER-DEVELOPMENT-PLAN.docx`,
`docs/SHORT_TERM_MEMORY.md`, `docs/adr/ADR-003-memory-and-storage.md`,
`src/lib/types.ts`, `src/components/SettingsModal.tsx`,
`src/lib/services/localStore.ts`.

Hard rules kept in this step:

- No third-party AI inference or agent API.
- Do not invent results, prices, availability, or durations.
- Do not infer memory from chat.
- Do not retain a sensitive trait without consent, a recorded lawful basis,
  and user control.
- Working memory from Prompt 17 stays separate from persistent records.

## 1. Current preference and memory facts

These facts were read from the repository before this step changed code.

| Fact | Current value | Source |
| --- | --- | --- |
| Saved memory shape | `{ id, content, createdAt }` | `src/lib/types.ts` |
| Memory persistence | Browser `localStorage` `rike.v1.memory` | `src/lib/services/localStore.ts` |
| Memory UI | Add, delete one, delete all. No edit. | `src/components/SettingsModal.tsx` |
| Preferences UI | Language, theme, name, reply style | same Settings modal |
| Memory HTTP API | documented in `docs/API.md`, not implemented | repository route list |
| Settings HTTP API | documented in `docs/API.md`, not implemented | repository route list |
| Chat memory send | every saved note `content` string | `src/lib/useRikeApp.ts` |
| Working memory | Prompt 17 derived conversation record | `src/lib/ai/workingMemory.ts` |

## 2. Record and preference policy

1. A persistent memory record is user-controlled. The app does not create one
   from chat text, working memory, or model output.
2. Each record stores: `id`, `content`, `createdAt`, `updatedAt`,
   `provenanceSource`, `confidence`, `consent`, `sensitiveCategory`, and
   `lawfulBasis`.
3. New records use provenance `user_entered`. Legacy browser notes migrate to
   provenance `legacy_local_note`.
4. User-asserted confidence is the policy constant `1`. This is not a model
   score.
5. Content is trimmed, collapsed whitespace, and capped at 240 characters.
6. A record is stored only when `consent` is true.
7. Sensitive categories are: `none`, `health`, `religion`, `politics`,
   `sexuality`, `ethnicity`, `biometric`.
8. If `sensitiveCategory` is not `none`, `lawfulBasis` must be a non-empty
   user-supplied string and `consent` must be true.
9. Chat assembly receives only records with `consent` true.
10. The user can view, edit, withdraw consent, delete one, or delete all
    records in Settings.
11. Withdrawing consent keeps the record visible and excludes it from chat.
12. Preferences are the existing `Settings` fields: language, theme, userName,
    responseStyle, modelSlug.
13. `GET/POST /api/memory`, `PATCH/DELETE /api/memory/{id}`,
    `DELETE /api/memory`, and `GET/PUT /api/settings` require a signed-in
    user. The server uses that user id. The client cannot choose another
    user's id.
14. Server persistence uses Supabase tables keyed by `user_id`, with RLS.
    Browser `localStorage` remains the live UI fallback when the API is
    unavailable.
15. Working memory is not written into persistent records.

## 3. Pre-stated acceptance criteria

| ID | Criterion | Method | Pass condition |
| --- | --- | --- | --- |
| P18-01 | New records carry provenance, confidence, and timestamps. | Create a user-entered record in the domain module. | Record has `user_entered`, confidence `1`, and ISO `createdAt`/`updatedAt`. |
| P18-02 | Consent is required to store. | Create with `consent` false. | Validation rejects the record. |
| P18-03 | Sensitive traits need lawful basis and consent. | Create `health` without lawful basis, then with basis and consent. | First rejects. Second accepts. |
| P18-04 | The app does not infer memory from chat. | Source review of chat route, working memory, and record module. | No path writes a persistent record from history or model output. |
| P18-05 | Edit and delete change only the target record. | Domain edit and delete tests. | Edited content and `updatedAt` change. Other records stay. Delete removes only that id. |
| P18-06 | Withdrawn consent is excluded from chat memory. | Filter helper used by the chat send path. | `consent` false records are absent from the sent note list. |
| P18-07 | Legacy notes migrate without data loss of content. | Normalize `{ id, content, createdAt }`. | Content and id stay. New fields are filled. |
| P18-08 | Memory and settings APIs require sign-in. | Source review and unauthenticated HTTP probe if a local server is already running. | Routes call `getSignedInUser`. Unauthenticated probe, if run, returns 401. |
| P18-09 | Settings UI can view and change preferences and memory. | Source review of Settings modal and app wiring. | UI shows preference controls, memory provenance/consent, edit, and delete. |
| P18-10 | Schema contract includes the new tables and RLS. | Run the memory schema check. | Check exits 0. |
| P18-11 | Existing verified checks still pass. | Run the commands in section 8. | Listed commands exit 0. |
| P18-12 | No invented numbers. | Compare published counts with test or command output. | Every published count and test outcome comes from this step's code or recorded run. |

## 4. Out of scope

- Automatic memory extraction from chat
- Cross-device sync as the only live UI path
- Summary generation (Prompt 19)
- Changing working-memory TTL or derivation
- Hosted AI APIs

## 5. Measurement results

Recorded on 2026-12-28 from the commands in section 8 and from the live
local probes listed below.

| ID | Result |
| --- | --- |
| P18-01 | Pass. `npm run test:prefs`: new record has `user_entered`, confidence `1`, and matching ISO timestamps. |
| P18-02 | Pass. Create with `consent` false is rejected. |
| P18-03 | Pass. `health` without lawful basis rejects. `health` with basis and consent accepts. |
| P18-04 | Pass. Chat route, working memory, and record module do not write persistent records from history or model output. Chat send uses `consentedMemoryNotes`. |
| P18-05 | Pass. Edit changes only the target content and `updatedAt`. Delete removes only that id. |
| P18-06 | Pass. Withdrawn-consent records are absent from the sent note list. |
| P18-07 | Pass. Legacy `{ id, content, createdAt }` keeps id and content and fills the new fields. |
| P18-08 | Pass. Routes call `getSignedInUser`. Unauthenticated probes on `http://localhost:3000` returned `401` with `{"error":"Sign in required."}` for `GET/POST/DELETE /api/memory`, `PATCH/DELETE /api/memory/{id}`, and `GET/PUT /api/settings`. |
| P18-09 | Pass. Settings UI source review found preference controls, provenance, consent, edit, and delete. Browser check on `http://localhost:3000` opened Settings, blocked Add without consent, saved a consented note with `user_entered` and confidence `1`, edited the note, withdrew consent, saved a `health` note only after consent and a lawful basis, deleted notes, and changed reply style. |
| P18-10 | Pass. `npm run check:memory-schema` exited 0: `Memory schema contract passed: 2 tables have RLS and user-owned keys.` |
| P18-11 | Pass. Listed commands exited 0. See section 8. |
| P18-12 | Pass. Published counts and outcomes come from this step's recorded runs. |

Live signed-in probes from the browser session:

- `GET /api/memory` returned `503` and
  `Memory tables are missing. Apply supabase/migrations/20261228010000_persistent_memory.sql.`
- `GET /api/settings` returned `503` and
  `Preference tables are missing. Apply supabase/migrations/20261228010000_persistent_memory.sql.`
- REST probe of the live Supabase project returned `404` `PGRST205` for
  `user_memory_records` and `user_preferences`.

The live UI still saved and reloaded the test note from browser
`localStorage` after those `503` responses.

## 6. Files for this step

- Added `docs/PERSISTENT_MEMORY.md`
- Added `src/lib/memory/records.ts`
- Added `src/lib/memory/server.ts`
- Added `src/app/api/memory/route.ts`
- Added `src/app/api/memory/[id]/route.ts`
- Added `src/app/api/settings/route.ts`
- Added `supabase/migrations/20261228010000_persistent_memory.sql`
- Added `scripts/check-memory-schema-contract.mjs`
- Added `tests/persistent-memory.test.mjs`
- Updated `src/lib/types.ts`
- Updated `src/lib/services/localStore.ts`
- Updated `src/lib/useRikeApp.ts`
- Updated `src/components/SettingsModal.tsx`
- Updated `src/components/AppShell.tsx`
- Updated `src/lib/i18n.ts`
- Updated `docs/API.md`
- Updated `package.json`
- Updated `.github/workflows/ci.yml`
- Prettier also reformatted
  `src/app/api/v1/conversations/[conversationId]/route.ts`,
  `src/app/api/v1/conversations/[conversationId]/messages/route.ts`,
  `src/lib/services/httpStorage.ts`, and
  `tests/conversation-persistence.test.mjs` so `format:check` could pass.

## 7. Cost and resource record

- Paid services used: none. Cost: 0.
- Cloud GPU or Colab: not used.
- Hosted AI API calls: 0.
- Local Ollama inference calls in this step: 0.
- New npm packages: none.
- Browser `localStorage` remains the live preference and memory store.
- Wall-clock duration of the whole step was not measured. No duration is
  claimed for the step as a whole.
- `npm run test:prefs` reported duration 14.3918 ms on the recorded run.
- `npm run build` reported `Compiled successfully in 2.7s` and generated 26
  routes.

## 8. Commands

All commands ran from the project root on 2026-12-28.

| Check | Exact command | Outcome |
| --- | --- | --- |
| Persistent memory tests | `npm run test:prefs` | Exit 0. 8 tests passed. Duration 14.3918 ms. |
| Short-term memory tests | `npm run test:memory` | Exit 0. 7 tests passed. Duration 377.0454 ms. |
| Context assembly tests | `npm run test:context` | Exit 0. 11 tests passed. Duration 7026.4454 ms. |
| Auth regression | `npm run test:auth` | Exit 0. 5 tests passed. |
| Tokenizer regression | `npm run test:tokenizer` | Exit 0. 6 tests, OK. |
| Conversation contract | `npm run test:conversation-contract` | Exit 0. 6 tests passed. |
| Chat shell contract | `npm run test:chat-shell` | Exit 0. 4 tests passed. |
| Schema contract | `npm run check:schema` | Exit 0. `Schema contract passed: 10 tables have RLS; tenant keys and metadata-only storage checks present.` |
| Memory schema contract | `npm run check:memory-schema` | Exit 0. `Memory schema contract passed: 2 tables have RLS and user-owned keys.` |
| Format | `npm run format:check` | Exit 0. `All matched files use Prettier code style!` |
| Lint | `npm run lint` | Exit 0. ESLint reported 2 warnings: unused `request` in `src/lib/conversations/server.ts`, and a missing `setActive` dependency in `src/lib/useRikeApp.ts`. |
| Typecheck | `npm run typecheck` | Exit 0. |
| Production build | `npm run build` | Exit 0. Compiled successfully in 2.7s. 26 routes generated. |

Node warned that `package.json` has no `"type": "module"`. The tests still
passed.

## 9. Known limitations

- The Prompt 18 migration was not applied to the live Supabase project.
  Signed-in `/api/memory` and `/api/settings` returned 503. Cross-device
  persistence is not live.
- Browser `localStorage` remains the live UI store. It is not encrypted and
  it stays on that browser profile.
- Settings and memory APIs use the Supabase admin client. Table RLS is
  present in the migration, but the admin client bypasses RLS. Isolation
  depends on the server filter `user_id = user.id`.
- Hydration loads settings and memory even when conversation listing fails.
  The signed-in tenant probe returned `503` `tenant_not_provisioned`, and
  the UI showed `Could not load saved data from this browser.`
- Existing records can change content, consent, and delete. Category and
  lawful basis are shown after save. The list UI does not edit category
  after save.
- Legacy notes migrate with `consent` true so previously saved content is
  not dropped. Those notes were stored before this consent control existed.
- Confidence is the policy constant `1`. It is not a model score.
- Sensitive detection is user-declared. The app does not inspect note text
  for health, religion, or other traits.
- `docs/DATABASE_SCHEMA.md` and `npm run check:schema` still describe the
  earlier 10-table contract. The new tables are checked by
  `npm run check:memory-schema`.
- CI now runs `npm run test:prefs` and `npm run check:memory-schema`. That
  workflow was not executed on GitHub in this step.
- The repository is still not a Git repository, so this step cannot show a
  Git diff.
- Production build generated 26 routes. Prompt 17 recorded 22. This step
  added `/api/memory`, `/api/memory/[id]`, and `/api/settings`.

## 10. Security and privacy implications

- Memory and settings APIs require a signed-in user. Unsigned probes
  returned 401.
- Server queries filter by the signed-in `user.id`. The client cannot set
  another user's id.
- The app does not infer persistent records from chat, working memory, or
  model output.
- Chat receives only records with `consent` true.
- A sensitive category is stored only with consent and a user-supplied
  lawful basis.
- Users can view provenance, timestamps, consent, and sensitive fields, and
  can edit, withdraw consent, or delete.
- Browser memory notes remain readable to anyone who can use that browser
  profile.
- Chat remains on local Ollama. No hosted AI key was added.
- Future logs must not store memory note text or lawful-basis text.

## 11. Next-prompt readiness

Prompt 19 is conversation summaries and retrieval. Summaries must not become
silent persistent memory records. Apply
`supabase/migrations/20261228010000_persistent_memory.sql` before treating
server memory as live.

## 12. End-of-prompt report

### Files changed

See section 6.

### Behavior delivered

- User-controlled memory records with provenance, confidence, timestamps,
  consent, edit, and delete.
- Settings UI and signed-in APIs for viewing and changing preferences and
  memory.
- Sensitive notes require consent and a recorded lawful basis.
- Chat receives only consented notes. The app does not infer traits from
  chat.

### Tests

See section 8. Persistent-memory tests, listed regressions, format, lint,
typecheck, and production build passed.

### Known limitations

See section 9.

### Security and privacy

See section 10.

### Cost

See section 7. Paid cost: 0.

### Next prompt

Prompt 19: conversation summaries and retrieval.

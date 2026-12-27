# RIKE-AI — Phase 1 integration, acceptance, and handoff

Date: 2026-12-28
Step: 25 (Phase 1 integration, acceptance, and handoff)
Status: Acceptance record and Phase 2 readiness report.

Sources: `RIKE-AI-FINAL-MASTER-DEVELOPMENT-PLAN.docx` (item 25),
`docs/REQUIREMENTS.md`, `docs/RELEASE_PIPELINE.md`,
`docs/CONVERSATION_SUMMARIES.md`, `docs/ATTACHMENT_PIPELINE.md`,
`docs/MODEL_FEASIBILITY.md`, `tests/`, `scripts/`.

Hard rules kept in this step:

- No third-party AI inference or agent API is introduced.
- No result, price, availability, or duration is invented.
- No model is downloaded, swapped, or run through a hosted service.
- A public release is not claimed unless its gates are met.
- The release tag is local only. No remote push, deploy, or paid service is
  used.

## 1. Scope and method

Phase 1 integration acceptance covers these behaviour groups:

1. Bengali, English, and mixed-language turn handling.
2. Follow-up turns across a conversation.
3. Long context within the 4096-token serving window and 3584-token input
   budget.
4. Conversation persistence, failed-save retry, and reload.
5. Streaming over Server-Sent Events.
6. Cancellation and recovery from partial or offline replies.
7. File uploads, untrusted extraction wrapping, privacy, and delete.
8. Authorization guards and local-only model rules.

The suite also reruns the existing regression suites, schema contract checks,
format, lint, typecheck, production build, local HTTP smoke, and a capped
local Ollama probe.

Test evidence has three levels:

- **Deterministic acceptance tests:** `tests/phase1-acceptance.test.mjs` calls
  the real context assembler, tokenizer, working-memory store, streaming
  client, persistence client, and attachment pipeline. It uses a local HTTP
  stub where a signed-in server is needed. It does not claim a live database
  or live auth result.
- **Regression and build checks:** existing Phase 1 tests, other test suites,
  schema checks, format, lint, typecheck, and production build.
- **Live local checks:** `npm run smoke` against a running local server and
  `npm run check:phase1-live` against loopback Ollama. These calls are local.
  The Ollama probe is capped at 64 generated tokens per prompt. That cap is a
  test setting, not a product reply-length claim.

## 2. Pre-stated acceptance criteria

| ID | Criterion | Method | Pass condition |
| --- | --- | --- | --- |
| P25-01 | Bengali, English, and mixed turns keep language rules and text. | `npm run test:phase1-acceptance` case P25-01 | Each turn text is unchanged, the system prompt has the matching language rule, and input tokens stay within budget. |
| P25-02 | Follow-ups keep order, scope, and ownership. | P25-02 test | Earlier turns stay in order, latest user turn is last, working memory is conversation/user scoped, and foreign turns are dropped. |
| P25-03 | Long context is bounded and keeps the latest turn. | P25-03 test | Oldest turns drop, latest turn stays, prompt tokens are `<= 3584`, omitted note appears without summary, summary appears without omitted note, and assembly is deterministic. |
| P25-04 | Persistence retries and reloads. | P25-04 test | First save gets 503 and retries with the same body and revision. New storage instance reloads the same conversation and messages with the tenant header. |
| P25-05 | Streaming preserves UTF-8 text and completes once. | P25-05 test | Split SSE chunks produce ordered Bengali/mixed deltas and one `done` result. One request is made. |
| P25-06 | Cancellation and recovery are safe. | P25-06 test | Stop cancels the reader with no callbacks. Incomplete stream keeps partial deltas and errors. Regenerate starts fresh. Offline 503 returns a safe error message. |
| P25-07 | Uploads are hashed, private, untrusted, and deletable. | P25-07 test | SHA-256 matches, scan is `not_configured`, extract is wrapped in the user turn only, foreign user is denied, owner delete removes bytes. |
| P25-08 | Authorization guards and local provider rules hold. | P25-08 test | Signed-in, admin, and conversation routes call their guards. Proxy rejects unsigned API paths. Provider is loopback Ollama. No hosted SDK, key, or endpoint marker exists. |
| P25-09 | Existing verification still passes. | Commands in section 6 | `format:check`, `lint`, `typecheck`, `build`, schema checks, and all listed test suites exit 0. |
| P25-10 | Live local checks pass. | `npm run smoke`, `npm run check:phase1-live`, local curl probes | Login, health, ready, and public control respond. Unsigned protected APIs return 401. Loopback Ollama answers the capped probes without a transport error. Quality mismatches are recorded as gaps, not hidden. |
| P25-11 | A reproducible release tag exists. | Git commands in section 5 | Repository is initialized, files are committed, annotated tag `v0.1.0-phase1` points at the commit, working tree is clean, and `.env.local` is not tracked. |
| P25-12 | Acceptance record and Phase 2 readiness exist. | Documentation check and test P25-12 | This document has criteria, recorded checks, known gaps, cost record, security/privacy notes, and next-prompt readiness. |

A critical test failure stops the handoff. A quality gap in the borrowed local
model is recorded and blocks a public release claim, not a Phase 1 handoff
tag.

## 3. Environment and measured inputs

| Item | Value | Source |
| --- | --- | --- |
| Date | 2026-12-28 | Local session date |
| Node / npm | v24.21.0 / 11.19.0 | `node --version`, `npm --version` |
| Python | 3.14.8 | `python --version` |
| Package version | 0.1.0 | `package.json` |
| Local app server | `http://localhost:3000` was running during acceptance | `curl /login` returned 200 |
| Live model | Borrowed `qwen2.5:1.5b`, size 986061892, digest `65ec06548149b04c096a120e4a6da9d4017ea809c91734ea5631e89f96ddc57b` | Loopback `GET /api/tags` |
| Git | Folder was not a Git repository at the start of this step | `git status` failed with "not a git repository" |

## 4. Fixes and blockers in this step

- `npm run format:check` failed on `scripts/check-checkpoint-store.mjs` because
  of earlier concurrent work. Prettier reformatted that file only. Formatting
  now passes for the whole repository.
- The Phase 1 runner previously omitted several suites that exist in the
  repository: summaries, streaming transport, conversation management,
  backend, adapter, model feasibility, model strategy, and UX/accessibility.
  The runner now includes them, plus the new acceptance suite.
- No product source behaviour change was needed for the acceptance cases.
- A later verification check found a real summary retrieval gap: Bengali query
  tokens split at vowel signs because combining marks were not in the token
  pattern. The pattern now includes combining marks, and
  `tests/summary-retrieval.test.mjs` has a Bengali regression test. The tag was
  moved to include this fix.

Remaining gaps that are not fixed in this step are listed in section 8.

## 5. Reproducible release record

Tag: `v0.1.0-phase1` (local annotated Git tag).

The tag points at the latest handoff commit. The folder was not a Git
repository before this step, so this is the first commit baseline. The tag was
later moved to include the Bengali summary tokenization fix. No remote, push,
or deploy is used. Reproduce the tree with:

```bash
git show v0.1.0-phase1 --stat
git rev-parse v0.1.0-phase1
npm ci
npm run test:phase1
npm run check:schema && npm run check:memory-schema && npm run check:attachment-schema
npm run verify
```

`.env.local` stays ignored by `.gitignore` and is not committed. Release
checks are recorded in section 7.

## 6. Commands

All commands run from the project root on 2026-12-28.

| Check | Exact command |
| --- | --- |
| Phase 1 acceptance | `npm run test:phase1-acceptance` |
| Phase 1 full suite | `npm run test:phase1` |
| Format | `npm run format:check` |
| Lint | `npm run lint` |
| Typecheck | `npm run typecheck` |
| Production build | `npm run build` |
| Schema contracts | `npm run check:schema && npm run check:memory-schema && npm run check:attachment-schema` |
| Local HTTP smoke | `npm run smoke` |
| Capped local model probe | `npm run check:phase1-live` |
| Optional checks | `npm run test:model-feasibility`, `npm run test:summary` |

## 7. Recorded checks

Recorded from real command output on 2026-12-28. Outcomes are filled after
each run. No result is predicted.

| Command | Outcome |
| --- | --- |
| `npm run test:phase1-acceptance` | Exit 0. 9 tests, 9 pass, 0 fail. Duration 3165.7957 ms. |
| `npm run test:phase1` | Exit 0. `Phase 1 tests passed.` 138 Node tests across 21 suites and 40 Python tests across 7 modules, all pass. |
| `npm run format:check` | Exit 0. `All matched files use Prettier code style!` |
| `npm run lint` | Exit 0. No lint output. |
| `npm run typecheck` | Exit 0. No type errors. |
| `npm run build` | Exit 0. `Compiled successfully in 32.9s`; TypeScript finished in 5.9s; 28 static pages generated; 31 route entries listed. |
| `npm run check:schema` | Exit 0. `Schema contract passed: 10 base tables have RLS; tenant keys, metadata-only storage, durable snapshots, and indexed conversation search checks are present.` |
| `npm run check:memory-schema` | Exit 0. `Memory schema contract passed: 2 tables have RLS and user-owned keys.` |
| `npm run check:attachment-schema` | Exit 0. `Attachment schema contract passed: 1 table has RLS and a private bucket.` |
| `npm run smoke` | Exit 0. login 200, health 200, public-control 200, attachments 401, chat 401, telemetry 401, ready 200, `Smoke tests passed.` |
| `npm run check:phase1-live` | Exit 0. 4 capped loopback probes returned HTTP 200 with non-empty replies: Bengali 55 chars / 2758 ms (expected keyword not matched), English 5 chars / 358 ms (matched), mixed 217 chars / 3056 ms (matched), follow-up 19 chars / 319 ms (matched). Total 6581 ms. Result file: `data/eval/phase1_live_acceptance.json`. |
| Local unsigned API probe | `/api/memory`, `/api/settings`, `/api/attachments`, `/api/admin/overview`, and `/api/v1/conversations` returned 401 on `http://localhost:3000`. `/api/health` returned 200. `/api/ready` returned 200 with config, supabase, and model `ok`. |
| Git release tag check | Pass after the release commit: annotated tag `v0.1.0-phase1` resolves to the release commit, `git status --short` is empty, and `.env.local` is not tracked. The exact commit id is in the end-of-prompt report. |

First live capped probe run (before the script recorded local date instead of UTC
date) also exited 0 with HTTP 200 on all four probes; its Bengali excerpt was
cut off before the expected keyword. The recorded run above is the second run.

A separate earlier uncapped direct Bengali probe in this session returned a
non-empty but rambling and incorrect Bengali reply after 48,016 ms (712 eval
tokens). That observation is a model-quality gap, not an acceptance pass.

## 8. Known gaps and Phase 2 readiness

Phase 1 handoff is complete enough to start Phase 2 work. The project is
**not ready for a public release or live user traffic** on 2026-12-28.
Open gaps:

1. **Model quality and language performance.** The borrowed
   `qwen2.5:1.5b` model is a temporary development foundation. In the capped
   local probe, the Bengali reply did not contain the expected capital name and
   included an incoherent phrase. The earlier uncapped Bengali probe was also
   incorrect and rambling and took 48,016 ms for 712 eval tokens. English,
   mixed code explanation, and the follow-up name answer matched their expected
   keywords in the capped run. A public release needs a fixed
   Bengali/English/Banglish evaluation with recorded answers and the planned
   `Qwen3.5-2B` trial from `docs/MODEL_FEASIBILITY.md`.
2. **Live Supabase schema.** Earlier steps recorded that the Prompt 18 and
   Prompt 20 migrations were not applied to the live Supabase project.
   Signed-in memory and attachment calls fell back to local storage or a
   local directory. Cross-device persistence is not live.
3. **Live auth and admin verification.** New-account signup, OTP or link
   verification, login, reset, logout, delete, and live admin protection were
   not re-run in this step. No test account credentials were used.
4. **Request rate limits.** A per-user rate limit and 429 response are not
   implemented. The 1 MiB JSON body cap exists. History, memory, field, and
   upload count caps are partial.
5. **Browser end-to-end tests.** UI and accessibility checks in CI are
   source-contract tests. No Playwright or other browser driver is installed.
   A signed-in browser chat, stop, retry, regenerate, upload, and delete run
   was not executed in this step.
6. **Staging and remote.** No staging host, remote Git repository, or CI run
   on GitHub exists. The release tag is local. No host price, uptime, or
   availability is claimed.
7. **Model timeout and speed.** Local CPU replies can be slow. The streaming
   path has a 90-second upstream timeout and the client has a 125-second total
   deadline. No latency target is claimed. The capped probe records measured
   elapsed time only for its own run.
8. **Malware scanning.** Uploads record `not_configured`. That is not a clean
   scan result.
9. **Summary wiring.** The summary capability exists and is tested, but the
   live chat route still accepts only a client summary string. Generated
   summaries are not stored or wired into the route yet.
10. **Search UI performance.** Database trigram search is specified and
    structurally checked. No representative dataset timing was measured in
    this step.

## 9. Phase 2 readiness report

### Ready to reuse

- Next.js monolith with strict TypeScript, lint, Prettier, and production
  build passing.
- Local-only Ollama adapter with loopback guard, streaming, timeout,
  cancellation, and token budgeting.
- Context assembler with Qwen2.5 tokenizer, system rules, recent-turn
  priority, summaries, working memory, and attachment references.
- User-controlled persistent memory domain and API guards.
- Conversation persistence client with tenant headers, signed cursors,
  retries, pagination, archive, delete, and search.
- Attachment pipeline with type/size checks, SHA-256, private local storage,
  untrusted extraction wrapping, retention, and delete.
- Pluggable summary capability with provenance, freshness, and retrieval.
- Regression and acceptance suites wired into one Phase 1 command.

### Must finish before a public release

1. Create and push a remote repository and run CI on GitHub.
2. Get a test account and verify live signup, login, refresh, logout, reset,
   delete, and admin denial.
3. Apply the memory and attachment migrations to the live Supabase project
   and verify RLS with two accounts.
4. Add per-user request rate limiting and remaining field/count caps.
5. Run a signed-in browser acceptance pass for chat, stop, retry, regenerate,
   upload, delete, settings, and memory.
6. Run the fixed multilingual evaluation and complete the planned model trial
   and fine-tune-base decision.
7. Select a host that can reach loopback/private Ollama, record cost and
   approval, add supervision, backups, logs without secrets or prompts, and a
   firewall.
8. Add a real malware scanner before accepting untrusted files from the
   public.

### Phase 2 entry recommendation

Start Phase 2 data and training preparation in parallel with the operational
gaps above. Keep Phase 1 local-only and borrowed-model disclosure. Do not
promote the current build to public traffic until the must-finish list is
closed and recorded.

## 10. Cost and resource record

- Paid services used: none. Cost: 0.
- Cloud GPU or Colab: not used.
- Hosted AI API calls: 0.
- Local Ollama probe calls: the number and elapsed times recorded in
  `data/eval/phase1_live_acceptance.json`.
- Model downloads: 0. New npm or Python packages: 0.
- Network use: loopback app smoke and loopback Ollama probes only. The
  existing server also reached Supabase readiness, as recorded by
  `/api/ready`.
- No staging host is selected. No price, uptime, or availability is claimed.
- Whole-step wall-clock time was not measured. Measured command timings are
  local observations only.

## 11. Security and privacy implications

- No third-party AI inference or agent API is added. The chat path stays on
  loopback Ollama.
- Unsigned protected APIs return 401. Health, readiness, and public control
  are public and carry no secrets.
- `.env.local` is ignored and was not committed. The release tree must not
  contain live secrets.
- Acceptance tests use fixed synthetic text and a temporary attachment
  directory under the system temp folder. No real user data is sent.
- The local model probe uses fixed synthetic prompts and writes only a short
  reply excerpt to `data/eval/phase1_live_acceptance.json`.
- Logs must not contain prompt text, memory text, attachment bytes, or
  secrets. Earlier redaction checks still pass.
- The local release tag has no signature. Treat it as a baseline, not a
  verified supply-chain signature.

## 12. Next-prompt readiness

The repository now has a Git baseline, a local annotated release tag, a full
Phase 1 acceptance command, and a Phase 2 readiness record. The next prompt can
start Phase 2 preparation and training work, or close the must-finish release
gaps above. Do not claim public readiness from this tag alone.

## 13. End-of-prompt report

### Files changed

See section 14.

### Behaviour delivered

- Complete Phase 1 acceptance suite covering the requested behaviour groups.
- Unified Phase 1 test command includes the new and previously omitted suites.
- Local loopback model probe script with capped prompts and a measured result
  file.
- Whole-repository format gate fixed.
- Local Git baseline with annotated tag `v0.1.0-phase1`.
- Phase 2 readiness report with known gaps.

### Tests

See section 7 for exact commands and outcomes.

### Known limitations

See section 8.

### Security and privacy

See section 11.

### Cost

See section 10. Paid cost: 0.

### Next prompt

Use `docs/PHASE1_ACCEPTANCE.md` section 9 as the Phase 2 entry plan. Keep the
local-only, borrowed-weight, and no-invented-results rules.

## 14. Files changed in this step

- Added `docs/PHASE1_ACCEPTANCE.md`
- Added `tests/phase1-acceptance.test.mjs`
- Added `scripts/phase1-live-acceptance.mjs`
- Added `data/eval/phase1_live_acceptance.json` (measured local probe record)
- Updated `scripts/run-phase1-tests.mjs`
- Updated `package.json`
- Updated `.github/workflows/ci.yml`
- Updated `README.md`
- Prettier formatted `scripts/check-checkpoint-store.mjs` to fix the format gate

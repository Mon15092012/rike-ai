# RIKE-AI — Automated testing and release pipeline

Date: 2026-12-28
Step: 24 (Automated testing and release pipeline)
Status: Implementation and recorded tests complete.

Sources: `RIKE-AI-FINAL-MASTER-DEVELOPMENT-PLAN.docx`,
`docs/ENGINEERING_FOUNDATIONS.md`, `docs/adr/ADR-007-deployment-and-operations.md`,
`.github/workflows/ci.yml`, `package.json`, existing files under `tests/`.

Hard rules kept in this step:

- No third-party AI inference or agent API.
- Do not invent results, prices, availability, or durations.
- Do not claim a GitHub Actions run unless that run is recorded.
- Do not claim a staging deploy unless that deploy is recorded.
- Prompts 19, 21, and 22 were not started.

## 1. Current test and release facts

These facts were read from the repository before this step changed code.

| Fact | Current value | Source |
| --- | --- | --- |
| Existing Node/Python tests | auth, conversation contract, context, memory, prefs, attachments, telemetry, chat shell, tokenizer | `package.json` |
| Conversation persistence tests | script exists, not in CI | `package.json`, `.github/workflows/ci.yml` |
| Unified Phase 1 test command | none | `package.json` |
| CI build artifact upload | none | `.github/workflows/ci.yml` |
| Smoke script | none | `scripts/` |
| Staging instructions | ADR direction only. No host selected | `docs/adr/ADR-007-deployment-and-operations.md` |
| Git rollback baseline | folder is not a Git repository | `docs/REQUIREMENTS.md` NFR-14 |
| Browser E2E framework | none installed | `package.json` |

## 2. Pipeline policy

1. Phase 1 keeps the existing Node test runner. No new test framework is
   added.
2. Unit, integration, API, UI, accessibility, and security checks live in
   recorded test files and run from `npm run test:phase1`.
3. UI and accessibility tests in CI are source-contract tests. They check
   labels, roles, and keyboard hooks. They are not a browser driver run.
4. API tests in CI are source and domain tests. Live HTTP smoke tests run
   only when a local server is already up.
5. CI runs format, lint, typecheck, Phase 1 tests, schema checks, and
   production build, then uploads the `.next` build artifact.
6. Staging instructions target one host that can reach local Ollama. No
   host, price, or availability is assumed.
7. Rollback restores the previous known-good app build. Schema rollback
   stays a forward-fix unless a backup restore is approved.
8. Smoke tests do not send chat prompts and do not print secrets.

## 3. Pre-stated acceptance criteria

| ID | Criterion | Method | Pass condition |
| --- | --- | --- | --- |
| P24-01 | A Phase 1 test command runs unit tests. | Run `npm run test:phase1`. | Command exits 0. Existing unit suites pass. |
| P24-02 | An integration test covers attachment extract, untrusted wrap, and telemetry redaction together. | Run the new integration test. | Extracted text is wrapped. Metric event has no prompt text. |
| P24-03 | API regression checks cover signed-in and Super Admin routes. | Source review tests. | Protected routes call the matching guard. |
| P24-04 | UI regression checks cover composer controls. | Source review tests. | Composer has send, stop, and attach labels. |
| P24-05 | Accessibility regression checks cover labels and reduced motion. | Source review tests. | Login email field has a label. Composer textarea has an accessible name. CSS includes `prefers-reduced-motion`. |
| P24-06 | Security regression checks cover provider, secrets, and unsigned API reject. | Source review tests. | `resolveProvider()` returns Ollama. Secret key is not a `NEXT_PUBLIC_` name. Proxy rejects unsigned `/api/` paths. |
| P24-07 | CI runs the Phase 1 checks and uploads a build artifact. | Read `.github/workflows/ci.yml`. | Workflow runs `npm run test:phase1` and uploads `.next`. |
| P24-08 | Smoke tests exist and can run against a local server. | Run `npm run smoke` if `http://localhost:3000` is already up. | Public login page responds. Unsigned protected APIs return 401. |
| P24-09 | Staging and rollback instructions exist. | Read this document after the run. | Staging steps and rollback steps are present. No deploy is claimed unless recorded. |
| P24-10 | Existing verified checks still pass. | Run the commands in section 8. | Listed commands exit 0. |
| P24-11 | No invented numbers. | Compare published counts with test or command output. | Every published count and test outcome comes from this step's code or recorded run. |

## 4. Out of scope

- Prompt 19 conversation summaries
- Prompt 21 search and conversation management
- Prompt 22 UX and accessibility polish
- Prompt 25 full Phase 1 acceptance and release tag
- Installing Playwright or another browser driver
- Selecting or paying for a staging host
- Hosted AI APIs

## 5. Measurement results

Recorded on 2026-12-28 from the commands in section 8 and from the live
local smoke run.

| ID | Result |
| --- | --- |
| P24-01 | Pass. `npm run test:phase1` exited 0 and printed `Phase 1 tests passed.` The command ran 80 tests: 5 auth, 6 conversation contract, 11 context, 7 short-term memory, 8 persistent memory, 8 attachment, 9 telemetry, 4 chat shell, 3 conversation persistence, 1 integration, 6 API/security, 6 UI/a11y, and 6 tokenizer. |
| P24-02 | Pass. Integration test wrapped extracted attachment text and kept prompt text out of the telemetry snapshot. Duration 14.949 ms. |
| P24-03 | Pass. API/security tests confirmed signed-in, Super Admin, and conversation guards. |
| P24-04 | Pass. UI tests confirmed composer send, stop, and attach labels. |
| P24-05 | Pass. Login email label, composer accessible name, and `prefers-reduced-motion` checks passed. |
| P24-06 | Pass. Provider stays Ollama. Secret key is not a `NEXT_PUBLIC_` name. Proxy rejects unsigned non-public `/api/` paths. |
| P24-07 | Pass. CI workflow runs `npm run test:phase1` and uploads `.next` as `rike-ai-next-build`. GitHub Actions was not executed in this step. |
| P24-08 | Pass. `npm run smoke` against `http://localhost:3000` printed login 200, health 200, public-control 200, attachments 401, chat 401, telemetry 401, ready 200, and `Smoke tests passed.` |
| P24-09 | Pass. Sections 9 and 10 contain staging and rollback instructions. No staging deploy was run. |
| P24-10 | Pass. Listed commands exited 0. See section 8. |
| P24-11 | Pass. Published counts and outcomes come from this step's recorded runs. |

The first smoke run failed with `health expected 200, got 401` because the
session proxy rejected unsigned public API paths. After the proxy skipped
public paths, the recorded smoke run passed.

## 6. Files for this step

- Added `docs/RELEASE_PIPELINE.md`
- Added `tests/phase1-integration.test.mjs`
- Added `tests/phase1-api-security.test.mjs`
- Added `tests/phase1-ui-a11y.test.mjs`
- Added `scripts/run-phase1-tests.mjs`
- Added `scripts/smoke.mjs`
- Updated `src/lib/supabase/proxy.ts`
- Updated `src/app/api/chat/stream/route.ts`
- Updated `src/lib/ai/gateway.ts`
- Updated `package.json`
- Updated `.github/workflows/ci.yml`
- Updated `README.md`
- Updated `docs/REQUIREMENTS.md`
- Prettier also reformatted `tests/phase1-ui-a11y.test.mjs`

## 7. Cost and resource record

- Paid services used: none. Cost: 0.
- Cloud GPU or Colab: not used.
- Hosted AI API calls: 0.
- Local Ollama inference calls in this step: 0 from the smoke script. Ready
  probe reached local Ollama and returned 200. That probe is not a chat
  completion.
- New npm packages: none.
- Staging host: not selected. No host price is recorded.
- Wall-clock duration of the whole step was not measured. No duration is
  claimed for the step as a whole.
- `npm run build` reported `Compiled successfully in 2.8s` and generated
  32 routes.

## 8. Commands

All commands ran from the project root on 2026-12-28.

| Check | Exact command | Outcome |
| --- | --- | --- |
| Phase 1 tests | `npm run test:phase1` | Exit 0. `Phase 1 tests passed.` 80 tests. |
| Auth tests | `npm run test:auth` | Exit 0. 5 tests passed. Duration 8.4044 ms. |
| Conversation contract | `npm run test:conversation-contract` | Exit 0. 6 tests passed. Duration 13.2594 ms. |
| Context assembly | `npm run test:context` | Exit 0. 11 tests passed. Duration 6494.5136 ms. |
| Short-term memory | `npm run test:memory` | Exit 0. 7 tests passed. Duration 302.1772 ms. |
| Persistent memory | `npm run test:prefs` | Exit 0. 8 tests passed. Duration 12.451 ms. |
| Attachments | `npm run test:attachments` | Exit 0. 8 tests passed. Duration 377.7996 ms. |
| Telemetry | `npm run test:telemetry` | Exit 0. 9 tests passed. Duration 360.7103 ms. |
| Chat shell | `npm run test:chat-shell` | Exit 0. 4 tests passed. Duration 8.4242 ms. |
| Conversation persistence | `npm run test:conversation-persistence` | Exit 0. 3 tests passed. Duration 125.5481 ms. |
| Integration | `npm run test:phase1-integration` | Exit 0. 1 test passed. Duration 14.949 ms. |
| API and security | `npm run test:phase1-api-security` | Exit 0. 6 tests passed. Duration 12.1199 ms. |
| UI and accessibility | `npm run test:phase1-ui-a11y` | Exit 0. 6 tests passed. Duration 9.5873 ms. |
| Tokenizer | `npm run test:tokenizer` | Exit 0. 6 tests, OK. Ran 6 tests in 0.341s. |
| Schema contract | `npm run check:schema` | Exit 0. `Schema contract passed: 10 base tables have RLS; tenant keys, metadata-only storage, and durable chat snapshot checks are present.` |
| Memory schema contract | `npm run check:memory-schema` | Exit 0. `Memory schema contract passed: 2 tables have RLS and user-owned keys.` |
| Attachment schema contract | `npm run check:attachment-schema` | Exit 0. `Attachment schema contract passed: 1 table has RLS and a private bucket.` |
| Format | `npm run format:check` | Exit 0. `All matched files use Prettier code style!` |
| Lint | `npm run lint` | Exit 0. |
| Typecheck | `npm run typecheck` | Exit 0. |
| Production build | `npm run build` | Exit 0. Compiled successfully in 2.8s. TypeScript finished in 5.4s. 28 static pages. 32 routes generated. |
| Smoke | `npm run smoke` | Exit 0. `Smoke tests passed.` |

Node warned that `package.json` has no `"type": "module"`. The test runner
also printed `DEP0190` because the Phase 1 runner uses `shell: true` on
Windows. The tests still passed.

## 9. Staging deployment instructions

No staging host is selected. Do not invent a host, price, or availability.

1. Use one host that can reach local or private Ollama. Do not expose
   Ollama to the public internet.
2. Copy the known-good source. Do not copy `.env.local` into the artifact.
3. Set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`,
   `SUPABASE_SECRET_KEY`, and `OLLAMA_BASE_URL` on the host.
4. Run `npm ci`.
5. Run `npm run test:phase1`.
6. Run `npm run build`.
7. Start with `npm run start`.
8. Run `SMOKE_BASE_URL=http://127.0.0.1:3000 npm run smoke` or the host URL.
9. Confirm `/api/ready` is 200 before sending user traffic.
10. Keep the previous `.next` build until smoke passes.

CI produces the `.next` artifact named `rike-ai-next-build`. That workflow
was not executed on GitHub in this step.

## 10. Rollback procedure

1. Stop the current app process.
2. Restore the previous known-good source or the previous `.next` artifact.
3. Keep the same environment variable names. Do not print secret values.
4. Start the restored build with `npm run start`.
5. Run `npm run smoke`.
6. Prefer a forward schema fix. Restore a database backup only after an
   approved backup exists. This folder is not a Git repository, so rollback
   cannot use a Git commit id.

## 11. Known limitations

- UI and accessibility checks in CI are source-contract tests. No browser
  driver is installed.
- GitHub Actions was not executed in this step.
- No staging host was selected or deployed.
- The folder is not a Git repository, so there is no commit baseline.
- Smoke tests need a running server. CI does not start the app.
- The Phase 1 runner uses `shell: true` on Windows and prints `DEP0190`.
- Production build generated 32 routes. Prompt 23 recorded 30. This build
  also listed `/api/health` and `/api/ready`.
- Prompts 19, 21, and 22 were not started.

## 12. Security and privacy implications

- Unsigned non-public `/api/` paths still return 401.
- `/api/health`, `/api/ready`, and `/api/public-control` are public so smoke
  and readiness checks can run. Those payloads must not include secrets.
- CI uses placeholder public Supabase values. It does not use the live
  secret key.
- The uploaded `.next` artifact must not include `.env.local`.
- Smoke tests do not send chat prompts.
- Chat remains on local Ollama. The unused hosted-compat stream helper was
  removed from the chat route.

## 13. Next-prompt readiness

Prompt 25 is Phase 1 integration, acceptance, and handoff. Run that suite
only after this pipeline stays green. Do not tag a release in this step.

## 14. End-of-prompt report

### Files changed

See section 6.

### Behavior delivered

- Phase 1 unit, integration, API, UI, accessibility, and security tests.
- CI runs those checks and uploads the `.next` build artifact.
- Local smoke tests, staging instructions, and a rollback procedure.

### Tests

See section 8. Phase 1 tests, schema checks, format, lint, typecheck,
production build, and local smoke passed.

### Known limitations

See section 11.

### Security and privacy

See section 12.

### Next-prompt readiness

See section 13.

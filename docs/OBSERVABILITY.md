# RIKE-AI — Observability and cost telemetry

Date: 2026-12-28
Step: 23 (Observability and cost telemetry)
Status: Implementation and recorded tests complete.

Sources: `RIKE-AI-FINAL-MASTER-DEVELOPMENT-PLAN.docx`,
`docs/THREAT_MODEL.md`, `docs/TOKENIZATION.md`, `docs/MODEL.md`,
`src/app/api/chat/stream/route.ts`, `src/components/admin/AdminPanel.tsx`,
`src/lib/ai/assemble.ts`, `src/lib/ai/tokenizer.ts`.

Hard rules kept in this step:

- No third-party AI inference or agent API.
- Do not invent results, prices, availability, or durations.
- Redact message content and secrets by default.
- Do not set a latency target until a baseline exists.
- Do not claim a billed unit price when no invoice exists.
- Prompts 19, 21, and 22 were not started. This step follows the requested
  observability prompt, which is master-plan step 23.

## 1. Current observability facts

These facts were read from the repository before this step changed code.

| Fact | Current value | Source |
| --- | --- | --- |
| Chat metrics | none stored | `src/app/api/chat/stream/route.ts` |
| Admin overview | user, model, and plan counts | `src/app/api/admin/overview/route.ts` |
| Prompt token count | assembler already counts input tokens | `src/lib/ai/assemble.ts` |
| Live model | local Ollama only | `src/lib/ai/provider.ts` |
| Latency baseline | not recorded | `docs/REQUIREMENTS.md` NFR-06 |
| Hosted inference invoice | none. Live path is local Ollama | `docs/MODEL.md` |

## 2. Telemetry policy

1. Record chat request metrics: outcome, model version, latency, first-token
   time when a stream starts, delta count, abort flag, prompt tokens, and
   completion tokens when the tokenizer can count them.
2. Queue depth is the in-flight chat stream count in this process. This app
   has no separate job queue.
3. Infrastructure usage at snapshot time is process memory from
   `process.memoryUsage()`. Those numbers are measured, not estimated.
4. Events keep an allowlisted field set. Message content, prompts, replies,
   emails, cookies, and secrets are not stored.
5. Redaction runs on any free-text field before it can enter a metric event.
6. The telemetry snapshot API requires Super Admin. Unsigned callers receive
   401. Signed-in non-admin callers receive 403.
7. The Super Admin panel shows a telemetry dashboard and current alerts.
8. Alerts use policy constants for error count and queue depth. They do not
   invent a latency SLO.
9. Cost attribution records request counts and token counts by model
   version. Hosted inference price stays unrecorded because no invoice
   exists. Local Ollama has no billed unit price in this repository.
10. Live metrics stay in process memory. A process restart clears them.

## 3. Pre-stated acceptance criteria

| ID | Criterion | Method | Pass condition |
| --- | --- | --- | --- |
| P23-01 | Chat telemetry records latency and streaming fields. | Record a completed stream event. | Event has duration, first-token time, and delta count. |
| P23-02 | Token counts are stored when available. | Record prompt and completion counts. | Snapshot totals match the recorded counts. Missing counts stay null. |
| P23-03 | Queue depth tracks in-flight streams. | Begin and end a stream. | Depth rises, then returns. |
| P23-04 | Model version is recorded. | Record an event with a model name. | Snapshot lists that model version. |
| P23-05 | Infrastructure usage is measured. | Read a snapshot. | Snapshot includes `rssBytes` and `heapUsedBytes` from process memory. |
| P23-06 | Message content and secrets are redacted by default. | Redact a payload with prompt text, a bearer token, and a secret-like value. | Stored or returned text does not contain those values. |
| P23-07 | Error metrics record a code, not a reply body. | Record an error outcome. | Event has `errorCode`. Event has no content field. |
| P23-08 | Dashboard and alerts exist and stay Super Admin only. | Source review and unauthenticated probe if a local server is running. | Admin UI fetches `/api/admin/telemetry`. Unsigned probe, if run, returns 401. |
| P23-09 | Alerts fire from policy constants. | Push error events until the error-count constant is reached. | Snapshot includes the error alert. |
| P23-10 | Cost attribution does not invent a price. | Read the cost record from a snapshot. | Hosted inference price is null. Unit price is null. Counts come from recorded events. |
| P23-11 | Existing verified checks still pass. | Run the commands in section 8. | Listed commands exit 0. |
| P23-12 | No invented numbers. | Compare published counts with test or command output. | Every published count and test outcome comes from this step's code or recorded run. |

## 4. Out of scope

- Prompt 19 conversation summaries
- Prompt 21 search and conversation management
- Prompt 22 UX and accessibility polish
- Hosted observability vendors
- A latency SLO
- Billing invoices
- Hosted AI APIs

## 5. Measurement results

Recorded on 2026-12-28 from the commands in section 8 and from the live
local probes listed below.

| ID | Result |
| --- | --- |
| P23-01 | Pass. `npm run test:telemetry` recorded duration, first-token time, and delta count. Live signed-in stream recorded `durationMs` 12072, `firstTokenMs` 12024, and `deltaCount` 1. |
| P23-02 | Pass. Test snapshot totals matched recorded prompt and completion counts. Live event stored `promptTokens` 238 and `completionTokens` 1. |
| P23-03 | Pass. Queue depth rose to 2, then returned to 0. Live snapshot after the stream showed queue depth 0. |
| P23-04 | Pass. Snapshot listed model version `qwen2.5:1.5b`. |
| P23-05 | Pass. Test snapshot included `rssBytes` and `heapUsedBytes` greater than 0. Dashboard later displayed Process RSS `795348992 B` and Heap used `255311536 B`. |
| P23-06 | Pass. Redaction removed bearer text, a `sb_secret_` value, and an email. Live snapshot JSON did not contain the probe prompt or reply word. |
| P23-07 | Pass. Error event stored `errorCode` `live_error` and no content field. |
| P23-08 | Pass. Admin UI fetches `/api/admin/telemetry`. Unsigned `GET /api/admin/telemetry` on `http://localhost:3000` returned `401` and `{"error":"Sign in required."}`. Super Admin fetch returned `200`. Browser Telemetry tab showed Requests `1`, Latency p50 `12072 ms`, and the completed event. |
| P23-09 | Pass. After `ALERT_ERROR_COUNT` rejected events, snapshot included the `error_count` alert. After `ALERT_QUEUE_DEPTH` in-flight streams, snapshot included the `queue_depth` alert. |
| P23-10 | Pass. Cost record kept `hostedInferencePrice` null and `unitPrice` null. Dashboard showed both prices as `Not recorded`. |
| P23-11 | Pass. Listed commands exited 0. See section 8. |
| P23-12 | Pass. Published counts and outcomes come from this step's recorded runs. |

Live signed-in probes from the browser session:

- `POST /api/chat/stream` returned `200`. SSE events were `start`, `delta`,
  and `done`.
- Browser elapsed time for that request was 12565 ms. The stored metric
  duration was 12072 ms. These are two recorded clocks, not a latency SLO.
- Recent event keys were `id`, `recordedAt`, `kind`, `outcome`,
  `modelVersion`, `durationMs`, `firstTokenMs`, `deltaCount`,
  `promptTokens`, `completionTokens`, `errorCode`, `httpStatus`, and
  `userId`.
- Unsigned `POST /api/chat/stream` returned `401`. That reject is issued by
  the session proxy before the chat route, so it did not enter the metric
  ring.

The NFR-06 20-prompt baseline was not run.

## 6. Files for this step

- Added `docs/OBSERVABILITY.md`
- Added `src/lib/telemetry/policy.ts`
- Added `src/lib/telemetry/redact.ts`
- Added `src/lib/telemetry/types.ts`
- Added `src/lib/telemetry/store.ts`
- Added `src/lib/telemetry/record.ts`
- Added `src/lib/telemetry/snapshot.ts`
- Added `src/app/api/admin/telemetry/route.ts`
- Added `tests/telemetry.test.mjs`
- Updated `src/app/api/chat/stream/route.ts`
- Updated `src/components/admin/AdminPanel.tsx`
- Updated `src/lib/i18n.ts`
- Updated `docs/API.md`
- Updated `docs/REQUIREMENTS.md`
- Updated `docs/THREAT_MODEL.md`
- Updated `package.json`
- Updated `.github/workflows/ci.yml`
- Prettier also reformatted `src/lib/ai/gateway.ts` so `format:check` could
  pass.

## 7. Cost and resource record

- Paid services used: none. Cost: 0.
- Cloud GPU or Colab: not used.
- Hosted AI API calls: 0.
- Local Ollama inference calls in this step: 1. That call was the signed-in
  live chat probe.
- New npm packages: none.
- Hosted inference price: not recorded. No invoice exists.
- Local Ollama unit price: not recorded. This repository has no billed
  unit price.
- Wall-clock duration of the whole step was not measured. No duration is
  claimed for the step as a whole.
- `npm run test:telemetry` reported duration 372.2455 ms on the recorded
  run.
- `npm run build` reported `Compiled successfully in 2.5s` and generated
  30 routes.

## 8. Commands

All commands ran from the project root on 2026-12-28.

| Check | Exact command | Outcome |
| --- | --- | --- |
| Telemetry tests | `npm run test:telemetry` | Exit 0. 9 tests passed. Duration 372.2455 ms. |
| Attachment pipeline tests | `npm run test:attachments` | Exit 0. 8 tests passed. Duration 364.5098 ms. |
| Persistent memory tests | `npm run test:prefs` | Exit 0. 8 tests passed. Duration 12.0428 ms. |
| Short-term memory tests | `npm run test:memory` | Exit 0. 7 tests passed. Duration 309.6994 ms. |
| Context assembly tests | `npm run test:context` | Exit 0. 11 tests passed. Duration 7525.9196 ms. |
| Auth regression | `npm run test:auth` | Exit 0. 5 tests passed. Duration 11.5927 ms. |
| Tokenizer regression | `npm run test:tokenizer` | Exit 0. 6 tests, OK. Ran 6 tests in 0.376s. |
| Conversation contract | `npm run test:conversation-contract` | Exit 0. 6 tests passed. Duration 12.7063 ms. |
| Chat shell contract | `npm run test:chat-shell` | Exit 0. 4 tests passed. Duration 8.942 ms. |
| Schema contract | `npm run check:schema` | Exit 0. `Schema contract passed: 10 base tables have RLS; tenant keys, metadata-only storage, and durable chat snapshot checks are present.` |
| Memory schema contract | `npm run check:memory-schema` | Exit 0. `Memory schema contract passed: 2 tables have RLS and user-owned keys.` |
| Attachment schema contract | `npm run check:attachment-schema` | Exit 0. `Attachment schema contract passed: 1 table has RLS and a private bucket.` |
| Format | `npm run format:check` | Exit 0. `All matched files use Prettier code style!` |
| Lint | `npm run lint` | Exit 0. |
| Typecheck | `npm run typecheck` | Exit 0. |
| Production build | `npm run build` | Exit 0. Compiled successfully in 2.5s. TypeScript finished in 4.9s. 26 static pages. 30 routes generated. |

Node warned that `package.json` has no `"type": "module"`. The tests still
passed.

## 9. Known limitations

- Metrics stay in process memory. A restart clears them.
- Queue depth is in-flight chat streams in this process. There is no
  distributed job queue.
- Unsigned `/api/*` rejects are returned by `src/lib/supabase/proxy.ts`
  before the route runs, so those 401 responses are not in the chat metric
  ring.
- No latency SLO is set. NFR-06 still needs the 20-prompt baseline.
- Hosted inference price and local unit price are unrecorded.
- Completion token count uses the vendored Qwen tokenizer when it loads.
  If that count fails, the field stays null.
- Recent events store `userId` for Super Admin attribution. They do not
  store email or message content.
- The dashboard loads telemetry with the other admin fetches. It does not
  poll.
- CI now runs `npm run test:telemetry`. That workflow was not executed on
  GitHub in this step.
- The repository is still not a Git repository, so this step cannot show a
  Git diff.
- Production build generated 30 routes. Prompt 20 recorded 29. This step
  added `/api/admin/telemetry`.
- Prompts 19, 21, and 22 were not started.

## 10. Security and privacy implications

- Telemetry snapshot requires Super Admin. Unsigned probes returned 401.
- Events keep an allowlisted field set. Message content is not stored.
- Redaction strips bearer tokens, secret-like values, and emails from any
  free-text field that enters a metric.
- Error events store a code, not a reply body.
- The live snapshot did not contain the probe prompt or reply text.
- `userId` is visible to Super Admin. Treat it as account data.
- Chat remains on local Ollama. No hosted AI key was added.
- Future logs must still not store prompt or reply bodies.

## 11. Next-prompt readiness

Prompt 24 is automated testing and the release pipeline. Prompts 19, 21,
and 22 remain unstarted. Persist telemetry only if a later step needs
history across restarts. Do not add prompt logging.

## 12. End-of-prompt report

### Files changed

See section 6.

### Behavior delivered

- Privacy-aware chat metrics for latency, streaming, errors, token counts,
  queue depth, model version, and process memory.
- Default redaction of message content and secrets.
- Super Admin dashboard and policy alerts.
- Cost attribution by request and token counts, with prices left
  unrecorded.

### Tests

See section 8. Telemetry tests, listed regressions, format, lint,
typecheck, and production build passed.

### Known limitations

See section 9.

### Security and privacy

See section 10.

### Next-prompt readiness

See section 11.

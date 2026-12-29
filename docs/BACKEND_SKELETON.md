# RIKE-AI — Backend Service Skeleton

Date: 2026-12-27
Step: 06 (Backend service skeleton)

## 1. Scope delivered

This step adds a small backend foundation inside the existing Next.js modular
monolith. It does not add a separate service or a hosted AI provider.

| Module | Path | Responsibility |
| --- | --- | --- |
| Configuration | `src/lib/backend/config.ts` | Read and validate env; keep secrets out of the config object and issue list. |
| Request IDs | `src/lib/backend/request.ts` | Reuse a valid UUID `X-Request-Id`, otherwise generate a UUID. |
| Structured logs | `src/lib/backend/logger.ts` | JSON log lines, levels, child fields, redaction. |
| Errors | `src/lib/backend/errors.ts` | `ApiError`, shared JSON error envelope, JSON success helper. |
| HTTP wrapper | `src/lib/backend/http.ts` | Request ID, request logs, error mapping for route handlers. |
| JSON validation | `src/lib/backend/validation.ts` | JSON object parsing and 1 MiB body cap (`413`). |
| Health | `src/lib/backend/health.ts` | Dependency-free liveness payload. |
| Readiness | `src/lib/backend/readiness.ts` | Config plus Supabase Auth and local Ollama checks. |
| Model adapter | `src/lib/ai/adapter.ts` | Provider-neutral `ModelAdapter` contract (Step 07). |
| Local adapter | `src/lib/ai/adapters/ollama.ts` | Loopback-only local Ollama adapter (Step 07). |
| Model gateway | `src/lib/ai/gateway.ts` | Compatibility facade over `ModelAdapter` for the chat route. |
| Health route | `src/app/api/health/route.ts` | Public `GET /api/health` liveness endpoint. |
| Ready route | `src/app/api/ready/route.ts` | Public `GET /api/ready` readiness endpoint. |

## 2. Service boundaries

- Route handlers stay thin: auth/context, input validation, domain call, and a
  standard response.
- Shared backend helpers use standard `Request` and `Response` APIs. They have
  no React or browser dependencies.
- The chat route calls `ModelGateway` only. The gateway is a facade over
  `ModelAdapter`; the local Ollama adapter owns model selection, the `/api/chat`
  request, NDJSON parsing, cancellation, and the 90-second upstream timeout.
  See `docs/MODEL_ADAPTER.md`.
- `createLocalModelGateway()` enforces a loopback base URL in code. A remote
  host makes `isAvailable()` return false. `resolveModel()` and `streamChat()`
  throw a non-retryable `model_unavailable` error before any fetch.
- `src/lib/ai/provider.ts` now lists Ollama models only. Dormant OpenAI, Groq,
  OpenRouter, and Gemini code paths were removed. `resolveWhisperTarget()`
  still returns `null`, so browser speech stays local.
- Every route under `src/app/api/**/route.ts` uses `withApiHandler`. The
  earlier admin, account, attachment, bootstrap, memory, settings,
  public-control, and transcribe routes now use the same request ID, error
  envelope, validation, and structured logs as the chat and v1 routes.
- No third-party inference or agent API is called or configured.

## 3. Configuration management

`getBackendConfig()` reads these environment variables:

| Variable | Required | Rule |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | HTTP(S) URL; trailing slash removed. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Yes | Non-empty. Legacy `NEXT_PUBLIC_SUPABASE_ANON_KEY` is still accepted. |
| `SUPABASE_SECRET_KEY` | Yes | Presence is stored as `secretKeyConfigured: true`; the value is never stored in the config object. Legacy `SUPABASE_SERVICE_ROLE_KEY` is still accepted. |
| `OLLAMA_BASE_URL` | No | Defaults to `http://127.0.0.1:11434`. Must be a loopback URL for readiness and for the model gateway. |
| `LOG_LEVEL` | No | `debug`, `info`, `warn`, `error`, or `silent`; unknown values fall back to `info`. |

`validateBackendConfig()` returns `field` and `issue` pairs only. It does not
return values, keys, or exception text. Failure examples: `missing`,
`invalid_url`, `not_local`.

## 4. Health and readiness

### `GET /api/health`

- Public path, no auth redirect and no dependency checks.
- `200` body: `{ "status": "ok", "service": "rike-ai", "environment": "...", "checks": { "process": "ok" } }`.
- Carries `X-Request-Id`.

### `GET /api/ready`

- Public path.
- Checks config validation first. If config is invalid, dependency probes are
  skipped and readiness fails.
- Probes authentication, database, and model dependencies in parallel with a
  2000 ms timeout:
  - Supabase Auth: `GET {NEXT_PUBLIC_SUPABASE_URL}/auth/v1/health` with the
    publishable key in the `apikey` header.
  - Supabase PostgREST: a read-only `GET /rest/v1/app_control?select=id&limit=1`
    using the publishable key and the table's public-read policy. This checks
    the application's database API and required control table without sending
    the service-role key.
  - Local model: `GET {OLLAMA_BASE_URL}/api/tags`.
- `200` body: `{ "status": "ready", "checks": { "config": "ok", "supabase": "ok", "database": "ok", "model": "ok" } }`.
- `503` body uses the shared error envelope with
  `code: "service_unavailable"`, `retryable: true`, and `details` entries such
    as `{ "field": "database", "issue": "unreachable" }`.
- Probes are injectable for tests. No secret, key, URL credential, or
  dependency error message is returned.

## 5. Request IDs and structured logging

- The proxy (`src/lib/supabase/proxy.ts`) resolves the ID for every request,
  sets it on the forwarded request, and copies it to redirects, the `401`
  response, and session-refresh responses.
- `resolveRequestId()` reuses an incoming `X-Request-Id` only when it is a valid
  UUID. Invalid values are replaced with a new UUID.
- `withApiHandler()` sets `X-Request-Id` on the response, adds `requestId` to
  error bodies, and logs completion or failure with method, path, status,
  duration, and (on failure) a code or error name.
- Error responses from the wrapped routes also include `requestId` in the JSON
  body.
- Logs are single-line JSON: `time`, `level`, `service`, `event`, optional
  `requestId`, plus safe fields.
- Redaction covers secret, token, password, authorization, cookie, API key,
  prompt, content, history, memory, email, message, body, headers, and stack
  field names. Nested objects are filtered recursively with depth and size
  limits.
- Error logs use fixed codes. Raw exception messages, prompt text, and tokens
  are not logged.

## 6. Validation and consistent errors

- `readJsonBody()` and `readJsonObject()` enforce a default 1 MiB limit.
  They check `Content-Length` first and also count streamed bytes.
- Invalid JSON, non-object bodies, empty bodies, and oversized bodies return
  `ApiError` values with `400 bad_request` or `413 payload_too_large`.
- The chat route and v1 snapshot save route use this JSON reader.
- Error envelope:

```json
{
  "error": {
    "code": "bad_request",
    "message": "The request is malformed.",
    "retryable": false,
    "requestId": "123e4567-e89b-42d3-a456-426614174000",
    "details": [{ "field": "title", "issue": "required" }]
  }
}
```

- `details` is optional. Messages are fixed, display-safe text; unexpected
  exceptions become `500 internal_error` with a generic message.
- `statusError(requestId, status, message)` maps simple HTTP failures to fixed
  codes: `400 bad_request`, `401 unauthorized`, `403 forbidden`, `404 not_found`,
  `413 payload_too_large`, `500 internal_error`, `502 bad_gateway`, and
  `503 service_unavailable`. Routes use `errorResponse` for special codes such
  as `tenant_required`, `protected_account`, or `version_mismatch`.
- Every `/api` route returns this envelope for non-stream errors. After SSE
  headers, the chat route emits an `error` event with `code`, `message`,
  `retryable`, and `requestId`.
- The proxy `401` response also uses the envelope.
- UI parsers for admin errors, account delete, chat, and attachment upload
  accept both the old string value and the new `error.message` object.

## 6.1 API versioning

- Stable client-facing conversation and tenant operations use `/api/v1`; their
  request/response rules are documented in `docs/CONVERSATION_API_V1.md`.
- `/api/chat/stream` is the current app-specific streaming route and has not
  been moved under the v1 path. Keep it compatible for the existing web client;
  introduce a versioned route before promising a stable contract to another
  client, then retain a documented compatibility window for existing clients.
- Health/readiness, auth callbacks, and internal admin/settings routes are
  application/operations endpoints, not the public conversation API. Avoid
  breaking changes to any externally consumed route without a version or
  migration plan.

## 7. Pre-stated acceptance criteria

| ID | Criterion | Method | Pass condition |
| --- | --- | --- | --- |
| AC-06-01 | Config is validated without exposing secret values. | `npm run test:backend` config tests | Missing/invalid/non-local cases reported; secret value absent from config and results. |
| AC-06-02 | Request IDs are trusted only when valid. | `npm run test:backend` request ID tests | Valid UUID reused; invalid value replaced; header set. |
| AC-06-03 | Logs are structured and redact sensitive fields. | `npm run test:backend` logging tests | JSON lines; redaction verified; levels and child fields work. |
| AC-06-04 | Non-2xx responses use one envelope; unexpected errors stay generic. | `npm run test:backend` error tests | Code, message, retryable, requestId, details, and header verified; raw exception text absent. |
| AC-06-05 | JSON validation enforces shape and size limits. | `npm run test:backend` validation tests | Valid object parsed; bad JSON, non-object, missing body, and oversized body rejected with correct status/code. |
| AC-06-06 | Health and readiness behave safely. | `npm run test:backend` health/readiness tests | Health has no dependency check; readiness fails closed on config, reports dependency status, and never echoes secrets. |
| AC-06-07 | Inference stays behind an internal, local-only interface. | `npm run test:backend` gateway/boundary tests | Only local Ollama adapter; non-loopback URLs are refused without fetch; stream parsing, failures, and timeout are typed; no hosted provider references in the gateway path. |
| AC-06-08 | Existing verified functionality still passes. | `npm run test:phase1`, `npm run typecheck`, `npm run lint`, `npm run format:check` | All exit 0. |
| AC-06-09 | Production build includes the new endpoints. | `npm run build` | Exit 0; route list contains `/api/health` and `/api/ready`. |
| AC-06-10 | No third-party AI inference/agent API or invented value is introduced. | Source review and cost record | No hosted AI key or endpoint; only measured local test results and explicit config choices. |
| AC-06-11 | Every API route uses one backend wrapper. | `npm run test:backend` route boundary test | Every `src/app/api/**/route.ts` uses `withApiHandler` and no route imports `NextResponse`. |

## 8. Recorded checks

Run from the project root with Node 24.21.0, npm 11.19.0, and Python 3.14.8 on
Windows Git Bash.

| Command | Outcome |
| --- | --- |
| `npm run test:backend` | Exit 0; 15 tests passed, 0 failed. |
| `npm run test:phase1` | Exit 0; prints `Phase 1 tests passed.` Includes auth, conversation contract, context, memory, preferences, attachments, telemetry, chat shell, persistence, integration, API security, UI accessibility, tokenizer, tokenizer research, and training pipeline tests. |
| `npm run lint` | Exit 0; no errors. |
| `npm run typecheck` | Exit 0. |
| `npm run format:check` | Exit 0; all matched files use Prettier style. |
| `npm run build` | Exit 0; compiled successfully; `/api/health` and `/api/ready` appear in the route list. |

Runtime smoke check on 2026-12-27 against the running local dev server at
`http://127.0.0.1:3000` (read-only HTTP requests only):

| Request | Observed result |
| --- | --- |
| `GET /api/health` | `200`; generated UUID `x-request-id`; body `{ "status": "ok", "service": "rike-ai", "environment": "development", "checks": { "process": "ok" } }`. |
| `GET /api/health` with valid `X-Request-Id` | `200`; the supplied UUID is returned in `x-request-id`. |
| `GET /api/health` with invalid `X-Request-Id: bad-id` | `200`; a new UUID replaces the invalid value. |
| `GET /api/ready` | `200`; body `{ "status": "ready", "checks": { "config": "ok", "supabase": "ok", "model": "ok" } }`; supplied request ID echoed. |
| `GET /api/v1/tenants/current` signed out | `401`; envelope `code: "unauthorized"`; body `requestId` and header equal the supplied UUID. |
| `POST /api/chat/stream` signed out | `401`; same envelope and matching request ID. |
| `GET /api/public-control` | `200`; `ready: true`; generated UUID header. |
| `GET /` signed out | `307` to `/login?next=%2F`; UUID header present. |

A second dev server was not started because Next.js reported the existing
dev server on port 3000. The existing process was left running.

The Node test runner prints module-type warnings for extensionless TypeScript
imports. They do not change the exit status.

### Backend foundation follow-up

The readiness endpoint now includes a read-only PostgREST check for the public
`app_control` row. Current follow-up checks:

| Command | Outcome |
| --- | --- |
| `npm run test:backend` | Exit 0; 16 tests passed, including a database probe contract test. |
| `npm run typecheck` | Exit 0. |
| `npm run lint` | Exit 0. |
| `npx prettier --check src/lib/backend/readiness.ts tests/backend-skeleton.test.mjs docs/BACKEND_SKELETON.md` | Exit 0. |
| `npm run build` | Failed because the environment could not fetch the existing Hind Siliguri, JetBrains Mono, and Manrope Google Fonts. Next.js also reported the existing dynamic filesystem tracing warning in `src/lib/attachments/extract.ts`. |
| `npm run test:phase1` | Failed in the existing Python training-pipeline fixture test: `TemporaryDirectory` could not create/clean a nested directory on Windows (`PermissionError`). The same failure occurred with `TEMP`/`TMP` redirected to the workspace `.tmp`; the backend tests in that suite passed. |

The database probe was exercised with an injected fetch stub; no live PostgREST
probe was performed in this follow-up. A production build should be rerun in an
environment that can access the configured font source or after fonts are
self-hosted through an approved project change.

## 9. Cost and resource record

- New npm dependencies: none.
- New hosted services or AI providers: none. Cost: 0.
- Live network calls during automated tests: none. Gateway tests use a fake
  `fetch`; readiness tests use injected probes.
- One read-only runtime smoke check used the existing dev server. `/api/ready`
  called Supabase Auth health and local Ollama `/api/tags`; `/api/public-control`
  read app-control data. No prompt, inference request, auth change, or data
  write was made.
- New runtime resources are the in-process modules listed in section 1. No
  background job, queue, database migration, or GPU work was added.
- No price, uptime, latency, or production capacity claim is made. Test and
  build durations in command output are local observations, not product
  promises.
- Local compute used: formatting, linting, typechecking, Node test runs, one
  production build, and the read-only smoke requests on the development
  machine.

## 10. Security and privacy implications

- The server secret is read only by existing server helpers and is not copied
  into backend config objects or logs.
- Structured logs exclude prompt text, chat content, memory, email, tokens,
  and secrets by field name. Routes log codes and fixed events, not model
  input or output.
- Unexpected exceptions never return raw database, stack, or provider text to
  clients.
- `/api/health` and `/api/ready` are public by design. They expose only fixed
  status words, service/environment names, field names, and issue codes; they
  do not expose env values or dependency errors.
- Readiness enforces a loopback model URL. The gateway also rejects a remote
  host before any fetch. A remote model host makes readiness fail closed with
  `not_local` and makes the gateway report `model_unavailable`.
- The JSON body cap limits memory use per JSON request. JSON routes reject
  malformed or oversized bodies. Multipart upload and audio routes keep their
  existing per-file caps.
- Every API route uses the shared wrapper, generic error envelope, and
  structured logs.
- No hosted AI credentials or endpoints exist in the model gateway path.

## 11. Known limitations

- No signed-in HTTP test was run for legacy routes or chat generation in this
  check. Those paths are covered by helper tests, static contract checks,
  typecheck, build, and signed-out runtime requests.
- Readiness `200` was observed against the local Supabase project and Ollama.
  Failure cases were tested with injected probes, not by stopping services.
- The 1 MiB JSON body cap applies to JSON request bodies. The chat route still
  has no per-user rate limit, history-count cap, memory-count cap, or field
  length cap. Multipart uploads and audio use existing per-file limits.
- Log output goes to the process console. There is no log shipper, rotation,
  or retention configuration in this step.
- The project folder is not a Git repository, so the updated CI workflow has
  not run on GitHub.
- The build uses the existing `.env.local`; its values were not read or
  printed. The smoke check did not start or stop the existing dev server.

## 12. Next-prompt readiness

The backend skeleton is ready for later steps to add domain routes and
services on top of one config reader, request ID policy, log format, validation
helper, error envelope, and model gateway. New backend routes should use
`withApiHandler`, return `errorResponse` or `statusError` on failure, validate
JSON with `readJsonBody`/`readJsonObject`, and call `createLocalModelGateway()`
only through `ModelGateway`.

### Follow-up update — database readiness

`GET /api/ready` now checks the Supabase PostgREST API with a read-only request
to the public `app_control` row in addition to the Supabase Auth health and
local Ollama probes. The database check uses only the publishable key and
returns a fixed `database: ok|fail|skipped` status. The earlier runtime smoke
check recorded in section 8 predates this addition; the updated route has not
been live-probed in this follow-up.

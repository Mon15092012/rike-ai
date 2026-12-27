# RIKE-AI — Model Adapter Interface

Date: 2026-12-27
Step: 07 (Model adapter interface)

## 1. Scope delivered

This step adds a provider-neutral internal interface for all model work and one
local adapter. No third-party AI inference or agent API is added.

| Module | Path | Responsibility |
| --- | --- | --- |
| Adapter contract | `src/lib/ai/adapter.ts` | `ModelAdapter` interface and types for tokenization, prompt formatting, generation, cancellation, health, and metadata. Also holds the timeout constants and `ModelAdapterError`. |
| Local adapter | `src/lib/ai/adapters/ollama.ts` | `createOllamaModelAdapter()`: loopback-only Ollama implementation. |
| Gateway facade | `src/lib/ai/gateway.ts` | Compatibility facade over `ModelAdapter` for the chat route. Exports `createModelGateway`, `createLocalModelGateway`, `ModelGateway`, and the old error alias. |
| Model map | `src/lib/ai/provider.ts` | Local Ollama model preferences; `modelPreferencesFor()` is shared by the adapter. No hosted provider. |
| Chat route | `src/app/api/chat/stream/route.ts` | No behavior change. It still calls the gateway facade and keeps SSE events and the 90-second timeout. |
| Adapter tests | `tests/model-adapter.test.mjs` | 12 tests for the interface, adapter behavior, cancellation, errors, loopback guard, and provider neutrality. |

## 2. Provider-neutral interface

`ModelAdapter` in `src/lib/ai/adapter.ts`:

```ts
export interface ModelAdapter {
  readonly id: string;
  readonly runtime: string;
  readonly localOnly: boolean;
  readonly tokenization: TokenizationCapability;
  readonly prompt: PromptFormatCapability;
  readonly generation: GenerationCapability;
  readonly health: HealthCapability;
  readonly metadata: MetadataCapability;
}
```

| Capability | Methods | Behavior |
| --- | --- | --- |
| Tokenization | `countTokens`, `countPromptTokens`, `truncateToTokenLimit` | Same token counts and truncation as the shared local tokenizer. |
| Prompt formatting | `prompt.format(messages)` | Renders the prompt form used for token counting. |
| Generation | `generation.resolveModel(modelSlug?)`, `generation.open(request)` | `open()` returns a `GenerationSession`: `stream` (`AsyncIterable<string>`), `cancel()`, and `signal`. |
| Health | `health.check({ signal?, timeoutMs? })` | Returns `{ ok, status }` with `status` in `ok`, `unavailable`, or `misconfigured`. |
| Metadata | `metadata.list()`, `metadata.get(modelSlug?)` | `ModelMetadata`: `modelId`, optional `slug`, `runtime`, `local`, `contextWindowTokens`, `supportsStreaming`, `tokenizerId`, `promptFormat`. |

Errors are `ModelAdapterError` with a fixed `code` and `retryable` flag:

| Code | Meaning | Retryable |
| --- | --- | --- |
| `model_unavailable` | Non-loopback model URL; no request is sent. | No |
| `model_stream_failed` | Runtime down, non-2xx response, invalid NDJSON, or runtime error line. | Yes |
| `upstream_timeout` | Stream exceeded its timeout. | Yes |

Error messages are fixed text. They do not include prompts, replies, URLs, or
runtime exception text.

Cancellation is explicit. `GenerationSession.cancel()` aborts the upstream
request and is safe to call more than once. A caller `AbortSignal` is combined
with the timeout. When the caller cancels or the timeout fires, the upstream
fetch signal is aborted, the stream ends, and the reader is released. The
gateway facade always calls `cancel()` in a `finally` block, including when a
consumer stops early.

Defaults: stream timeout `DEFAULT_STREAM_TIMEOUT_MS = 90_000`, health timeout
`DEFAULT_HEALTH_TIMEOUT_MS = 5_000`. Callers can override each per call.

## 3. Local Ollama adapter

`createOllamaModelAdapter()` is the only implementation in this step. It has
`id: "ollama-local"`, `runtime: "ollama"`, and `localOnly: true`.

- Checks `isLoopbackUrl(baseUrl)` when it is created. A remote base URL makes
  `health.check()` return `{ ok: false, status: "misconfigured" }` and
  `metadata.list()` return `[]`. `metadata.get()`, `generation.resolveModel()`,
  and `generation.open()` throw `model_unavailable` with `retryable: false`
  before any fetch. The adapter does not fall back to another host.
- `health.check()` sends `GET {baseUrl}/api/tags` with `cache: "no-store"`.
  `ok: true` on HTTP success; `unavailable` on non-2xx, network error, or
  timeout.
- `metadata.list()` returns the installed model names from `/api/tags` with the
  adapter metadata fields. `metadata.get(slug)` resolves the slug to an
  installed model and adds `slug`. Defaults: `contextWindowTokens: 4096`,
  `supportsStreaming: true`, `tokenizerId: "qwen2.5"`, `promptFormat: "qwen-chat"`.
- `generation.resolveModel(slug)` picks the first installed model from the
  local preference list for that slug, then the first installed model, then the
  first preferred name. Preferences come from `modelPreferencesFor()` in
  `src/lib/ai/provider.ts`; `rike-live-1` prefers `qwen2.5:1.5b`.
- `generation.open()` sends `POST {baseUrl}/api/chat` with `model`, `messages`,
  `stream: true`, `keep_alive: "30m"`, and `options.num_ctx` from the request or
  the adapter default. The JSON content type is the only request header; no
  `Authorization` header or API key is sent.
- The response is parsed as NDJSON with buffering across split chunks. Each
  `message.content` is yielded as text. Empty lines are ignored. Invalid JSON
  or an `error` line throws `model_stream_failed`.
- The adapter does not log prompts, replies, or request bodies. It keeps no
  module-level state beyond the options passed at creation.

Tokenization and prompt formatting delegate to the existing local modules
(`src/lib/ai/tokenizer.ts`) so counts and the Qwen chat prompt stay identical
to context assembly.

## 4. No hidden fallback to external inference

- `resolveProvider()` in `src/lib/ai/provider.ts` returns Ollama only. No
  provider-selection environment variable exists.
- No OpenAI, Groq, OpenRouter, Gemini, Anthropic, or other hosted endpoint,
  key name, or client exists in the adapter path: `adapter.ts`, `adapters/ollama.ts`,
  `provider.ts`, `gateway.ts`, or the chat route. Tests check this list.
- A non-loopback `OLLAMA_BASE_URL` fails closed. Every capability refuses it
  before fetch, and tests assert that the fake fetch was called 0 times.
- If the model is missing or Ollama is down, the route fails with 503 or a
  retryable stream error. It never calls another service.

## 5. Pre-stated acceptance criteria

| ID | Criterion | Method | Pass condition |
| --- | --- | --- | --- |
| AC-07-01 | One provider-neutral interface defines tokenization, prompt formatting, generation, cancellation, health, and metadata. | `npm run test:adapter` contract tests | All capabilities and metadata fields exist; tokenizer and prompt output equal the shared local functions. |
| AC-07-02 | Health checks distinguish ok, unavailable, and misconfigured without remote calls. | `npm run test:adapter` health test | `ok`, `unavailable` (network error and timeout), and `misconfigured` results observed; remote fetch call count is 0. |
| AC-07-03 | Local generation streams text from loopback Ollama only, with no auth header. | `npm run test:adapter` generation tests | Split NDJSON returns the expected chunks; body has `stream: true`, `num_ctx`, and the resolved model; no authorization header; all requests use the loopback URL. |
| AC-07-04 | Generation can be cancelled explicitly and by a caller signal. | `npm run test:adapter` cancellation tests | After `cancel()` or caller abort, no further chunks arrive, the session signal is aborted, and the upstream fetch signal is aborted. |
| AC-07-05 | Timeout and stream failures become typed, retryable errors. | `npm run test:adapter` error tests | `upstream_timeout` and `model_stream_failed` have `retryable: true`; default timeouts are 90,000 ms and 5,000 ms. |
| AC-07-06 | A remote model URL is refused before any fetch for every capability. | `npm run test:adapter` loopback test | `health` is misconfigured, `metadata.list` is empty, other calls throw `model_unavailable` with `retryable: false`; fetch call count is 0. |
| AC-07-07 | The gateway facade accepts any adapter and always cancels the session. | `npm run test:adapter` fake-adapter test | A fake non-Ollama adapter serves health, model resolution, and streamed chunks; `cancel()` is called after normal completion and after early break. |
| AC-07-08 | No hosted provider URL or key exists in the adapter path. | `npm run test:adapter`, `npm run test:backend` boundary tests | Forbidden host and key strings are absent from all five files; every API route keeps the shared wrapper. |
| AC-07-09 | Existing functionality still passes regression tests. | `npm run test:backend`, `npm run test:context`, `npm run test:streaming-transport`, `npm run test:phase1`, `npm run lint`, `npm run typecheck`, `npm run format:check` | All exit 0. |
| AC-07-10 | The production build succeeds and no third-party AI API or invented value is added. | `npm run build`, source review, cost record | Build exits 0; no hosted AI dependency, key, or price is introduced. |

## 6. Recorded checks

Run from the project root with Node 24.21.0, npm 11.19.0, and Python 3.14.8 on
Windows Git Bash, on 2026-12-27.

| Command | Outcome |
| --- | --- |
| `npm run test:adapter` | Exit 0; 12 tests passed, 0 failed. |
| `npm run test:backend` | Exit 0; 15 tests passed, 0 failed. |
| `npm run test:context` | Exit 0; 11 tests passed, 0 failed. |
| `npm run test:streaming-transport` | Exit 0; 4 tests passed, 0 failed. |
| `npm run test:phase1` | Exit 0; prints `Phase 1 tests passed.` |
| `npm run lint` | Exit 0; no errors. |
| `npm run typecheck` | Exit 0. |
| `npm run format:check` | Exit 0; all matched files use Prettier style. |
| `npm run build` | Exit 0; compiled successfully; `/api/chat/stream` is in the route list. |

Adapter test cases that passed:

1. Exposes provider-neutral capabilities and local metadata.
2. Tokenization and prompt formatting match the shared local tokenizer.
3. Health reports ok, unavailable, and misconfigured without remote calls.
4. Streams split NDJSON from local loopback with no auth header.
5. Resolves a requested slug from installed local models.
6. Explicit cancel stops generation and aborts the upstream request.
7. Caller abort signal stops generation and aborts the upstream request.
8. Timeout becomes a retryable `upstream_timeout` error.
9. Invalid NDJSON and failed streams become retryable stream errors.
10. Refuses non-loopback URLs before any fetch for every capability.
11. Gateway facade delegates to a fake non-Ollama adapter and always cancels.
12. Boundary: adapter and gateway path have no hosted provider URLs or keys.

The first run of the new test file had 2 failed assertions from test mistakes:
the test expected `localOnly` to be `false` for a remote URL (the adapter
declares `localOnly: true` and reports `misconfigured` per call), and one
regular expression was over-escaped. Both tests were corrected; the final run
recorded above passed. No product code changed for those failures.

Read-only check against the real local Ollama endpoint on 2026-12-27, using
`createOllamaModelAdapter()` with its default loopback URL:

```text
health: {"ok":true,"status":"ok"}
installed metadata (5): qwen2.5:1.5b, moondream:latest, qwen2:1.5b,
  qwen2:0.5b, hermes3:latest (all runtime ollama, local true,
  contextWindowTokens 4096, supportsStreaming true, tokenizerId qwen2.5,
  promptFormat qwen-chat)
resolveModel("rike-live-1"): qwen2.5:1.5b
```

This check called only `GET /api/tags`. No chat or inference request was made.

## 7. Known limitations

- Cancellation, timeout, split NDJSON, and error handling were tested with a
  fake fetch, not measured against real Ollama generation. No live
  cancellation or latency measurement exists.
- The adapter does not verify a model digest, signature, or checksum. SEC-07
  stays open. The model name returned by `/api/tags` is trusted as supplied by
  the local runtime.
- Metadata fields `tokenizerId: "qwen2.5"`, `promptFormat: "qwen-chat"`, and
  `contextWindowTokens: 4096` describe the app's fixed local tokenizer and
  context budget. They are not per-model measured facts for other installed
  models such as `moondream:latest` or `hermes3:latest`.
- `resolveModel()` falls back to the first preferred model name when
  `/api/tags` fails or returns no models. That name still goes to the loopback
  Ollama URL only; generation fails with a retryable error if the model is not
  present.
- Only one adapter exists. A second local or self-hosted runtime would need a
  new `ModelAdapter` implementation and its own tests, including loopback or
  private-network policy.
- Adapter metadata and prompt format are fixed to Qwen2.5 (`tokenizerId:
  "qwen2.5"`, `promptFormat: "qwen-chat"`). Any candidate model with another
  tokenizer or chat template needs adapter, tokenizer, and context-count
  updates plus tests. See `docs/MODEL_FEASIBILITY.md`.
- The gateway remains in-process inside Next.js. Ollama has no authentication
  and no per-user rate limit exists on the chat route.
- The project folder is not a Git repository, so the updated CI workflow
  (new `Model adapter tests` step) has not run on GitHub.
- The Node test runner prints `MODULE_TYPELESS_PACKAGE_JSON` warnings for
  extensionless TypeScript imports. They do not change exit status.

## 8. Cost and resource record

- New npm dependencies: none. New hosted services or AI providers: none. Cost: 0.
- Automated tests make no live network calls. Adapter tests use a fake `fetch`.
- One read-only local check called Ollama `GET /api/tags`. No model inference,
  pull, download, auth change, or data write was made.
- Local compute: Prettier, ESLint, TypeScript, Node test runs, the Phase 1
  test script, one production build, and the read-only metadata check.
- No price, uptime, availability, latency, or throughput claim is made. Test
  and build durations in command output are local observations, not product
  promises.

## 9. Security and privacy implications

- The only model host is the loopback Ollama URL. A remote URL fails closed
  before fetch in health, metadata, model resolution, and generation.
- The adapter path has no hosted AI key, bearer token, or authorization header.
- Streaming goes only from the local runtime to the server route. The server
  route keeps its existing auth, maintenance, body cap, telemetry redaction,
  and SSE behavior. Prompt text and reply text are not logged by the adapter.
- Errors use fixed messages; runtime exception text, URLs, and credentials do
  not reach the client through adapter errors.
- `docs/THREAT_MODEL.md` records the adapter path. SEC-06 is addressed for the
  current code; SEC-07 (model digest and adapter provenance) remains open.
- Ollama still has no authentication on the host. Any local process can call
  it unless the host firewall or binding blocks it.

## 10. Next-prompt readiness

The adapter boundary is ready for the next step. Routes should keep using the
gateway facade or depend on `ModelAdapter` directly, never on a runtime client.
New adapters must implement `ModelAdapter` and pass loopback/local-only, no
external fallback, cancellation, timeout, and metadata tests before they are
allowed in the chat path. The existing SSE contract, `ChatInput` shape, model
map, context window, and chat route behavior are unchanged for regression
safety.

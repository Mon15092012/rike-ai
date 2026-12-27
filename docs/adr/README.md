# RIKE-AI Architecture Decision Records

Date: 2026-12-27
Step: 03 (Architecture decision record)
Status: Planning decisions. This step adds documents only. It does not change
code.

Sources: `docs/REPOSITORY_AUDIT.md`, `docs/REQUIREMENTS.md`, current source
files, migrations, and `RIKE-AI-FINAL-MASTER-DEVELOPMENT-PLAN.docx`.

Hard rules that these ADRs keep:

- No third-party AI inference or agent API in production.
- The live chat path uses a self-hosted open-weight model only.
- Do not invent results, prices, availability, or durations.
- Keep existing verified behavior. Move one boundary at a time.
- Agent tools, native clients, payments, and the final fine-tuned model are
  outside the MVP.

## Target component map

This is the target module map. The left side shows what exists now. The right
side shows the boundary that must stay clear as the system grows.

```
Platform clients
  Web (now)                      Windows / Android / iOS (later)
        | HTTPS, JSON, SSE                 |
        v                                  v
Frontend (Next.js UI)
  pages, components, hooks, i18n
        | typed service interfaces (ChatService, StorageService)
        v
Application backend (Next.js Route Handlers now)
  auth checks, chat API, bootstrap, admin APIs, account delete
        |                         |                        |
        | chat input + settings   | control/roles          | storage interface
        v                         v                        v
Model gateway (in-process now)   Supabase              Memory store
  prompt, model policy, limits   Auth + Postgres       localStorage now;
        |                         (identity, admin)     RLS tables later
        | local HTTP
        v
Inference runtime
  Ollama loopback now; approved fine-tuned model later

Data and training plane (offline, not in the request path)
  Python build/eval scripts -> JSONL artifacts -> training adapter

Agent services (future, isolated)
  tool registry, permissions, sandbox, approval, audit, verification
```

## Decision index

| ADR | Domain | Decision | Status |
| --- | --- | --- | --- |
| [ADR-001](ADR-001-application-shape.md) | Frontend and application backend | Keep a modular monolith for the MVP. Keep module boundaries strict. Extract services only when a measured need appears. | Accepted for MVP planning |
| [ADR-002](ADR-002-model-gateway-and-runtime.md) | Model gateway and inference runtime | Keep the model gateway in-process for the MVP. Use local Ollama now. Move to a standalone gateway and GPU runtime only after a measured need. | Accepted for MVP planning |
| [ADR-003](ADR-003-memory-and-storage.md) | Memory, identity, and storage | Keep Supabase Auth and admin tables. Keep browser `localStorage` for chats and memory in the MVP. Move chat storage to Supabase with RLS later. | Accepted for MVP planning |
| [ADR-004](ADR-004-data-and-training-plane.md) | Data and training | Keep the data plane offline as Python batch scripts with JSONL artifacts. Add manifests and checksums before scale. | Accepted |
| [ADR-005](ADR-005-agent-services.md) | Agent services | No agent in the MVP. If built later, it is a separate service with scoped tools, permissions, sandbox, and audit. | Accepted direction |
| [ADR-006](ADR-006-platform-clients.md) | Platform clients | Web only for the MVP. Add native clients after the HTTP/SSE contract and auth flow are stable. | Accepted direction |
| [ADR-007](ADR-007-deployment-and-operations.md) | Deployment and operations | Use one deployment boundary for the MVP server and local model. Do not select or pay for a host in this step. | Accepted direction |
| [ADR-008](ADR-008-tokenizer.md) | Tokenizer | Keep the Qwen2.5 tokenizer for live serving and adaptation. Keep experimental tokenizers as research artifacts only. | Accepted |

## Options compared

| Domain | Options considered | Chosen now | Main reason | Main trade-off |
| --- | --- | --- | --- | --- |
| Web frontend | Next.js App Router; Vite SPA; other framework | Next.js App Router | Already built. Auth cookies, proxy guards, and API routes work together. | Coupled to Next.js runtime and build rules |
| Application backend | Next.js Route Handlers; Python FastAPI service; separate Node service | Next.js Route Handlers | Auth, admin, and streaming code already exist. One service to run for the MVP. | Web and API share one failure domain |
| Model gateway | In-process module; standalone gateway service now | In-process module | One web client and one model runtime do not need a network hop yet. | Gateway cannot scale or deploy alone |
| Inference runtime | Ollama; llama.cpp server; vLLM; hosted AI API | Ollama on loopback | Model is installed and works on this PC. Hosted APIs are forbidden. | No measured concurrency or latency baseline |
| Chat storage | Browser `localStorage`; Supabase Postgres now; IndexedDB | `localStorage` | Current adapter works. Avoids server chat data before RLS tests exist. | Single browser, unencrypted, no sync |
| Identity and admin | Supabase Auth; custom auth | Supabase Auth | Already live in the app. Has RLS and server-side role checks. | Managed-service dependency |
| Data plane | Python scripts + JSONL; database pipeline; workflow platform | Python scripts + JSONL | Matches current build and keeps data out of the runtime path. | No manifest, lockfile, or lineage yet |
| Agent services | In-process tools; separate service; third-party agent API | Separate service later; none now | Agent actions need isolation and permissions. Hosted agent APIs are forbidden. | Not available in the MVP |
| Platform clients | Web only; cross-platform framework; native apps | Web only now | Keep scope small until the API and final model are stable. | No Windows, Android, or iOS in the MVP |
| Deployment | Local dev; single host boundary; split containers | Single host boundary for MVP; host not selected | The app server must reach the local model over a private path. | All MVP services fail together if the host fails |

## Failure-domain map

| Domain | Failure | User impact | Current behavior in code | Required control |
| --- | --- | --- | --- | --- |
| Frontend | Browser error or unsupported feature | One screen or one control fails | Error states exist; voice depends on browser speech support | Keep chat and error UI separate; test supported browsers |
| Application backend | Next.js server down or build broken | Web UI and all APIs are unavailable | Not tested in this step | Health check, logs, rollback, CI build |
| Application backend | Bad request or long stream | One request fails or runs to timeout | Chat route has `maxDuration = 120`; no body cap or rate limit | Add body cap, history cap, and rate limit in a later code step |
| Auth and admin | Supabase Auth down | Sign-in fails; protected routes return 401 | `getSignedInUser` returns `null` on error | Monitor auth; keep local-dev fallback out of auth checks |
| Admin data | Supabase DB down or table missing | Admin and bootstrap degrade | Bootstrap returns a fallback payload; maintenance check falls back to off | Keep fail-safe defaults; alert on errors |
| Secrets | Service key leak | Full Admin API access | Key is server-only by design; no automated scan | Never send to client; scan bundle; rotate on exposure |
| Model gateway | Bad prompt or provider error | Reply fails or is wrong | Stream sends retryable `error`; prompt rules only | Tests, input limits, quality probes, no hosted fallback |
| Inference runtime | Ollama down or model missing | Chat cannot answer | Chat route returns 503; UI shows Retry | Health check, clear error, process restart, model inventory |
| Inference runtime | Local port exposed | Another local process can query the model | Ollama listens on loopback by default | Firewall, loopback binding, gateway as sole caller |
| Memory | Browser storage full or cleared | History is lost or cannot save | Storage error banner; in-memory state remains | Disclose risk; add server storage with RLS later |
| Data plane | Bad build or excluded source | Bad future training data | Not in the request path; reports exist | Checksums, manifests, review, validation tests |
| Agent (future) | Unsafe tool action | Data loss or external side effect | Not built | Sandbox, scoped permissions, approval, audit, kill switch |
| Platform clients (future) | Client bug or old version | One platform fails | Not built | Versioned API; independent client rollout |

## Migration order

1. Keep the current boundaries. Add tests and limits before moving services.
2. Make the model gateway the only caller of the inference runtime.
3. Move chat storage from `localStorage` to Supabase tables with RLS.
4. Add the approved fine-tuned model behind the gateway and compare it with the
   current model on a fixed probe set.
5. Build the agent service only in Phase 3.
6. Build native clients only in Phase 4, on the stable HTTP/SSE contract.
7. Select a deployment host only with user approval and a cost record.

## What this step checks

- Every ADR has status, context, options, decision, consequences, failure
  domain, and migration path.
- Component coverage includes frontend, application backend, model gateway,
  inference runtime, memory, data, agent services, and platform clients.
- No code file changed. No paid service or model call was used.

See each ADR for details.

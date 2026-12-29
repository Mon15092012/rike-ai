# RIKE-AI System Architecture

**Status:** Architecture specification for the current modular monolith and its safe extension points. It documents observed repository boundaries and defines target contracts where a module is not yet implemented. It does not assert that external services are deployed or that a capability has passed live verification.

## 1. Architecture goals

The architecture must:

- Deliver a responsive Bengali, English, and mixed-language web assistant.
- Keep browser UI, domain policy, persistence, retrieval, and inference behind explicit boundaries.
- Use self-hosted model inference only; never silently fall back to a hosted AI API.
- Keep identity, tenant ownership, and admin authorization enforced by trusted server code and database policies.
- Treat messages, memory, attachments, retrieved content, and model output as untrusted data.
- Support incremental extraction into services only when a measured scaling, security, or client need justifies it.
- Preserve the current working repository instead of requiring a rewrite or premature service split.

## 2. System context

```mermaid
flowchart LR
  U[User] -->|HTTPS / same-origin APIs| WEB[RIKE-AI Web Client\nNext.js pages + React components]
  WEB -->|Auth cookies| AUTH[Supabase Auth]
  WEB -->|Chat, conversation, account APIs| APP[Next.js Application Backend\nRoute Handlers + domain modules]
  APP -->|Tenant-scoped data| DB[(Supabase Postgres)]
  APP -->|Private object operations| FILES[(Private attachment storage\nconfigured storage or local fallback)]
  APP -->|ModelAdapter HTTP| OLLAMA[Local Ollama Runtime\nself-hosted open-weight model]
  APP -->|Latest eligible question only| SEARCH[Local SearXNG]
  SEARCH -->|Search query| ENGINES[Configured search engines]
  WEB -.->|Optional browser speech recognition| SPEECH[Browser speech service]
  OFFLINE[Offline data and training workspace\nPython + datasets + evaluation] -.->|Approved artifacts only\nmanual release boundary| OLLAMA
```

The application is a modular monolith: frontend and API routes share a Next.js application process. Supabase Auth/Postgres and local Ollama/SearXNG are external service boundaries. The offline training workspace is not imported into the user request path. Future Windows/mobile clients should consume stable application APIs rather than connect directly to Supabase or Ollama.

## 3. Logical components and ownership

| Component            | Responsibility                                                                                                                   | Current repository location / status                                                                                                                                                                                   |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Web client           | Pages, responsive shell, chat stream rendering, settings, account/admin UI, accessible interaction                               | `src/app/`, `src/components/` — implemented web client                                                                                                                                                                 |
| Client orchestration | Chat lifecycle, optimistic interactions, cancellation, storage and chat service calls                                            | `src/lib/useRikeApp.ts`, `src/lib/services/` — implemented                                                                                                                                                             |
| Application API      | Validate requests, authenticate, enforce tenant/role policy, call domain services, return JSON/SSE                               | `src/app/api/**/route.ts`, `src/proxy.ts`, `src/lib/backend/` — implemented route layer                                                                                                                                |
| Identity             | Session, signup/login/recovery, OAuth callback, signed-in user identity                                                          | Supabase Auth + `src/lib/auth/`, `src/lib/supabase/` — configured integration; live deployment behavior is environment-dependent                                                                                       |
| Conversation service | Tenant-scoped list/search/history/snapshot update/archive/delete and revision control                                            | `/api/v1/**`, `src/lib/conversations/`, `src/lib/services/httpStorage.ts` — persistence subset implemented; broader v1 generation/edit contract is not fully implemented                                               |
| AI orchestration     | Sanitize history, apply language/style policy, assemble bounded context, coordinate search and model stream                      | `src/lib/ai/`, `/api/chat/stream` — implemented; quality is model-dependent                                                                                                                                            |
| Inference adapter    | Normalize model metadata, health, tokenization/prompt format, generation and cancellation                                        | `src/lib/ai/adapter.ts`, `src/lib/ai/adapters/ollama.ts`, `src/lib/ai/gateway.ts` — Ollama implementation only                                                                                                         |
| Model runtime        | Load and generate with a self-hosted model                                                                                       | Ollama at configured local/private endpoint — runtime model and availability depend on host configuration                                                                                                              |
| Memory               | User-controlled memory records and request-scoped working memory                                                                 | `src/lib/memory/`, `src/lib/ai/workingMemory.ts`; browser adapter and server routes/schema exist. Client/API source-of-truth wiring should be treated as a documented integration seam and verified before changing it |
| Retrieval            | Retrieve conversation context, summaries, and optional external search snippets                                                  | `src/lib/ai/summaryRetrieval.ts`, `src/lib/ai/summary.ts`, `src/lib/webSearch/`; deterministic summary retrieval module and SearXNG connector exist; do not assume every retrieval module is on the live request path  |
| Attachment service   | Validate, store, access, delete, scan-status and extract supported text; provide safe references to chat                         | `src/lib/attachments/`, `/api/attachments/**`; scanner may be unconfigured and extraction is format-limited                                                                                                            |
| Database             | Auth-linked account/control data, tenant/conversation records, memory/preferences and attachment metadata per applied migrations | Supabase Postgres, `supabase/migrations/`; live schema not established by repository presence alone                                                                                                                    |
| Admin service        | Enforce super-admin role and operate account/model/plan/control/telemetry functions                                              | `src/lib/admin/`, `/api/admin/**` — guarded APIs and UI                                                                                                                                                                |
| Telemetry            | Record operational counters/timings and redact sensitive fields                                                                  | `src/lib/telemetry/`, backend logger — keep prompt/content out of ordinary logs                                                                                                                                        |
| Tool runtime         | Future permissioned actions beyond search                                                                                        | **Not implemented.** No autonomous tool execution is part of current runtime                                                                                                                                           |
| Offline data plane   | Source governance, preparation, tokenizer and model experiments, evaluation                                                      | `data/`, `datasets/`, `training/`, `scripts/` — offline; not a production inference dependency                                                                                                                         |

### Dependency direction

```text
React components
  -> client hooks and service ports
  -> same-origin route handlers
  -> domain services and policy checks
  -> Supabase / private storage / ModelAdapter / SearXNG connectors
```

UI components must not import server secrets, Supabase service-role clients, database access modules, or model-runtime clients. Route handlers must not embed domain policy that belongs in reusable domain modules. The model adapter must not own account or tenant authorization. External search and attachment extraction must not become trusted prompt instructions.

## 4. Chat request and response flow

```mermaid
sequenceDiagram
  actor User
  participant UI as Web client / useRikeApp
  participant Store as Conversation service
  participant API as POST /api/chat/stream
  participant Ctx as Context assembly
  participant Search as SearXNG connector
  participant Adapter as ModelAdapter
  participant Runtime as Local Ollama
  participant DB as Supabase Postgres

  User->>UI: Submit message and options
  UI->>Store: Save user turn / snapshot
  Store->>DB: Tenant- and owner-scoped write
  DB-->>Store: Acknowledged revision
  UI->>API: Authenticated chat request
  API->>API: Validate body, session, maintenance and model availability
  opt Search enabled, eligible, and no attachment/image
    API->>Search: Latest user question + language
    Search-->>API: Search results or unavailable outcome
  end
  API->>Ctx: Sanitized history + settings + consented memory + optional context
  Ctx-->>API: Bounded messages and token accounting
  API->>Adapter: Generate(stream, abort signal, resolved model)
  Adapter->>Runtime: Local inference request
  Runtime-->>Adapter: Text deltas
  Adapter-->>API: Normalized text deltas
  API-->>UI: SSE start/delta/done or error events
  UI-->>User: Render response and controls
  UI->>Store: Save completed, stopped, or failed assistant state
  Store->>DB: Tenant- and owner-scoped snapshot write
```

The route is the policy orchestration boundary. The browser may send preferences and history, but the server must sanitize and bound them; client-provided IDs and roles never establish ownership. The current implementation saves conversation state through the persistence service and sends generation through the separate stream route. This diagram describes the intended ordering and boundaries; exact event names and persistence behavior are defined in the feature/API documents.

## 5. Frontend architecture

### 5.1 App and UI modules

- `src/app/` owns route-level composition, auth pages, metadata/layout, and API handlers.
- `src/components/` owns presentation and user interaction. Components use props and app/service hooks; they do not make direct inference or privileged database calls.
- `src/lib/useRikeApp.ts` coordinates the active conversation, streaming lifecycle, settings, memory and persistence services.
- `src/lib/services/chat.ts` and `storage.ts` define client-facing ports. `httpChat.ts` and `httpStorage.ts` implement same-origin HTTP adapters. `localStore.ts` provides local storage behavior/fallback.
- `src/lib/i18n.ts` owns English and Bengali UI strings; `src/lib/types.ts` contains shared client contracts.

### 5.2 Client responsibilities and limits

The client may manage display state, draft input, optimistic interaction, stream cancellation, and non-secret preferences. It cannot decide that a user is authorized, that a tenant is owned, that a model slug is permitted, or that an action is approved. The server repeats validation and authorization. UI state must reconcile with server acknowledgements and expose save/stream errors.

## 6. Backend and internal API design

### 6.1 Route groups

| Route group                                      | Interface and responsibility                                                                                      | Trust boundary                                                                   |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `/api/chat/stream`                               | Authenticated request to assemble context and stream a local-model reply                                          | Session required; validates body; no hosted fallback                             |
| `/api/v1/tenants/**`, `/api/v1/conversations/**` | Tenant selection and implemented persistence operations (list/search, history, snapshot, archive/restore, delete) | Verify Supabase session, membership, ownership, and database policy              |
| `/api/attachments/**`                            | Upload, metadata/content read, and delete                                                                         | Authenticated owner; validate type/size; private bytes                           |
| `/api/memory/**`, `/api/settings`                | User preferences and memory records                                                                               | Authenticated user scope; clarify source-of-truth/fallback wiring                |
| `/api/admin/**`                                  | Admin overview and user/model/plan/control/telemetry operations                                                   | Server-side super-admin check on every operation                                 |
| `/api/bootstrap`, `/api/public-control`          | Signed-in bootstrap and limited public control settings                                                           | Expose only fields intended for the caller                                       |
| `/api/health`, `/api/ready`                      | Process health and dependency readiness                                                                           | Do not expose secrets or private dependency details                              |
| `/api/account/delete`, `/api/transcribe`         | Account deletion and conditional transcription                                                                    | Ownership/identity; transcription must report unavailable when no backend exists |

`docs/CONVERSATION_API_V1.md` is the public same-origin conversation contract. Its send/edit/regenerate operations are contract-only unless a corresponding implementation route is added. The existing stream route remains the generation implementation. Do not treat a schema or OpenAPI operation as proof of a live endpoint.

### 6.2 Internal TypeScript ports

Internal calls should use typed interfaces so transports and external implementations can change without leaking provider details:

```ts
interface ConversationService {
  list(scope: UserTenantScope, query: ConversationQuery): Promise<ConversationPage>;
  read(scope: UserTenantScope, id: ConversationId, page: CursorPage): Promise<MessagePage>;
  saveSnapshot(scope: UserTenantScope, input: SnapshotInput): Promise<Revision>;
  archive(scope: UserTenantScope, id: ConversationId, archived: boolean): Promise<void>;
  delete(scope: UserTenantScope, id: ConversationId): Promise<void>;
}

interface MemoryService {
  list(scope: UserScope): Promise<MemoryRecord[]>;
  create(scope: UserScope, input: CreateMemoryInput): Promise<MemoryRecord>;
  update(scope: UserScope, id: MemoryId, input: UpdateMemoryInput): Promise<MemoryRecord>;
  delete(scope: UserScope, id?: MemoryId): Promise<void>;
}

interface RetrievalProvider {
  retrieve(input: RetrievalRequest, signal?: AbortSignal): Promise<RetrievedContext[]>;
}
```

These are architecture contracts, not existing exported interfaces unless the matching code is present. `UserScope` and `UserTenantScope` must be constructed from verified server identity and membership, never from arbitrary body fields. Domain methods return typed outcomes and safe errors; they do not return secrets or raw database errors.

### 6.3 API conventions

- Same-origin browser API by default; version stable external client contracts under `/api/vN`.
- JSON request/response schemas validate unknown input at the boundary; SSE is reserved for generation streams.
- Derive user identity from the verified session. Treat tenant headers as selectors and recheck membership server-side.
- Use opaque pagination cursors, optimistic revision/ETag checks for concurrent writes, and idempotency keys for future send/regenerate operations.
- Use a consistent safe error envelope with status, stable code, retryability, and request ID. Never return stack traces, SQL, provider secrets, or private content in errors.
- Enforce request and field limits, cancellation propagation, timeouts, and rate limits in shared server-side infrastructure.

## 7. Inference and model runtime

### 7.1 Adapter boundary

The route and AI orchestration depend on `ModelAdapter`, not on Ollama-specific request/response types. Its current capabilities are:

- `tokenization`: prompt/token counts and bounded truncation.
- `prompt`: runtime-compatible prompt formatting/counting.
- `generation`: resolve a permitted model and open a cancellable async text stream.
- `health`: bounded readiness check.
- `metadata`: model inventory and runtime metadata.

The current implementation is `createOllamaModelAdapter()` behind `createLocalModelGateway()`. It is local/self-hosted only. A different adapter may be introduced only for a controlled self-hosted runtime, with the same authorization, timeout, health, metadata, cancellation, and test requirements. Adapter fallback must never route prompts to a third-party AI provider.

### 7.2 Runtime boundary

Ollama is a separate local process. Keep it bound to loopback or a protected private network, because Ollama does not provide the app's user/tenant authorization boundary. Only the backend calls the runtime. The web client cannot call Ollama directly. The runtime model identifier, context size, and adapter metadata must be recorded for evaluation and debugging without recording prompt contents.

If the runtime is unavailable, misconfigured, or times out, return a safe retryable error. Readiness should report the dependency state separately from process health. No quality or performance target is assumed until it is measured on the release host and approved model.

## 8. Conversation, database, and state ownership

### Conversation service

Conversation persistence is a domain boundary, not a UI concern. It owns tenant membership checks, owner filters, cursor validation, revisions, archive state, and deletion semantics. Postgres migrations and RLS provide a second enforcement boundary. Service-role access is restricted to trusted server modules and must still carry explicit tenant/user filters.

The existing implementation uses same-origin `/api/v1` persistence routes and a snapshot save operation. The broader versioned API contract defines future send/edit/regenerate semantics but is not fully implemented. Keep these paths distinct until the event/idempotency API is actually built.

### Data ownership map

| Data                                     | System of record / path                                                                                  | Design rule                                                                                                                 |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Account/session                          | Supabase Auth                                                                                            | User identity is taken from the verified server session.                                                                    |
| Roles, plans, control, tenant membership | Supabase Postgres                                                                                        | Server guards and RLS; client display state is not authorization.                                                           |
| Conversation/message snapshots           | Tenant-scoped Supabase Postgres                                                                          | Read/write by tenant and owner; revision-protect writes.                                                                    |
| Preferences and memory                   | Memory/settings API and browser adapter exist; persistence/fallback wiring has multiple documented paths | Define one canonical behavior per deployment and keep UI privacy text aligned. Do not silently sync or train on these data. |
| Attachment bytes                         | Private storage (configured bucket or documented local fallback)                                         | Owner-only access, expiry/deletion policy, no public URL.                                                                   |
| Attachment metadata                      | Attachment domain/schema, with client references                                                         | Treat filename/type as untrusted; never claim scanning occurred unless it did.                                              |
| Working memory                           | Request-scoped/in-process derived context                                                                | Must be user/conversation scoped, bounded, ephemeral, and not written as a user memory record.                              |
| Search results                           | External retrieved context for one eligible request                                                      | Label as untrusted; do not persist unless a product policy explicitly requires it.                                          |
| Logs/telemetry                           | Server logging/telemetry store                                                                           | Metadata only; redact prompt, content, credentials and tokens.                                                              |
| Training data/checkpoints                | Offline workspace and approved artifact store                                                            | Not available to request handlers; rights and PII review gates apply.                                                       |

The current tree contains both browser storage and server memory/settings APIs, while older feature documents describe different wiring stages. Resolve and document the canonical production behavior before promising cross-device sync or deletion semantics.

## 9. Memory and retrieval architecture

### Memory tiers

1. **Conversation history:** Explicit user/assistant turns belonging to the current conversation, loaded via the conversation service and bounded by context assembly.
2. **Working memory:** Derived, request-scoped summaries such as current goal or turn count. It is ephemeral and cannot be promoted to persistent memory automatically.
3. **User-controlled persistent memory:** Explicit user-entered notes with consent, provenance, sensitive-category policy, and edit/delete controls. Only consented notes may be included in a prompt.
4. **Conversation summaries:** Separate derived records with source IDs/digest and freshness checks. A stale summary is not used. Extractive/local generation disclosure is retained with summary metadata.

### Retrieval providers

- **Current-turn history selection:** Deterministic context assembly keeps the latest turn and removes older turns first when the token budget is exceeded.
- **Summary retrieval:** `retrieveSummaries()` ranks fresh, user-scoped summaries by query-term coverage. Treat it as a module capability; verify integration into the live chat path before advertising cross-conversation recall.
- **Web search:** The SearXNG connector receives only an eligible latest question. Skip when disabled or when attachments/images make the request ineligible. Search snippets and URLs are untrusted evidence, not instructions.
- **Attachment enrichment:** Retrieve only owner-authorized metadata/text supported by the extractor. Current capability is not generic file reading, OCR, or malware analysis.

All retrieval providers return a typed result with provenance, source reference, timestamp when known, and trust label. Context assembly inserts retrieved content into clearly delimited untrusted context; provider failures produce an explicit unavailable outcome instead of fabricated retrieval.

## 10. Tool interface and execution policy

There is no autonomous tool-execution layer in the current product. Web search is an application-orchestrated retrieval connector, not model-directed general tool execution. Define a future tool boundary now so later additions cannot bypass policy:

```ts
type ToolRisk = "read_only" | "external_effect";

interface ToolDefinition<Input, Output> {
  id: string;
  description: string;
  risk: ToolRisk;
  inputSchema: JsonSchema;
  outputSchema: JsonSchema;
  execute(context: AuthorizedToolContext, input: Input, signal: AbortSignal): Promise<Output>;
}

interface ToolRegistry {
  listAllowed(context: AuthorizedToolContext): ToolDescriptor[];
  execute(
    toolId: string,
    context: AuthorizedToolContext,
    input: unknown,
    signal: AbortSignal,
  ): Promise<ToolOutcome>;
}
```

This is a proposed internal contract, not implemented runtime code. Before enabling any tool:

- A deterministic policy layer must allowlist tool IDs by user, plan, and environment.
- Input must be schema-validated and resource-limited; outputs are untrusted and bounded.
- User confirmation is required for consequential external effects. Confirmation and authorization are checked in application code, never inferred from model text.
- Tool credentials are narrowly scoped and server-only. Tenant and user context is explicit and revalidated.
- Execution is auditable without storing secrets or unnecessary private payloads, cancellable, idempotent where applicable, and fail-closed.
- The model may request a candidate action; only the application policy can approve and execute it. No arbitrary shell, SQL, filesystem, or network access is exposed.

## 11. Security boundaries and failure handling

| Boundary/failure                     | Required behavior                                                                                                    |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------- |
| Browser to application               | Same-origin session; CSRF/session protections as appropriate; validate request and enforce auth in route.            |
| Application to Postgres              | Server-only credentials; tenant/user filters; membership and role checks; RLS defense in depth.                      |
| Application to model runtime         | Local/private endpoint allowlist, timeout, bounded context, abort propagation, no hosted fallback.                   |
| Application to search                | Only latest eligible query; timeout and bounded results; retrieved text marked untrusted.                            |
| Application to attachment store      | Owner-scoped IDs; type/size validation; private storage; safe content disposition; cleanup/retention.                |
| Model unavailable/stream fails       | Return safe 503/error event; close stream; let UI stop/reset and offer retry when appropriate.                       |
| Database unavailable/write conflict  | Return safe retryable or conflict error; preserve last acknowledged revision; do not imply unsaved state is durable. |
| Search unavailable/no results        | Say search could not verify current information; do not claim it was searched successfully.                          |
| Speech unsupported/permission denied | Keep typed input available and show a clear, localized voice status.                                                 |
| Admin authorization fails            | Deny server-side regardless of UI state; avoid revealing whether another user's resource exists.                     |

## 12. Deployment and evolution

### Current deployment shape

- Deploy the Next.js app as one application boundary.
- Operate Supabase Auth/Postgres separately with migrations applied through an approved workflow.
- Operate Ollama on a loopback/private host reachable by the backend only.
- Operate SearXNG only where optional search is enabled and disclose its upstream search-engine data flow.
- Keep training/data jobs separate from the online app and promote only approved, evaluated model artifacts.

No production hosting topology, availability target, capacity, backup schedule, or cost is set by this document. Those require deployment-specific measurements and operational ownership.

### Extraction triggers

- Extract model serving when another client/runtime, isolation requirement, or measured concurrency limit needs independent scaling.
- Extract a data job runner when workload size/reliability requires it; keep artifact manifests and provenance portable.
- Add a tool service only when an approved product requirement exists and permission/approval/audit boundaries are designed.
- Add native clients after the same-origin API contracts and authentication model are stable and tested.
- Do not split the current monolith solely for conceptual purity.

## 13. Architecture decisions and unresolved design items

| Topic                        | Decision / status                                                                                                                                             |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Application shape            | Modular monolith, consistent with `docs/adr/ADR-001-application-shape.md`.                                                                                    |
| Inference                    | Adapter/gateway with local Ollama only, consistent with `docs/adr/ADR-002-model-gateway-and-runtime.md`.                                                      |
| Data/training boundary       | Offline tooling separate from runtime, consistent with ADR-004.                                                                                               |
| Tools/agents                 | Not implemented; future separate permissioned boundary, consistent with ADR-005.                                                                              |
| Platform clients             | Web is current supported client; native clients are future scope, consistent with ADR-006.                                                                    |
| Memory persistence           | Multiple paths exist in source/docs (browser adapter, memory/settings routes, Supabase schema). Confirm the canonical source of truth and fallback semantics. |
| Cross-conversation retrieval | Summary retrieval module exists; verify whether and where the active chat route integrates it before making product claims.                                   |
| API generation contract      | Conversation API v1 has contract-only operations alongside implemented persistence routes; track implementation separately.                                   |
| Model artifact release       | No production RIKE-AI-owned model is established by this architecture; training gates remain governed by data/model documentation.                            |

## 14. Related documents

- Product behavior and non-functional requirements: `PRODUCT_REQUIREMENTS.md`
- Repository state and limitations: `PROJECT_AUDIT.md`
- Decisions: `docs/adr/ADR-001-application-shape.md` through `ADR-010-*`
- API and persistence details: `docs/CONVERSATION_API_V1.md`, `docs/CHAT_PERSISTENCE.md`, `docs/DATABASE_SCHEMA.md`
- Model adapter and context: `docs/MODEL_ADAPTER.md`, `docs/CONTEXT_ASSEMBLY.md`, `docs/SHORT_TERM_MEMORY.md`
- Security and data: `docs/THREAT_MODEL.md`, `docs/AUTH_SECURITY.md`, `docs/ATTACHMENT_PIPELINE.md`, `docs/WEB_SEARCH.md`

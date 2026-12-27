# RIKE-AI existing chat API and contract index

This document records the current chat stream compatibility endpoint. The
versioned persisted conversation API contract is in
[`CONVERSATION_API_V1.md`](CONVERSATION_API_V1.md), with machine-readable
schemas in [`openapi/conversations-v1.json`](openapi/conversations-v1.json).
The persistence subset of those v1 handlers is implemented. Conversation and
message history uses backend storage; settings and memory still use localStorage.

The frontend's existing typed interfaces are:

- `ChatService` — `src/lib/services/chat.ts`
- `StorageService` — `src/lib/services/storage.ts`

Chat uses `HttpChatService` against `POST /api/chat/stream`.

Base URL: `NEXT_PUBLIC_API_BASE_URL` (for example `http://127.0.0.1:8000`).
All bodies are JSON (`Content-Type: application/json`). All timestamps are ISO
8601 UTC strings. IDs are UUID strings.

> The stream uses the internal app route and local Ollama runtime. No third-party
> AI or inference provider is used.

---

## 1. Chat streaming (SSE)

`POST {API_BASE_URL}/api/chat/stream`

Request body (`ChatInput`):

```json
{
  "conversationId": "6f0c3c62-5b1a-4d18-9b1f-1a2b3c4d5e6f",
  "history": [
    { "role": "user", "content": "নমস্কার, কেমন আছো?", "attachments": [] },
    { "role": "assistant", "content": "ভালো আছি!" },
    { "role": "user", "content": "Explain photosynthesis in easy Bangla" }
  ],
  "settings": { "language": "auto", "responseStyle": "balanced" },
  "memory": ["My name is Nadim", "I prefer short answers"]
}
```

Field notes

| Field | Type | Notes |
| --- | --- | --- |
| `conversationId` | string | Conversation the reply belongs to. |
| `history` | `ChatTurn[]` | Oldest first. The last turn is a `user` turn. |
| `history[].role` | `"user" \| "assistant"` | |
| `history[].content` | string | May be empty when only attachments were sent. |
| `history[].attachments` | `Attachment[]` | Metadata. For a signed-in owner, the server may append extracted text as untrusted user data. |
| `history[].ownerUserId` | `string` | Optional. Assembly drops the turn when this does not match the signed-in user. |
| `history[].conversationId` | `string` | Optional. Assembly drops the turn when this does not match the request conversation. |
| `settings.language` | `"auto" \| "bn" \| "en"` | `auto` = detect from the last user turn. |
| `settings.responseStyle` | `"balanced" \| "concise" \| "detailed"` | Reply length preference. |
| `memory` | `string[]` | Notes the user saved in Settings → Memory. These are not working memory. |
| `summary` | `string` | Optional summary of earlier turns. Assembly may also insert an omitted-turn count when it truncates history. Internal summary generation and provenance are described in [`CONVERSATION_SUMMARIES.md`](CONVERSATION_SUMMARIES.md). |

The server derives conversation-scoped working memory from this request's
history. The client does not send working-memory items. See
[`SHORT_TERM_MEMORY.md`](SHORT_TERM_MEMORY.md).

The server assembles the model prompt from this body. See
[`CONTEXT_ASSEMBLY.md`](CONTEXT_ASSEMBLY.md). The live Ollama request uses
`num_ctx` 4096.

Response: `200 OK`, `Content-Type: text/event-stream`

```
event: start
data: {"messageId":"9b1c...","model":"rike-demo-1.0"}

event: delta
data: {"text":"নমস্কার"}

event: delta
data: {"text":", আমি RIKE-AI।"}

event: done
data: {"messageId":"9b1c...","content":"নমস্কার, আমি RIKE-AI।","finishReason":"complete"}
```

Event types

| Event | Data | Meaning |
| --- | --- | --- |
| `start` | `{ messageId, model }` | Stream opened. |
| `delta` | `{ text }` | Append `text` to the assistant message. |
| `done` | `{ messageId, content, finishReason }` | Final full text. `finishReason`: `complete` \| `stopped` \| `error`. |
| `error` | `{ message, code, retryable }` | Stream failed before `done`. |

Rules

- **Stop**: the client aborts the HTTP request (`AbortController`). The server
  must stop generation and keep the partial text. The client marks the message
  `status: "stopped"` with the text it already received.
- **Errors**: before the stream opens, use HTTP status + JSON error body (below).
  After it opens, send one `error` event and close the stream. `retryable`
  tells the UI whether to offer Retry.
- **Encoding**: UTF-8. Bengali and mixed text must pass through unchanged.
- **Errors**: a failed live model call returns an error event so Retry can run.

### Transport lifecycle and retry

The route emits one SSE event per `ReadableStream.pull()`, so a slow consumer
applies backpressure instead of building an unbounded queue. The upstream
Ollama request has a 90 second abort deadline; the browser request has a 125
second safety deadline. Disconnect and Stop abort the upstream fetch and cancel
its response reader. The route closes after one `done` or `error` event.

The client requires `done` before treating a closed connection as successful.
If the connection ends early, it reports an error while keeping already
rendered partial text. It does not automatically reconnect or replay a POST.
Retry starts a new generation with a new assistant message ID, so chunks from
the new generation cannot be appended to the old partial message. Automatic
resume is unsupported because this endpoint does not retain stream events or
accept a resume cursor.

Verification: `npm.cmd run test:streaming-transport` covers split CRLF frames,
single completion, partial output on premature EOF, reader cancellation on
Stop, and pull-driven output with upstream timeout/cancel checks.

### Non-streaming send

`POST {API_BASE_URL}/api/chat`

Request body: `ChatInput` (same as above). Response `200`:

```json
{ "id": "9b1c...", "role": "assistant", "content": "…", "model": "rike-demo-1.0", "createdAt": "2026-12-27T10:00:00.000Z" }
```

### Regenerate

`POST {API_BASE_URL}/api/chat/regenerate`

Request body: `ChatInput` where `history` ends with the user turn that should be
answered again. Response: same SSE stream as `/api/chat/stream`. The client
already drops the old assistant message and all later messages before calling
this endpoint.

---

## 2. Conversations (StorageService)

> This section is an older unversioned proposal. Use
> [Conversation API v1](CONVERSATION_API_V1.md) as the current contract; those
> handlers are specified but not implemented.

Base path: `{API_BASE_URL}/api/conversations`
(Phase 2 can also implement this directly with Supabase + Row Level Security.)

Conversation object:

```json
{
  "id": "uuid",
  "title": "Explain photosynthesis",
  "createdAt": "2026-12-27T09:58:00.000Z",
  "updatedAt": "2026-12-27T10:00:00.000Z",
  "messages": [
    {
      "id": "uuid",
      "role": "user",
      "content": "Explain photosynthesis in easy Bangla",
      "createdAt": "2026-12-27T09:58:05.000Z",
      "status": "complete",
      "attachments": [
        { "id": "uuid", "name": "leaf.png", "size": 23124, "mime": "image/png", "kind": "image" }
      ],
      "feedback": null
    }
  ]
}
```

Message fields

| Field | Type | Notes |
| --- | --- | --- |
| `role` | `"user" \| "assistant"` | |
| `status` | `"complete" \| "streaming" \| "stopped" \| "error"` | `streaming` is client-only; never persisted as `streaming`. |
| `attachments` | `Attachment[]` (optional) | `kind`: `image` \| `text` \| `file`. |
| `feedback` | `"up" \| "down" \| null` | Optional. |
| `error` | string \| null | Message shown when `status` is `error`. |
| `model` | string | Assistant messages only. |

Endpoints

| Method | Path | Maps to | Response |
| --- | --- | --- | --- |
| `GET` | `/api/conversations` | `listConversations()` | `200` `Conversation[]`, newest `updatedAt` first |
| `PUT` | `/api/conversations/{id}` | `saveConversation(conv)` | `200` `Conversation` (upsert, full conversation with messages) |
| `DELETE` | `/api/conversations/{id}` | `deleteConversation(id)` | `204` |

---

## 3. Settings and memory

These routes require a signed-in user. The server uses that user's id. The
client cannot choose another user's id. Unsigned requests return `401`. If
Supabase secret storage is missing or the Prompt 18 tables are not applied,
the routes return `503`. The live Settings UI still reads and writes browser
`localStorage` when the API is unavailable.

| Method | Path | Maps to | Body / Response |
| --- | --- | --- | --- |
| `GET` | `/api/settings` | `getSettings()` | `200` `Settings` |
| `PUT` | `/api/settings` | `saveSettings(settings)` | `200` `Settings` |
| `GET` | `/api/memory` | `getMemory()` | `200` `MemoryItem[]` |
| `POST` | `/api/memory` | create one record | `201` `MemoryItem` |
| `DELETE` | `/api/memory` | delete all records for the signed-in user | `200` `[]` |
| `PATCH` | `/api/memory/{id}` | edit one record | `200` `MemoryItem` |
| `DELETE` | `/api/memory/{id}` | delete one record | `204` |

`POST /api/memory` accepts `content`, `consent`, `sensitiveCategory`,
`lawfulBasis`, and an optional UUID `id`. The server sets provenance
`user_entered` and confidence `1`. `consent` must be true. A sensitive
category other than `none` also needs a non-empty `lawfulBasis`.

`PATCH /api/memory/{id}` can change content, consent, category, or lawful
basis. Withdrawing consent keeps the record and excludes it from chat.

`Settings`:

```json
{
  "language": "auto",
  "theme": "system",
  "userName": "Nadim",
  "responseStyle": "balanced",
  "modelSlug": "rike-live-1"
}
```

`MemoryItem`:

```json
{
  "id": "uuid",
  "content": "My name is Nadim",
  "createdAt": "2026-12-27T10:00:00.000Z",
  "updatedAt": "2026-12-27T10:00:00.000Z",
  "provenanceSource": "user_entered",
  "confidence": 1,
  "consent": true,
  "sensitiveCategory": "none",
  "lawfulBasis": ""
}
```

See [PERSISTENT_MEMORY.md](PERSISTENT_MEMORY.md) for the record policy.

---

## 4. Attachments

Upload, list, read, download, and delete require a signed-in user. Unsigned
requests return `401` `{"error":"Sign in required."}`. The API does not
return a public URL. See [`ATTACHMENT_PIPELINE.md`](ATTACHMENT_PIPELINE.md).

| Method | Path | Body | Response |
| --- | --- | --- | --- |
| `GET` | `/api/attachments` | none | `200` public metadata array for the signed-in user |
| `POST` | `/api/attachments` | `multipart/form-data` field `file` | `201` public metadata |
| `GET` | `/api/attachments/{id}` | none | `200` public metadata |
| `DELETE` | `/api/attachments/{id}` | none | `204` |
| `GET` | `/api/attachments/{id}/content` | none | `200` file bytes with `Content-Disposition: attachment` |

Public metadata fields: `id`, `fileName`, `mediaType`, `byteSize`, `sha256`,
`scanStatus`, `extractStatus`, `createdAt`, `expiresAt`. Extracted text is
not returned in that payload.

The composer uploads each picked file to `POST /api/attachments` and sends
the returned id with the chat turn. The chat stream route may append wrapped
extracted text to the user turn. Chat history stored with a message still
keeps attachment metadata.

Allowed types are PNG, JPEG, WebP, GIF, plain text, markdown, CSV, JSON, and
PDF. Size must be greater than 0 and at most 10 MiB. Live bytes currently
use a private local directory. The migration
`supabase/migrations/20261228020000_attachment_pipeline.sql` defines
`user_attachments` and private bucket `rike-attachments`. That migration was
not applied to the live project in this step.

---

## 5. Telemetry

`GET /api/admin/telemetry` requires Super Admin. Unsigned callers receive
`401`. Signed-in non-admin callers receive `403`. The snapshot contains
latency, streaming counts, error counts, token totals, queue depth, model
versions, process memory, alerts, and cost attribution. It does not contain
message content. Hosted inference price and unit price are `null` because
no invoice is recorded. See [`OBSERVABILITY.md`](OBSERVABILITY.md).

---

## 6. Error format

> This is the older generic error proposal for the current stream client. The
> versioned v1 error envelope is defined in [Conversation API v1](CONVERSATION_API_V1.md).

Non-2xx responses use one shape:

```json
{ "error": { "code": "stream_failed", "message": "Human readable text", "retryable": true } }
```

Suggested codes: `bad_request` (400), `unauthorized` (401), `not_found` (404),
`rate_limited` (429), `stream_failed` (500/502).

The UI shows `message` in the error card and a Retry button when `retryable`
is `true` (or when the failure happened after partial streaming).

---

## 7. Supabase schema (Phase 2)

> This single-user draft is superseded by the deployed tenant schema documented
> in [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md). It is retained here only as
> historical Phase 2 context; do not apply this SQL.

The Supabase project is already linked (see `.env.local`, `supabase/config.toml`).
Draft tables for the `StorageService` replacement, all with RLS enabled and
policies restricted to `auth.uid() = user_id`:

```sql
create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null default '',
  status text not null default 'complete' check (status in ('complete', 'stopped', 'error')),
  attachments jsonb not null default '[]'::jsonb,
  feedback text check (feedback in ('up', 'down')),
  error text,
  model text,
  created_at timestamptz not null default now()
);

create table public.user_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  language text not null default 'auto',
  theme text not null default 'system',
  user_name text not null default '',
  response_style text not null default 'balanced',
  updated_at timestamptz not null default now()
);

create table public.memory_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  content text not null,
  created_at timestamptz not null default now()
);
```

Phase 1 does not create or read these tables; chats stay in localStorage.

---

## 8. Replacing the services later

1. Write `src/lib/services/httpChat.ts` that implements `ChatService`
   (`fetch` + `ReadableStream` over the SSE endpoint, `AbortController` for
   `stop()`).
2. Write `src/lib/services/supabaseStore.ts` (or HTTP storage client) that
   implements `StorageService`.
3. Swap the factories in `src/lib/useRikeApp.ts`:
   `new MockChatService()` → `new HttpChatService()`, `new LocalStorageService()`
   → `new SupabaseStorageService()`.
4. No UI component changes are needed.

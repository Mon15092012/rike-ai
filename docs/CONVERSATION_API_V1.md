# Conversation API v1

**Status: conversation persistence, search, archive, and delete are implemented;
generation, edit, and regeneration handlers remain contract-only.** The executable
OpenAPI schema is [`openapi/conversations-v1.json`](openapi/conversations-v1.json).
It describes the same-origin conversation API. The UI currently uses the
tenant, list, history, snapshot-save, and delete handlers described in
[`CHAT_PERSISTENCE.md`](CHAT_PERSISTENCE.md). The existing `/api/chat/stream`
route remains the local model generation path.

Contract acceptance checks are `npm run test:conversation-contract` (schema
operations, limits, validation, idempotency headers, and event/error shapes)
and `npx tsc --noEmit`. These checks validate the contract and reusable request
validators. Snapshot persistence has revision protection and idempotent retry;
the planned message-send idempotency event store remains future work.

## Versioning and authentication

Base path: `/api/v1`. A breaking request, response, or semantic change requires
a new major path such as `/api/v2`. Additive optional response fields may be
introduced in v1. Clients must ignore unknown response fields. Request objects
reject unknown fields so misspelled security-sensitive inputs do not get ignored.

Every operation requires a valid Supabase SSR session. The user ID comes from
the verified session, never from a request body. Every request supplies
`X-Tenant-ID`; the server verifies that the session user is a current member
before reading or changing anything. The header is a tenant selector, not proof
of access. Missing resources and resources outside that tenant both return 404.
Use the database RLS policy as a second authorization boundary. Do not send
service-role credentials to clients.

## Operations

| Method and path | Behavior |
| --- | --- |
| `POST /conversations` | Contract: create an empty conversation; optional title |
| `GET /conversations?limit=&cursor=&q=&archived=` | Implemented: owner-scoped title and active message search with archive filter |
| `PATCH /conversations/{conversationId}` | Implemented: archive or restore an owned conversation |
| `DELETE /conversations/{conversationId}` | Implemented: hard-delete owned conversation and cascading history |
| `GET /conversations/{conversationId}/messages?limit=&cursor=` | Implemented: read active history oldest-first |
| `POST /conversations/{conversationId}/messages` | Append user message and stream assistant response |
| `PATCH /conversations/{conversationId}/messages/{messageId}` | Edit a user message with an `If-Match` ETag |
| `POST /conversations/{conversationId}/messages/{messageId}/regenerate` | Generate a replacement response from that history position |

Full payload and response schemas are in the OpenAPI JSON. Timestamps are
RFC 3339 UTC date-time strings. IDs are UUIDs. A conversation response does not
embed message history; history is paginated separately.

### Pagination

`limit` defaults to 20 and accepts integers from 1 through 100. Cursors are
opaque, URL-safe tokens bound to the tenant, endpoint, and sort order. Conversation
pages order by `updatedAt` descending then ID descending. Message pages order by
sequence ascending then ID ascending. The server returns `{ "items": [...],
"nextCursor": null | "opaque-token" }`. A cursor from another tenant or endpoint,
or a malformed cursor, is a `400 bad_request`. Clients must not decode or edit it.
Conversation cursors are also bound to the exact search query and archive filter.
Search is case-insensitive across conversation titles and active message bodies;
the maximum query length is 100 characters. Archived conversations are excluded
by default. Search results and pagination remain filtered to the authenticated
user and selected tenant.

### Validation

- Path and tenant IDs must be canonical UUID values.
- Title is optional on create; when supplied it is trimmed and must contain 1 to
  500 characters.
- Message content is Unicode text up to 100,000 characters. Send requires
  non-whitespace content or at least one attachment ID; edits require non-empty
  content. The server measures limits after JSON decoding and rejects a request
  that exceeds them.
- At most 6 unique attachment IDs may be sent. Every attachment must exist and
  belong to the same tenant. The API accepts IDs and metadata only; no raw file
  bytes or data URLs are accepted here.
- `model` must match the schema slug syntax and resolve to an enabled model the
  account's plan may use. Invalid or unavailable model selection is
  `422 invalid_model`.
- `settings.language` is `auto`, `bn`, or `en`; `responseStyle` is `balanced`,
  `concise`, or `detailed`. Omitted settings use the user's stored defaults.
- Only a user message may be edited. The required `If-Match` value must equal
  the message ETag; stale edits return `412 version_mismatch` without changing
  data. Editing truncates later messages in the active linear history. The
  client calls regenerate after a successful edit.
- Regeneration targets a user message or an assistant response position. It
  removes the targeted assistant response and following messages in that active
  linear history, then appends the new assistant result. A missing user turn or
  concurrent generation is a `409 operation_conflict`.

### Idempotency

Create, send, and regenerate require an `Idempotency-Key` header of 16–128
characters using the schema's ASCII token pattern. Scope is the authenticated
user, tenant, HTTP method, and normalized route. The server stores a canonical
request fingerprint and result with the operation record for the lifetime of
the created conversation; deleting that conversation removes its idempotency
records. The contract sets no time-based expiry.

- Same key and same canonical request: return the original result. For streaming
  operations, replay the original event sequence and stable message IDs.
- Same key with a different request fingerprint: `409 idempotency_conflict`.
- Same key while the original operation is still running: `409
  idempotency_in_progress`, `retryable: true`; retry with the same key.
- A client that starts a genuinely new send or regeneration creates a new key.
  A network retry must reuse the original key.

### Streaming

Send and regenerate return `200 text/event-stream` with UTF-8 SSE framing. Each
event is `event: <name>\ndata: <JSON>\n\n`:

- `message.started`: stable user and assistant message IDs plus selected model.
- `message.delta`: one `{ "text": "..." }` fragment; clients append in order.
- `message.completed`: the persisted assistant message and final status.
- `error`: the standard error object. It may follow `message.started`; after an
  error event the server closes the stream.

An interrupted connection can leave a stopped partial message. The client reads
history to reconcile persisted state before retrying with a new idempotency key.
The contract does not promise resumable transport offsets.

## Error contract

All non-2xx JSON responses are `{ "error": { "code", "message", "retryable",
"requestId"?, "details"? } }`. Messages are safe for display and must not
contain SQL, stack traces, tokens, provider credentials, or another tenant's
data. `details` may identify invalid fields without echoing their contents.

| Status | Codes | Meaning |
| --- | --- | --- |
| `400` | `bad_request`, `invalid_cursor` | Malformed JSON/header/cursor |
| `401` | `unauthorized` | Missing or invalid session |
| `404` | `not_found` | Missing or non-member tenant resource |
| `409` | `idempotency_conflict`, `idempotency_in_progress`, `operation_conflict` | Replay or state conflict |
| `412` | `version_mismatch` | Stale `If-Match` ETag |
| `413` | `payload_too_large` | Request exceeds the contract limit |
| `422` | `validation_failed`, `invalid_model` | Well-formed request violates semantic rules |
| `429` | `rate_limited` | Application/provider request limit; include `Retry-After` only when known |
| `503` | `service_unavailable` | Required model or persistence dependency unavailable |
| `500` | `internal_error` | Unexpected server error with a non-sensitive message |

For SSE, errors after response headers use an `error` event and close the
stream; they cannot change the already-sent HTTP status.

## Cost and resource record

This step adds only a JSON OpenAPI artifact, documentation, and built-in Node
contract tests. No runtime dependency, hosted service, AI provider, or database
change is introduced. Runtime database, storage, and inference cost is not
measured by this contract step.

## Implementation readiness and limitations

Conversation persistence also uses an internal `PUT /conversations/{id}`
snapshot operation. Revisions reject stale writes; repeating an accepted
snapshot returns its prior revision. This operation is separate from the
contract's send, regenerate, and edit event operations.

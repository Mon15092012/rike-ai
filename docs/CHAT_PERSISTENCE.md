# Chat persistence and history

## Runtime path

`useRikeApp` uses `HttpStorageService` for conversation and message data.
Settings and memory still use the browser-local adapter. The UI calls these
same-origin handlers:

| Route | Purpose |
| --- | --- |
| `GET /api/v1/tenants/current` | Resolve the signed-in account's first tenant membership |
| `GET /api/v1/conversations?limit=100&cursor=...&q=...&archived=...` | Search/list owned conversations, `updated_at DESC, id DESC` |
| `GET /api/v1/conversations/{id}/messages?limit=100&cursor=...` | Read active history, sequence ascending |
| `PUT /api/v1/conversations/{id}` | Atomically save an owned snapshot with a revision |
| `PATCH /api/v1/conversations/{id}` | Archive or restore an owned conversation |
| `DELETE /api/v1/conversations/{id}` | Delete the owned conversation; database cascades its message rows |

Every handler verifies the Supabase SSR user. The client sends `X-Tenant-ID`,
and the server checks a matching membership before using the server-only
service-role client. Reads and writes filter by both tenant and `created_by`.
Missing and foreign-owned conversation IDs return the same 404 response.
Search uses a service-role-only database function with explicit tenant, user,
archive-filter, and keyset-cursor inputs. Trigram indexes support title and
active message substring matching. The UI debounces search and shows loading,
empty, and retryable error states. Archive is reversible; delete remains a
confirmed hard delete with cascading message removal.

The migration adds trigram indexes for titles and active message text plus an
owner/archive ordering index. Structural performance checks are part of
`supabase/tests/tenant_isolation.test.sql`; run
`supabase/tests/conversation_search_performance.sql` in the SQL Editor to
capture PostgreSQL's actual `EXPLAIN ANALYZE` timing and buffer counts. No
latency target is claimed without a representative dataset.
In the linked SQL Editor check on 2026-12-27, the no-match search RPC returned
zero rows with a recorded execution time of 4.364 ms and 585 shared-buffer
hits. This is one cache- and data-dependent observation, not a capacity or
latency guarantee. The index/grant audit found all three indexes, service-role
execute permission, and no authenticated execute permission.

The new migration provisions a personal tenant on signup and backfills a
personal tenant for existing accounts with no membership. Existing memberships
are left in place. `save_conversation_snapshot` checks tenant membership and
conversation ownership again, uses a row lock, and commits the title and message
snapshot in one transaction. A revision mismatch returns 409. Retrying an
already-committed identical snapshot returns its revision. Older message rows
are marked inactive when a snapshot truncates history; they remain available
for recovery and are omitted from normal history reads.

## UI failure behavior

The UI applies conversation edits immediately. Saves are serialized per
conversation in the client, retried once with the same snapshot, and guarded by
the database revision. If a save still fails, the latest matching optimistic
snapshot is rolled back to the last acknowledged copy and the UI shows an
error. Deletes are optimistic too; on failure, the conversation and active
selection are restored. The model stream starts after the user history has
been durably saved. The completed, stopped, or failed assistant response is
saved after its stream callback.

Conversation and message lists use opaque, tenant-bound keyset cursors. The UI
currently drains pages during hydration, so this provides correct ordering and
complete reload history while avoiding a single unbounded database query; the
visible sidebar does not yet expose a separate “load older” control.

## Verification criteria and commands

- Reload criteria: a new storage service instance returns the same ordered
  conversation and message content from paginated backend responses.
- Session criteria: requests from separate simulated session contexts carry
  different tenant IDs, and a foreign tenant cannot delete another tenant's
  conversation.
- Retry criteria: a transient failed snapshot is retried byte-for-byte with
  the same revision and reaches the acknowledged revision.
- Database criteria: `supabase/tests/tenant_isolation.test.sql` must pass for
  two users in two tenants before enabling any additional tenant API surface.

Run:

```powershell
npm.cmd run test:conversation-persistence
npm.cmd run test:conversation-contract
npm.cmd run check:schema
npm.cmd run test:auth
npm.cmd run test:context
npm.cmd run test:tokenizer
npm.cmd run typecheck
npm.cmd run lint
```

The persistence client tests exercise reload pagination, session tenant
separation, save retry, and ownership-shaped failure responses with a local
HTTP stub. They do not claim a live two-account browser test. The SQL tenant
test is the database integration test and requires a local Supabase test
database or an authorized SQL Editor run.

## Privacy and limits

Message text, title, status, model reference, and feedback are stored in
Supabase Postgres under the selected tenant. The service role stays server-side.
Raw files and image data URLs are never sent to Postgres. Attachment metadata
from the composer is not yet persisted; uploads and private Storage policies
remain future work. Settings and memory remain in localStorage and are not
cross-device synchronized. In-progress streamed deltas are not checkpointed;
the user message is durable before generation begins, and the assistant result
is saved when the stream completes, stops, or fails.

No third-party inference or agent API was added. The existing local Ollama
route remains the generation path. No additional dependency or paid service
was introduced. Database/backup usage and monetary cost were not measured.

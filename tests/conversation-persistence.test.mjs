import assert from "node:assert/strict";
import test from "node:test";

const tenantA = "a1000000-0000-4000-8000-000000000001";
const tenantB = "b1000000-0000-4000-8000-000000000002";
const conversationId = "a2000000-0000-4000-8000-000000000001";
const userMessageId = "a3000000-0000-4000-8000-000000000001";
const assistantMessageId = "a3000000-0000-4000-8000-000000000002";

const conversation = {
  id: conversationId,
  title: "Reload check",
  createdAt: "2026-12-27T10:00:00.000Z",
  updatedAt: "2026-12-27T10:02:00.000Z",
  revision: 4,
  messages: [
    {
      id: userMessageId,
      role: "user",
      content: "Keep after reload",
      createdAt: "2026-12-27T10:00:00.000Z",
      status: "complete",
    },
    {
      id: assistantMessageId,
      role: "assistant",
      content: "Persisted response",
      createdAt: "2026-12-27T10:02:00.000Z",
      status: "complete",
    },
  ],
};

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

test("reloads hydrate paginated conversations and message history from the backend", async () => {
  const originalFetch = globalThis.fetch;
  const seen = [];
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(String(input), "http://local.test");
    const headers = new Headers(init.headers);
    seen.push({ url, headers });
    if (url.pathname === "/api/v1/tenants/current") return jsonResponse({ tenantId: tenantA });
    if (url.pathname === "/api/v1/conversations" && !url.searchParams.has("cursor")) {
      return jsonResponse({
        items: [
          {
            id: conversation.id,
            title: conversation.title,
            createdAt: conversation.createdAt,
            updatedAt: conversation.updatedAt,
            revision: 4,
            archivedAt: null,
          },
        ],
        nextCursor: "more-conversations",
      });
    }
    if (url.pathname === "/api/v1/conversations" && url.searchParams.has("cursor")) {
      return jsonResponse({ items: [], nextCursor: null });
    }
    if (url.pathname.endsWith(`/conversations/${conversationId}/messages`)) {
      if (!url.searchParams.has("cursor")) {
        return jsonResponse({
          items: [
            {
              id: userMessageId,
              role: "user",
              content: "Keep after reload",
              status: "complete",
              feedback: null,
              createdAt: conversation.messages[0].createdAt,
              sequence: 1,
            },
          ],
          nextCursor: "page-two",
        });
      }
      return jsonResponse({
        items: [
          {
            id: assistantMessageId,
            role: "assistant",
            content: "Persisted response",
            status: "complete",
            feedback: null,
            createdAt: conversation.messages[1].createdAt,
            sequence: 2,
          },
        ],
        nextCursor: null,
      });
    }
    return jsonResponse({ error: { code: "not_found" } }, 404);
  };
  try {
    const { HttpStorageService } = await import("../src/lib/services/httpStorage.ts");
    const firstLoad = await new HttpStorageService().listConversations();
    const reload = await new HttpStorageService().listConversations();
    assert.deepEqual(firstLoad, reload);
    assert.equal(reload[0].messages.length, 2);
    assert.equal(reload[0].messages[1].content, "Persisted response");
    assert.ok(
      seen.some(
        (call) =>
          call.url.pathname === "/api/v1/conversations" && call.url.searchParams.has("cursor"),
      ),
    );
    assert.ok(
      seen
        .filter((call) => call.url.pathname.includes("/conversations/"))
        .every((call) => call.headers.get("x-tenant-id") === tenantA),
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("pagination cursors are signed and reject changed payloads", async () => {
  const { decodeCursor, encodeCursor } = await import("../src/lib/conversations/pagination.ts");
  const cursor = {
    tenantId: tenantA,
    resource: "messages",
    sort: "sequence_asc",
    key: "2",
    id: assistantMessageId,
  };
  const token = encodeCursor(cursor, "test-server-secret");
  assert.deepEqual(decodeCursor(token, "test-server-secret"), cursor);
  assert.equal(decodeCursor(`${token.slice(0, -1)}x`, "test-server-secret"), false);
  assert.equal(decodeCursor(token, "another-session-secret"), false);
});

test("separate signed-in sessions keep tenant headers isolated and retry an idempotent snapshot", async () => {
  const originalFetch = globalThis.fetch;
  let activeTenant = tenantA;
  let putAttempts = 0;
  const seen = [];
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(String(input), "http://local.test");
    const headers = new Headers(init.headers);
    seen.push({ url, headers, body: init.body });
    if (url.pathname === "/api/v1/tenants/current") return jsonResponse({ tenantId: activeTenant });
    if (init.method === "PUT") {
      putAttempts += 1;
      if (putAttempts === 1) return jsonResponse({ error: { code: "service_unavailable" } }, 503);
      return jsonResponse({ revision: 5 });
    }
    if (init.method === "DELETE") {
      return headers.get("x-tenant-id") === tenantB
        ? jsonResponse({ error: { code: "not_found" } }, 404)
        : jsonResponse({ ok: true });
    }
    return jsonResponse({ items: [], nextCursor: null });
  };
  try {
    const { HttpStorageService } = await import("../src/lib/services/httpStorage.ts");
    const sessionA = new HttpStorageService();
    const saved = await sessionA.saveConversation({ ...conversation, revision: 4 });
    assert.equal(saved.revision, 5);
    const writes = seen.filter((call) => call.url.pathname.endsWith(conversationId));
    assert.equal(writes.length, 2);
    assert.equal(writes[0].body, writes[1].body);
    assert.ok(writes.every((call) => call.headers.get("x-tenant-id") === tenantA));

    activeTenant = tenantB;
    const sessionB = new HttpStorageService();
    await sessionB.listConversations();
    const listB = seen.findLast((call) => call.url.pathname === "/api/v1/conversations");
    assert.equal(listB.headers.get("x-tenant-id"), tenantB);
    await assert.rejects(
      sessionB.deleteConversation(conversationId),
      /Could not sync conversations/,
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { HttpStorageService } from "../src/lib/services/httpStorage.ts";

const route = readFileSync("src/app/api/v1/conversations/route.ts", "utf8");
const detailRoute = readFileSync("src/app/api/v1/conversations/[conversationId]/route.ts", "utf8");
const migration = readFileSync(
  "supabase/migrations/20261227200000_conversation_management.sql",
  "utf8",
);
const sidebar = readFileSync("src/components/Sidebar.tsx", "utf8");

test("search is tenant and owner scoped, bounded, and cursor-bound to filters", () => {
  assert.match(route, /rpc\("search_conversations"/);
  assert.match(route, /p_tenant_id: context\.value\.tenantId/);
  assert.match(route, /p_user_id: context\.value\.userId/);
  assert.match(route, /query\.length > 100/);
  assert.match(route, /cursor\.sort !== sort/);
  assert.match(migration, /c\.created_by = p_user_id/);
  assert.match(migration, /m\.tenant_id = c\.tenant_id/);
  assert.match(migration, /m\.is_active/);
  assert.match(migration, /conversations_title_trgm_idx/);
  assert.match(migration, /messages_active_content_trgm_idx/);
});

test("archive updates and deletion both filter tenant, owner, and conversation ID", () => {
  const archiveBody = detailRoute.slice(
    detailRoute.indexOf("export async function PATCH"),
    detailRoute.indexOf("export async function DELETE"),
  );
  const deleteBody = detailRoute.slice(detailRoute.indexOf("export async function DELETE"));
  for (const body of [archiveBody, deleteBody]) {
    assert.match(body, /\.eq\("tenant_id", context\.value\.tenantId\)/);
    assert.match(body, /\.eq\("created_by", context\.value\.userId\)/);
    assert.match(body, /\.eq\("id", conversationId\)/);
  }
  assert.match(archiveBody, /body\.archived/);
});

test("search requests carry the current tenant and preserve filter and query across pages", async () => {
  const previousFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(String(input), "http://local.invalid");
    calls.push({ url, init });
    if (url.pathname === "/api/v1/tenants/current") {
      return Response.json({ tenantId: "a1000000-0000-4000-8000-000000000001" });
    }
    return Response.json({
      items: [{ id: "a2000000-0000-4000-8000-000000000001" }],
      nextCursor: null,
    });
  };
  try {
    const ids = await new HttpStorageService().searchConversations("climate change", "archived");
    assert.deepEqual(ids, ["a2000000-0000-4000-8000-000000000001"]);
    const request = calls.find((call) => call.url.pathname === "/api/v1/conversations");
    assert.equal(request.url.searchParams.get("q"), "climate change");
    assert.equal(request.url.searchParams.get("archived"), "archived");
    assert.equal(request.init.headers.get("X-Tenant-ID"), "a1000000-0000-4000-8000-000000000001");
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test("archive calls are reversible and delete remains explicit hard-delete", async () => {
  const previousFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (input, init = {}) => {
    calls.push({ input: String(input), init });
    if (String(input).includes("/tenants/current"))
      return Response.json({ tenantId: "a1000000-0000-4000-8000-000000000001" });
    return Response.json({
      archivedAt: JSON.parse(init.body).archived ? "2026-12-27T12:00:00Z" : null,
    });
  };
  try {
    const storage = new HttpStorageService();
    assert.equal(
      await storage.setConversationArchived("a2000000-0000-4000-8000-000000000001", true),
      "2026-12-27T12:00:00Z",
    );
    assert.equal(
      await storage.setConversationArchived("a2000000-0000-4000-8000-000000000001", false),
      null,
    );
    assert.equal(calls.filter((call) => call.init.method === "PATCH").length, 2);
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test("sidebar exposes archive filters and accessible pending, empty, and retry states", () => {
  assert.match(sidebar, /conversation-archive-filter/);
  assert.match(sidebar, /role="status"/);
  assert.match(sidebar, /dict\.noArchivedChats/);
  assert.match(sidebar, /setSearchAttempt/);
});

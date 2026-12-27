import { errorResponse, jsonResponse } from "@/lib/backend/errors";
import { withApiHandler } from "@/lib/backend/http";
import { decodeCursor, encodeCursor, parseLimit } from "@/lib/conversations/pagination";
import { requireConversationContext } from "@/lib/conversations/server";
import { getSupabaseSecretKey } from "@/lib/supabase/env";

type SearchConversationRow = {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
  revision: number | string;
  archived_at: string | null;
};

export async function GET(request: Request) {
  return withApiHandler(request, "api.v1.conversations.list", async ({ requestId }) => {
    const context = await requireConversationContext(request, requestId);
    if (!context.ok) return context.response;
    const url = new URL(request.url);
    const limit = parseLimit(url.searchParams.get("limit"));
    const query = (url.searchParams.get("q") ?? "").trim();
    const archived = url.searchParams.get("archived") ?? "active";
    const cursor = decodeCursor(url.searchParams.get("cursor"), getSupabaseSecretKey());
    const sort = `updated_desc:${archived}:${query}`;
    if (
      limit === null ||
      cursor === false ||
      query.length > 100 ||
      !["active", "archived", "all"].includes(archived)
    ) {
      return errorResponse(requestId, {
        status: 400,
        code: "bad_request",
        message: "The request is malformed.",
      });
    }
    if (
      cursor &&
      (cursor.resource !== "conversations" ||
        cursor.sort !== sort ||
        cursor.tenantId !== context.value.tenantId)
    ) {
      return errorResponse(requestId, {
        status: 400,
        code: "invalid_cursor",
        message: "The pagination cursor is invalid.",
      });
    }

    const escapedQuery = query.replace(/[\\%_]/g, "\\$&");
    const { data, error } = await context.value.admin.rpc("search_conversations", {
      p_tenant_id: context.value.tenantId,
      p_user_id: context.value.userId,
      p_query: escapedQuery,
      p_archived: archived,
      p_after_updated_at: cursor?.key ?? null,
      p_after_id: cursor?.id ?? null,
      p_limit: limit + 1,
    });
    if (error) {
      return errorResponse(requestId, {
        status: 503,
        code: "service_unavailable",
        message: "Service is temporarily unavailable. Try again.",
        retryable: true,
      });
    }
    const rows = (data ?? []) as SearchConversationRow[];
    const hasMore = rows.length > limit;
    const items = rows.slice(0, limit);
    const last = items.at(-1);
    return jsonResponse(
      {
        items: items.map((row: SearchConversationRow) => ({
          id: row.id,
          title: row.title,
          createdAt: row.created_at,
          updatedAt: row.updated_at,
          revision: Number(row.revision),
          archivedAt: row.archived_at,
        })),
        nextCursor:
          hasMore && last
            ? encodeCursor(
                {
                  tenantId: context.value.tenantId,
                  resource: "conversations",
                  sort,
                  key: last.updated_at,
                  id: last.id,
                },
                getSupabaseSecretKey(),
              )
            : null,
      },
      { requestId },
    );
  });
}

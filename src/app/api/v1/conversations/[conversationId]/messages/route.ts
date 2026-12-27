import { errorResponse, jsonResponse } from "@/lib/backend/errors";
import { withApiHandler } from "@/lib/backend/http";
import {
  decodeCursor,
  encodeCursor,
  parseLimit,
  UUID_PATTERN,
} from "@/lib/conversations/pagination";
import { requireConversationContext } from "@/lib/conversations/server";
import { getSupabaseSecretKey } from "@/lib/supabase/env";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ conversationId: string }> },
) {
  return withApiHandler(request, "api.v1.messages.list", async ({ requestId }) => {
    const context = await requireConversationContext(request, requestId);
    if (!context.ok) return context.response;
    const { conversationId } = await params;
    if (!UUID_PATTERN.test(conversationId)) {
      return errorResponse(requestId, {
        status: 400,
        code: "bad_request",
        message: "Conversation ID is invalid.",
      });
    }
    const url = new URL(request.url);
    const limit = parseLimit(url.searchParams.get("limit"));
    const cursor = decodeCursor(url.searchParams.get("cursor"), getSupabaseSecretKey());
    if (limit === null || cursor === false) {
      return errorResponse(requestId, {
        status: 400,
        code: "bad_request",
        message: "The request is malformed.",
      });
    }
    if (
      cursor &&
      (cursor.resource !== "messages" ||
        cursor.sort !== "sequence_asc" ||
        cursor.tenantId !== context.value.tenantId)
    ) {
      return errorResponse(requestId, {
        status: 400,
        code: "invalid_cursor",
        message: "The pagination cursor is invalid.",
      });
    }
    const { data: owned } = await context.value.admin
      .from("conversations")
      .select("id")
      .eq("tenant_id", context.value.tenantId)
      .eq("created_by", context.value.userId)
      .eq("id", conversationId)
      .maybeSingle();
    if (!owned) {
      return errorResponse(requestId, {
        status: 404,
        code: "not_found",
        message: "Conversation not found.",
      });
    }

    let query = context.value.admin
      .from("messages")
      .select(
        "id, sequence_no, role, content, status, feedback, created_at, model_version_id, model_versions(model_slug)",
      )
      .eq("tenant_id", context.value.tenantId)
      .eq("conversation_id", conversationId)
      .eq("is_active", true)
      .order("sequence_no", { ascending: true })
      .order("id", { ascending: true })
      .limit(limit + 1);
    if (cursor) {
      const sequence = Number(cursor.key);
      if (!Number.isSafeInteger(sequence) || sequence < 1) {
        return errorResponse(requestId, {
          status: 400,
          code: "invalid_cursor",
          message: "The pagination cursor is invalid.",
        });
      }
      query = query.or(
        `sequence_no.gt.${sequence},and(sequence_no.eq.${sequence},id.gt.${cursor.id})`,
      );
    }
    const { data, error } = await query;
    if (error) {
      return errorResponse(requestId, {
        status: 503,
        code: "service_unavailable",
        message: "Service is temporarily unavailable. Try again.",
        retryable: true,
      });
    }
    const rows = data ?? [];
    const hasMore = rows.length > limit;
    const page = rows.slice(0, limit);
    const items = page.map((row) => {
      const model = row.model_versions as { model_slug?: string } | null;
      return {
        id: row.id,
        role: row.role,
        content: row.content,
        status: row.status,
        feedback: row.feedback,
        createdAt: row.created_at,
        model: model?.model_slug ?? undefined,
        sequence: row.sequence_no,
      };
    });
    const last = page.at(-1);
    return jsonResponse(
      {
        items,
        nextCursor:
          hasMore && last
            ? encodeCursor(
                {
                  tenantId: context.value.tenantId,
                  resource: "messages",
                  sort: "sequence_asc",
                  key: String(last.sequence_no),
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

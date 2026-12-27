import { errorResponse, jsonResponse } from "@/lib/backend/errors";
import { withApiHandler } from "@/lib/backend/http";
import { isPlainObject, readJsonObject } from "@/lib/backend/validation";
import { UUID_PATTERN } from "@/lib/conversations/pagination";
import { requireConversationContext } from "@/lib/conversations/server";

type SnapshotMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
  status: "complete" | "streaming" | "stopped" | "error";
  model?: string;
  feedback?: "up" | "down" | null;
};

function validSnapshot(value: unknown): value is {
  id: string;
  title: string;
  createdAt: string;
  revision: number | null;
  messages: SnapshotMessage[];
} {
  if (!isPlainObject(value)) return false;
  const body = value;
  if (
    typeof body.id !== "string" ||
    !UUID_PATTERN.test(body.id) ||
    typeof body.title !== "string" ||
    body.title.trim().length < 1 ||
    body.title.length > 500 ||
    typeof body.createdAt !== "string" ||
    !Number.isFinite(Date.parse(body.createdAt)) ||
    (body.revision !== null &&
      (!Number.isSafeInteger(body.revision) || Number(body.revision) < 1)) ||
    !Array.isArray(body.messages) ||
    body.messages.length > 5000
  )
    return false;
  return body.messages.every((raw) => {
    if (!isPlainObject(raw)) return false;
    const message = raw;
    return (
      typeof message.id === "string" &&
      UUID_PATTERN.test(message.id) &&
      (message.role === "user" || message.role === "assistant") &&
      typeof message.content === "string" &&
      Array.from(message.content).length <= 100_000 &&
      typeof message.createdAt === "string" &&
      Number.isFinite(Date.parse(message.createdAt)) &&
      (message.status === "complete" ||
        message.status === "streaming" ||
        message.status === "stopped" ||
        message.status === "error") &&
      (message.feedback === undefined ||
        message.feedback === null ||
        message.feedback === "up" ||
        message.feedback === "down") &&
      (message.model === undefined || typeof message.model === "string")
    );
  });
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ conversationId: string }> },
) {
  return withApiHandler(request, "api.v1.conversations.save", async ({ requestId }) => {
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
    const body = await readJsonObject(request);
    if (!validSnapshot(body) || body.id !== conversationId) {
      return errorResponse(requestId, {
        status: 422,
        code: "validation_failed",
        message: "The conversation data is invalid.",
      });
    }
    const { data, error } = await context.value.admin.rpc("save_conversation_snapshot", {
      p_tenant_id: context.value.tenantId,
      p_user_id: context.value.userId,
      p_conversation_id: conversationId,
      p_title: body.title.trim(),
      p_created_at: body.createdAt,
      p_expected_revision: body.revision,
      p_messages: body.messages,
    });
    if (error) {
      if (error.code === "40001" || error.message.includes("revision_conflict")) {
        return errorResponse(requestId, {
          status: 409,
          code: "version_mismatch",
          message: "The conversation changed. Reload and try again.",
          retryable: true,
        });
      }
      if (error.code === "42501" || error.code === "P0002") {
        return errorResponse(requestId, {
          status: 404,
          code: "not_found",
          message: "Conversation not found.",
        });
      }
      return errorResponse(requestId, {
        status: 503,
        code: "service_unavailable",
        message: "Service is temporarily unavailable. Try again.",
        retryable: true,
      });
    }
    return jsonResponse({ revision: Number(data) }, { requestId });
  });
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ conversationId: string }> },
) {
  return withApiHandler(request, "api.v1.conversations.manage", async ({ requestId }) => {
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
    const body = await readJsonObject(request);
    if (!body || Object.keys(body).length !== 1 || typeof body.archived !== "boolean") {
      return errorResponse(requestId, {
        status: 422,
        code: "validation_failed",
        message: "The archive state is invalid.",
      });
    }
    const archivedAt = body.archived ? new Date().toISOString() : null;
    const { data, error } = await context.value.admin
      .from("conversations")
      .update({ archived_at: archivedAt })
      .eq("tenant_id", context.value.tenantId)
      .eq("created_by", context.value.userId)
      .eq("id", conversationId)
      .select("id, archived_at");
    if (error) {
      return errorResponse(requestId, {
        status: 503,
        code: "service_unavailable",
        message: "Service is temporarily unavailable. Try again.",
        retryable: true,
      });
    }
    if (!data?.length) {
      return errorResponse(requestId, {
        status: 404,
        code: "not_found",
        message: "Conversation not found.",
      });
    }
    return jsonResponse({ archivedAt: data[0].archived_at }, { requestId });
  });
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ conversationId: string }> },
) {
  return withApiHandler(request, "api.v1.conversations.delete", async ({ requestId }) => {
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
    const { data, error } = await context.value.admin
      .from("conversations")
      .delete()
      .eq("tenant_id", context.value.tenantId)
      .eq("created_by", context.value.userId)
      .eq("id", conversationId)
      .select("id");
    if (error) {
      return errorResponse(requestId, {
        status: 503,
        code: "service_unavailable",
        message: "Service is temporarily unavailable. Try again.",
        retryable: true,
      });
    }
    if (!data?.length) {
      return errorResponse(requestId, {
        status: 404,
        code: "not_found",
        message: "Conversation not found.",
      });
    }
    return jsonResponse({ ok: true }, { requestId });
  });
}

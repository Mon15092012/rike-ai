import { getSignedInUser } from "@/lib/admin/guard";
import { jsonResponse, statusError } from "@/lib/backend/errors";
import { withApiHandler } from "@/lib/backend/http";
import { readJsonObject } from "@/lib/backend/validation";
import { editMemoryRecord } from "@/lib/memory/records";
import { mapMemoryRow, memoryAdmin, memoryTableMissing } from "@/lib/memory/server";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MISSING_MESSAGE =
  "Memory tables are missing. Apply supabase/migrations/20261228010000_persistent_memory.sql.";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  return withApiHandler(request, "api.memory.patch", async ({ requestId }) => {
    const user = await getSignedInUser();
    if (!user) return statusError(requestId, 401, "Sign in required.");
    const { id } = await context.params;
    if (!UUID_PATTERN.test(id)) {
      return statusError(requestId, 400, "Memory id is invalid.");
    }
    const admin = memoryAdmin();
    if (!admin) return statusError(requestId, 503, "Memory storage is not configured.");
    const existing = await admin
      .from("user_memory_records")
      .select("*")
      .eq("user_id", user.id)
      .eq("id", id)
      .maybeSingle();
    if (memoryTableMissing(existing.error)) return statusError(requestId, 503, MISSING_MESSAGE);
    if (existing.error) return statusError(requestId, 500, "Could not load memory.");
    const current = existing.data ? mapMemoryRow(existing.data as Record<string, unknown>) : null;
    if (!current) return statusError(requestId, 404, "Memory record not found.");
    const body = await readJsonObject(request);
    const edited = editMemoryRecord(current, {
      content: body.content,
      consent: body.consent,
      sensitiveCategory: body.sensitiveCategory,
      lawfulBasis: body.lawfulBasis,
    });
    if (!edited.ok) return statusError(requestId, 400, edited.error);
    const item = edited.value;
    const { error } = await admin
      .from("user_memory_records")
      .update({
        content: item.content,
        consent: item.consent,
        sensitive_category: item.sensitiveCategory,
        lawful_basis: item.lawfulBasis,
        updated_at: item.updatedAt,
      })
      .eq("user_id", user.id)
      .eq("id", id);
    if (error) return statusError(requestId, 500, "Could not update memory.");
    return jsonResponse(item, { requestId });
  });
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  return withApiHandler(request, "api.memory.delete", async ({ requestId }) => {
    const user = await getSignedInUser();
    if (!user) return statusError(requestId, 401, "Sign in required.");
    const { id } = await context.params;
    if (!UUID_PATTERN.test(id)) {
      return statusError(requestId, 400, "Memory id is invalid.");
    }
    const admin = memoryAdmin();
    if (!admin) return statusError(requestId, 503, "Memory storage is not configured.");
    const { error } = await admin
      .from("user_memory_records")
      .delete()
      .eq("user_id", user.id)
      .eq("id", id);
    if (memoryTableMissing(error)) return statusError(requestId, 503, MISSING_MESSAGE);
    if (error) return statusError(requestId, 500, "Could not delete memory.");
    return new Response(null, { status: 204 });
  });
}

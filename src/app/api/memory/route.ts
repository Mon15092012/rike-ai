import { getSignedInUser } from "@/lib/admin/guard";
import { jsonResponse, statusError } from "@/lib/backend/errors";
import { withApiHandler } from "@/lib/backend/http";
import { readJsonObject } from "@/lib/backend/validation";
import { createMemoryRecord } from "@/lib/memory/records";
import { mapMemoryRow, memoryAdmin, memoryTableMissing } from "@/lib/memory/server";

const MISSING_MESSAGE =
  "Memory tables are missing. Apply supabase/migrations/20261228010000_persistent_memory.sql.";

export async function GET(request: Request) {
  return withApiHandler(request, "api.memory.get", async ({ requestId }) => {
    const user = await getSignedInUser();
    if (!user) return statusError(requestId, 401, "Sign in required.");
    const admin = memoryAdmin();
    if (!admin) return statusError(requestId, 503, "Memory storage is not configured.");
    const { data, error } = await admin
      .from("user_memory_records")
      .select("*")
      .eq("user_id", user.id)
      .order("updated_at", { ascending: false });
    if (memoryTableMissing(error)) return statusError(requestId, 503, MISSING_MESSAGE);
    if (error) return statusError(requestId, 500, "Could not load memory.");
    const items = (data ?? [])
      .map((row) => mapMemoryRow(row as Record<string, unknown>))
      .filter((item): item is NonNullable<typeof item> => item !== null);
    return jsonResponse(items, { requestId });
  });
}

export async function POST(request: Request) {
  return withApiHandler(request, "api.memory.post", async ({ requestId }) => {
    const user = await getSignedInUser();
    if (!user) return statusError(requestId, 401, "Sign in required.");
    const admin = memoryAdmin();
    if (!admin) return statusError(requestId, 503, "Memory storage is not configured.");
    const body = await readJsonObject(request);
    const requestedId = typeof body.id === "string" ? body.id : "";
    const id = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      requestedId,
    )
      ? requestedId
      : crypto.randomUUID();
    const created = createMemoryRecord(
      {
        content: body.content,
        consent: body.consent,
        sensitiveCategory: body.sensitiveCategory,
        lawfulBasis: body.lawfulBasis,
      },
      { id },
    );
    if (!created.ok) return statusError(requestId, 400, created.error);
    const item = created.value;
    const { error } = await admin.from("user_memory_records").insert({
      id: item.id,
      user_id: user.id,
      content: item.content,
      provenance_source: item.provenanceSource,
      confidence: item.confidence,
      consent: item.consent,
      sensitive_category: item.sensitiveCategory,
      lawful_basis: item.lawfulBasis,
      created_at: item.createdAt,
      updated_at: item.updatedAt,
    });
    if (memoryTableMissing(error)) return statusError(requestId, 503, MISSING_MESSAGE);
    if (error) return statusError(requestId, 500, "Could not save memory.");
    return jsonResponse(item, { requestId, status: 201 });
  });
}

export async function DELETE(request: Request) {
  return withApiHandler(request, "api.memory.delete-all", async ({ requestId }) => {
    const user = await getSignedInUser();
    if (!user) return statusError(requestId, 401, "Sign in required.");
    const admin = memoryAdmin();
    if (!admin) return statusError(requestId, 503, "Memory storage is not configured.");
    const { error } = await admin.from("user_memory_records").delete().eq("user_id", user.id);
    if (memoryTableMissing(error)) return statusError(requestId, 503, MISSING_MESSAGE);
    if (error) return statusError(requestId, 500, "Could not delete memory.");
    return jsonResponse([], { requestId });
  });
}

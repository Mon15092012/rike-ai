import { missingTable, requireSuperAdmin } from "@/lib/admin/guard";
import { jsonResponse, statusError } from "@/lib/backend/errors";
import { withApiHandler } from "@/lib/backend/http";
import { readJsonObject } from "@/lib/backend/validation";
import { mapModel, slugify } from "@/lib/control/map";

const MISSING_TABLES_MESSAGE =
  "Admin tables are missing. Apply supabase/migrations/20261227150000_admin_control.sql.";

export async function GET(request: Request) {
  return withApiHandler(request, "api.admin.models.get", async ({ requestId }) => {
    const auth = await requireSuperAdmin();
    if (!auth.ok) return statusError(requestId, auth.status, auth.error);

    const { data, error } = await auth.admin.from("ai_models").select("*").order("sort_order");
    if (missingTable(error)) return statusError(requestId, 503, MISSING_TABLES_MESSAGE);
    if (error) return statusError(requestId, 500, "Could not load models.");
    return jsonResponse(
      { models: (data ?? []).map((row) => mapModel(row as Record<string, unknown>)) },
      { requestId },
    );
  });
}

export async function POST(request: Request) {
  return withApiHandler(request, "api.admin.models.post", async ({ requestId }) => {
    const auth = await requireSuperAdmin();
    if (!auth.ok) return statusError(requestId, auth.status, auth.error);

    const body = await readJsonObject(request);
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!name) return statusError(requestId, 400, "Name is required.");
    const slug = slugify(typeof body.slug === "string" ? body.slug || name : name);
    if (!slug) return statusError(requestId, 400, "Slug is required.");

    const { data: last } = await auth.admin
      .from("ai_models")
      .select("sort_order")
      .order("sort_order", { ascending: false })
      .limit(1)
      .maybeSingle();

    const { data, error } = await auth.admin
      .from("ai_models")
      .insert({
        slug,
        name,
        description: typeof body.description === "string" ? body.description.trim() : "",
        min_plan_slug:
          typeof body.minPlanSlug === "string" && body.minPlanSlug.trim()
            ? body.minPlanSlug.trim()
            : "free",
        enabled: true,
        is_default: false,
        sort_order: (last?.sort_order ?? 0) + 1,
      })
      .select("*")
      .maybeSingle();

    if (error) return statusError(requestId, 500, "Could not add the model.");
    return jsonResponse(
      { model: mapModel((data ?? {}) as Record<string, unknown>) },
      { requestId },
    );
  });
}

export async function PATCH(request: Request) {
  return withApiHandler(request, "api.admin.models.patch", async ({ requestId }) => {
    const auth = await requireSuperAdmin();
    if (!auth.ok) return statusError(requestId, auth.status, auth.error);

    const body = await readJsonObject(request);
    const id = typeof body.id === "string" ? body.id.trim() : "";
    if (!id) return statusError(requestId, 400, "id is required.");

    if (body.isDefault === true) {
      await auth.admin.from("ai_models").update({ is_default: false }).neq("id", id);
    }

    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (typeof body.name === "string") patch.name = body.name.trim();
    if (typeof body.description === "string") patch.description = body.description.trim();
    if (typeof body.enabled === "boolean") patch.enabled = body.enabled;
    if (typeof body.isDefault === "boolean") patch.is_default = body.isDefault;
    if (typeof body.minPlanSlug === "string")
      patch.min_plan_slug = body.minPlanSlug.trim() || "free";

    const { data, error } = await auth.admin
      .from("ai_models")
      .update(patch)
      .eq("id", id)
      .select("*")
      .maybeSingle();
    if (error) return statusError(requestId, 500, "Could not update the model.");
    return jsonResponse(
      { model: mapModel((data ?? {}) as Record<string, unknown>) },
      { requestId },
    );
  });
}

export async function DELETE(request: Request) {
  return withApiHandler(request, "api.admin.models.delete", async ({ requestId }) => {
    const auth = await requireSuperAdmin();
    if (!auth.ok) return statusError(requestId, auth.status, auth.error);

    const id = new URL(request.url).searchParams.get("id")?.trim();
    if (!id) return statusError(requestId, 400, "id is required.");

    const { data: current } = await auth.admin
      .from("ai_models")
      .select("is_default")
      .eq("id", id)
      .maybeSingle();
    if (current?.is_default) {
      return statusError(requestId, 400, "Default model cannot be deleted.");
    }

    const { error } = await auth.admin.from("ai_models").delete().eq("id", id);
    if (error) return statusError(requestId, 500, "Could not delete the model.");
    return jsonResponse({ ok: true }, { requestId });
  });
}

import { missingTable, requireSuperAdmin } from "@/lib/admin/guard";
import { jsonResponse, statusError } from "@/lib/backend/errors";
import { withApiHandler } from "@/lib/backend/http";
import { readJsonObject } from "@/lib/backend/validation";
import { mapPlan, slugify } from "@/lib/control/map";

const MISSING_TABLES_MESSAGE =
  "Admin tables are missing. Apply supabase/migrations/20261227150000_admin_control.sql.";

export async function GET(request: Request) {
  return withApiHandler(request, "api.admin.plans.get", async ({ requestId }) => {
    const auth = await requireSuperAdmin();
    if (!auth.ok) return statusError(requestId, auth.status, auth.error);

    const { data, error } = await auth.admin.from("plans").select("*").order("rank");
    if (missingTable(error)) return statusError(requestId, 503, MISSING_TABLES_MESSAGE);
    if (error) return statusError(requestId, 500, "Could not load plans.");
    return jsonResponse(
      { plans: (data ?? []).map((row) => mapPlan(row as Record<string, unknown>)) },
      { requestId },
    );
  });
}

export async function POST(request: Request) {
  return withApiHandler(request, "api.admin.plans.post", async ({ requestId }) => {
    const auth = await requireSuperAdmin();
    if (!auth.ok) return statusError(requestId, auth.status, auth.error);

    const body = await readJsonObject(request);
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!name) return statusError(requestId, 400, "Name is required.");
    const slug = slugify(typeof body.slug === "string" ? body.slug || name : name);
    if (!slug) return statusError(requestId, 400, "Slug is required.");

    const { data, error } = await auth.admin
      .from("plans")
      .insert({
        slug,
        name,
        description: typeof body.description === "string" ? body.description.trim() : "",
        price_monthly: Number(body.priceMonthly ?? 0) || 0,
        currency:
          typeof body.currency === "string" && body.currency.trim() ? body.currency.trim() : "BDT",
        rank: Number.isFinite(body.rank) ? Number(body.rank) : 10,
        is_active: true,
      })
      .select("*")
      .maybeSingle();

    if (error) return statusError(requestId, 500, "Could not add the plan.");
    return jsonResponse({ plan: mapPlan((data ?? {}) as Record<string, unknown>) }, { requestId });
  });
}

export async function PATCH(request: Request) {
  return withApiHandler(request, "api.admin.plans.patch", async ({ requestId }) => {
    const auth = await requireSuperAdmin();
    if (!auth.ok) return statusError(requestId, auth.status, auth.error);

    const body = await readJsonObject(request);
    const id = typeof body.id === "string" ? body.id.trim() : "";
    if (!id) return statusError(requestId, 400, "id is required.");

    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (typeof body.name === "string") patch.name = body.name.trim();
    if (typeof body.description === "string") patch.description = body.description.trim();
    if (typeof body.priceMonthly === "number") patch.price_monthly = body.priceMonthly;
    if (typeof body.currency === "string") patch.currency = body.currency.trim() || "BDT";
    if (typeof body.rank === "number") patch.rank = body.rank;
    if (typeof body.isActive === "boolean") patch.is_active = body.isActive;

    const { data, error } = await auth.admin
      .from("plans")
      .update(patch)
      .eq("id", id)
      .select("*")
      .maybeSingle();
    if (error) return statusError(requestId, 500, "Could not update the plan.");
    return jsonResponse({ plan: mapPlan((data ?? {}) as Record<string, unknown>) }, { requestId });
  });
}

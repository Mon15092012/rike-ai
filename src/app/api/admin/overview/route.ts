import { missingTable, requireSuperAdmin } from "@/lib/admin/guard";
import { jsonResponse, statusError } from "@/lib/backend/errors";
import { withApiHandler } from "@/lib/backend/http";
import { mapControl, mapPlan } from "@/lib/control/map";

const MISSING_TABLES_MESSAGE =
  "Admin tables are missing. Apply supabase/migrations/20261227150000_admin_control.sql.";

export async function GET(request: Request) {
  return withApiHandler(request, "api.admin.overview.get", async ({ requestId }) => {
    const auth = await requireSuperAdmin();
    if (!auth.ok) return statusError(requestId, auth.status, auth.error);

    const users: { id: string }[] = [];
    let page = 1;
    for (;;) {
      const { data, error } = await auth.admin.auth.admin.listUsers({ page, perPage: 200 });
      if (error) return statusError(requestId, 500, "Could not list users.");
      users.push(...(data.users ?? []).map((user) => ({ id: user.id })));
      if (!data.users || data.users.length < 200) break;
      page += 1;
      if (page > 20) break;
    }

    const [rolesRes, plansRes, modelsRes, userPlansRes, controlRes] = await Promise.all([
      auth.admin.from("user_roles").select("user_id, role"),
      auth.admin.from("plans").select("*").order("rank"),
      auth.admin.from("ai_models").select("id, enabled, is_default"),
      auth.admin.from("user_plans").select("user_id, plan_id, status"),
      auth.admin.from("app_control").select("*").eq("id", 1).maybeSingle(),
    ]);

    if (
      missingTable(plansRes.error) ||
      missingTable(modelsRes.error) ||
      missingTable(userPlansRes.error) ||
      missingTable(controlRes.error)
    ) {
      return statusError(requestId, 503, MISSING_TABLES_MESSAGE);
    }

    const plans = (plansRes.data ?? []).map((row) => mapPlan(row as Record<string, unknown>));
    const planById = new Map(plans.map((plan) => [plan.id, plan]));
    const counts: Record<string, number> = {};
    for (const plan of plans) counts[plan.slug] = 0;
    for (const row of userPlansRes.data ?? []) {
      const plan = planById.get(String(row.plan_id));
      if (plan) counts[plan.slug] = (counts[plan.slug] ?? 0) + 1;
    }

    const models = modelsRes.data ?? [];
    return jsonResponse(
      {
        userCount: users.length,
        superAdminCount: (rolesRes.data ?? []).filter((row) => row.role === "super_admin").length,
        adminCount: (rolesRes.data ?? []).filter((row) => row.role === "admin").length,
        modelCount: models.length,
        enabledModelCount: models.filter((row) => row.enabled).length,
        planCounts: counts,
        plans,
        control: mapControl(controlRes.data as Record<string, unknown> | null),
      },
      { requestId },
    );
  });
}

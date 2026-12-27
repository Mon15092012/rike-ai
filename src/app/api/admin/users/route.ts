import { missingTable, requireSuperAdmin } from "@/lib/admin/guard";
import { isProtectedRole } from "@/lib/auth/roles";
import { jsonResponse, statusError } from "@/lib/backend/errors";
import { withApiHandler } from "@/lib/backend/http";
import { readJsonObject } from "@/lib/backend/validation";
import { mapPlan } from "@/lib/control/map";
import type { createAdminClient } from "@/lib/supabase/admin";

const MISSING_TABLES_MESSAGE =
  "Admin tables are missing. Apply supabase/migrations/20261227150000_admin_control.sql.";

async function listAllUsers(admin: ReturnType<typeof createAdminClient>) {
  const users = [];
  let page = 1;
  for (;;) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(error.message);
    users.push(...(data.users ?? []));
    if (!data.users || data.users.length < 200) break;
    page += 1;
    if (page > 20) break;
  }
  return users;
}

export async function GET(request: Request) {
  return withApiHandler(request, "api.admin.users.get", async ({ requestId }) => {
    const auth = await requireSuperAdmin();
    if (!auth.ok) return statusError(requestId, auth.status, auth.error);

    try {
      const [users, rolesRes, plansRes, userPlansRes] = await Promise.all([
        listAllUsers(auth.admin),
        auth.admin.from("user_roles").select("user_id, role, is_protected"),
        auth.admin.from("plans").select("*").order("rank"),
        auth.admin.from("user_plans").select("user_id, plan_id, status, notes"),
      ]);

      if (missingTable(plansRes.error) || missingTable(userPlansRes.error)) {
        return statusError(requestId, 503, MISSING_TABLES_MESSAGE);
      }

      const plans = (plansRes.data ?? []).map((row) => mapPlan(row as Record<string, unknown>));
      const planById = new Map(plans.map((plan) => [plan.id, plan]));
      const roleById = new Map(
        (rolesRes.data ?? []).map((row) => [
          String(row.user_id),
          {
            role: row.role === "super_admin" || row.role === "admin" ? row.role : "user",
            isProtected: Boolean(row.is_protected) || row.role === "super_admin",
          },
        ]),
      );
      const userPlanById = new Map(
        (userPlansRes.data ?? []).map((row) => [String(row.user_id), row]),
      );

      const rows = users.map((user) => {
        const roleInfo = roleById.get(user.id) ?? { role: "user" as const, isProtected: false };
        const assigned = userPlanById.get(user.id);
        const plan = assigned
          ? planById.get(String(assigned.plan_id))
          : plans.find((item) => item.slug === "free");
        return {
          id: user.id,
          email: user.email ?? "",
          name:
            typeof user.user_metadata?.full_name === "string" ? user.user_metadata.full_name : "",
          createdAt: user.created_at,
          lastSignInAt: user.last_sign_in_at ?? null,
          banned: Boolean(user.banned_until && new Date(user.banned_until).getTime() > Date.now()),
          role: roleInfo.role,
          isProtected: roleInfo.isProtected,
          planId: plan?.id ?? null,
          planSlug: plan?.slug ?? "free",
          planName: plan?.name ?? "Free",
          priceMonthly: plan?.priceMonthly ?? 0,
          currency: plan?.currency ?? "BDT",
          planStatus: assigned?.status ?? "active",
        };
      });

      return jsonResponse({ users: rows, plans }, { requestId });
    } catch {
      return statusError(requestId, 500, "Could not load users.");
    }
  });
}

export async function PATCH(request: Request) {
  return withApiHandler(request, "api.admin.users.patch", async ({ requestId }) => {
    const auth = await requireSuperAdmin();
    if (!auth.ok) return statusError(requestId, auth.status, auth.error);

    const body = await readJsonObject(request);
    const userId = typeof body.userId === "string" ? body.userId.trim() : "";
    if (!userId) return statusError(requestId, 400, "userId is required.");

    const { data: roleRow } = await auth.admin
      .from("user_roles")
      .select("role, is_protected")
      .eq("user_id", userId)
      .maybeSingle();
    const protectedAccount = isProtectedRole({
      role: roleRow?.role === "super_admin" || roleRow?.role === "admin" ? roleRow.role : "user",
      isProtected: Boolean(roleRow?.is_protected) || roleRow?.role === "super_admin",
    });

    if (protectedAccount && (body.role || typeof body.banned === "boolean")) {
      return statusError(requestId, 403, "Protected Super Admin cannot be changed.");
    }

    if (typeof body.planId === "string" && body.planId) {
      const { error } = await auth.admin.from("user_plans").upsert({
        user_id: userId,
        plan_id: body.planId,
        status: "active",
        assigned_at: new Date().toISOString(),
        assigned_by: auth.user.id,
      });
      if (error) return statusError(requestId, 500, "Could not update the plan.");
    }

    if (body.role === "user" || body.role === "admin") {
      const { error } = await auth.admin.from("user_roles").upsert({
        user_id: userId,
        role: body.role,
        is_protected: false,
        updated_at: new Date().toISOString(),
      });
      if (error) return statusError(requestId, 500, "Could not update the role.");
    }

    if (typeof body.banned === "boolean") {
      const { error } = await auth.admin.auth.admin.updateUserById(userId, {
        ban_duration: body.banned ? "876000h" : "none",
      });
      if (error) return statusError(requestId, 500, "Could not update ban status.");
    }

    return jsonResponse({ ok: true }, { requestId });
  });
}

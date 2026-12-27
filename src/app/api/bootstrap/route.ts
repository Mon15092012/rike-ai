import { getSignedInUser } from "@/lib/admin/guard";
import { jsonResponse, statusError } from "@/lib/backend/errors";
import { withApiHandler } from "@/lib/backend/http";
import { mapControl, mapModel, mapPlan, mapUserPlan, modelsForPlan } from "@/lib/control/map";
import {
  DEFAULT_CONTROL,
  FALLBACK_MODELS,
  FALLBACK_PLANS,
  type BootstrapPayload,
} from "@/lib/control/types";
import { createAdminClient } from "@/lib/supabase/admin";

function fallback(): BootstrapPayload {
  return {
    ready: false,
    control: DEFAULT_CONTROL,
    models: FALLBACK_MODELS,
    plans: FALLBACK_PLANS,
    userPlan: {
      planId: FALLBACK_PLANS[0].id,
      planSlug: "free",
      planName: "Free",
      priceMonthly: 0,
      currency: "BDT",
      status: "active",
      rank: 0,
    },
  };
}

export async function GET(request: Request) {
  return withApiHandler(request, "api.bootstrap.get", async ({ requestId }) => {
    const user = await getSignedInUser();
    if (!user) return statusError(requestId, 401, "Sign in required.");

    try {
      const admin = createAdminClient();
      const [controlRes, modelsRes, plansRes, userPlanRes] = await Promise.all([
        admin.from("app_control").select("*").eq("id", 1).maybeSingle(),
        admin.from("ai_models").select("*").eq("enabled", true).order("sort_order"),
        admin.from("plans").select("*").eq("is_active", true).order("rank"),
        admin.from("user_plans").select("*").eq("user_id", user.id).maybeSingle(),
      ]);

      if (controlRes.error || modelsRes.error || plansRes.error) {
        return jsonResponse(fallback(), { requestId });
      }

      const plans = (plansRes.data ?? []).map((row) => mapPlan(row as Record<string, unknown>));
      const allModels = (modelsRes.data ?? []).map((row) =>
        mapModel(row as Record<string, unknown>),
      );
      const freePlan = plans.find((plan) => plan.slug === "free") ?? plans[0] ?? null;

      let planRow = userPlanRes.data as Record<string, unknown> | null;
      if (!planRow && freePlan) {
        const inserted = await admin
          .from("user_plans")
          .upsert({ user_id: user.id, plan_id: freePlan.id, status: "active" })
          .select("*")
          .maybeSingle();
        planRow = (inserted.data as Record<string, unknown> | null) ?? {
          plan_id: freePlan.id,
          status: "active",
        };
      }

      const assigned = plans.find((plan) => plan.id === String(planRow?.plan_id ?? "")) ?? freePlan;
      const userPlan = mapUserPlan(planRow, assigned);
      const { data: roleRow } = await admin
        .from("user_roles")
        .select("role")
        .eq("user_id", user.id)
        .maybeSingle();
      const models =
        roleRow?.role === "super_admin"
          ? allModels.filter((model) => model.enabled).sort((a, b) => a.sortOrder - b.sortOrder)
          : modelsForPlan(allModels, userPlan?.rank ?? 0, plans);

      const payload: BootstrapPayload = {
        ready: true,
        control: mapControl(controlRes.data as Record<string, unknown> | null),
        models: models.length > 0 ? models : FALLBACK_MODELS,
        plans,
        userPlan,
      };
      return jsonResponse(payload, { requestId });
    } catch {
      return jsonResponse(fallback(), { requestId });
    }
  });
}

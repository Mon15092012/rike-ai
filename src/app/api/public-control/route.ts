import { jsonResponse } from "@/lib/backend/errors";
import { withApiHandler } from "@/lib/backend/http";
import { mapControl } from "@/lib/control/map";
import { DEFAULT_CONTROL } from "@/lib/control/types";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSupabaseEnv, getSupabaseSecretKey } from "@/lib/supabase/env";

export async function GET(request: Request) {
  return withApiHandler(request, "api.public-control.get", async ({ requestId }) => {
    const { configured } = getSupabaseEnv();
    if (!configured || !getSupabaseSecretKey()) {
      return jsonResponse({ control: DEFAULT_CONTROL, ready: false }, { requestId });
    }

    try {
      const admin = createAdminClient();
      const { data, error } = await admin.from("app_control").select("*").eq("id", 1).maybeSingle();
      if (error) {
        return jsonResponse({ control: DEFAULT_CONTROL, ready: false }, { requestId });
      }
      return jsonResponse(
        {
          control: mapControl(data as Record<string, unknown> | null),
          ready: true,
        },
        { requestId },
      );
    } catch {
      return jsonResponse({ control: DEFAULT_CONTROL, ready: false }, { requestId });
    }
  });
}

import { getSignedInUser } from "@/lib/admin/guard";
import { jsonResponse, statusError } from "@/lib/backend/errors";
import { withApiHandler } from "@/lib/backend/http";
import { readJsonObject } from "@/lib/backend/validation";
import { normalizeSettings } from "@/lib/memory/records";
import { mapPreferenceRow, memoryAdmin, memoryTableMissing } from "@/lib/memory/server";

const MISSING_MESSAGE =
  "Preference tables are missing. Apply supabase/migrations/20261228010000_persistent_memory.sql.";

export async function GET(request: Request) {
  return withApiHandler(request, "api.settings.get", async ({ requestId }) => {
    const user = await getSignedInUser();
    if (!user) return statusError(requestId, 401, "Sign in required.");
    const admin = memoryAdmin();
    if (!admin) return statusError(requestId, 503, "Preference storage is not configured.");
    const { data, error } = await admin
      .from("user_preferences")
      .select("*")
      .eq("user_id", user.id)
      .maybeSingle();
    if (memoryTableMissing(error)) return statusError(requestId, 503, MISSING_MESSAGE);
    if (error) return statusError(requestId, 500, "Could not load settings.");
    return jsonResponse(mapPreferenceRow((data as Record<string, unknown> | null) ?? null), {
      requestId,
    });
  });
}

export async function PUT(request: Request) {
  return withApiHandler(request, "api.settings.put", async ({ requestId }) => {
    const user = await getSignedInUser();
    if (!user) return statusError(requestId, 401, "Sign in required.");
    const admin = memoryAdmin();
    if (!admin) return statusError(requestId, 503, "Preference storage is not configured.");
    const body = await readJsonObject(request);
    const settings = normalizeSettings(body);
    const now = new Date().toISOString();
    const { error } = await admin.from("user_preferences").upsert({
      user_id: user.id,
      language: settings.language,
      theme: settings.theme,
      user_name: settings.userName,
      response_style: settings.responseStyle,
      model_slug: settings.modelSlug,
      reduce_motion: settings.reduceMotion,
      high_contrast: settings.highContrast,
      updated_at: now,
    });
    if (memoryTableMissing(error)) return statusError(requestId, 503, MISSING_MESSAGE);
    if (error) return statusError(requestId, 500, "Could not save settings.");
    return jsonResponse(settings, { requestId });
  });
}

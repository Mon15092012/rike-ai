import { requireSuperAdmin } from "@/lib/admin/guard";
import { jsonResponse, statusError } from "@/lib/backend/errors";
import { withApiHandler } from "@/lib/backend/http";
import { readJsonObject } from "@/lib/backend/validation";
import { mapControl } from "@/lib/control/map";

const MISSING_TABLES_MESSAGE =
  "Admin tables are missing. Apply supabase/migrations/20261227150000_admin_control.sql.";

export async function GET(request: Request) {
  return withApiHandler(request, "api.admin.control.get", async ({ requestId }) => {
    const auth = await requireSuperAdmin();
    if (!auth.ok) return statusError(requestId, auth.status, auth.error);

    const { data, error } = await auth.admin
      .from("app_control")
      .select("*")
      .eq("id", 1)
      .maybeSingle();
    if (error?.code === "PGRST205" || /could not find the table/i.test(error?.message ?? "")) {
      return statusError(requestId, 503, MISSING_TABLES_MESSAGE);
    }
    if (error) return statusError(requestId, 500, "Could not load control settings.");
    return jsonResponse(
      { control: mapControl(data as Record<string, unknown> | null) },
      { requestId },
    );
  });
}

export async function PATCH(request: Request) {
  return withApiHandler(request, "api.admin.control.patch", async ({ requestId }) => {
    const auth = await requireSuperAdmin();
    if (!auth.ok) return statusError(requestId, auth.status, auth.error);

    const body = await readJsonObject(request);
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (typeof body.maintenanceMode === "boolean") patch.maintenance_mode = body.maintenanceMode;
    if (typeof body.signupEnabled === "boolean") patch.signup_enabled = body.signupEnabled;
    if (typeof body.voiceEnabled === "boolean") patch.voice_enabled = body.voiceEnabled;
    if (typeof body.attachmentsEnabled === "boolean")
      patch.attachments_enabled = body.attachmentsEnabled;
    if (typeof body.pasteImagesEnabled === "boolean")
      patch.paste_images_enabled = body.pasteImagesEnabled;
    if (typeof body.maxAttachments === "number") {
      patch.max_attachments = Math.min(12, Math.max(1, Math.round(body.maxAttachments)));
    }
    if (typeof body.maxAttachmentMb === "number") {
      patch.max_attachment_mb = Math.min(50, Math.max(1, Math.round(body.maxAttachmentMb)));
    }
    if (typeof body.announcement === "string") patch.announcement = body.announcement.slice(0, 280);

    const { data, error } = await auth.admin
      .from("app_control")
      .update(patch)
      .eq("id", 1)
      .select("*")
      .maybeSingle();
    if (error) return statusError(requestId, 500, "Could not save control settings.");
    return jsonResponse(
      { control: mapControl(data as Record<string, unknown> | null) },
      { requestId },
    );
  });
}

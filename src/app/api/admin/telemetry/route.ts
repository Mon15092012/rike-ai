import { requireSuperAdmin } from "@/lib/admin/guard";
import { jsonResponse, statusError } from "@/lib/backend/errors";
import { withApiHandler } from "@/lib/backend/http";
import { buildTelemetrySnapshot } from "@/lib/telemetry/snapshot";

export async function GET(request: Request) {
  return withApiHandler(request, "api.admin.telemetry.get", async ({ requestId }) => {
    const auth = await requireSuperAdmin();
    if (!auth.ok) return statusError(requestId, auth.status, auth.error);
    return jsonResponse(buildTelemetrySnapshot(), { requestId });
  });
}

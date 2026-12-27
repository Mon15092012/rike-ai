import { jsonResponse } from "@/lib/backend/errors";
import { withApiHandler } from "@/lib/backend/http";
import { getCurrentTenant } from "@/lib/conversations/server";

export async function GET(request: Request) {
  return withApiHandler(request, "api.v1.tenants.current", async ({ requestId }) => {
    const tenant = await getCurrentTenant(request, requestId);
    if (!tenant.ok) return tenant.response;
    return jsonResponse({ tenantId: tenant.tenantId }, { requestId });
  });
}

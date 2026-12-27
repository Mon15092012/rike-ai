import { errorResponse, jsonResponse } from "@/lib/backend/errors";
import { withApiHandler } from "@/lib/backend/http";
import { checkReadiness } from "@/lib/backend/readiness";

export async function GET(request: Request) {
  return withApiHandler(request, "api.ready", async ({ requestId, logger }) => {
    const report = await checkReadiness();
    if (report.ready) {
      return jsonResponse({ status: "ready", checks: report.checks }, { requestId });
    }
    logger.warn("api.ready.not_ready", { issues: report.issues });
    return errorResponse(requestId, {
      status: 503,
      code: "service_unavailable",
      message: "Service is not ready. Try again later.",
      retryable: true,
      details: report.issues,
    });
  });
}

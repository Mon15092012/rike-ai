import { buildHealthPayload } from "@/lib/backend/health";
import { jsonResponse } from "@/lib/backend/errors";
import { withApiHandler } from "@/lib/backend/http";

export async function GET(request: Request) {
  return withApiHandler(request, "api.health", async ({ requestId }) =>
    jsonResponse(buildHealthPayload(), { requestId }),
  );
}

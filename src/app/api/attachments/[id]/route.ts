import { getSignedInUser } from "@/lib/admin/guard";
import { deleteAttachment, getAttachment } from "@/lib/attachments/pipeline";
import { jsonResponse, statusError } from "@/lib/backend/errors";
import { withApiHandler } from "@/lib/backend/http";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  return withApiHandler(request, "api.attachments.get", async ({ requestId }) => {
    const user = await getSignedInUser();
    if (!user) return statusError(requestId, 401, "Sign in required.");
    const { id } = await context.params;
    const found = await getAttachment(user.id, id);
    if (!found.ok) return statusError(requestId, found.status, found.error);
    return jsonResponse(found.value, { requestId });
  });
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  return withApiHandler(request, "api.attachments.delete", async ({ requestId }) => {
    const user = await getSignedInUser();
    if (!user) return statusError(requestId, 401, "Sign in required.");
    const { id } = await context.params;
    const deleted = await deleteAttachment(user.id, id);
    if (!deleted.ok) return statusError(requestId, deleted.status, deleted.error);
    return new Response(null, { status: 204 });
  });
}

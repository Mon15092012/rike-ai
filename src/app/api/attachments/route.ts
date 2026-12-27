import { getSignedInUser } from "@/lib/admin/guard";
import { listAttachments, uploadAttachment } from "@/lib/attachments/pipeline";
import { jsonResponse, statusError } from "@/lib/backend/errors";
import { withApiHandler } from "@/lib/backend/http";

export async function GET(request: Request) {
  return withApiHandler(request, "api.attachments.list", async ({ requestId }) => {
    const user = await getSignedInUser();
    if (!user) return statusError(requestId, 401, "Sign in required.");
    const items = await listAttachments(user.id);
    return jsonResponse(items, { requestId });
  });
}

export async function POST(request: Request) {
  return withApiHandler(request, "api.attachments.upload", async ({ requestId }) => {
    const user = await getSignedInUser();
    if (!user) return statusError(requestId, 401, "Sign in required.");
    const form = await request.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File)) {
      return statusError(requestId, 400, "A file is required.");
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    const uploaded = await uploadAttachment({
      userId: user.id,
      fileName: file.name,
      mediaType: file.type,
      bytes,
    });
    if (!uploaded.ok) {
      return statusError(requestId, uploaded.status, uploaded.error);
    }
    return jsonResponse(uploaded.value, { requestId, status: 201 });
  });
}

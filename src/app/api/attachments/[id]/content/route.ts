import { getSignedInUser } from "@/lib/admin/guard";
import { downloadAttachment } from "@/lib/attachments/pipeline";
import { statusError } from "@/lib/backend/errors";
import { withApiHandler } from "@/lib/backend/http";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  return withApiHandler(request, "api.attachments.content", async ({ requestId }) => {
    const user = await getSignedInUser();
    if (!user) return statusError(requestId, 401, "Sign in required.");
    const { id } = await context.params;
    const found = await downloadAttachment(user.id, id);
    if (!found.ok) return statusError(requestId, found.status, found.error);
    return new Response(Buffer.from(found.value.bytes), {
      status: 200,
      headers: {
        "Content-Type": found.value.record.mediaType,
        "Content-Disposition": `attachment; filename="${found.value.record.fileName}"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  });
}

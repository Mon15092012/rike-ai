import { deleteUserAttachments } from "@/lib/attachments/pipeline";
import { isProtectedRole } from "@/lib/auth/roles";
import { jsonResponse, statusError } from "@/lib/backend/errors";
import { withApiHandler } from "@/lib/backend/http";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  return withApiHandler(request, "api.account.delete", async ({ requestId }) => {
    try {
      const supabase = await createClient();
      const {
        data: { user },
        error,
      } = await supabase.auth.getUser();

      if (error || !user) {
        return statusError(requestId, 401, "Sign in required.");
      }

      const admin = createAdminClient();

      // Protected Super Admin cannot delete itself. The database trigger is a
      // second guard, so this also holds for direct Admin API calls.
      const { data: roleRow } = await admin
        .from("user_roles")
        .select("role, is_protected")
        .eq("user_id", user.id)
        .maybeSingle();

      if (
        roleRow &&
        isProtectedRole({
          role: roleRow.role === "super_admin" || roleRow.role === "admin" ? roleRow.role : "user",
          isProtected: Boolean(roleRow.is_protected),
        })
      ) {
        return statusError(requestId, 403, "This account is protected and cannot be deleted.", {
          code: "protected_account",
        });
      }

      await deleteUserAttachments(user.id);
      const { error: deleteError } = await admin.auth.admin.deleteUser(user.id);
      if (deleteError) {
        return statusError(requestId, 500, "Could not delete the account.");
      }

      await supabase.auth.signOut();
      return jsonResponse({ ok: true }, { requestId });
    } catch {
      return statusError(requestId, 503, "Account deletion is not configured on the server.");
    }
  });
}

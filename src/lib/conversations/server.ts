import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { errorResponse } from "../backend/errors";
import { resolveRequestId } from "../backend/request";

export type ConversationContext = {
  userId: string;
  tenantId: string;
  admin: ReturnType<typeof createAdminClient>;
};

export type ContextResult =
  { ok: true; value: ConversationContext } | { ok: false; response: Response };

export async function getSignedInConversationUser(
  requestId: string = crypto.randomUUID(),
): Promise<
  | { ok: true; userId: string; admin: ReturnType<typeof createAdminClient> }
  | { ok: false; response: Response }
> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) {
      return {
        ok: false,
        response: errorResponse(requestId, {
          status: 401,
          code: "unauthorized",
          message: "Sign in required.",
        }),
      };
    }
    return { ok: true, userId: data.user.id, admin: createAdminClient() };
  } catch {
    return {
      ok: false,
      response: errorResponse(requestId, {
        status: 503,
        code: "service_unavailable",
        message: "Service is temporarily unavailable. Try again.",
        retryable: true,
      }),
    };
  }
}

export async function getCurrentTenant(
  request: Request,
  requestId: string = resolveRequestId(request),
): Promise<{ ok: true; userId: string; tenantId: string } | { ok: false; response: Response }> {
  const signedIn = await getSignedInConversationUser(requestId);
  if (!signedIn.ok) return signedIn;
  try {
    const { data, error } = await signedIn.admin
      .from("tenant_memberships")
      .select("tenant_id, created_at")
      .eq("user_id", signedIn.userId)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    if (error) throw error;
    if (!data?.tenant_id) {
      return {
        ok: false,
        response: errorResponse(requestId, {
          status: 503,
          code: "tenant_not_provisioned",
          message: "Workspace is not ready yet. Try again later.",
          retryable: true,
        }),
      };
    }
    return { ok: true, userId: signedIn.userId, tenantId: data.tenant_id };
  } catch {
    return {
      ok: false,
      response: errorResponse(requestId, {
        status: 503,
        code: "service_unavailable",
        message: "Service is temporarily unavailable. Try again.",
        retryable: true,
      }),
    };
  }
}

export async function requireConversationContext(
  request: Request,
  requestId: string = resolveRequestId(request),
): Promise<ContextResult> {
  const signedIn = await getSignedInConversationUser(requestId);
  if (!signedIn.ok) return signedIn;
  const tenantId = request.headers.get("x-tenant-id");
  if (!tenantId) {
    return {
      ok: false,
      response: errorResponse(requestId, {
        status: 400,
        code: "tenant_required",
        message: "Tenant header is required.",
        details: [{ field: "X-Tenant-ID", issue: "missing" }],
      }),
    };
  }
  try {
    const { data, error } = await signedIn.admin
      .from("tenant_memberships")
      .select("tenant_id")
      .eq("tenant_id", tenantId)
      .eq("user_id", signedIn.userId)
      .maybeSingle();
    if (error) throw error;
    if (!data) {
      return {
        ok: false,
        response: errorResponse(requestId, {
          status: 404,
          code: "not_found",
          message: "Not found.",
        }),
      };
    }
    return { ok: true, value: { userId: signedIn.userId, tenantId, admin: signedIn.admin } };
  } catch {
    return {
      ok: false,
      response: errorResponse(requestId, {
        status: 503,
        code: "service_unavailable",
        message: "Service is temporarily unavailable. Try again.",
        retryable: true,
      }),
    };
  }
}

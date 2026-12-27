import type { User } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export async function getSignedInUser(): Promise<User | null> {
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) return null;
  return user;
}

export async function requireSuperAdmin(): Promise<
  | { ok: true; user: User; admin: ReturnType<typeof createAdminClient> }
  | { ok: false; status: number; error: string }
> {
  const user = await getSignedInUser();
  if (!user) return { ok: false, status: 401, error: "Sign in required." };

  try {
    const admin = createAdminClient();
    const { data } = await admin
      .from("user_roles")
      .select("role")
      .eq("user_id", user.id)
      .maybeSingle();
    if (data?.role !== "super_admin") {
      return { ok: false, status: 403, error: "Super Admin only." };
    }
    return { ok: true, user, admin };
  } catch {
    return { ok: false, status: 503, error: "Admin API is not configured." };
  }
}

export function missingTable(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return error.code === "PGRST205" || /could not find the table/i.test(error.message ?? "");
}

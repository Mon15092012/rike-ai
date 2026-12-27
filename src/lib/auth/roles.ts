import type { SupabaseClient } from "@supabase/supabase-js";

export type AccountRole = "user" | "admin" | "super_admin";

export interface AccountRoleInfo {
  role: AccountRole;
  isProtected: boolean;
}

export const DEFAULT_ROLE_INFO: AccountRoleInfo = { role: "user", isProtected: false };

/** A protected or super_admin account cannot be deleted, banned or demoted. */
export function isProtectedRole(info: AccountRoleInfo): boolean {
  return info.isProtected || info.role === "super_admin";
}

/**
 * Read the signed-in user's role from public.user_roles.
 * Row Level Security only allows a user to read their own row.
 */
export async function fetchAccountRole(
  supabase: SupabaseClient,
  userId: string,
): Promise<AccountRoleInfo> {
  const { data, error } = await supabase
    .from("user_roles")
    .select("role, is_protected")
    .eq("user_id", userId)
    .maybeSingle();

  if (error || !data) return DEFAULT_ROLE_INFO;

  const role: AccountRole =
    data.role === "super_admin" || data.role === "admin" ? data.role : "user";

  return {
    role,
    isProtected: Boolean(data.is_protected) || role === "super_admin",
  };
}

import { createClient } from "@supabase/supabase-js";
import { getSupabaseEnv, getSupabaseSecretKey } from "./env";

/** Service-role client. Import only from server route handlers. Never send this key to the browser. */
export function createAdminClient() {
  const { url } = getSupabaseEnv();
  const secret = getSupabaseSecretKey();
  if (!url || !secret) {
    throw new Error("SUPABASE_SECRET_KEY is missing from .env.local.");
  }
  return createClient(url, secret, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

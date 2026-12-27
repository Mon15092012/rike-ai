import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseEnv } from "./env";

const { url, key, configured } = getSupabaseEnv();

export const isSupabaseConfigured = configured;

let browserClient: SupabaseClient | null = null;

/** Browser client. Session lives in cookies so Proxy and Route Handlers can read it. */
export function createClient(): SupabaseClient {
  if (!configured) {
    throw new Error("Supabase is not configured. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY to .env.local.");
  }
  if (!browserClient) {
    browserClient = createBrowserClient(url, key);
  }
  return browserClient;
}

/** @deprecated Use createClient(). Kept so older imports still resolve. */
export const supabase: SupabaseClient | null = configured ? createClient() : null;

"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { Session, User, UserIdentity } from "@supabase/supabase-js";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import type { SocialProvider } from "./oauth";
import { siteOrigin } from "./oauth";
import { DEFAULT_ROLE_INFO, fetchAccountRole, type AccountRoleInfo } from "./roles";

interface AuthContextValue {
  configured: boolean;
  loading: boolean;
  session: Session | null;
  user: User | null;
  identities: UserIdentity[];
  /** Role from public.user_roles (a user can read only their own row). */
  role: AccountRoleInfo["role"];
  isProtected: boolean;
  isSuperAdmin: boolean;
  refresh: () => Promise<void>;
  signOut: (scope?: "local" | "global") => Promise<string | null>;
  signInWithProvider: (provider: SocialProvider) => Promise<string | null>;
  linkProvider: (provider: SocialProvider) => Promise<string | null>;
  unlinkProvider: (identity: UserIdentity) => Promise<string | null>;
  updatePassword: (password: string) => Promise<string | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(isSupabaseConfigured);
  const [session, setSession] = useState<Session | null>(null);
  const [identities, setIdentities] = useState<UserIdentity[]>([]);
  const [roleInfo, setRoleInfo] = useState<AccountRoleInfo>(DEFAULT_ROLE_INFO);

  const refresh = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setSession(null);
      setIdentities([]);
      setRoleInfo(DEFAULT_ROLE_INFO);
      setLoading(false);
      return;
    }
    try {
      const supabase = createClient();
      const { data, error } = await supabase.auth.getUser();
      if (error) return;
      const user = data.user;
      if (!user) {
        setSession(null);
        setIdentities([]);
        setRoleInfo(DEFAULT_ROLE_INFO);
        return;
      }
      const { data: sessionData } = await supabase.auth.getSession();
      setSession(sessionData.session);
      const { data: idData } = await supabase.auth.getUserIdentities();
      setIdentities(idData?.identities ?? user.identities ?? []);
      setRoleInfo(await fetchAccountRole(supabase, user.id));
    } catch {
      // Keep the last known session state when a transient auth request fails.
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      return;
    }
    const supabase = createClient();
    let cancelled = false;

    void (async () => {
      await refresh();
      if (!cancelled) setLoading(false);
    })();

    const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      if (!nextSession) {
        setIdentities([]);
        setRoleInfo(DEFAULT_ROLE_INFO);
        return;
      }
      void supabase.auth.getUserIdentities().then(({ data: idData }) => {
        setIdentities(idData?.identities ?? nextSession.user.identities ?? []);
      });
      void fetchAccountRole(supabase, nextSession.user.id).then(setRoleInfo);
    });

    return () => {
      cancelled = true;
      data.subscription.unsubscribe();
    };
  }, [refresh]);

  const signOut = useCallback(async (scope: "local" | "global" = "local") => {
    if (!isSupabaseConfigured) return "Supabase is not configured.";
    try {
      const { error } = await createClient().auth.signOut({ scope });
      if (error) return error.message;
      setSession(null);
      setIdentities([]);
      setRoleInfo(DEFAULT_ROLE_INFO);
      return null;
    } catch {
      return "network error";
    }
  }, []);

  const startOAuth = useCallback(async (provider: SocialProvider, mode: "signin" | "link") => {
    if (!isSupabaseConfigured) return "Supabase is not configured.";
    const supabase = createClient();
    const options = {
      redirectTo: `${siteOrigin()}/auth/callback`,
      skipBrowserRedirect: true,
      scopes: provider === "azure" ? "email" : undefined,
    };
    const result =
      mode === "link"
        ? await supabase.auth.linkIdentity({ provider, options })
        : await supabase.auth.signInWithOAuth({ provider, options });
    if (result.error) return result.error.message;
    const url = result.data.url;
    if (!url) return "provider is not enabled";
    try {
      const probe = await fetch(url, { redirect: "manual" });
      if (probe.status >= 400) {
        const body = (await probe.json().catch(() => null)) as { msg?: string } | null;
        return body?.msg ?? "provider is not enabled";
      }
    } catch {
      // If the probe is blocked, continue with the normal browser redirect.
    }
    window.location.assign(url);
    return null;
  }, []);

  const signInWithProvider = useCallback(
    async (provider: SocialProvider) => startOAuth(provider, "signin"),
    [startOAuth],
  );

  const linkProvider = useCallback(
    async (provider: SocialProvider) => startOAuth(provider, "link"),
    [startOAuth],
  );

  const unlinkProvider = useCallback(
    async (identity: UserIdentity) => {
      const { error } = await createClient().auth.unlinkIdentity(identity);
      if (error) return error.message;
      await refresh();
      return null;
    },
    [refresh],
  );

  const updatePassword = useCallback(async (password: string) => {
    const { error } = await createClient().auth.updateUser({ password });
    return error?.message ?? null;
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      configured: isSupabaseConfigured,
      loading,
      session,
      user: session?.user ?? null,
      identities,
      role: roleInfo.role,
      isProtected: roleInfo.isProtected,
      isSuperAdmin: roleInfo.role === "super_admin",
      refresh,
      signOut,
      signInWithProvider,
      linkProvider,
      unlinkProvider,
      updatePassword,
    }),
    [
      loading,
      session,
      identities,
      roleInfo,
      refresh,
      signOut,
      signInWithProvider,
      linkProvider,
      unlinkProvider,
      updatePassword,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider.");
  return ctx;
}

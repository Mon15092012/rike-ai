"use client";

import { useEffect, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth/AuthProvider";

export default function AuthGate({ children }: { children: ReactNode }) {
  const { loading, user, configured } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && configured && !user) {
      router.replace("/login");
    }
    if (!loading && user && sessionStorage.getItem("rike.recovery") === "1") {
      router.replace("/reset-password");
    }
  }, [configured, loading, router, user]);

  if (!configured) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-bg px-4 text-center text-sm text-muted">
        Supabase is not configured. Add the project URL and publishable key to .env.local.
      </div>
    );
  }

  if (loading || !user) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-bg text-sm text-muted">
        Loading…
      </div>
    );
  }

  return <>{children}</>;
}

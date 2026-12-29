"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { ArrowRight, Mail, TriangleAlert } from "lucide-react";
import AuthShell from "@/components/auth/AuthShell";
import PasswordField from "@/components/auth/PasswordField";
import SocialButtons from "@/components/auth/SocialButtons";
import { mapAuthError } from "@/lib/auth/errors";
import { safeReturnPath } from "@/lib/auth/redirects";
import { useAuthDict } from "@/lib/auth/useAuthDict";
import { createClient } from "@/lib/supabase/client";

function LoginForm() {
  const { dict } = useAuthDict();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(
    searchParams.get("error") === "oauth" ? dict.authOauthError : null,
  );
  const [busy, setBusy] = useState(false);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setBusy(true);
    let signError: { message: string } | null;
    try {
      ({ error: signError } = await createClient().auth.signInWithPassword({
        email: email.trim(),
        password,
      }));
    } catch {
      signError = { message: "network error" };
    } finally {
      setBusy(false);
    }
    if (signError) {
      const mapped = mapAuthError(signError.message, dict);
      if (signError.message.toLowerCase().includes("email not confirmed")) {
        router.push(`/verify?purpose=signup&email=${encodeURIComponent(email.trim())}`);
        return;
      }
      setError(mapped);
      return;
    }
    router.replace(safeReturnPath(searchParams.get("next")));
    router.refresh();
  };

  return (
    <AuthShell
      dict={dict}
      title={dict.authLoginTitle}
      footer={
        <>
          {dict.authNeedAccount}{" "}
          <Link href="/signup" className="font-semibold text-accent hover:underline">
            {dict.authSignUp}
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} className="space-y-4">
        <div>
          <label htmlFor="login-email" className="mb-1.5 block text-xs font-semibold text-muted">
            {dict.authEmail}
          </label>
          <div className="group relative">
            <Mail
              size={15}
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-subtle transition-colors duration-200 group-focus-within:text-accent"
              aria-hidden="true"
            />
            <input
              id="login-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="rike-input py-2.5 pl-10"
            />
          </div>
        </div>
        <PasswordField
          id="login-password"
          label={dict.authPassword}
          value={password}
          onChange={setPassword}
          dict={dict}
          autoComplete="current-password"
        />
        <div className="flex justify-end">
          <Link
            href="/forgot-password"
            className="rounded-full px-2 py-0.5 text-xs font-semibold text-accent transition-colors duration-200 hover:bg-accent-soft"
          >
            {dict.authForgot}
          </Link>
        </div>
        {error && (
          <p
            className="rike-pop-in flex items-start gap-2 rounded-xl border border-danger/25 bg-danger-soft px-3 py-2 text-xs font-medium text-danger"
            role="alert"
          >
            <TriangleAlert size={14} className="mt-px shrink-0" aria-hidden="true" />
            {error}
          </p>
        )}
        <button type="submit" disabled={busy} className="rike-btn mt-1">
          {busy ? <span className="rike-spinner" aria-hidden="true" /> : null}
          {dict.authSignIn}
          {!busy && <ArrowRight size={16} aria-hidden="true" />}
        </button>
      </form>
      <div className="my-5 flex items-center gap-3">
        <span
          className="h-px flex-1 bg-gradient-to-r from-transparent to-border"
          aria-hidden="true"
        />
        <span className="text-[11px] font-medium uppercase tracking-wider text-subtle">
          {dict.authOr}
        </span>
        <span
          className="h-px flex-1 bg-gradient-to-l from-transparent to-border"
          aria-hidden="true"
        />
      </div>
      <SocialButtons dict={dict} />
    </AuthShell>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}

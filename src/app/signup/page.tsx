"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Mail, User } from "lucide-react";
import AuthShell from "@/components/auth/AuthShell";
import PasswordField from "@/components/auth/PasswordField";
import SocialButtons from "@/components/auth/SocialButtons";
import { mapAuthError } from "@/lib/auth/errors";
import { isPasswordStrong } from "@/lib/auth/password";
import { useAuthDict } from "@/lib/auth/useAuthDict";
import { createClient } from "@/lib/supabase/client";

export default function SignupPage() {
  const { dict } = useAuthDict();
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [signupOpen, setSignupOpen] = useState(true);

  useEffect(() => {
    void fetch("/api/public-control")
      .then((response) => response.json())
      .then((payload: { control?: { signupEnabled?: boolean } }) => {
        if (payload.control?.signupEnabled === false) setSignupOpen(false);
      })
      .catch(() => {
        // Keep signup open if the control endpoint is unavailable.
      });
  }, []);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!signupOpen) {
      setError(dict.signupDisabled);
      return;
    }
    if (!isPasswordStrong(password)) {
      setError(dict.authPasswordRejected);
      return;
    }
    setBusy(true);
    const trimmedEmail = email.trim();
    let signError: { message: string } | null;
    try {
      ({ error: signError } = await createClient().auth.signUp({
        email: trimmedEmail,
        password,
        options: {
          data: { full_name: name.trim() },
          emailRedirectTo: `${window.location.origin}/auth/callback`,
        },
      }));
    } catch {
      signError = { message: "network error" };
    } finally {
      setBusy(false);
    }
    if (signError) {
      const text = signError.message.toLowerCase();
      if (text.includes("already") || text.includes("registered")) {
        router.push(`/verify?purpose=signup&email=${encodeURIComponent(trimmedEmail)}`);
        return;
      }
      setError(mapAuthError(signError.message, dict));
      return;
    }
    router.push(`/verify?purpose=signup&email=${encodeURIComponent(trimmedEmail)}`);
  };

  return (
    <AuthShell
      dict={dict}
      title={dict.authSignupTitle}
      subtitle={dict.authSignupCheck}
      footer={
        <>
          {dict.authHaveAccount}{" "}
          <Link href="/login" className="font-semibold text-accent hover:underline">
            {dict.authSignIn}
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} className="space-y-4">
        <div>
          <label htmlFor="signup-name" className="block text-xs font-medium text-muted">
            {dict.authName}
          </label>
          <div className="relative mt-1.5">
            <User
              size={15}
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-subtle"
              aria-hidden="true"
            />
            <input
              id="signup-name"
              type="text"
              required
              autoComplete="name"
              value={name}
              onChange={(e) => setName(e.target.value.slice(0, 80))}
              className="rike-input py-2.5 pl-10"
            />
          </div>
        </div>
        <div>
          <label htmlFor="signup-email" className="block text-xs font-medium text-muted">
            {dict.authEmail}
          </label>
          <div className="relative mt-1.5">
            <Mail
              size={15}
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-subtle"
              aria-hidden="true"
            />
            <input
              id="signup-email"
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
          id="signup-password"
          label={dict.authPassword}
          value={password}
          onChange={setPassword}
          dict={dict}
          autoComplete="new-password"
          showRules
        />
        {error && (
          <p
            className="rike-pop-in rounded-xl bg-danger-soft px-3 py-2 text-xs text-danger"
            role="alert"
          >
            {error}
          </p>
        )}
        {!signupOpen && (
          <p className="rounded-xl bg-danger-soft px-3 py-2 text-xs text-danger" role="alert">
            {dict.signupDisabled}
          </p>
        )}
        <button type="submit" disabled={busy || !signupOpen} className="rike-btn">
          {busy ? <span className="rike-spinner" aria-hidden="true" /> : null}
          {dict.authCreateAccount}
          {!busy && <ArrowRight size={16} aria-hidden="true" />}
        </button>
      </form>
      {signupOpen && (
        <>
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
        </>
      )}
    </AuthShell>
  );
}

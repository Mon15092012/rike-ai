"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Mail } from "lucide-react";
import AuthShell from "@/components/auth/AuthShell";
import { mapAuthError } from "@/lib/auth/errors";
import { useAuthDict } from "@/lib/auth/useAuthDict";
import { createClient } from "@/lib/supabase/client";

export default function ForgotPasswordPage() {
  const { dict } = useAuthDict();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setBusy(true);
    const trimmed = email.trim();
    const { error: resetError } = await createClient().auth.resetPasswordForEmail(trimmed, {
      redirectTo: `${window.location.origin}/auth/callback?next=/reset-password`,
    });
    setBusy(false);
    if (resetError) {
      const text = resetError.message.toLowerCase();
      if (
        text.includes("rate") ||
        text.includes("security purposes") ||
        text.includes("too many")
      ) {
        setError(mapAuthError(resetError.message, dict));
        return;
      }
    }
    router.push(`/verify?purpose=recovery&email=${encodeURIComponent(trimmed)}`);
  };

  return (
    <AuthShell
      dict={dict}
      title={dict.authForgotTitle}
      subtitle={dict.authForgotBody}
      footer={
        <Link href="/login" className="font-semibold text-accent hover:underline">
          {dict.authSignIn}
        </Link>
      }
    >
      <form onSubmit={onSubmit} className="space-y-4">
        <div>
          <label htmlFor="forgot-email" className="block text-xs font-medium text-muted">
            {dict.authEmail}
          </label>
          <div className="relative mt-1.5">
            <Mail
              size={15}
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-subtle"
              aria-hidden="true"
            />
            <input
              id="forgot-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="rike-input py-2.5 pl-10"
            />
          </div>
        </div>
        {error && (
          <p
            className="rike-pop-in rounded-xl bg-danger-soft px-3 py-2 text-xs text-danger"
            role="alert"
          >
            {error}
          </p>
        )}
        <button type="submit" disabled={busy} className="rike-btn">
          {busy ? <span className="rike-spinner" aria-hidden="true" /> : null}
          {dict.authContinue}
          {!busy && <ArrowRight size={16} aria-hidden="true" />}
        </button>
      </form>
    </AuthShell>
  );
}

"use client";

import { Suspense, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import AuthShell from "@/components/auth/AuthShell";
import OtpInput from "@/components/auth/OtpInput";
import { isExpiredCodeError, mapAuthError } from "@/lib/auth/errors";
import { useAuthDict } from "@/lib/auth/useAuthDict";
import { fill } from "@/lib/i18n";
import { createClient } from "@/lib/supabase/client";

const RESEND_SECONDS = 60;

function VerifyForm() {
  const { dict } = useAuthDict();
  const router = useRouter();
  const searchParams = useSearchParams();
  const email = searchParams.get("email") ?? "";
  const purpose = searchParams.get("purpose") === "recovery" ? "recovery" : "signup";
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [seconds, setSeconds] = useState(RESEND_SECONDS);

  useEffect(() => {
    if (seconds <= 0) return;
    const timer = window.setTimeout(() => setSeconds((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [seconds]);

  const verify = async (token: string) => {
    setError(null);
    setBusy(true);
    const supabase = createClient();
    const types = purpose === "recovery" ? (["recovery"] as const) : (["signup", "email"] as const);
    let lastMessage = "";
    for (const type of types) {
      const { error: verifyError } = await supabase.auth.verifyOtp({
        email,
        token,
        type,
      });
      if (!verifyError) {
        setBusy(false);
        if (purpose === "recovery") {
          sessionStorage.setItem("rike.recovery", "1");
          router.replace("/reset-password");
        } else {
          router.replace("/");
        }
        router.refresh();
        return;
      }
      lastMessage = verifyError.message;
    }
    setBusy(false);
    if (isExpiredCodeError(lastMessage)) {
      setError(dict.authCodeExpired);
    } else {
      setError(
        mapAuthError(lastMessage, dict) === dict.authGenericError
          ? dict.authCodeWrongOrExpired
          : mapAuthError(lastMessage, dict),
      );
    }
  };

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (code.length !== 6) {
      setError(dict.authCodeWrong);
      return;
    }
    await verify(code);
  };

  const resend = async () => {
    if (seconds > 0) return;
    setError(null);
    const supabase = createClient();
    if (purpose === "recovery") {
      await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/auth/callback?next=/reset-password`,
      });
    } else {
      await supabase.auth.resend({
        type: "signup",
        email,
        options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
      });
    }
    setSeconds(RESEND_SECONDS);
    setCode("");
  };

  return (
    <AuthShell
      dict={dict}
      title={dict.authVerifyTitle}
      subtitle={purpose === "recovery" ? dict.authVerifyRecovery : dict.authVerifySignup}
      footer={
        <Link href="/login" className="font-semibold text-accent">
          {dict.authSignIn}
        </Link>
      }
    >
      <form onSubmit={onSubmit} className="space-y-4">
        <p className="text-xs text-subtle">{email}</p>
        <OtpInput
          value={code}
          onChange={setCode}
          disabled={busy}
          invalid={Boolean(error)}
          label={dict.authCodeLabel}
        />
        {error && (
          <p
            className="rike-pop-in rounded-xl bg-danger-soft px-3 py-2 text-xs text-danger"
            role="alert"
          >
            {error}
          </p>
        )}
        <button type="submit" disabled={busy || code.length !== 6} className="rike-btn">
          {busy ? <span className="rike-spinner" aria-hidden="true" /> : null}
          {dict.authContinue}
        </button>
        <button
          type="button"
          onClick={() => void resend()}
          disabled={seconds > 0}
          className="w-full text-sm font-medium text-accent disabled:text-subtle"
        >
          {seconds > 0 ? fill(dict.authResendIn, { seconds: String(seconds) }) : dict.authResend}
        </button>
      </form>
    </AuthShell>
  );
}

export default function VerifyPage() {
  return (
    <Suspense>
      <VerifyForm />
    </Suspense>
  );
}

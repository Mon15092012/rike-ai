"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import AuthShell from "@/components/auth/AuthShell";
import PasswordField from "@/components/auth/PasswordField";
import { mapAuthError } from "@/lib/auth/errors";
import { isPasswordStrong } from "@/lib/auth/password";
import { useAuth } from "@/lib/auth/AuthProvider";
import { useAuthDict } from "@/lib/auth/useAuthDict";

export default function ResetPasswordPage() {
  const { dict } = useAuthDict();
  const { updatePassword } = useAuth();
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!isPasswordStrong(password)) {
      setError(dict.authPasswordRejected);
      return;
    }
    if (password !== confirm) {
      setError(dict.authPasswordMismatch);
      return;
    }
    setBusy(true);
    const message = await updatePassword(password);
    setBusy(false);
    if (message) {
      setError(mapAuthError(message, dict));
      return;
    }
    sessionStorage.removeItem("rike.recovery");
    router.replace("/");
    router.refresh();
  };

  return (
    <AuthShell dict={dict} title={dict.authResetTitle} subtitle={dict.authResetBody}>
      <form onSubmit={onSubmit} className="space-y-4">
        <PasswordField
          id="reset-password"
          label={dict.authNewPassword}
          value={password}
          onChange={setPassword}
          dict={dict}
          autoComplete="new-password"
          showRules
        />
        <PasswordField
          id="reset-confirm"
          label={dict.authConfirmPassword}
          value={confirm}
          onChange={setConfirm}
          dict={dict}
          autoComplete="new-password"
        />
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
          {dict.save}
        </button>
      </form>
    </AuthShell>
  );
}

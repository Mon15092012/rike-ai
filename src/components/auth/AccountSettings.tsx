"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import type { Dict } from "@/lib/i18n";
import { mapAuthError } from "@/lib/auth/errors";
import { SOCIAL_PROVIDERS, providerLabel } from "@/lib/auth/oauth";
import { isPasswordStrong } from "@/lib/auth/password";
import { useAuth } from "@/lib/auth/AuthProvider";
import PasswordField from "./PasswordField";

export default function AccountSettings({ dict }: { dict: Dict }) {
  const router = useRouter();
  const {
    user,
    identities,
    linkProvider,
    unlinkProvider,
    updatePassword,
    signOut,
    role,
    isProtected,
  } = useAuth();
  const protectedAccount = isProtected || role === "super_admin";
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deleteEmail, setDeleteEmail] = useState("");
  const [deleting, setDeleting] = useState(false);

  const linked = new Set(identities.map((identity) => identity.provider));

  const changePassword = async () => {
    setError(null);
    setStatus(null);
    if (!isPasswordStrong(password)) {
      setError(dict.authPasswordRejected);
      return;
    }
    if (password !== confirm) {
      setError(dict.authPasswordMismatch);
      return;
    }
    let message: string | null;
    try {
      message = await updatePassword(password);
    } catch {
      message = "network error";
    }
    if (message) {
      setError(mapAuthError(message, dict));
      return;
    }
    setPassword("");
    setConfirm("");
    setStatus(dict.authPasswordUpdated);
  };

  const deleteAccount = async () => {
    if (protectedAccount) {
      setError(dict.authProtectedNote);
      return;
    }
    if (!user?.email || deleteEmail.trim().toLowerCase() !== user.email.toLowerCase()) return;
    setDeleting(true);
    setError(null);
    let response: Response;
    try {
      response = await fetch("/api/account/delete", { method: "POST" });
    } catch {
      setDeleting(false);
      setError(dict.authNetworkError);
      return;
    }
    setDeleting(false);
    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as {
        error?: string | { message?: string };
      } | null;
      const message = typeof body?.error === "string" ? body.error : body?.error?.message;
      setError(message || dict.authGenericError);
      return;
    }
    const signOutError = await signOut("global");
    if (signOutError) {
      setError(mapAuthError(signOutError, dict));
      return;
    }
    router.replace("/login");
    router.refresh();
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-medium text-muted">{dict.authEmail}</p>
        <p className="mt-1 text-sm text-fg">{user?.email ?? "—"}</p>
      </div>

      {role === "super_admin" && (
        <div className="flex items-start gap-2.5 rounded-xl border border-accent/40 bg-accent-soft px-3 py-2.5">
          <ShieldCheck size={16} className="mt-0.5 shrink-0 text-accent" aria-hidden="true" />
          <div>
            <p className="text-xs font-semibold text-fg">{dict.authSuperAdmin}</p>
            <p className="mt-0.5 text-[11px] leading-relaxed text-muted">
              {dict.authProtectedNote}
            </p>
          </div>
        </div>
      )}

      <div>
        <p className="text-xs font-medium text-muted">{dict.authLinkedMethods}</p>
        <ul className="mt-2 space-y-1.5">
          {identities.map((identity) => (
            <li
              key={identity.id}
              className="flex items-center justify-between rounded-xl border border-border bg-bg px-3 py-2 text-sm"
            >
              <span>{providerLabel(identity.provider, dict)}</span>
              {identities.length > 1 && (
                <button
                  type="button"
                  className="text-xs font-medium text-danger"
                  onClick={async () => {
                    const message = await unlinkProvider(identity);
                    if (message) setError(mapAuthError(message, dict));
                  }}
                >
                  {dict.authUnlink}
                </button>
              )}
            </li>
          ))}
        </ul>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {SOCIAL_PROVIDERS.filter((provider) => !linked.has(provider.id)).map((provider) => (
            <button
              key={provider.id}
              type="button"
              onClick={async () => {
                const message = await linkProvider(provider.id);
                if (message) setError(mapAuthError(message, dict));
              }}
              className="rounded-xl border border-border px-3 py-2 text-xs font-medium text-fg hover:bg-surface-2"
            >
              {dict.authLink} {dict[provider.labelKey]}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-3">
        <p className="text-xs font-medium text-muted">{dict.authChangePassword}</p>
        <PasswordField
          id="account-password"
          label={dict.authNewPassword}
          value={password}
          onChange={setPassword}
          dict={dict}
          autoComplete="new-password"
          showRules
        />
        <PasswordField
          id="account-confirm"
          label={dict.authConfirmPassword}
          value={confirm}
          onChange={setConfirm}
          dict={dict}
          autoComplete="new-password"
        />
        <button
          type="button"
          onClick={() => void changePassword()}
          className="rounded-xl bg-accent px-3.5 py-2 text-sm font-semibold text-accent-fg hover:bg-accent-hover"
        >
          {dict.authChangePassword}
        </button>
      </div>

      <div className="flex flex-col gap-2">
        <button
          type="button"
          onClick={async () => {
            const message = await signOut("local");
            if (message) {
              setError(mapAuthError(message, dict));
              return;
            }
            router.replace("/login");
            router.refresh();
          }}
          className="rounded-xl border border-border px-3.5 py-2 text-sm font-medium text-fg hover:bg-surface-2"
        >
          {dict.authSignOut}
        </button>
        <button
          type="button"
          onClick={async () => {
            const message = await signOut("global");
            if (message) {
              setError(mapAuthError(message, dict));
              return;
            }
            router.replace("/login");
            router.refresh();
          }}
          className="rounded-xl border border-border px-3.5 py-2 text-sm font-medium text-fg hover:bg-surface-2"
        >
          {dict.authLogoutAll}
        </button>
      </div>

      {protectedAccount ? (
        <div>
          <p className="flex items-center gap-1.5 text-xs font-medium text-muted">
            <ShieldCheck size={14} className="text-accent" aria-hidden="true" />
            {dict.authProtectedAccount}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-subtle">{dict.authProtectedNote}</p>
        </div>
      ) : (
        <div>
          <p className="text-xs font-medium text-danger">{dict.authDeleteAccount}</p>
          <p className="mt-1 text-xs leading-relaxed text-subtle">{dict.authDeleteWarning}</p>
          <input
            type="email"
            value={deleteEmail}
            onChange={(e) => setDeleteEmail(e.target.value)}
            placeholder={user?.email ?? dict.authEmail}
            className="mt-2 w-full rounded-xl border border-border bg-bg px-3 py-2 text-sm text-fg outline-none focus:border-accent"
          />
          <button
            type="button"
            disabled={
              deleting ||
              !user?.email ||
              deleteEmail.trim().toLowerCase() !== user.email.toLowerCase()
            }
            onClick={() => void deleteAccount()}
            className="mt-2 rounded-xl bg-danger px-3.5 py-2 text-sm font-semibold text-bg disabled:opacity-50"
          >
            {deleting ? dict.authDeleting : dict.authDeleteConfirm}
          </button>
        </div>
      )}

      {status && <p className="text-xs text-accent">{status}</p>}
      {error && (
        <p className="rounded-xl bg-danger-soft px-3 py-2 text-xs text-danger" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

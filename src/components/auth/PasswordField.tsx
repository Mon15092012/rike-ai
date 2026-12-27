"use client";

import { useState } from "react";
import { Check, Eye, EyeOff, Lock, X } from "lucide-react";
import type { Dict } from "@/lib/i18n";
import { checkPassword, passwordStrengthScore } from "@/lib/auth/password";
import { cn } from "@/lib/utils";

export default function PasswordField({
  id,
  label,
  value,
  onChange,
  dict,
  autoComplete,
  showRules,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  dict: Dict;
  autoComplete: string;
  showRules?: boolean;
}) {
  const [visible, setVisible] = useState(false);
  const rules = checkPassword(value);
  const score = passwordStrengthScore(value);

  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-xs font-semibold text-muted">
        {label}
      </label>
      <div className="group relative">
        <Lock
          size={15}
          className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-subtle transition-colors duration-200 group-focus-within:text-accent"
          aria-hidden="true"
        />
        <input
          id={id}
          type={visible ? "text" : "password"}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete={autoComplete}
          className="rike-input py-2.5 pl-10 pr-11"
        />
        <button
          type="button"
          className="icon-btn absolute right-1 top-1/2 -translate-y-1/2"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? dict.authHidePassword : dict.authShowPassword}
        >
          {visible ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
      </div>
      {showRules && (
        <div className="mt-2.5 space-y-2">
          <div className="flex gap-1.5" aria-hidden="true">
            {[1, 2, 3].map((level) => (
              <span
                key={level}
                className={cn(
                  "h-1.5 flex-1 rounded-full transition-all duration-300",
                  score >= level
                    ? level === 1
                      ? "bg-gradient-to-r from-accent to-accent/70"
                      : level === 2
                        ? "bg-gradient-to-r from-accent to-accent-2"
                        : "bg-gradient-to-r from-accent-2 to-accent-violet"
                    : "bg-surface-2",
                )}
              />
            ))}
          </div>
          <ul className="grid gap-1 text-[11px] sm:grid-cols-2">
            {(
              [
                [rules.minLength, dict.authRuleLength],
                [rules.hasLetter, dict.authRuleLetter],
                [rules.hasNumber, dict.authRuleNumber],
              ] as const
            ).map(([passed, text]) => (
              <li
                key={text}
                className={cn(
                  "flex items-center gap-1.5 transition-colors duration-200",
                  passed ? "font-medium text-accent" : "text-subtle",
                )}
              >
                <span
                  className={cn(
                    "flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border transition-colors duration-200",
                    passed ? "border-accent bg-accent text-accent-fg" : "border-border",
                  )}
                  aria-hidden="true"
                >
                  {passed ? <Check size={9} strokeWidth={3} /> : <X size={8} strokeWidth={2.5} />}
                </span>
                {text}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

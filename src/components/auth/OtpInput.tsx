"use client";

import { useRef, type ClipboardEvent, type KeyboardEvent } from "react";
import { cn } from "@/lib/utils";

const LENGTH = 6;

export default function OtpInput({
  value,
  onChange,
  disabled,
  invalid,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  invalid?: boolean;
  label: string;
}) {
  const refs = useRef<Array<HTMLInputElement | null>>([]);
  const digits = Array.from({ length: LENGTH }, (_, i) => value[i] ?? "");

  const setDigit = (index: number, digit: string) => {
    const next = digits.slice();
    next[index] = digit;
    onChange(next.join("").slice(0, LENGTH));
  };

  const onPaste = (event: ClipboardEvent<HTMLInputElement>) => {
    event.preventDefault();
    const pasted = event.clipboardData.getData("text").replace(/\D/g, "").slice(0, LENGTH);
    if (!pasted) return;
    onChange(pasted);
    const focusAt = Math.min(pasted.length, LENGTH - 1);
    refs.current[focusAt]?.focus();
  };

  const onKeyDown = (index: number, event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Backspace" && !digits[index] && index > 0) {
      setDigit(index - 1, "");
      refs.current[index - 1]?.focus();
    }
    if (event.key === "ArrowLeft" && index > 0) refs.current[index - 1]?.focus();
    if (event.key === "ArrowRight" && index < LENGTH - 1) refs.current[index + 1]?.focus();
  };

  return (
    <div>
      <p className="mb-2 text-center text-xs font-semibold text-muted">{label}</p>
      <div className="grid grid-cols-6 gap-1.5 sm:gap-2" role="group" aria-label={label}>
        {digits.map((digit, index) => (
          <input
            key={index}
            ref={(el) => {
              refs.current[index] = el;
            }}
            inputMode="numeric"
            autoComplete={index === 0 ? "one-time-code" : "off"}
            maxLength={1}
            value={digit}
            disabled={disabled}
            aria-invalid={invalid || undefined}
            onPaste={onPaste}
            onKeyDown={(event) => onKeyDown(index, event)}
            onChange={(event) => {
              const next = event.target.value.replace(/\D/g, "").slice(-1);
              setDigit(index, next);
              if (next && index < LENGTH - 1) refs.current[index + 1]?.focus();
            }}
            className={cn(
              "h-12 w-full rounded-2xl border bg-bg text-center text-lg font-bold outline-none transition-all duration-200 focus:-translate-y-0.5 focus:border-accent focus:shadow-[0_0_0_4px_color-mix(in_srgb,var(--accent)_16%,transparent)] disabled:opacity-60 sm:h-13",
              invalid
                ? "border-danger text-danger focus:border-danger"
                : digit
                  ? "border-accent/40 bg-accent-soft/50 text-accent"
                  : "border-border text-fg",
            )}
          />
        ))}
      </div>
    </div>
  );
}

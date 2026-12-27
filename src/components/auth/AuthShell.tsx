"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { Languages, Paperclip, ShieldCheck, Sparkles } from "lucide-react";
import { LogoMark } from "@/components/Logo";
import type { Dict } from "@/lib/i18n";

export default function AuthShell({
  dict,
  title,
  subtitle,
  children,
  footer,
}: {
  dict: Dict;
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const points = [
    { icon: Languages, text: dict.authHeroPoint1 },
    { icon: Paperclip, text: dict.authHeroPoint2 },
    { icon: ShieldCheck, text: dict.authHeroPoint3 },
  ];

  return (
    <div className="relative flex min-h-dvh items-center justify-center overflow-hidden bg-bg px-4 py-8 text-fg sm:px-6 lg:px-8">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <span className="rike-blob rike-blob-1" />
        <span className="rike-blob rike-blob-2" />
        <span className="rike-blob rike-blob-3" />
      </div>

      <div className="rike-rise relative z-10 grid w-full max-w-[68rem] overflow-hidden rounded-[2rem] border border-border bg-surface/85 shadow-[var(--shadow-panel)] backdrop-blur-xl lg:grid-cols-[1.02fr_1fr]">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 z-20 h-[2px] bg-gradient-to-r from-accent via-accent-2 to-accent-violet opacity-70"
        />
        {/* Desktop brand panel */}
        <aside className="rike-auth-brand relative hidden flex-col justify-between overflow-hidden p-10 text-white lg:flex">
          <div aria-hidden="true" className="rike-auth-grid pointer-events-none absolute inset-0" />
          <span aria-hidden="true" className="rike-brand-orb rike-brand-orb-1" />
          <span aria-hidden="true" className="rike-brand-orb rike-brand-orb-2" />

          <Link
            href="/login"
            className="relative inline-flex w-fit items-center gap-2 rounded-2xl bg-white px-3 py-2 shadow-lg transition-transform hover:-translate-y-0.5"
          >
            <LogoMark size={22} />
            <span className="text-[0.95rem] font-extrabold tracking-tight text-[#2b2823]">
              RIKE<span className="text-[#0f8268]">-AI</span>
            </span>
          </Link>

          <div className="relative">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-white/85 backdrop-blur">
              <Sparkles size={12} aria-hidden="true" />
              {dict.liveMode}
            </span>
            <h2 className="mt-5 max-w-sm text-[2rem] font-extrabold leading-[1.18] tracking-tight">
              {dict.authHeroTitle}
            </h2>
            <ul className="mt-7 space-y-3.5">
              {points.map((point) => (
                <li
                  key={point.text}
                  className="flex items-start gap-3 text-[13px] leading-relaxed text-white/85"
                >
                  <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/10 text-white">
                    <point.icon size={14} aria-hidden="true" />
                  </span>
                  <span className="pt-1">{point.text}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="relative flex items-center justify-between gap-2 text-xs text-white/65">
            <p>
              {dict.modelName} · {dict.tagline}
            </p>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-white/80">
              <span className="h-1.5 w-1.5 rounded-full bg-[#7ef0d0]" aria-hidden="true" />
              {dict.liveMode}
            </span>
          </div>
        </aside>

        {/* Form side */}
        <section className="relative flex flex-col justify-center overflow-hidden px-5 py-8 sm:px-10 sm:py-12">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -right-20 -top-24 h-56 w-56 rounded-full bg-accent/12 blur-3xl"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-28 -left-20 h-60 w-60 rounded-full bg-accent-violet/10 blur-3xl"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 hidden w-px bg-gradient-to-b from-transparent via-accent/25 to-transparent lg:block"
          />

          <div className="relative mb-6 flex items-center justify-between lg:hidden">
            <a
              href="/login"
              className="inline-flex transition-transform duration-200 hover:-translate-y-0.5 active:scale-95"
            >
              <LogoMark size={24} />
              <span className="ml-2 text-[0.95rem] font-extrabold tracking-tight text-fg">
                RIKE<span className="rike-grad-text">-AI</span>
              </span>
            </a>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-bg/60 px-2.5 py-1 text-[11px] font-medium text-muted">
              <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
              {dict.liveMode}
            </span>
          </div>

          <div className="rike-rise relative" style={{ animationDelay: "90ms" }}>
            <span className="mb-4 inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-accent via-accent to-accent-2 text-accent-fg shadow-[0_14px_28px_-14px_color-mix(in_srgb,var(--accent)_85%,transparent)]">
              <Sparkles size={19} aria-hidden="true" />
            </span>
            <h1 className="text-[1.6rem] font-extrabold leading-tight tracking-tight text-fg">
              {title}
            </h1>
            {subtitle && <p className="mt-1.5 text-sm leading-relaxed text-muted">{subtitle}</p>}
            <div className="mt-6">{children}</div>
            {footer && <div className="mt-6 text-center text-sm text-muted">{footer}</div>}
          </div>

          <p className="relative mt-8 text-center text-[11px] leading-relaxed text-subtle">
            {dict.tagline} · {dict.liveModeHint}
          </p>
        </section>
      </div>
    </div>
  );
}

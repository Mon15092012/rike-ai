import { cn } from "@/lib/utils";

export function LogoMark({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size, borderRadius: Math.max(6, Math.round(size * 0.28)) }}
      className={cn(
        "inline-flex shrink-0 items-center justify-center bg-[linear-gradient(135deg,var(--accent),var(--accent-violet)_55%,var(--accent-2))] text-accent-fg",
        className,
      )}
    >
      <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <g stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
          <path d="M9 18v-3" />
          <path d="M13.6 20.5v-8.5" />
          <path d="M18.2 23V9" />
          <path d="M22.8 18.5v-4.5" />
        </g>
      </svg>
    </span>
  );
}

export function LogoWordmark({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <LogoMark size={22} />
      <span className="text-[0.95rem] font-extrabold tracking-tight text-fg">
        RIKE<span className="rike-grad-text">-AI</span>
      </span>
    </span>
  );
}

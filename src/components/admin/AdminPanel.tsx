"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  ArrowLeft,
  Ban,
  Bot,
  Check,
  CheckCircle2,
  ChevronDown,
  CreditCard,
  Image as ImageIcon,
  LayoutDashboard,
  Megaphone,
  Paperclip,
  Plus,
  Power,
  Save,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Star,
  Trash2,
  UserPlus,
  Users,
  Volume2,
} from "lucide-react";
import { useAuth } from "@/lib/auth/AuthProvider";
import { useAuthDict } from "@/lib/auth/useAuthDict";
import type { AiModel, AppControl, Plan } from "@/lib/control/types";
import { DEFAULT_CONTROL } from "@/lib/control/types";
import { cn } from "@/lib/utils";
import { LogoMark } from "@/components/Logo";

type Tab = "overview" | "users" | "models" | "plans" | "control" | "telemetry";

interface TelemetryEventRow {
  id: string;
  recordedAt: string;
  outcome: string;
  modelVersion: string | null;
  durationMs: number;
  firstTokenMs: number | null;
  deltaCount: number;
  promptTokens: number | null;
  completionTokens: number | null;
  errorCode: string | null;
}

interface TelemetrySnapshot {
  requestCount: number;
  errorCount: number;
  queueDepth: number;
  latencyMsP50: number | null;
  firstTokenMsP50: number | null;
  promptTokensTotal: number;
  completionTokensTotal: number;
  modelVersions: string[];
  rssBytes: number;
  heapUsedBytes: number;
  alerts: Array<{ id: string; message: string }>;
  cost: {
    hostedInferencePrice: null;
    unitPrice: null;
    localOllamaRequests: number;
    byModel: Array<{ modelVersion: string; requestCount: number }>;
  };
  recent: TelemetryEventRow[];
}

interface AdminUserRow {
  id: string;
  email: string;
  name: string;
  createdAt: string;
  lastSignInAt: string | null;
  banned: boolean;
  role: "user" | "admin" | "super_admin";
  isProtected: boolean;
  planId: string | null;
  planSlug: string;
  planName: string;
  priceMonthly: number;
  currency: string;
}

interface Overview {
  userCount: number;
  superAdminCount: number;
  enabledModelCount: number;
  modelCount: number;
  planCounts: Record<string, number>;
  plans: Plan[];
}

const GRADIENTS = [
  "from-accent to-accent-2",
  "from-accent-2 to-accent-violet",
  "from-accent-3 to-accent",
  "from-accent-violet to-accent-2",
];

const CARD =
  "rounded-2xl border border-border bg-surface shadow-[var(--shadow-soft)] transition-all duration-200";

async function readError(response: Response): Promise<string> {
  const body = (await response.json().catch(() => null)) as {
    error?: string | { message?: string };
  } | null;
  if (typeof body?.error === "string") return body.error;
  return body?.error?.message || "Request failed.";
}

function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative h-6 w-11 shrink-0 rounded-full border transition-colors duration-200",
        checked
          ? "border-transparent bg-gradient-to-r from-accent to-accent-2"
          : "border-border bg-surface-2",
      )}
    >
      <span
        className={cn(
          "absolute top-0.5 h-[18px] w-[18px] rounded-full bg-white shadow transition-transform duration-200",
          checked ? "translate-x-[22px]" : "translate-x-0.5",
        )}
      />
    </button>
  );
}

interface SelectOption {
  value: string;
  label: string;
}

function Select({
  value,
  options,
  onChange,
  ariaLabel,
  className,
}: {
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  ariaLabel: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{
    left: number;
    width: number;
    top?: number;
    bottom?: number;
  } | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const selected = options.find((option) => option.value === value);

  const close = useCallback(() => setOpen(false), []);

  useLayoutEffect(() => {
    if (!open) return;
    const rect = buttonRef.current?.getBoundingClientRect();
    if (!rect) return;
    const width = Math.max(rect.width, 148);
    const height = options.length * 36 + 14;
    const openUp = rect.bottom + height + 10 > window.innerHeight && rect.top > height + 10;
    const left = Math.min(Math.max(rect.left, 8), Math.max(8, window.innerWidth - width - 8));
    setPos(
      openUp
        ? { left, width, bottom: window.innerHeight - rect.top + 6 }
        : { left, width, top: rect.bottom + 6 },
    );
  }, [open, options.length]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (buttonRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      close();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    const onScroll = () => close();
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", onScroll);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", onScroll);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [open, close]);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className={cn(
          "inline-flex items-center justify-between gap-2 rounded-xl border bg-gradient-to-b px-2.5 py-1.5 text-xs font-semibold text-fg shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-accent/50",
          open
            ? "border-accent from-accent-soft to-surface shadow-[0_8px_20px_-12px_color-mix(in_srgb,var(--accent)_70%,transparent)]"
            : "border-border from-surface to-surface/60",
          className,
        )}
      >
        <span className="truncate">{selected?.label ?? value}</span>
        <ChevronDown
          size={13}
          aria-hidden="true"
          className={cn(
            "shrink-0 text-muted transition-transform duration-200",
            open && "rotate-180 text-accent",
          )}
        />
      </button>
      {open && pos && (
        <div
          ref={menuRef}
          role="listbox"
          aria-label={ariaLabel}
          className="rike-pop-in fixed z-50 rounded-xl border border-border bg-surface p-1.5 shadow-[var(--shadow-panel)]"
          style={{ left: pos.left, width: pos.width, top: pos.top, bottom: pos.bottom }}
        >
          {options.map((option) => {
            const active = option.value === value;
            return (
              <button
                key={option.value}
                type="button"
                role="option"
                aria-selected={active}
                onClick={() => {
                  close();
                  if (!active) onChange(option.value);
                }}
                className={cn(
                  "flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors duration-150",
                  active
                    ? "bg-accent-soft font-semibold text-accent"
                    : "font-medium text-fg hover:bg-accent-soft/60 hover:text-accent",
                )}
              >
                <span className="truncate">{option.label}</span>
                {active && <Check size={13} aria-hidden="true" className="shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </>
  );
}

function IconChip({
  children,
  gradient = GRADIENTS[0],
  className,
}: {
  children: ReactNode;
  gradient?: string;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br text-white shadow-sm",
        gradient,
        className,
      )}
      aria-hidden="true"
    >
      {children}
    </span>
  );
}

export default function AdminPanel() {
  const { dict } = useAuthDict();
  const { isSuperAdmin, loading } = useAuth();
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("overview");
  const [error, setError] = useState<string | null>(null);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [models, setModels] = useState<AiModel[]>([]);
  const [control, setControl] = useState<AppControl>(DEFAULT_CONTROL);
  const [telemetry, setTelemetry] = useState<TelemetrySnapshot | null>(null);
  const [query, setQuery] = useState("");
  const [modelName, setModelName] = useState("");
  const [planName, setPlanName] = useState("");
  const [planPrice, setPlanPrice] = useState("0");
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!loading && !isSuperAdmin) router.replace("/");
  }, [isSuperAdmin, loading, router]);

  const load = useCallback(async () => {
    const [overviewRes, usersRes, modelsRes, plansRes, controlRes, telemetryRes] =
      await Promise.all([
        fetch("/api/admin/overview"),
        fetch("/api/admin/users"),
        fetch("/api/admin/models"),
        fetch("/api/admin/plans"),
        fetch("/api/admin/control"),
        fetch("/api/admin/telemetry"),
      ]);
    if (telemetryRes.ok) {
      setTelemetry((await telemetryRes.json()) as TelemetrySnapshot);
    }
    if (!overviewRes.ok) {
      setError(overviewRes.status === 503 ? dict.adminMissingTables : await readError(overviewRes));
      return;
    }
    setError(null);
    setOverview((await overviewRes.json()) as Overview);
    if (usersRes.ok) {
      const payload = (await usersRes.json()) as { users: AdminUserRow[]; plans: Plan[] };
      setUsers(payload.users);
    }
    if (modelsRes.ok) {
      const payload = (await modelsRes.json()) as { models: AiModel[] };
      setModels(payload.models);
    }
    if (plansRes.ok) {
      const payload = (await plansRes.json()) as { plans: Plan[] };
      setPlans(payload.plans);
    }
    if (controlRes.ok) {
      const payload = (await controlRes.json()) as { control: AppControl };
      setControl(payload.control);
    }
  }, [dict.adminMissingTables]);

  useEffect(() => {
    if (!isSuperAdmin) return;
    let cancelled = false;
    void (async () => {
      await load();
      if (cancelled) return;
    })();
    return () => {
      cancelled = true;
    };
  }, [isSuperAdmin, load]);

  const filteredUsers = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (user) =>
        user.email.toLowerCase().includes(q) ||
        user.name.toLowerCase().includes(q) ||
        user.planName.toLowerCase().includes(q),
    );
  }, [query, users]);

  const patchUser = async (userId: string, patch: Record<string, unknown>) => {
    const response = await fetch("/api/admin/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, ...patch }),
    });
    if (!response.ok) setError(await readError(response));
    else await load();
  };

  const tabs: { id: Tab; label: string; icon: typeof Users }[] = [
    { id: "overview", label: dict.adminOverview, icon: LayoutDashboard },
    { id: "users", label: dict.adminUsers, icon: Users },
    { id: "models", label: dict.adminModels, icon: Bot },
    { id: "plans", label: dict.adminPlans, icon: CreditCard },
    { id: "control", label: dict.adminControl, icon: SlidersHorizontal },
    { id: "telemetry", label: dict.adminTelemetry, icon: Activity },
  ];

  if (loading || !isSuperAdmin) {
    return (
      <div
        className="flex min-h-dvh items-center justify-center bg-bg"
        role="status"
        aria-live="polite"
      >
        <span className="rike-spinner text-accent" aria-hidden="true" />
        <span className="sr-only">Loading…</span>
      </div>
    );
  }

  const statusCards = [
    {
      key: "maintenanceMode" as const,
      label: dict.adminMaintenance,
      icon: Power,
      on: control.maintenanceMode,
      gradient: "from-danger to-accent-3",
    },
    {
      key: "signupEnabled" as const,
      label: dict.adminSignup,
      icon: UserPlus,
      on: control.signupEnabled,
      gradient: GRADIENTS[0],
    },
    {
      key: "voiceEnabled" as const,
      label: dict.adminVoice,
      icon: Volume2,
      on: control.voiceEnabled,
      gradient: GRADIENTS[1],
    },
    {
      key: "attachmentsEnabled" as const,
      label: dict.adminAttachments,
      icon: Paperclip,
      on: control.attachmentsEnabled,
      gradient: GRADIENTS[2],
    },
  ];

  return (
    <div className="relative min-h-dvh overflow-hidden bg-bg text-fg">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <span className="rike-blob rike-blob-1" />
        <span className="rike-blob rike-blob-2" />
        <span className="rike-blob rike-blob-3" />
      </div>

      <header className="sticky top-0 z-20 border-b border-border/60 bg-bg/80 backdrop-blur-xl">
        <div className="mx-auto flex w-full max-w-6xl items-center gap-3 px-4 py-3 sm:px-6">
          <Link
            href="/"
            className="inline-flex items-center gap-2.5 transition-transform duration-200 hover:-translate-y-0.5"
          >
            <LogoMark size={32} />
            <span className="leading-tight">
              <span className="block text-[10px] font-semibold uppercase tracking-[0.18em] text-subtle">
                RIKE-AI
              </span>
              <span className="block text-[15px] font-bold tracking-tight">{dict.adminTitle}</span>
            </span>
          </Link>
          <span className="ml-auto hidden items-center gap-1.5 rounded-full border border-accent/30 bg-accent-soft px-2.5 py-1 text-[11px] font-semibold text-accent sm:inline-flex">
            <ShieldCheck size={13} aria-hidden="true" />
            {dict.authSuperAdmin}
          </span>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-fg shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-accent/50 hover:text-accent"
          >
            <ArrowLeft size={14} aria-hidden="true" />
            {dict.adminBack}
          </Link>
        </div>
      </header>

      <div className="relative z-10 mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 pb-14 pt-5 sm:px-6">
        <nav
          aria-label={dict.adminTitle}
          className="rike-rise flex flex-wrap gap-1.5 rounded-2xl border border-border bg-surface/85 p-1.5 shadow-[var(--shadow-soft)] backdrop-blur"
        >
          {tabs.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "inline-flex items-center gap-2 rounded-xl px-3 py-2 text-[13px] font-semibold transition-all duration-200",
                  active
                    ? "bg-gradient-to-r from-accent to-accent-2 text-accent-fg shadow-[0_10px_20px_-12px_color-mix(in_srgb,var(--accent)_75%,transparent)]"
                    : "text-muted hover:-translate-y-0.5 hover:bg-surface-2 hover:text-fg",
                )}
              >
                <Icon size={15} aria-hidden="true" />
                {item.label}
              </button>
            );
          })}
        </nav>

        {error && (
          <p
            className="rike-pop-in rounded-xl border border-danger/30 bg-danger-soft px-3 py-2 text-sm text-danger"
            role="alert"
          >
            {error}
          </p>
        )}

        <div key={tab} className="rike-page-enter flex flex-col gap-4">
          {tab === "overview" && overview && (
            <>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Stat
                  label={dict.adminUserCount}
                  value={String(overview.userCount)}
                  icon={<Users size={17} />}
                  gradient={GRADIENTS[0]}
                />
                <Stat
                  label={dict.adminEnabledModels}
                  value={`${overview.enabledModelCount}/${overview.modelCount}`}
                  icon={<Bot size={17} />}
                  gradient={GRADIENTS[1]}
                />
                <Stat
                  label={dict.authSuperAdmin}
                  value={String(overview.superAdminCount)}
                  icon={<ShieldCheck size={17} />}
                  gradient={GRADIENTS[2]}
                />
                <Stat
                  label={dict.adminPlans}
                  value={String(overview.plans.length)}
                  icon={<CreditCard size={17} />}
                  gradient={GRADIENTS[3]}
                />
              </div>

              <div className="grid gap-4 lg:grid-cols-[1.15fr_1fr]">
                <section className={cn(CARD, "p-4 sm:p-5")}>
                  <div className="flex items-center gap-2.5">
                    <IconChip gradient={GRADIENTS[0]}>
                      <Sparkles size={16} />
                    </IconChip>
                    <h2 className="text-sm font-bold tracking-tight">{dict.adminPlans}</h2>
                  </div>
                  <ul className="mt-4 space-y-3.5">
                    {overview.plans.map((plan, index) => {
                      const count = overview.planCounts[plan.slug] ?? 0;
                      const share =
                        overview.userCount > 0 ? Math.round((count / overview.userCount) * 100) : 0;
                      return (
                        <li key={plan.id}>
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="inline-flex items-center gap-2 font-semibold text-fg">
                              <span
                                className={cn(
                                  "h-2 w-2 rounded-full bg-gradient-to-br",
                                  GRADIENTS[index % GRADIENTS.length],
                                )}
                                aria-hidden="true"
                              />
                              {plan.name}
                              <span className="font-normal text-subtle">
                                · {plan.priceMonthly} {plan.currency}
                              </span>
                            </span>
                            <span className="text-muted">
                              {count} · {share}%
                            </span>
                          </div>
                          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
                            <div
                              className={cn(
                                "h-full rounded-full bg-gradient-to-r transition-all duration-700",
                                GRADIENTS[index % GRADIENTS.length],
                              )}
                              style={{ width: `${share}%` }}
                            />
                          </div>
                        </li>
                      );
                    })}
                    {overview.plans.length === 0 && (
                      <li className="text-xs text-subtle">{dict.adminMissingTables}</li>
                    )}
                  </ul>
                </section>

                <section className={cn(CARD, "p-4 sm:p-5")}>
                  <div className="flex items-center gap-2.5">
                    <IconChip gradient={GRADIENTS[1]}>
                      <Activity size={16} />
                    </IconChip>
                    <h2 className="text-sm font-bold tracking-tight">{dict.adminControl}</h2>
                  </div>
                  <ul className="mt-4 grid gap-2.5 sm:grid-cols-2">
                    {statusCards.map((item) => (
                      <li
                        key={item.key}
                        className="flex items-center gap-2.5 rounded-xl border border-border bg-bg/60 px-3 py-2.5"
                      >
                        <IconChip gradient={item.gradient} className="h-8 w-8 rounded-lg">
                          <item.icon size={14} />
                        </IconChip>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-semibold text-fg">{item.label}</p>
                          <p
                            className={cn(
                              "text-[11px] font-medium",
                              item.on ? "text-accent" : "text-subtle",
                            )}
                          >
                            {item.on ? dict.adminEnabled : "—"}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>
              </div>
            </>
          )}

          {tab === "overview" && !overview && !error && (
            <div className="flex items-center justify-center gap-2 rounded-2xl border border-border bg-surface p-10 text-sm text-muted">
              <span className="rike-spinner text-accent" aria-hidden="true" />
              Loading…
            </div>
          )}

          {tab === "users" && (
            <div className={cn(CARD, "overflow-hidden")}>
              <div className="flex flex-wrap items-center gap-3 border-b border-border p-3">
                <div className="relative min-w-[12rem] flex-1">
                  <Search
                    size={15}
                    className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-subtle"
                    aria-hidden="true"
                  />
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={dict.adminSearchUsers}
                    aria-label={dict.adminSearchUsers}
                    className="rike-input py-2 pl-10"
                  />
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-2 px-2.5 py-1 text-[11px] font-semibold text-muted">
                  <Users size={13} aria-hidden="true" />
                  {filteredUsers.length} / {users.length}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="min-w-full text-left text-sm">
                  <thead className="bg-surface-2/70 text-[11px] uppercase tracking-wider text-subtle">
                    <tr>
                      <th className="px-4 py-2.5">{dict.authEmail}</th>
                      <th className="px-3 py-2.5">{dict.adminPlan}</th>
                      <th className="px-3 py-2.5">{dict.adminPrice}</th>
                      <th className="px-3 py-2.5">{dict.adminRole}</th>
                      <th className="px-3 py-2.5">{dict.adminLastSignIn}</th>
                      <th className="px-3 py-2.5" />
                    </tr>
                  </thead>
                  <tbody>
                    {filteredUsers.map((user, index) => {
                      const displayName = user.name || user.email || user.id;
                      const initial = displayName.charAt(0).toUpperCase();
                      const gradient = GRADIENTS[index % GRADIENTS.length];
                      return (
                        <tr
                          key={user.id}
                          className={cn(
                            "border-t border-border transition-colors hover:bg-accent-soft/30",
                            user.isProtected && "bg-accent-soft/20",
                            user.banned && "opacity-70",
                          )}
                        >
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2.5">
                              <span
                                className={cn(
                                  "flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br text-xs font-bold text-white shadow-sm",
                                  gradient,
                                )}
                                aria-hidden="true"
                              >
                                {initial}
                              </span>
                              <div className="min-w-0">
                                <p className="truncate font-semibold text-fg">
                                  {user.email || "—"}
                                </p>
                                <p className="truncate text-[11px] text-subtle">
                                  {user.name || user.id}
                                </p>
                                {user.banned && (
                                  <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-danger-soft px-1.5 py-0.5 text-[10px] font-semibold text-danger">
                                    <Ban size={10} aria-hidden="true" />
                                    {dict.adminBanned}
                                  </span>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="px-3 py-3">
                            <Select
                              value={user.planId ?? ""}
                              options={plans.map((plan) => ({ value: plan.id, label: plan.name }))}
                              onChange={(value) => void patchUser(user.id, { planId: value })}
                              ariaLabel={dict.adminPlan}
                              className="min-w-[6rem]"
                            />
                          </td>
                          <td className="px-3 py-3 text-xs font-medium text-muted">
                            {user.priceMonthly} {user.currency}
                          </td>
                          <td className="px-3 py-3">
                            {user.isProtected ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-accent to-accent-2 px-2 py-1 text-[10px] font-bold text-accent-fg shadow-sm">
                                <ShieldCheck size={11} aria-hidden="true" />
                                {dict.authSuperAdmin}
                              </span>
                            ) : user.role === "admin" ? (
                              <span className="inline-flex items-center gap-1 rounded-full border border-accent-2/40 bg-accent-2/10 px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-accent-2">
                                admin
                              </span>
                            ) : (
                              <Select
                                value={user.role}
                                options={[
                                  { value: "user", label: "user" },
                                  { value: "admin", label: "admin" },
                                ]}
                                onChange={(value) => void patchUser(user.id, { role: value })}
                                ariaLabel={dict.adminRole}
                                className="min-w-[5.5rem]"
                              />
                            )}
                          </td>
                          <td className="px-3 py-3 text-xs text-muted">
                            {user.lastSignInAt ? new Date(user.lastSignInAt).toLocaleString() : "—"}
                          </td>
                          <td className="px-3 py-3 text-right">
                            {!user.isProtected && (
                              <button
                                type="button"
                                onClick={() => void patchUser(user.id, { banned: !user.banned })}
                                className={cn(
                                  "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-all duration-200 hover:-translate-y-0.5",
                                  user.banned
                                    ? "border-accent/40 bg-accent-soft text-accent hover:bg-accent hover:text-accent-fg"
                                    : "border-danger/30 bg-danger-soft text-danger hover:bg-danger hover:text-white",
                                )}
                              >
                                {user.banned ? (
                                  <CheckCircle2 size={12} aria-hidden="true" />
                                ) : (
                                  <Ban size={12} aria-hidden="true" />
                                )}
                                {user.banned ? dict.adminUnban : dict.adminBan}
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                    {filteredUsers.length === 0 && (
                      <tr>
                        <td colSpan={6} className="px-4 py-10 text-center text-sm text-subtle">
                          {dict.noResults}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === "models" && (
            <div className="space-y-3">
              <form
                className={cn(CARD, "flex flex-wrap items-center gap-2 p-3")}
                onSubmit={async (e) => {
                  e.preventDefault();
                  const response = await fetch("/api/admin/models", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ name: modelName }),
                  });
                  if (!response.ok) setError(await readError(response));
                  else {
                    setModelName("");
                    await load();
                  }
                }}
              >
                <IconChip gradient={GRADIENTS[1]}>
                  <Plus size={16} />
                </IconChip>
                <input
                  value={modelName}
                  onChange={(e) => setModelName(e.target.value)}
                  placeholder={dict.adminAddModel}
                  aria-label={dict.adminAddModel}
                  className="rike-input min-w-[12rem] flex-1 py-2"
                />
                <button
                  type="submit"
                  className="rike-cta inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-semibold text-accent-fg shadow-[var(--shadow-soft)] hover:-translate-y-0.5"
                >
                  <Plus size={15} aria-hidden="true" />
                  {dict.adminAddModel}
                </button>
              </form>
              <ul className="space-y-2.5">
                {models.map((model, index) => (
                  <li key={model.id} className={cn(CARD, "p-3.5 hover:-translate-y-0.5")}>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <IconChip gradient={GRADIENTS[index % GRADIENTS.length]}>
                        <Bot size={16} />
                      </IconChip>
                      <div className="min-w-0 flex-1">
                        <p className="flex items-center gap-2 font-semibold">
                          <span className="truncate">{model.name}</span>
                          {model.isDefault && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-accent-3 to-accent px-2 py-0.5 text-[10px] font-bold text-accent-fg shadow-sm">
                              <Star size={10} aria-hidden="true" />
                              {dict.adminDefault}
                            </span>
                          )}
                        </p>
                        <p className="mt-0.5 truncate text-xs text-muted">
                          {model.description || model.slug}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="inline-flex items-center gap-1.5 text-xs text-muted">
                          <Toggle
                            checked={model.enabled}
                            label={`${dict.adminEnabled}: ${model.name}`}
                            onChange={async (value) => {
                              await fetch("/api/admin/models", {
                                method: "PATCH",
                                headers: { "Content-Type": "application/json" },
                                body: JSON.stringify({ id: model.id, enabled: value }),
                              });
                              await load();
                            }}
                          />
                          {dict.adminEnabled}
                        </span>
                        {!model.isDefault && (
                          <button
                            type="button"
                            onClick={async () => {
                              await fetch("/api/admin/models", {
                                method: "PATCH",
                                headers: { "Content-Type": "application/json" },
                                body: JSON.stringify({
                                  id: model.id,
                                  isDefault: true,
                                  enabled: true,
                                }),
                              });
                              await load();
                            }}
                            className="rounded-full border border-border px-2.5 py-1 text-[11px] font-semibold text-muted transition-colors hover:border-accent/50 hover:bg-accent-soft hover:text-accent"
                          >
                            {dict.adminDefault}
                          </button>
                        )}
                        <Select
                          value={model.minPlanSlug}
                          options={plans.map((plan) => ({ value: plan.slug, label: plan.name }))}
                          ariaLabel={dict.adminMinPlan}
                          onChange={async (value) => {
                            await fetch("/api/admin/models", {
                              method: "PATCH",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({ id: model.id, minPlanSlug: value }),
                            });
                            await load();
                          }}
                          className="min-w-[6rem]"
                        />
                        {!model.isDefault && (
                          <button
                            type="button"
                            aria-label={`${dict.delete}: ${model.name}`}
                            onClick={async () => {
                              await fetch(`/api/admin/models?id=${encodeURIComponent(model.id)}`, {
                                method: "DELETE",
                              });
                              await load();
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-danger/30 bg-danger-soft px-2 py-1.5 text-[11px] font-semibold text-danger transition-colors hover:bg-danger hover:text-white"
                          >
                            <Trash2 size={12} aria-hidden="true" />
                            {dict.deleteConfirm}
                          </button>
                        )}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {tab === "plans" && (
            <div className="space-y-3">
              <form
                className={cn(CARD, "flex flex-wrap items-center gap-2 p-3")}
                onSubmit={async (e) => {
                  e.preventDefault();
                  const response = await fetch("/api/admin/plans", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ name: planName, priceMonthly: Number(planPrice) || 0 }),
                  });
                  if (!response.ok) setError(await readError(response));
                  else {
                    setPlanName("");
                    setPlanPrice("0");
                    await load();
                  }
                }}
              >
                <IconChip gradient={GRADIENTS[2]}>
                  <Plus size={16} />
                </IconChip>
                <input
                  value={planName}
                  onChange={(e) => setPlanName(e.target.value)}
                  placeholder={dict.adminAddPlan}
                  aria-label={dict.adminAddPlan}
                  className="rike-input min-w-[10rem] flex-1 py-2"
                />
                <input
                  value={planPrice}
                  onChange={(e) => setPlanPrice(e.target.value)}
                  placeholder={dict.adminPrice}
                  aria-label={dict.adminPrice}
                  className="rike-input w-28 py-2"
                />
                <button
                  type="submit"
                  className="rike-cta inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-semibold text-accent-fg shadow-[var(--shadow-soft)] hover:-translate-y-0.5"
                >
                  <Plus size={15} aria-hidden="true" />
                  {dict.adminAddPlan}
                </button>
              </form>
              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {plans.map((plan, index) => (
                  <li
                    key={plan.id}
                    className={cn(CARD, "relative overflow-hidden p-4 hover:-translate-y-0.5")}
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        "absolute inset-x-0 top-0 h-1 bg-gradient-to-r",
                        GRADIENTS[index % GRADIENTS.length],
                      )}
                    />
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate font-semibold">{plan.name}</p>
                        <p className="text-xs text-muted">{plan.slug}</p>
                      </div>
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 text-[10px] font-bold",
                          plan.isActive
                            ? "bg-accent-soft text-accent"
                            : "border border-border text-subtle",
                        )}
                      >
                        {plan.isActive ? dict.adminEnabled : "—"}
                      </span>
                    </div>
                    <div className="mt-4 flex items-center gap-2">
                      <input
                        defaultValue={plan.priceMonthly}
                        type="number"
                        aria-label={`${plan.name} ${dict.adminPrice}`}
                        className="rike-input w-24 py-1.5 text-sm"
                        onBlur={async (e) => {
                          await fetch("/api/admin/plans", {
                            method: "PATCH",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({
                              id: plan.id,
                              priceMonthly: Number(e.target.value) || 0,
                            }),
                          });
                          await load();
                        }}
                      />
                      <span className="text-xs font-medium text-muted">{plan.currency}</span>
                      <span className="ml-auto inline-flex items-center gap-1.5 text-xs text-muted">
                        <Toggle
                          checked={plan.isActive}
                          label={`${dict.adminEnabled}: ${plan.name}`}
                          onChange={async (value) => {
                            await fetch("/api/admin/plans", {
                              method: "PATCH",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({ id: plan.id, isActive: value }),
                            });
                            await load();
                          }}
                        />
                        {dict.adminEnabled}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {tab === "control" && (
            <form
              className={cn(CARD, "space-y-4 p-4 sm:p-5")}
              onSubmit={async (e) => {
                e.preventDefault();
                setSaved(false);
                const response = await fetch("/api/admin/control", {
                  method: "PATCH",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify(control),
                });
                if (!response.ok) setError(await readError(response));
                else {
                  await load();
                  setSaved(true);
                  window.setTimeout(() => setSaved(false), 2000);
                }
              }}
            >
              <div className="grid gap-2.5 sm:grid-cols-2">
                {(
                  [
                    ["maintenanceMode", dict.adminMaintenance, Power, "from-danger to-accent-3"],
                    ["signupEnabled", dict.adminSignup, UserPlus, GRADIENTS[0]],
                    ["voiceEnabled", dict.adminVoice, Volume2, GRADIENTS[1]],
                    ["attachmentsEnabled", dict.adminAttachments, Paperclip, GRADIENTS[2]],
                    ["pasteImagesEnabled", dict.adminPaste, ImageIcon, GRADIENTS[3]],
                  ] as const
                ).map(([key, label, Icon, gradient]) => (
                  <div
                    key={key}
                    className="flex items-center justify-between gap-3 rounded-xl border border-border bg-bg/60 px-3 py-2.5"
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <IconChip gradient={gradient} className="h-8 w-8 rounded-lg">
                        <Icon size={14} />
                      </IconChip>
                      <span className="truncate text-sm font-medium text-fg">{label}</span>
                    </span>
                    <Toggle
                      checked={control[key]}
                      label={label}
                      onChange={(value) => setControl((prev) => ({ ...prev, [key]: value }))}
                    />
                  </div>
                ))}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-sm">
                  <span className="text-xs font-semibold text-muted">{dict.adminMaxFiles}</span>
                  <input
                    type="number"
                    value={control.maxAttachments}
                    onChange={(e) =>
                      setControl((prev) => ({
                        ...prev,
                        maxAttachments: Number(e.target.value) || 1,
                      }))
                    }
                    className="rike-input mt-1.5 py-2"
                  />
                </label>
                <label className="block text-sm">
                  <span className="text-xs font-semibold text-muted">{dict.adminMaxMb}</span>
                  <input
                    type="number"
                    value={control.maxAttachmentMb}
                    onChange={(e) =>
                      setControl((prev) => ({
                        ...prev,
                        maxAttachmentMb: Number(e.target.value) || 1,
                      }))
                    }
                    className="rike-input mt-1.5 py-2"
                  />
                </label>
              </div>

              <label className="block text-sm">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-muted">
                  <Megaphone size={13} aria-hidden="true" />
                  {dict.adminAnnouncement}
                </span>
                <textarea
                  value={control.announcement}
                  onChange={(e) =>
                    setControl((prev) => ({ ...prev, announcement: e.target.value }))
                  }
                  className="rike-input mt-1.5 min-h-[5rem] py-2"
                />
              </label>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="submit"
                  className="rike-cta inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold text-accent-fg shadow-[var(--shadow-soft)] hover:-translate-y-0.5"
                >
                  <Save size={15} aria-hidden="true" />
                  {dict.adminSave}
                </button>
                {saved && (
                  <span
                    className="rike-pop-in inline-flex items-center gap-1.5 rounded-full bg-accent-soft px-2.5 py-1 text-xs font-semibold text-accent"
                    role="status"
                  >
                    <CheckCircle2 size={13} aria-hidden="true" />
                    {dict.adminSave}
                  </span>
                )}
              </div>
            </form>
          )}

          {tab === "telemetry" && (
            <div className="flex flex-col gap-4">
              <p className="text-sm text-muted">{dict.adminTelemetryHint}</p>
              {telemetry ? (
                <>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <Stat
                      label={dict.adminRequests}
                      value={String(telemetry.requestCount)}
                      icon={<Activity size={17} />}
                      gradient={GRADIENTS[0]}
                    />
                    <Stat
                      label={dict.adminErrors}
                      value={String(telemetry.errorCount)}
                      icon={<Ban size={17} />}
                      gradient={GRADIENTS[1]}
                    />
                    <Stat
                      label={dict.adminQueue}
                      value={String(telemetry.queueDepth)}
                      icon={<SlidersHorizontal size={17} />}
                      gradient={GRADIENTS[2]}
                    />
                    <Stat
                      label={dict.adminLatency}
                      value={telemetry.latencyMsP50 === null ? "—" : `${telemetry.latencyMsP50} ms`}
                      icon={<Sparkles size={17} />}
                      gradient={GRADIENTS[3]}
                    />
                  </div>
                  <section className={cn(CARD, "p-4 sm:p-5")}>
                    <h2 className="text-sm font-bold tracking-tight">{dict.adminAlerts}</h2>
                    {telemetry.alerts.length === 0 ? (
                      <p className="mt-3 text-sm text-muted">{dict.adminNoAlerts}</p>
                    ) : (
                      <ul className="mt-3 space-y-2">
                        {telemetry.alerts.map((alert) => (
                          <li
                            key={alert.id}
                            className="rounded-xl border border-danger/30 bg-danger-soft px-3 py-2 text-sm text-danger"
                            role="status"
                          >
                            {alert.message}
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                  <section className={cn(CARD, "p-4 sm:p-5")}>
                    <h2 className="text-sm font-bold tracking-tight">{dict.adminCost}</h2>
                    <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
                      <div>
                        <dt className="text-xs font-semibold text-muted">
                          {dict.adminHostedPrice}
                        </dt>
                        <dd>{dict.adminNotRecorded}</dd>
                      </div>
                      <div>
                        <dt className="text-xs font-semibold text-muted">{dict.adminUnitPrice}</dt>
                        <dd>{dict.adminNotRecorded}</dd>
                      </div>
                      <div>
                        <dt className="text-xs font-semibold text-muted">
                          {dict.adminPromptTokens}
                        </dt>
                        <dd>{telemetry.promptTokensTotal}</dd>
                      </div>
                      <div>
                        <dt className="text-xs font-semibold text-muted">
                          {dict.adminCompletionTokens}
                        </dt>
                        <dd>{telemetry.completionTokensTotal}</dd>
                      </div>
                      <div>
                        <dt className="text-xs font-semibold text-muted">{dict.adminFirstToken}</dt>
                        <dd>
                          {telemetry.firstTokenMsP50 === null
                            ? "—"
                            : `${telemetry.firstTokenMsP50} ms`}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs font-semibold text-muted">
                          {dict.adminModelVersions}
                        </dt>
                        <dd>
                          {telemetry.modelVersions.length > 0
                            ? telemetry.modelVersions.join(", ")
                            : "—"}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs font-semibold text-muted">{dict.adminRss}</dt>
                        <dd>{telemetry.rssBytes} B</dd>
                      </div>
                      <div>
                        <dt className="text-xs font-semibold text-muted">{dict.adminHeap}</dt>
                        <dd>{telemetry.heapUsedBytes} B</dd>
                      </div>
                    </dl>
                  </section>
                  <section className={cn(CARD, "overflow-hidden")}>
                    <h2 className="border-b border-border px-4 py-3 text-sm font-bold tracking-tight">
                      {dict.adminRecentEvents}
                    </h2>
                    {telemetry.recent.length === 0 ? (
                      <p className="px-4 py-6 text-sm text-muted">{dict.adminNoEvents}</p>
                    ) : (
                      <ul className="divide-y divide-border">
                        {telemetry.recent.map((event) => (
                          <li key={event.id} className="px-4 py-3 text-sm">
                            <p className="font-semibold">
                              {event.outcome}
                              {event.modelVersion ? ` · ${event.modelVersion}` : ""}
                            </p>
                            <p className="text-xs text-muted">
                              {event.durationMs} ms
                              {event.firstTokenMs !== null
                                ? ` · first ${event.firstTokenMs} ms`
                                : ""}
                              {` · deltas ${event.deltaCount}`}
                              {event.promptTokens !== null ? ` · prompt ${event.promptTokens}` : ""}
                              {event.completionTokens !== null
                                ? ` · completion ${event.completionTokens}`
                                : ""}
                              {event.errorCode ? ` · ${event.errorCode}` : ""}
                            </p>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                </>
              ) : (
                <p className="text-sm text-muted">{dict.adminNoEvents}</p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function Stat({
  label,
  value,
  icon,
  gradient,
}: {
  label: string;
  value: string;
  icon: ReactNode;
  gradient: string;
}) {
  return (
    <div className="group relative overflow-hidden rounded-2xl border border-border bg-surface p-4 shadow-[var(--shadow-soft)] transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[var(--shadow-panel)]">
      <span
        aria-hidden="true"
        className={cn("absolute inset-x-0 top-0 h-1 bg-gradient-to-r", gradient)}
      />
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-subtle">{label}</p>
        <IconChip
          gradient={gradient}
          className="h-8 w-8 rounded-lg transition-transform duration-200 group-hover:scale-110"
        >
          {icon}
        </IconChip>
      </div>
      <p className="mt-2 text-2xl font-bold tracking-tight">{value}</p>
    </div>
  );
}

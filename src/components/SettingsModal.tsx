"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Monitor, Moon, Plus, Sun, Trash2, X } from "lucide-react";
import type { Dict } from "@/lib/i18n";
import type {
  LanguagePreference,
  MemoryItem,
  ResponseStyle,
  Settings,
  ThemePreference,
} from "@/lib/types";
import { cn } from "@/lib/utils";
import { LogoMark } from "./Logo";
import AccountSettings from "./auth/AccountSettings";

interface SettingsModalProps {
  open: boolean;
  dict: Dict;
  settings: Settings;
  memory: MemoryItem[];
  onClose: () => void;
  onUpdate: (patch: Partial<Settings>) => void;
  onAddMemory: (
    text: string,
    consent: boolean,
    sensitiveCategory?: MemoryItem["sensitiveCategory"],
    lawfulBasis?: string,
  ) => void;
  onEditMemory: (
    id: string,
    patch: {
      content?: string;
      consent?: boolean;
      sensitiveCategory?: MemoryItem["sensitiveCategory"];
      lawfulBasis?: string;
    },
  ) => void;
  onDeleteMemory: (id: string) => void;
  onClearMemory: () => void;
}

function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string; icon?: ReactNode }[];
  onChange: (value: T) => void;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="grid gap-1 rounded-xl bg-surface-2 p-1"
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      {options.map((opt) => {
        const selected = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(opt.value)}
            className={cn(
              "flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[13px] font-medium transition-all duration-200",
              selected
                ? "bg-surface text-fg shadow-sm ring-1 ring-border/70"
                : "text-muted hover:text-fg",
            )}
          >
            {opt.icon}
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

function Section({
  id,
  title,
  description,
  children,
}: {
  id: string;
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id}>
      <h3 id={id} className="text-sm font-semibold text-fg">
        {title}
      </h3>
      {description && <p className="mt-0.5 text-xs leading-relaxed text-subtle">{description}</p>}
      <div className="mt-2.5">{children}</div>
    </section>
  );
}

export default function SettingsModal({
  open,
  dict,
  settings,
  memory,
  onClose,
  onUpdate,
  onAddMemory,
  onEditMemory,
  onDeleteMemory,
  onClearMemory,
}: SettingsModalProps) {
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const [memoryDraft, setMemoryDraft] = useState("");
  const [memoryConsent, setMemoryConsent] = useState(false);
  const [sensitiveCategory, setSensitiveCategory] =
    useState<MemoryItem["sensitiveCategory"]>("none");
  const [lawfulBasis, setLawfulBasis] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState("");

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    closeRef.current?.focus();
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const themeOptions: { value: ThemePreference; label: string; icon: ReactNode }[] = [
    { value: "light", label: dict.themeLight, icon: <Sun size={14} /> },
    { value: "dark", label: dict.themeDark, icon: <Moon size={14} /> },
    { value: "system", label: dict.themeSystem, icon: <Monitor size={14} /> },
  ];
  const languageOptions: { value: LanguagePreference; label: string }[] = [
    { value: "auto", label: dict.languageAuto },
    { value: "en", label: dict.languageEnglish },
    { value: "bn", label: dict.languageBangla },
  ];
  const styleOptions: { value: ResponseStyle; label: string }[] = [
    { value: "balanced", label: dict.styleBalanced },
    { value: "concise", label: dict.styleConcise },
    { value: "detailed", label: dict.styleDetailed },
  ];

  return (
    <div
      className="rike-fade-in fixed inset-0 z-[70] flex items-end justify-center bg-[var(--backdrop)] backdrop-blur-[3px] sm:items-center sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="rike-settings-title"
        className="rike-sheet-in flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-border bg-surface shadow-[var(--shadow-panel)] sm:rounded-3xl"
      >
        <div className="flex shrink-0 items-center gap-3 border-b border-border px-5 py-4">
          <LogoMark size={26} />
          <h2 id="rike-settings-title" className="flex-1 text-base font-semibold text-fg">
            {dict.settings}
          </h2>
          <button
            ref={closeRef}
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label={dict.close}
          >
            <X size={18} />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-7 overflow-y-auto px-5 py-5">
          <Section id="set-account" title={dict.authAccount}>
            <AccountSettings dict={dict} />
          </Section>

          <Section id="set-appearance" title={dict.appearance} description={dict.themeDesc}>
            <Segmented
              label={dict.theme}
              value={settings.theme}
              options={themeOptions}
              onChange={(theme) => onUpdate({ theme })}
            />
          </Section>

          <Section id="set-language" title={dict.language} description={dict.languageDesc}>
            <Segmented
              label={dict.language}
              value={settings.language}
              options={languageOptions}
              onChange={(language) => onUpdate({ language })}
            />
          </Section>

          <Section id="set-preferences" title={dict.preferences}>
            <div className="space-y-4">
              <div>
                <label htmlFor="set-name" className="block text-xs font-medium text-muted">
                  {dict.yourName}
                </label>
                <input
                  id="set-name"
                  type="text"
                  value={settings.userName}
                  onChange={(e) => onUpdate({ userName: e.target.value.slice(0, 40) })}
                  placeholder={dict.namePlaceholder}
                  maxLength={40}
                  className="mt-1.5 w-full rounded-xl border border-border bg-bg px-3 py-2 text-sm text-fg outline-none transition-colors placeholder:text-subtle focus:border-accent"
                />
              </div>
              <div>
                <p className="mb-1.5 text-xs font-medium text-muted">{dict.responseStyle}</p>
                <Segmented
                  label={dict.responseStyle}
                  value={settings.responseStyle}
                  options={styleOptions}
                  onChange={(responseStyle) => onUpdate({ responseStyle })}
                />
              </div>
            </div>
          </Section>

          <Section id="set-accessibility" title={dict.accessibility}>
            <div className="space-y-3">
              <label className="flex items-center gap-2.5 text-sm text-fg">
                <input
                  type="checkbox"
                  checked={settings.reduceMotion}
                  onChange={(event) => onUpdate({ reduceMotion: event.target.checked })}
                />
                {dict.reduceMotion}
              </label>
              <label className="flex items-center gap-2.5 text-sm text-fg">
                <input
                  type="checkbox"
                  checked={settings.highContrast}
                  onChange={(event) => onUpdate({ highContrast: event.target.checked })}
                />
                {dict.highContrast}
              </label>
            </div>
          </Section>

          <Section id="set-memory" title={dict.memory} description={dict.memoryDesc}>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!memoryDraft.trim() || !memoryConsent) return;
                if (sensitiveCategory !== "none" && !lawfulBasis.trim()) return;
                onAddMemory(memoryDraft, memoryConsent, sensitiveCategory, lawfulBasis);
                setMemoryDraft("");
                setMemoryConsent(false);
                setSensitiveCategory("none");
                setLawfulBasis("");
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={memoryDraft}
                onChange={(e) => setMemoryDraft(e.target.value)}
                placeholder={dict.memoryPlaceholder}
                aria-label={dict.memoryPlaceholder}
                maxLength={240}
                className="min-w-0 flex-1 rounded-xl border border-border bg-bg px-3 py-2 text-sm text-fg outline-none transition-colors placeholder:text-subtle focus:border-accent"
              />
              <button
                type="submit"
                disabled={
                  !memoryDraft.trim() ||
                  !memoryConsent ||
                  (sensitiveCategory !== "none" && !lawfulBasis.trim())
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-3.5 py-2 text-sm font-semibold text-accent-fg transition-colors hover:bg-accent-hover disabled:opacity-50"
              >
                <Plus size={15} />
                {dict.addMemory}
              </button>
            </form>
            <label className="mt-2.5 flex items-start gap-2 text-xs text-muted">
              <input
                type="checkbox"
                checked={memoryConsent}
                onChange={(e) => setMemoryConsent(e.target.checked)}
                className="mt-0.5"
              />
              <span>{dict.memoryConsent}</span>
            </label>
            <label className="mt-2 block text-xs text-muted">
              {dict.memorySensitiveCategory}
              <select
                value={sensitiveCategory}
                onChange={(e) =>
                  setSensitiveCategory(e.target.value as MemoryItem["sensitiveCategory"])
                }
                className="mt-1 w-full rounded-xl border border-border bg-bg px-3 py-2 text-sm text-fg"
              >
                <option value="none">{dict.memorySensitiveNone}</option>
                <option value="health">{dict.memorySensitiveHealth}</option>
                <option value="religion">{dict.memorySensitiveReligion}</option>
                <option value="politics">{dict.memorySensitivePolitics}</option>
                <option value="sexuality">{dict.memorySensitiveSexuality}</option>
                <option value="ethnicity">{dict.memorySensitiveEthnicity}</option>
                <option value="biometric">{dict.memorySensitiveBiometric}</option>
              </select>
            </label>
            {sensitiveCategory !== "none" && (
              <input
                type="text"
                value={lawfulBasis}
                onChange={(e) => setLawfulBasis(e.target.value)}
                placeholder={dict.memoryLawfulBasis}
                aria-label={dict.memoryLawfulBasis}
                maxLength={240}
                className="mt-2 w-full rounded-xl border border-border bg-bg px-3 py-2 text-sm text-fg outline-none"
              />
            )}

            {memory.length === 0 ? (
              <p className="mt-3 rounded-xl border border-dashed border-border px-3 py-3 text-xs text-subtle">
                {dict.memoryEmpty}
              </p>
            ) : (
              <>
                <ul className="mt-3 max-h-52 space-y-1.5 overflow-y-auto pr-1">
                  {memory.map((item) => (
                    <li key={item.id} className="rounded-xl border border-border bg-bg px-3 py-2">
                      {editingId === item.id ? (
                        <form
                          className="flex gap-2"
                          onSubmit={(e) => {
                            e.preventDefault();
                            onEditMemory(item.id, { content: editingText });
                            setEditingId(null);
                          }}
                        >
                          <input
                            type="text"
                            value={editingText}
                            onChange={(e) => setEditingText(e.target.value)}
                            maxLength={240}
                            className="min-w-0 flex-1 rounded-lg border border-border bg-surface px-2 py-1 text-[13px] text-fg"
                          />
                          <button type="submit" className="text-xs font-medium text-accent">
                            {dict.memorySaveEdit}
                          </button>
                        </form>
                      ) : (
                        <div className="flex items-start gap-2">
                          <span className="min-w-0 flex-1 break-words text-[13px] leading-relaxed text-fg">
                            {item.content}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(item.id);
                              setEditingText(item.content);
                            }}
                            className="text-xs font-medium text-muted hover:text-fg"
                          >
                            {dict.memoryEdit}
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteMemory(item.id)}
                            aria-label={`${dict.memoryDelete}: ${item.content}`}
                            className="icon-btn-sm hover:text-danger"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      )}
                      <p className="mt-1 text-[11px] leading-relaxed text-subtle">
                        {item.provenanceSource} · {dict.memoryConfidence} {item.confidence} ·{" "}
                        {item.createdAt} · {item.updatedAt}
                        {item.sensitiveCategory !== "none"
                          ? ` · ${item.sensitiveCategory} · ${item.lawfulBasis}`
                          : ""}
                      </p>
                      <label className="mt-1 flex items-center gap-2 text-[11px] text-muted">
                        <input
                          type="checkbox"
                          checked={item.consent}
                          onChange={(e) => onEditMemory(item.id, { consent: e.target.checked })}
                        />
                        {dict.memoryConsentKept}
                      </label>
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  onClick={onClearMemory}
                  className="mt-2.5 text-xs font-medium text-danger underline-offset-2 hover:underline"
                >
                  {dict.clearMemory}
                </button>
              </>
            )}
          </Section>
        </div>
      </div>
    </div>
  );
}

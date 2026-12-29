"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Archive,
  ArchiveRestore,
  Check,
  ChevronUp,
  MessageSquare,
  Monitor,
  Moon,
  Pencil,
  Plus,
  LogOut,
  Search,
  Settings as SettingsIcon,
  Shield,
  Sun,
  Trash2,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth/AuthProvider";
import { fill, type Dict, type Locale } from "@/lib/i18n";
import type { Conversation, Settings, ThemePreference } from "@/lib/types";
import { cn, getDateGroup, type DateGroupKey } from "@/lib/utils";
import { LogoWordmark } from "./Logo";

export interface SidebarContentProps {
  dict: Dict;
  locale: Locale;
  conversations: Conversation[];
  activeId: string | null;
  settings: Settings;
  memoryCount: number;
  onSelect: (id: string) => void;
  onNewChat: () => void;
  onRename: (id: string, title: string) => void;
  onDelete: (id: string) => void;
  onArchive: (id: string, archived: boolean) => void;
  onSearch: (query: string, archived: "active" | "archived" | "all") => Promise<string[]>;
  onOpenSettings: () => void;
  onSetTheme: (theme: ThemePreference) => void;
  onCloseMobile?: () => void;
  closeLabel?: string;
  isSuperAdmin?: boolean;
}

const GROUP_ORDER: DateGroupKey[] = ["today", "yesterday", "previous7", "previous30", "older"];

const ROW_TINTS = [
  "from-accent to-accent-2",
  "from-accent-2 to-accent-violet",
  "from-accent-3 to-accent",
  "from-accent-violet to-accent-2",
];

function tintFor(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) hash = (hash * 31 + id.charCodeAt(i)) % 997;
  return ROW_TINTS[hash % ROW_TINTS.length];
}

function ConversationRow({
  conversation,
  active,
  dict,
  onSelect,
  onRename,
  onDelete,
  onArchive,
}: {
  conversation: Conversation;
  active: boolean;
  dict: Dict;
  onSelect: (id: string) => void;
  onRename: (id: string, title: string) => void;
  onDelete: (id: string) => void;
  onArchive: (id: string, archived: boolean) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(conversation.title);
  const [confirming, setConfirming] = useState(false);
  const title = conversation.title || dict.createTitleFallback;
  const tint = tintFor(conversation.id);

  if (confirming) {
    return (
      <li className="rounded-xl border border-border bg-surface px-2.5 py-2">
        <p className="text-xs font-semibold text-fg">{dict.deleteChatTitle}</p>
        <p className="mt-0.5 text-[11px] leading-snug text-subtle">{dict.deleteChatBody}</p>
        <div className="mt-2 flex gap-1.5">
          <button
            type="button"
            onClick={() => {
              setConfirming(false);
              onDelete(conversation.id);
            }}
            className="rounded-lg bg-danger px-2.5 py-1 text-[11px] font-semibold text-bg transition-opacity hover:opacity-90"
          >
            {dict.deleteConfirm}
          </button>
          <button
            type="button"
            onClick={() => setConfirming(false)}
            className="rounded-lg border border-border px-2.5 py-1 text-[11px] font-medium text-muted transition-colors hover:bg-surface-2 hover:text-fg"
          >
            {dict.cancel}
          </button>
        </div>
      </li>
    );
  }

  if (editing) {
    return (
      <li className="py-0.5">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onRename(conversation.id, draft);
            setEditing(false);
          }}
          className="flex items-center gap-1 rounded-xl border border-accent bg-surface px-2 py-1"
        >
          <input
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.stopPropagation();
                setDraft(conversation.title);
                setEditing(false);
              }
            }}
            aria-label={dict.rename}
            placeholder={dict.createTitleFallback}
            className="min-w-0 flex-1 bg-transparent px-1 py-1 text-sm text-fg outline-none placeholder:text-subtle"
          />
          <button type="submit" aria-label={dict.save} className="icon-btn-sm text-accent">
            <Check size={15} />
          </button>
          <button
            type="button"
            aria-label={dict.cancel}
            onClick={() => {
              setDraft(conversation.title);
              setEditing(false);
            }}
            className="icon-btn-sm"
          >
            <X size={15} />
          </button>
        </form>
      </li>
    );
  }

  return (
    <li className="group relative">
      <span
        aria-hidden="true"
        className={cn(
          "absolute left-0 top-1/2 h-4 w-1 -translate-y-1/2 rounded-r-full bg-gradient-to-b from-accent to-accent-2 transition-all duration-300",
          active ? "scale-y-100 opacity-100" : "scale-y-0 opacity-0",
        )}
      />
      <button
        type="button"
        onClick={() => onSelect(conversation.id)}
        aria-current={active ? "page" : undefined}
        className={cn(
          "flex w-full items-center gap-2 rounded-xl py-2 pl-3 pr-[6.5rem] text-left text-[13px] transition-all duration-200",
          active
            ? "bg-accent-soft/70 font-semibold text-fg shadow-sm ring-1 ring-accent/15"
            : "text-muted hover:translate-x-0.5 hover:bg-surface-2/70 hover:text-fg",
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            "h-1.5 w-1.5 shrink-0 rounded-full bg-gradient-to-br transition-transform duration-200",
            tint,
            active ? "scale-110" : "opacity-60 group-hover:scale-125 group-hover:opacity-100",
          )}
        />
        <span className="truncate">{title}</span>
      </button>
      <div
        className={cn(
          "absolute right-1 top-1/2 flex -translate-y-1/2 items-center gap-0.5 transition-opacity",
          active
            ? "opacity-100"
            : "opacity-100 sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100",
        )}
      >
        <button
          type="button"
          className="icon-btn-sm"
          aria-label={`${dict.rename}: ${title}`}
          onClick={(e) => {
            e.stopPropagation();
            setDraft(conversation.title || title);
            setEditing(true);
          }}
        >
          <Pencil size={14} />
        </button>
        <button
          type="button"
          className="icon-btn-sm"
          aria-label={`${conversation.archivedAt ? dict.unarchive : dict.archive}: ${title}`}
          onClick={(e) => {
            e.stopPropagation();
            onArchive(conversation.id, !conversation.archivedAt);
          }}
        >
          {conversation.archivedAt ? <ArchiveRestore size={14} /> : <Archive size={14} />}
        </button>
        <button
          type="button"
          className="icon-btn-sm hover:text-danger"
          aria-label={`${dict.delete}: ${title}`}
          onClick={(e) => {
            e.stopPropagation();
            setConfirming(true);
          }}
        >
          <Trash2 size={14} />
        </button>
      </div>
    </li>
  );
}

export default function SidebarContent({
  dict,
  locale,
  conversations,
  activeId,
  settings,
  memoryCount,
  onSelect,
  onNewChat,
  onRename,
  onDelete,
  onArchive,
  onSearch,
  onOpenSettings,
  onSetTheme,
  onCloseMobile,
  closeLabel,
  isSuperAdmin,
}: SidebarContentProps) {
  const [query, setQuery] = useState("");
  const [archiveFilter, setArchiveFilter] = useState<"active" | "archived" | "all">("active");
  const [searchAttempt, setSearchAttempt] = useState(0);
  const [searchResult, setSearchResult] = useState<{
    query: string;
    archived: "active" | "archived" | "all";
    ids: string[];
    error: boolean;
  } | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const router = useRouter();
  const { user, signOut } = useAuth();
  const displayName =
    settings.userName.trim() ||
    (typeof user?.user_metadata?.full_name === "string" ? user.user_metadata.full_name : "") ||
    user?.email ||
    dict.you;

  useEffect(() => {
    const normalized = query.trim();
    if (!normalized) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void onSearch(normalized, archiveFilter)
        .then((ids) => {
          if (cancelled) return;
          setSearchResult({ query: normalized, archived: archiveFilter, ids, error: false });
        })
        .catch(() => {
          if (cancelled) return;
          setSearchResult({ query: normalized, archived: archiveFilter, ids: [], error: true });
        });
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [archiveFilter, onSearch, query, searchAttempt]);

  const normalizedQuery = query.trim();
  const searchIsCurrent =
    searchResult?.query === normalizedQuery && searchResult.archived === archiveFilter;
  const searchPending = Boolean(normalizedQuery && !searchIsCurrent);
  const searchFailed = Boolean(searchIsCurrent && searchResult.error);
  const searchIds = searchIsCurrent ? searchResult.ids : null;

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("touchstart", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("touchstart", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  const groupLabels: Record<DateGroupKey, string> = useMemo(
    () => ({
      today: dict.today,
      yesterday: dict.yesterday,
      previous7: dict.previous7,
      previous30: dict.previous30,
      older: dict.older,
    }),
    [dict],
  );

  const groups = useMemo(() => {
    const filtered = conversations
      .filter(
        (conv) =>
          archiveFilter === "all" || Boolean(conv.archivedAt) === (archiveFilter === "archived"),
      )
      .filter((conv) => !query.trim() || Boolean(searchIds?.includes(conv.id)));

    const buckets = new Map<DateGroupKey, Conversation[]>();
    for (const conv of filtered) {
      const key = getDateGroup(conv.updatedAt);
      const list = buckets.get(key) ?? [];
      list.push(conv);
      buckets.set(key, list);
    }
    return GROUP_ORDER.filter((key) => buckets.has(key)).map((key) => ({
      key,
      label: groupLabels[key],
      items: buckets.get(key) ?? [],
    }));
  }, [archiveFilter, conversations, groupLabels, query, searchIds]);

  const visibleCount = conversations.filter(
    (conversation) =>
      archiveFilter === "all" ||
      Boolean(conversation.archivedAt) === (archiveFilter === "archived"),
  ).length;

  const themeOptions: { value: ThemePreference; label: string; icon: React.ReactNode }[] = [
    { value: "light", label: dict.themeLight, icon: <Sun size={15} /> },
    { value: "dark", label: dict.themeDark, icon: <Moon size={15} /> },
    { value: "system", label: dict.themeSystem, icon: <Monitor size={15} /> },
  ];

  const initial = displayName.charAt(0).toUpperCase();

  return (
    <div className="flex h-full w-full flex-col">
      <div className="flex items-center justify-between px-3.5 pb-1 pt-3.5">
        <Link
          href="/"
          aria-label={dict.appName}
          title={dict.appName}
          className="inline-flex items-center rounded-lg transition-transform duration-200 hover:-translate-y-0.5 hover:scale-[1.03] active:scale-95"
        >
          <LogoWordmark />
        </Link>
        {onCloseMobile && (
          <button
            type="button"
            className="icon-btn lg:hidden"
            onClick={onCloseMobile}
            aria-label={closeLabel ?? dict.closeSidebar}
          >
            <X size={18} />
          </button>
        )}
      </div>

      <div className="px-2.5 pt-2.5">
        <button
          type="button"
          onClick={onNewChat}
          className="rike-cta group flex w-full items-center gap-2.5 rounded-2xl px-3 py-2.5 text-[13px] font-semibold text-accent-fg shadow-[0_10px_24px_-14px_color-mix(in_srgb,var(--accent)_85%,transparent)] ring-1 ring-inset ring-white/20 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_14px_28px_-14px_color-mix(in_srgb,var(--accent-2)_85%,transparent)] active:translate-y-0"
        >
          <span className="flex h-5 w-5 items-center justify-center rounded-md bg-white/20 transition-transform duration-200 group-hover:rotate-90">
            <Plus size={13} strokeWidth={3} aria-hidden="true" />
          </span>
          {dict.newChat}
        </button>
      </div>

      <div className="px-2.5 pt-2">
        <div className="group relative">
          <Search
            size={14}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-subtle transition-colors duration-200 group-focus-within:text-accent"
            aria-hidden="true"
          />
          <input
            ref={searchRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={dict.searchPlaceholder}
            aria-label={dict.searchChats}
            className="w-full rounded-xl border border-border/60 bg-surface/40 py-2 pl-8 pr-2 text-[13px] text-fg outline-none transition-all duration-200 placeholder:text-subtle hover:border-border hover:bg-surface/70 focus:border-accent/50 focus:bg-surface focus:shadow-[0_0_0_4px_color-mix(in_srgb,var(--accent)_12%,transparent)]"
          />
        </div>
        <label className="sr-only" htmlFor="conversation-archive-filter">
          {dict.filterConversations}
        </label>
        <select
          id="conversation-archive-filter"
          value={archiveFilter}
          onChange={(event) =>
            setArchiveFilter(event.target.value as "active" | "archived" | "all")
          }
          className="mt-1.5 w-full rounded-lg border border-border/60 bg-surface px-2 py-1.5 text-xs text-muted outline-none focus:border-accent/50"
        >
          <option value="active">{dict.filterActive}</option>
          <option value="archived">{dict.filterArchived}</option>
          <option value="all">{dict.filterAll}</option>
        </select>
      </div>

      <nav aria-label={dict.sidebarNav} className="mt-1 min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        {searchFailed ? (
          <div role="status" className="px-3 pt-8 text-center text-[13px] text-danger">
            <p>{dict.searchFailed}</p>
            <button
              type="button"
              className="mt-2 underline"
              onClick={() => setSearchAttempt((n) => n + 1)}
            >
              {dict.retry}
            </button>
          </div>
        ) : searchPending ? (
          <p role="status" className="px-3 pt-8 text-center text-[13px] text-subtle">
            {dict.loading}
          </p>
        ) : visibleCount === 0 ? (
          <div className="mx-2 mt-8 rounded-2xl border border-dashed border-border px-4 py-6 text-center">
            <MessageSquare size={20} className="mx-auto text-subtle" aria-hidden="true" />
            <p className="mt-2 text-[13px] font-medium text-muted">
              {archiveFilter === "archived" ? dict.noArchivedChats : dict.noChats}
            </p>
            <p className="mt-1 text-xs leading-relaxed text-subtle">
              {archiveFilter === "archived" ? dict.noArchivedChatsHint : dict.noChatsHint}
            </p>
          </div>
        ) : groups.length === 0 ? (
          <p className="px-3 pt-8 text-center text-[13px] text-subtle">{dict.noResults}</p>
        ) : (
          groups.map((group) => (
            <div key={group.key} className="mt-3 first:mt-1.5">
              <h3 className="flex items-center gap-1.5 px-2.5 pb-1 text-[11px] font-semibold uppercase tracking-wider text-subtle">
                <span
                  aria-hidden="true"
                  className="h-1 w-1 rounded-full bg-gradient-to-br from-accent to-accent-violet"
                />
                {group.label}
              </h3>
              <ul className="space-y-0.5">
                {group.items.map((conv) => (
                  <ConversationRow
                    key={conv.id}
                    conversation={conv}
                    active={conv.id === activeId}
                    dict={dict}
                    onSelect={onSelect}
                    onRename={onRename}
                    onDelete={onDelete}
                    onArchive={onArchive}
                  />
                ))}
              </ul>
            </div>
          ))
        )}
      </nav>

      <div className="space-y-0.5 px-2.5 pb-1">
        <button
          type="button"
          onClick={() => searchRef.current?.focus()}
          className="group flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-[13px] font-medium text-muted transition-all duration-200 hover:bg-surface-2/80 hover:text-fg"
        >
          <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-gradient-to-br from-accent-2 to-accent-violet text-white shadow-sm transition-transform duration-200 group-hover:scale-110">
            <Search size={13} aria-hidden="true" />
          </span>
          {dict.searchChats}
        </button>
        <button
          type="button"
          onClick={onOpenSettings}
          className="group flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-[13px] font-medium text-muted transition-all duration-200 hover:bg-surface-2/80 hover:text-fg"
        >
          <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-gradient-to-br from-accent-violet to-accent-2 text-white shadow-sm transition-transform duration-200 group-hover:scale-110">
            <SettingsIcon size={13} aria-hidden="true" />
          </span>
          {dict.settings}
        </button>
        {isSuperAdmin && (
          <Link
            href="/admin"
            className="group flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-[13px] font-medium text-muted transition-all duration-200 hover:bg-surface-2/80 hover:text-fg"
          >
            <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-gradient-to-br from-accent-3 to-accent text-white shadow-sm transition-transform duration-200 group-hover:scale-110">
              <Shield size={13} aria-hidden="true" />
            </span>
            {dict.adminOpen}
          </Link>
        )}
      </div>

      <div ref={menuRef} className="relative border-t border-border/70 p-2.5">
        {menuOpen && (
          <div
            role="menu"
            aria-label={dict.userMenu}
            className="rike-pop-in absolute bottom-full left-2.5 right-2.5 z-30 mb-1.5 rounded-2xl border border-border bg-surface p-2 shadow-[var(--shadow-panel)]"
          >
            <p className="px-2 pb-1.5 pt-1 text-[11px] font-semibold uppercase tracking-wider text-subtle">
              {dict.theme}
            </p>
            <div className="grid grid-cols-3 gap-1" role="group" aria-label={dict.theme}>
              {themeOptions.map((opt) => {
                const selected = settings.theme === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="menuitemradio"
                    aria-checked={selected}
                    onClick={() => onSetTheme(opt.value)}
                    className={cn(
                      "flex flex-col items-center gap-1 rounded-xl px-1 py-2 text-[11px] transition-colors",
                      selected
                        ? "bg-accent-soft font-semibold text-accent"
                        : "text-muted hover:bg-surface-2 hover:text-fg",
                    )}
                  >
                    {opt.icon}
                    {opt.label}
                  </button>
                );
              })}
            </div>
            <div className="my-2 h-px bg-border" />
            {isSuperAdmin && (
              <Link
                href="/admin"
                role="menuitem"
                onClick={() => setMenuOpen(false)}
                className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[13px] font-medium text-fg transition-colors hover:bg-surface-2"
              >
                <Shield size={15} className="text-muted" />
                {dict.adminOpen}
              </Link>
            )}
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                onOpenSettings();
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[13px] font-medium text-fg transition-colors hover:bg-surface-2"
            >
              <SettingsIcon size={15} className="text-muted" />
              {dict.settings}
              <span className="ml-auto text-[11px] font-normal text-subtle">
                {fill(dict.memoryCount, { count: String(memoryCount) })}
              </span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                void signOut("local").then((error) => {
                  if (!error) {
                    router.replace("/login");
                    router.refresh();
                  }
                });
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[13px] font-medium text-fg transition-colors hover:bg-surface-2"
            >
              <LogOut size={15} className="text-muted" />
              {dict.authSignOut}
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={() => setMenuOpen((v) => !v)}
          aria-expanded={menuOpen}
          aria-haspopup="menu"
          aria-label={dict.userMenu}
          lang={locale}
          className="flex w-full items-center gap-2.5 rounded-xl px-2 py-2 text-left transition-all duration-200 hover:bg-surface-2"
        >
          <span
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-accent via-accent-violet to-accent-2 text-[13px] font-bold text-white shadow-[0_6px_14px_-8px_color-mix(in_srgb,var(--accent-violet)_90%,transparent)] ring-2 ring-surface"
            aria-hidden="true"
          >
            {initial}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13px] font-semibold text-fg">{displayName}</span>
            <span className="block truncate text-[11px] text-subtle">
              {user?.email ?? dict.workspace}
            </span>
          </span>
          <ChevronUp
            size={15}
            className={cn("text-subtle transition-transform", menuOpen && "rotate-180")}
            aria-hidden="true"
          />
        </button>
      </div>
    </div>
  );
}

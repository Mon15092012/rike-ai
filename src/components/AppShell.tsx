"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/lib/auth/AuthProvider";
import { useBootstrap } from "@/lib/useBootstrap";
import { useRikeApp } from "@/lib/useRikeApp";
import type { ThemePreference } from "@/lib/types";
import ChatView from "./ChatView";
import SettingsModal from "./SettingsModal";
import SidePanel from "./SidePanel";
import SidebarContent from "./Sidebar";

export default function AppShell() {
  const app = useRikeApp();
  const { isSuperAdmin } = useAuth();
  const { bootstrap, control } = useBootstrap(true);
  const [desktopOpen, setDesktopOpen] = useState(true);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const sidebarToggleRef = useRef<HTMLButtonElement | null>(null);
  const mobileDialogRef = useRef<HTMLDivElement | null>(null);
  const wasMobileOpenRef = useRef(false);

  const models = bootstrap.models;
  const selectedOk = models.some((model) => model.slug === app.settings.modelSlug);
  const fallbackSlug = models.find((model) => model.isDefault)?.slug ?? models[0]?.slug;

  const updateSettings = app.updateSettings;

  useEffect(() => {
    if (!fallbackSlug || selectedOk) return;
    updateSettings({ modelSlug: fallbackSlug });
  }, [fallbackSlug, selectedOk, updateSettings]);

  const toggleSidebar = useCallback(() => {
    if (window.matchMedia("(min-width: 1024px)").matches) {
      setDesktopOpen((v) => !v);
    } else {
      setMobileOpen((v) => !v);
    }
  }, []);

  useEffect(() => {
    if (mobileOpen) {
      mobileDialogRef.current
        ?.querySelector<HTMLElement>(
          "button, [href], input, textarea, [tabindex]:not([tabindex='-1'])",
        )
        ?.focus();
    } else if (wasMobileOpenRef.current) {
      sidebarToggleRef.current?.focus();
    }
    wasMobileOpenRef.current = mobileOpen;
  }, [mobileOpen]);

  const trapMobileFocus = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      setMobileOpen(false);
      return;
    }
    if (event.key !== "Tab") return;
    const dialog = mobileDialogRef.current;
    if (!dialog) return;
    const focusable = Array.from(
      dialog.querySelectorAll<HTMLElement>(
        "button:not([disabled]), [href], input:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])",
      ),
    ).filter((element) => element.getClientRects().length > 0);
    if (focusable.length === 0) {
      event.preventDefault();
      dialog.focus();
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (
      event.shiftKey &&
      (document.activeElement === first || !dialog.contains(document.activeElement))
    ) {
      event.preventDefault();
      last.focus();
    } else if (
      !event.shiftKey &&
      (document.activeElement === last || !dialog.contains(document.activeElement))
    ) {
      event.preventDefault();
      first.focus();
    }
  };

  const handleSelect = useCallback(
    (id: string) => {
      app.selectConversation(id);
      setMobileOpen(false);
    },
    [app],
  );

  const handleNewChat = useCallback(() => {
    app.newChat();
    setMobileOpen(false);
  }, [app]);

  const handleSetTheme = useCallback(
    (theme: ThemePreference) => {
      app.updateSettings({ theme });
    },
    [app],
  );

  const sidebarProps = {
    dict: app.dict,
    locale: app.locale,
    conversations: app.conversations,
    activeId: app.activeId,
    settings: app.settings,
    memoryCount: app.memory.length,
    onSelect: handleSelect,
    onNewChat: handleNewChat,
    onRename: app.renameConversation,
    onDelete: app.deleteConversation,
    onArchive: app.setConversationArchived,
    onSearch: app.searchConversations,
    onOpenSettings: () => setSettingsOpen(true),
    onSetTheme: handleSetTheme,
    isSuperAdmin,
  };

  if (control.maintenanceMode && !isSuperAdmin) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-bg px-4 text-center">
        <div className="max-w-md">
          <h1 className="text-xl font-semibold text-fg">{app.dict.maintenanceTitle}</h1>
          <p className="mt-2 text-sm text-muted">{app.dict.maintenanceBody}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-bg text-fg">
      {/* Desktop sidebar: collapses to zero width */}
      <aside
        aria-label={app.dict.sidebarNav}
        aria-hidden={!desktopOpen}
        inert={!desktopOpen}
        className={
          "rike-sidebar hidden h-full shrink-0 overflow-hidden border-r border-border transition-[width,border-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] lg:block " +
          (desktopOpen ? "w-[284px]" : "w-0 border-transparent")
        }
      >
        <div
          className={
            "h-full w-[284px] transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] " +
            (desktopOpen ? "translate-x-0 opacity-100" : "-translate-x-5 opacity-0")
          }
        >
          <SidebarContent {...sidebarProps} />
        </div>
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div
          ref={mobileDialogRef}
          className="fixed inset-0 z-50 lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label={app.dict.sidebarNav}
          tabIndex={-1}
          onKeyDown={trapMobileFocus}
        >
          <div
            className="rike-fade-in absolute inset-0 bg-[var(--backdrop)] backdrop-blur-[2px]"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="rike-sidebar rike-drawer-in absolute inset-y-0 left-0 flex w-[290px] max-w-[85vw] flex-col rounded-r-3xl border-r border-border shadow-[var(--shadow-panel)]">
            <SidebarContent
              {...sidebarProps}
              onCloseMobile={() => setMobileOpen(false)}
              closeLabel={app.dict.closeSidebar}
            />
          </aside>
        </div>
      )}

      <div
        className="flex min-h-0 min-w-0 flex-1"
        inert={mobileOpen}
        aria-hidden={mobileOpen || undefined}
      >
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          {control.announcement && (
            <div className="border-b border-border bg-gradient-to-r from-accent-soft via-surface to-accent-soft px-4 py-2 text-center text-xs text-fg">
              {control.announcement}
            </div>
          )}
          {isSuperAdmin && (
            <div className="flex justify-end px-4 pt-2">
              <Link href="/admin" className="text-[11px] font-semibold text-accent hover:underline">
                {app.dict.adminOpen}
              </Link>
            </div>
          )}
          <ChatView
            app={app}
            onToggleSidebar={toggleSidebar}
            sidebarToggleRef={sidebarToggleRef}
            mobileSidebarOpen={mobileOpen}
            models={models}
            control={control}
          />
        </div>
        {app.panel && <SidePanel panel={app.panel} dict={app.dict} onClose={app.closePanel} />}
      </div>

      <SettingsModal
        open={settingsOpen}
        dict={app.dict}
        settings={app.settings}
        memory={app.memory}
        onClose={() => setSettingsOpen(false)}
        onUpdate={app.updateSettings}
        onAddMemory={app.addMemory}
        onEditMemory={app.editMemory}
        onDeleteMemory={app.deleteMemory}
        onClearMemory={app.clearMemory}
      />
    </div>
  );
}

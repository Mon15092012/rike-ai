"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { PanelLeft, SquarePen } from "lucide-react";
import { fill } from "@/lib/i18n";
import type { AiModel, AppControl } from "@/lib/control/types";
import type { RikeApp } from "@/lib/useRikeApp";
import type { AttachmentDraft } from "@/lib/types";
import { classifyFile, uid } from "@/lib/utils";
import Composer from "./Composer";
import { LogoMark } from "./Logo";
import MessageItem from "./MessageItem";

function greetingText(dict: RikeApp["dict"], userName: string): string {
  const hour = new Date().getHours();
  const base =
    hour < 12 ? dict.greetingMorning : hour < 17 ? dict.greetingAfternoon : dict.greetingEvening;
  const name = userName.trim();
  return name ? `${base}, ${name}` : base;
}

export default function ChatView({
  app,
  onToggleSidebar,
  sidebarToggleRef,
  mobileSidebarOpen,
  models,
  control,
}: {
  app: RikeApp;
  onToggleSidebar: () => void;
  sidebarToggleRef: RefObject<HTMLButtonElement | null>;
  mobileSidebarOpen: boolean;
  models: AiModel[];
  control: AppControl;
}) {
  const { dict, activeConversation } = app;
  const messages = activeConversation?.messages ?? [];

  useEffect(() => {
    document.documentElement.lang = app.locale;
  }, [app.locale]);

  const [attachments, setAttachments] = useState<AttachmentDraft[]>([]);
  const attachmentsRef = useRef<AttachmentDraft[]>([]);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const [webSearchEnabled, setWebSearchEnabled] = useState(true);
  const [dragOver, setDragOver] = useState(false);
  const dragDepthRef = useRef(0);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const stickRef = useRef(true);

  const updateAttachments = useCallback(
    (updater: (prev: AttachmentDraft[]) => AttachmentDraft[]) => {
      attachmentsRef.current = updater(attachmentsRef.current);
      setAttachments(attachmentsRef.current);
    },
    [],
  );

  /* ------------------------- attachments (UI only) ------------------------- */

  const addFiles = useCallback(
    async (fileList: File[] | FileList) => {
      const files = Array.from(fileList);
      if (files.length === 0) return;
      setAttachmentError(null);
      let error: string | null = null;
      const drafts: AttachmentDraft[] = [];

      for (const file of files) {
        if (attachmentsRef.current.length + drafts.length >= control.maxAttachments) {
          error = fill(dict.attachmentLimit, { count: String(control.maxAttachments) });
          break;
        }
        if (file.size > control.maxAttachmentMb * 1024 * 1024) {
          error = fill(dict.attachmentTooLarge, { size: String(control.maxAttachmentMb) });
          continue;
        }
        const kind = classifyFile(file);
        let previewUrl: string | undefined;
        if (kind === "image") {
          try {
            previewUrl = await new Promise<string>((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => resolve(String(reader.result));
              reader.onerror = () => reject(new Error("read error"));
              reader.readAsDataURL(file);
            });
          } catch {
            error = dict.attachmentReadError;
            continue;
          }
        }
        let uploadedId = uid();
        let uploadedName = file.name;
        let uploadedSize = file.size;
        let uploadedMime = file.type || "application/octet-stream";
        try {
          const form = new FormData();
          form.set("file", file);
          const response = await fetch("/api/attachments", { method: "POST", body: form });
          const payload = (await response.json().catch(() => null)) as {
            id?: string;
            fileName?: string;
            byteSize?: number;
            mediaType?: string;
            error?: string | { message?: string };
          } | null;
          if (!response.ok || !payload?.id) {
            const message =
              typeof payload?.error === "string" ? payload.error : payload?.error?.message;
            error = message || dict.attachmentReadError;
            continue;
          }
          uploadedId = payload.id;
          uploadedName = payload.fileName || file.name;
          uploadedSize = payload.byteSize ?? file.size;
          uploadedMime = payload.mediaType || uploadedMime;
        } catch {
          error = dict.attachmentReadError;
          continue;
        }
        drafts.push({
          id: uploadedId,
          name: uploadedName,
          size: uploadedSize,
          mime: uploadedMime,
          kind,
          previewUrl,
        });
      }

      if (drafts.length > 0) {
        updateAttachments((prev) => [...prev, ...drafts].slice(0, control.maxAttachments));
      }
      if (error) setAttachmentError(error);
    },
    [control.maxAttachmentMb, control.maxAttachments, dict, updateAttachments],
  );

  const removeAttachment = useCallback(
    (id: string) => {
      updateAttachments((prev) => prev.filter((a) => a.id !== id));
      setAttachmentError(null);
      void fetch(`/api/attachments/${id}`, { method: "DELETE" }).catch(() => undefined);
    },
    [updateAttachments],
  );

  const handleSend = useCallback(
    (text: string, useWebSearch: boolean) => {
      const pending = attachmentsRef.current;
      app.sendMessage(text, pending, useWebSearch);
      updateAttachments(() => []);
      setAttachmentError(null);
    },
    [app, updateAttachments],
  );

  /* ----------------------------- drag and drop ----------------------------- */

  const hasFiles = (e: React.DragEvent) =>
    Array.from(e.dataTransfer?.types ?? []).includes("Files");

  const onDragEnter = (e: React.DragEvent) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepthRef.current += 1;
    setDragOver(true);
  };

  const onDragOver = (e: React.DragEvent) => {
    if (hasFiles(e)) e.preventDefault();
  };

  const onDragLeave = (e: React.DragEvent) => {
    if (!hasFiles(e)) return;
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setDragOver(false);
  };

  const onDrop = (e: React.DragEvent) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepthRef.current = 0;
    setDragOver(false);
    if (e.dataTransfer.files?.length) void addFiles(e.dataTransfer.files);
  };

  /* ------------------------------ auto scroll ------------------------------ */

  const lastMessage = messages[messages.length - 1];
  const lastLength = lastMessage?.content.length ?? 0;
  const messageCount = messages.length;

  useEffect(() => {
    stickRef.current = true;
  }, [app.activeId]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el || !stickRef.current) return;
    el.scrollTop = el.scrollHeight;
  }, [app.activeId, messageCount, lastLength]);

  /* -------------------------------- content -------------------------------- */

  const suggestions = [dict.suggestion1, dict.suggestion2, dict.suggestion3, dict.suggestion4];
  const suggestionTints = [
    "border-accent/35 bg-accent/10 hover:border-accent/60 hover:bg-accent/15",
    "border-accent-2/35 bg-accent-2/10 hover:border-accent-2/60 hover:bg-accent-2/15",
    "border-accent-3/40 bg-accent-3/10 hover:border-accent-3/65 hover:bg-accent-3/15",
    "border-accent-violet/35 bg-accent-violet/10 hover:border-accent-violet/60 hover:bg-accent-violet/15",
  ];

  const headerTitle = activeConversation
    ? activeConversation.title || dict.createTitleFallback
    : dict.newChat;

  return (
    <main
      className="relative flex min-h-0 min-w-0 flex-1 flex-col bg-bg"
      onDragEnter={onDragEnter}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <header className="flex h-14 shrink-0 items-center gap-1 border-b border-border/60 bg-bg/80 px-2 backdrop-blur sm:gap-1.5 sm:px-4">
        <button
          ref={sidebarToggleRef}
          type="button"
          className="icon-btn"
          onClick={onToggleSidebar}
          aria-label={dict.openSidebar}
          aria-expanded={mobileSidebarOpen}
          title={dict.openSidebar}
        >
          <PanelLeft size={18} />
        </button>
        <h1 className="min-w-0 flex-1 truncate px-1 text-sm font-medium text-muted">
          {headerTitle}
        </h1>
        <span className="hidden items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 py-1 text-[11px] font-medium text-muted sm:inline-flex">
          <span
            className="h-1.5 w-1.5 rounded-full bg-gradient-to-br from-accent to-accent-2"
            aria-hidden="true"
          />
          {models.find((model) => model.slug === app.settings.modelSlug)?.name ?? dict.modelName}
        </span>
        <button
          type="button"
          className="icon-btn"
          onClick={app.newChat}
          aria-label={dict.newChat}
          title={dict.newChat}
        >
          <SquarePen size={17} />
        </button>
      </header>

      {app.notice && (
        <div
          role="alert"
          className="mx-3 mb-1 flex items-start gap-2 rounded-xl border border-danger/40 bg-danger-soft px-3 py-2 text-xs text-fg sm:mx-6"
        >
          <span className="min-w-0 flex-1">{app.notice}</span>
          <button
            type="button"
            onClick={() => void app.retrySync()}
            disabled={app.syncing}
            className="rounded-md px-1.5 py-0.5 font-medium text-muted hover:bg-surface-2 hover:text-fg disabled:opacity-60"
          >
            {app.syncing ? dict.syncing : dict.retry}
          </button>
          <button
            type="button"
            onClick={app.dismissNotice}
            className="rounded-md px-1.5 py-0.5 font-medium text-muted hover:bg-surface-2 hover:text-fg"
          >
            {dict.dismiss}
          </button>
        </div>
      )}

      {!app.hydrated ? (
        <div
          className="flex flex-1 flex-col items-center justify-center gap-3 px-6"
          role="status"
          aria-live="polite"
        >
          <LogoMark size={40} className="opacity-60" />
          <p className="text-sm text-muted">{dict.loading}</p>
        </div>
      ) : messageCount === 0 ? (
        <div className="rike-hero-bg flex flex-1 flex-col items-center justify-center overflow-y-auto px-4 pb-8 pt-2">
          <div className="rike-rise w-full max-w-2xl text-center">
            <span className="rike-hero-mark mx-auto mb-5 inline-flex">
              <LogoMark size={46} />
            </span>
            <h2 className="rike-grad-text text-2xl font-semibold tracking-tight sm:text-[1.7rem]">
              {greetingText(dict, app.settings.userName)}
            </h2>
            <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted">
              {dict.emptySubtitle}
            </p>

            <div className="mx-auto mt-7 max-w-2xl text-left">
              <Composer
                key={`hero-${app.activeId ?? "new"}`}
                dict={dict}
                locale={app.locale}
                variant="hero"
                isStreaming={app.isStreaming}
                attachments={attachments}
                attachmentError={attachmentError}
                models={models}
                selectedModel={app.settings.modelSlug}
                voiceEnabled={control.voiceEnabled}
                attachmentsEnabled={control.attachmentsEnabled}
                pasteImagesEnabled={control.pasteImagesEnabled}
                webSearchEnabled={webSearchEnabled}
                onToggleWebSearch={() => setWebSearchEnabled((enabled) => !enabled)}
                onSend={handleSend}
                onStop={app.stopStreaming}
                onAddFiles={(files) => void addFiles(files)}
                onRemoveAttachment={removeAttachment}
                onSelectModel={(slug) => app.updateSettings({ modelSlug: slug })}
              />
            </div>

            <div className="mt-6 flex flex-wrap justify-center gap-2">
              {suggestions.map((suggestion, index) => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => app.sendMessage(suggestion, [])}
                  disabled={app.isStreaming}
                  style={{ animationDelay: `${220 + index * 70}ms` }}
                  className={`rike-rise rounded-full border px-3.5 py-2 text-[13px] text-fg/85 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:text-fg hover:shadow-[var(--shadow-soft)] active:translate-y-0 disabled:opacity-50 ${suggestionTints[index % suggestionTints.length]}`}
                >
                  {suggestion}
                </button>
              ))}
            </div>
            <p className="mt-4 text-[11px] text-subtle">{dict.liveModeHint}</p>
          </div>
        </div>
      ) : (
        <>
          <div
            ref={scrollRef}
            role="region"
            aria-label={headerTitle}
            tabIndex={0}
            onScroll={(e) => {
              const el = e.currentTarget;
              stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
            }}
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-[-2px]"
          >
            <div className="mx-auto flex w-full max-w-3xl flex-col gap-7 px-4 pb-8 pt-4 sm:px-6">
              {messages.map((message) => (
                <MessageItem
                  key={message.id}
                  message={message}
                  dict={dict}
                  isStreaming={app.streaming?.messageId === message.id}
                  anyStreaming={app.isStreaming}
                  onEdit={app.editUserMessage}
                  onRegenerate={app.regenerate}
                  onRetry={app.retryMessage}
                  onFeedback={app.setFeedback}
                  onOpenPanel={app.openPanel}
                />
              ))}
              {!app.isStreaming && (
                <p className="text-center text-[11px] text-subtle">{dict.liveModeHint}</p>
              )}
            </div>
          </div>

          <div className="shrink-0 px-3 pb-3 sm:px-6 sm:pb-4">
            <div className="mx-auto w-full max-w-3xl">
              <Composer
                key={`dock-${app.activeId ?? "new"}`}
                dict={dict}
                locale={app.locale}
                variant="dock"
                isStreaming={app.isStreaming}
                attachments={attachments}
                attachmentError={attachmentError}
                models={models}
                selectedModel={app.settings.modelSlug}
                voiceEnabled={control.voiceEnabled}
                attachmentsEnabled={control.attachmentsEnabled}
                pasteImagesEnabled={control.pasteImagesEnabled}
                webSearchEnabled={webSearchEnabled}
                onToggleWebSearch={() => setWebSearchEnabled((enabled) => !enabled)}
                onSend={handleSend}
                onStop={app.stopStreaming}
                onAddFiles={(files) => void addFiles(files)}
                onRemoveAttachment={removeAttachment}
                onSelectModel={(slug) => app.updateSettings({ modelSlug: slug })}
              />
            </div>
          </div>
        </>
      )}

      {dragOver && (
        <div
          className="pointer-events-none absolute inset-3 z-20 flex items-center justify-center rounded-2xl border-2 border-dashed border-accent bg-accent-soft/90 text-sm font-semibold text-accent"
          role="status"
          aria-live="polite"
        >
          {dict.dropHint}
        </div>
      )}

      <span className="sr-only" role="status" aria-live="polite">
        {app.isStreaming ? dict.responding : ""}
      </span>
    </main>
  );
}

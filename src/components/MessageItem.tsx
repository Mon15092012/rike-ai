"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  Copy,
  FileText,
  Image as ImageIcon,
  Pencil,
  RefreshCw,
  RotateCcw,
  ThumbsDown,
  ThumbsUp,
  X,
} from "lucide-react";
import type { Dict } from "@/lib/i18n";
import type { Message, PanelContent } from "@/lib/types";
import { cn, formatBytes } from "@/lib/utils";
import { LogoMark } from "./Logo";
import Markdown from "./Markdown";

interface MessageItemProps {
  message: Message;
  dict: Dict;
  isStreaming: boolean;
  anyStreaming: boolean;
  onEdit: (id: string, text: string) => void;
  onRegenerate: (id: string) => void;
  onRetry: (id: string) => void;
  onFeedback: (id: string, value: "up" | "down") => void;
  onOpenPanel: (panel: PanelContent) => void;
}

function AttachmentList({ message, dict }: { message: Message; dict: Dict }) {
  if (!message.attachments || message.attachments.length === 0) return null;
  return (
    <ul className={cn("mb-1.5 flex flex-wrap gap-1.5", message.role === "user" && "justify-end")}>
      {message.attachments.map((file) => (
        <li
          key={file.id}
          className="flex items-center gap-1.5 rounded-lg border border-border bg-surface px-2 py-1 text-[11px] text-muted"
          title={formatBytes(file.size)}
        >
          {file.kind === "image" ? (
            <ImageIcon size={12} className="text-accent" aria-hidden="true" />
          ) : (
            <FileText size={12} className="text-accent" aria-hidden="true" />
          )}
          <span className="max-w-[160px] truncate font-medium text-fg">{file.name}</span>
          <span className="text-subtle">{formatBytes(file.size)}</span>
          <span className="sr-only">{dict.liveMode}</span>
        </li>
      ))}
    </ul>
  );
}

function UserMessage({
  message,
  dict,
  onEdit,
}: {
  message: Message;
  dict: Dict;
  onEdit: (id: string, text: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(message.content);
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(
    () => () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    },
    [],
  );

  useEffect(() => {
    if (editing && textareaRef.current) {
      const el = textareaRef.current;
      el.focus();
      el.style.height = "auto";
      el.style.height = `${Math.min(el.scrollHeight, 260)}px`;
      el.setSelectionRange(el.value.length, el.value.length);
    }
  }, [editing]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
      setCopyError(false);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopyError(true);
    }
  };

  return (
    <div className="rike-msg-in group flex flex-col items-end gap-1">
      <AttachmentList message={message} dict={dict} />
      {editing ? (
        <div className="w-full rounded-2xl border border-accent bg-surface p-2.5 shadow-[var(--shadow-soft)] sm:max-w-[88%]">
          <textarea
            ref={textareaRef}
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              e.target.style.height = "auto";
              e.target.style.height = `${Math.min(e.target.scrollHeight, 260)}px`;
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                setDraft(message.content);
                setEditing(false);
              }
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                if (draft.trim()) {
                  onEdit(message.id, draft);
                  setEditing(false);
                }
              }
            }}
            aria-label={dict.edit}
            className="block min-h-[4rem] w-full resize-none bg-transparent px-1 text-[0.95rem] leading-relaxed text-fg outline-none"
          />
          <div className="mt-1.5 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setDraft(message.content);
                setEditing(false);
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-muted transition-colors hover:bg-surface-2 hover:text-fg"
            >
              <X size={13} />
              {dict.cancel}
            </button>
            <button
              type="button"
              disabled={!draft.trim()}
              onClick={() => {
                if (!draft.trim()) return;
                onEdit(message.id, draft);
                setEditing(false);
              }}
              className="inline-flex items-center gap-1 rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-accent-fg transition-colors hover:bg-accent-hover disabled:opacity-50"
            >
              <RefreshCw size={13} />
              {dict.editSave}
            </button>
          </div>
        </div>
      ) : (
        <>
          {message.content && (
            <div className="max-w-[88%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-gradient-to-br from-accent to-accent-2 px-4 py-2.5 text-[0.95rem] leading-relaxed text-accent-fg shadow-[var(--shadow-soft)]">
              {message.content}
            </div>
          )}
          <div
            className={cn(
              "flex items-center gap-0.5 transition-opacity",
              "opacity-100 sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100",
            )}
          >
            <span className="sr-only" role="status" aria-live="polite">
              {copyError ? dict.copyFailed : copied ? dict.copied : ""}
            </span>
            {message.content && (
              <button
                type="button"
                onClick={copy}
                className="icon-btn-sm"
                aria-label={copied ? dict.copied : dict.copyMessage}
                title={copied ? dict.copied : dict.copy}
              >
                {copied ? <Check size={14} /> : <Copy size={14} />}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setDraft(message.content);
                setEditing(true);
              }}
              className="icon-btn-sm"
              aria-label={dict.edit}
              title={dict.edit}
            >
              <Pencil size={14} />
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function AssistantMessage({
  message,
  dict,
  isStreaming,
  anyStreaming,
  onRegenerate,
  onRetry,
  onFeedback,
  onOpenPanel,
}: Omit<MessageItemProps, "onEdit"> & { message: Message }) {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    },
    [],
  );
  const hasContent = message.content.length > 0;
  const showActions =
    message.status === "complete" || message.status === "stopped" || message.status === "error";

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
      setCopyError(false);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopyError(true);
    }
  };

  const openDocument = () => {
    const firstLine =
      message.content
        .split("\n")
        .map((line) => line.replace(/^#+\s*/, "").trim())
        .find((line) => line.length > 0) ?? dict.document;
    onOpenPanel({
      kind: "document",
      title: firstLine.length > 42 ? `${firstLine.slice(0, 42)}…` : firstLine,
      content: message.content,
    });
  };

  return (
    <div className="rike-msg-in flex gap-3">
      <div
        className="mt-0.5 hidden h-7 w-7 shrink-0 items-center justify-center sm:flex"
        aria-hidden="true"
      >
        <LogoMark size={24} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="mb-1.5 flex items-center gap-2 text-xs">
          <span className="font-bold tracking-tight text-fg">
            RIKE<span className="rike-grad-text">-AI</span>
          </span>
          <span className="rounded-full border border-border px-1.5 py-0.5 text-[10px] font-medium text-subtle">
            {dict.liveMode}
          </span>
        </div>

        {!hasContent && message.status === "streaming" && (
          <div
            className="flex items-center gap-2.5 py-1 text-sm text-muted"
            role="status"
            aria-live="polite"
          >
            <span className="flex items-end gap-1" aria-hidden="true">
              {[0, 1, 2].map((i) => (
                <span
                  key={i}
                  className={cn(
                    "rike-dot h-1.5 w-1.5 rounded-full",
                    i === 0 && "bg-accent",
                    i === 1 && "bg-accent-2",
                    i === 2 && "bg-accent-violet",
                  )}
                  style={{ animationDelay: `${i * 0.16}s` }}
                />
              ))}
            </span>
            <span>{dict.thinking}</span>
          </div>
        )}

        {hasContent && (
          <div>
            <Markdown content={message.content} dict={dict} onOpenPanel={onOpenPanel} />
            {isStreaming && <span className="rike-caret" aria-hidden="true" />}
          </div>
        )}

        {message.status === "error" && (
          <div
            className={cn(
              "rounded-xl border border-danger/40 bg-danger-soft px-4 py-3",
              hasContent && "mt-3",
            )}
            role="alert"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle size={17} className="mt-0.5 shrink-0 text-danger" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-fg">{dict.errorTitle}</p>
                <p className="mt-0.5 break-words text-[13px] leading-relaxed text-muted">
                  {message.error || dict.storageError}
                </p>
                <button
                  type="button"
                  onClick={() => onRetry(message.id)}
                  disabled={anyStreaming}
                  className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg bg-danger px-3 py-1.5 text-xs font-semibold text-bg transition-opacity hover:opacity-90 disabled:opacity-50"
                >
                  <RotateCcw size={13} aria-hidden="true" />
                  {dict.retry}
                </button>
              </div>
            </div>
          </div>
        )}

        {message.status === "stopped" && !hasContent && (
          <p className="py-1 text-sm text-subtle">{dict.stoppedEmpty}</p>
        )}

        {message.status === "stopped" && hasContent && (
          <p className="mt-2 text-xs text-subtle">{dict.stoppedNote}</p>
        )}

        {showActions && (
          <div className="mt-2 flex flex-wrap items-center gap-0.5">
            <span className="sr-only" role="status" aria-live="polite">
              {copyError ? dict.copyFailed : copied ? dict.copied : ""}
            </span>
            {hasContent && (
              <>
                <button
                  type="button"
                  onClick={copy}
                  className="icon-btn-sm"
                  aria-label={copied ? dict.copied : dict.copyMessage}
                  title={copied ? dict.copied : dict.copy}
                >
                  {copied ? <Check size={14} /> : <Copy size={14} />}
                </button>
                <button
                  type="button"
                  onClick={() => onRegenerate(message.id)}
                  disabled={anyStreaming}
                  className="icon-btn-sm disabled:opacity-40"
                  aria-label={dict.regenerate}
                  title={dict.regenerate}
                >
                  <RefreshCw size={14} />
                </button>
                <button
                  type="button"
                  onClick={() => onFeedback(message.id, "up")}
                  aria-label={dict.good}
                  aria-pressed={message.feedback === "up"}
                  title={dict.good}
                  className={cn(
                    "icon-btn-sm",
                    message.feedback === "up" &&
                      "bg-accent-soft text-accent hover:bg-accent-soft hover:text-accent",
                  )}
                >
                  <ThumbsUp size={14} />
                </button>
                <button
                  type="button"
                  onClick={() => onFeedback(message.id, "down")}
                  aria-label={dict.bad}
                  aria-pressed={message.feedback === "down"}
                  title={dict.bad}
                  className={cn(
                    "icon-btn-sm",
                    message.feedback === "down" &&
                      "bg-accent-soft text-accent hover:bg-accent-soft hover:text-accent",
                  )}
                >
                  <ThumbsDown size={14} />
                </button>
                <button
                  type="button"
                  onClick={openDocument}
                  className="icon-btn-sm"
                  aria-label={dict.openInPanel}
                  title={dict.openInPanel}
                >
                  <FileText size={14} />
                </button>
              </>
            )}
            {!hasContent && (
              <button
                type="button"
                onClick={() => onRegenerate(message.id)}
                disabled={anyStreaming}
                className="icon-btn-sm disabled:opacity-40"
                aria-label={dict.regenerate}
                title={dict.regenerate}
              >
                <RefreshCw size={14} />
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default function MessageItem(props: MessageItemProps) {
  const { message } = props;
  if (message.role === "user") {
    return <UserMessage message={message} dict={props.dict} onEdit={props.onEdit} />;
  }
  return (
    <AssistantMessage
      message={message}
      dict={props.dict}
      isStreaming={props.isStreaming}
      anyStreaming={props.anyStreaming}
      onRegenerate={props.onRegenerate}
      onRetry={props.onRetry}
      onFeedback={props.onFeedback}
      onOpenPanel={props.onOpenPanel}
    />
  );
}

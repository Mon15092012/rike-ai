"use client";

import { useRef, useState } from "react";
import { ArrowUp, ChevronDown, FileText, Globe, Image as ImageIcon, Square, X } from "lucide-react";
import { fill, type Dict } from "@/lib/i18n";
import type { AiModel } from "@/lib/control/types";
import type { AttachmentDraft } from "@/lib/types";
import { cn, formatBytes } from "@/lib/utils";
import VoicePad from "./VoicePad";

const IMAGE_ACCEPT = "image/png,image/jpeg,image/jpg,image/webp,image/gif,image/bmp";
const DOCUMENT_ACCEPT =
  ".pdf,.doc,.docx,.txt,.md,.markdown,.rtf,.odt,.csv,.json,.xls,.xlsx,.ppt,.pptx,.sql,.log,.xml,.html";

interface ComposerProps {
  dict: Dict;
  locale: "bn" | "en";
  variant: "hero" | "dock";
  isStreaming: boolean;
  attachments: AttachmentDraft[];
  attachmentError: string | null;
  models: AiModel[];
  selectedModel: string;
  voiceEnabled: boolean;
  attachmentsEnabled: boolean;
  pasteImagesEnabled: boolean;
  webSearchEnabled: boolean;
  onToggleWebSearch: () => void;
  onSend: (text: string, webSearchEnabled: boolean) => void;
  onStop: () => void;
  onAddFiles: (files: File[]) => void;
  onRemoveAttachment: (id: string) => void;
  onSelectModel: (slug: string) => void;
}

export default function Composer({
  dict,
  locale,
  variant,
  isStreaming,
  attachments,
  attachmentError,
  models,
  selectedModel,
  voiceEnabled,
  attachmentsEnabled,
  pasteImagesEnabled,
  webSearchEnabled,
  onToggleWebSearch,
  onSend,
  onStop,
  onAddFiles,
  onRemoveAttachment,
  onSelectModel,
}: ComposerProps) {
  const [text, setText] = useState("");
  const [modelOpen, setModelOpen] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const documentInputRef = useRef<HTMLInputElement | null>(null);
  const composingRef = useRef(false);
  const voiceBaseRef = useRef("");

  const resize = (el: HTMLTextAreaElement) => {
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 220)}px`;
  };

  const showVoiceText = (value: string) => {
    setText(value);
    requestAnimationFrame(() => {
      if (textareaRef.current) resize(textareaRef.current);
    });
  };

  const joinSpoken = (base: string, spoken: string) => {
    const head = base.trimEnd();
    const body = spoken.trim();
    if (!body) return base;
    return head ? `${head} ${body}` : body;
  };

  const canSend = text.trim().length > 0 || attachments.length > 0;
  const currentModel = models.find((model) => model.slug === selectedModel) ?? models[0];

  const submit = () => {
    if (isStreaming || !canSend) return;
    onSend(text, webSearchEnabled);
    setText("");
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
      textareaRef.current.focus();
    }
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== "Enter" || e.shiftKey) return;
    const native = e.nativeEvent as KeyboardEvent & { keyCode?: number };
    if (composingRef.current || native.isComposing || native.keyCode === 229) return;
    e.preventDefault();
    submit();
  };

  const takeFiles = (list: FileList | File[] | null) => {
    const files = list ? Array.from(list) : [];
    if (files.length > 0) onAddFiles(files);
  };

  const onPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    if (!attachmentsEnabled) return;
    const items = Array.from(e.clipboardData?.items ?? []);
    const files: File[] = [];
    for (const item of items) {
      if (item.kind !== "file") continue;
      const file = item.getAsFile();
      if (!file) continue;
      if (file.type.startsWith("image/") && !pasteImagesEnabled) continue;
      const named =
        file.name && file.name !== "image.png"
          ? file
          : new File([file], `screenshot-${Date.now()}.${file.type.split("/")[1] || "png"}`, {
              type: file.type || "image/png",
            });
      files.push(named);
    }
    if (files.length === 0) return;
    e.preventDefault();
    onAddFiles(files);
  };

  return (
    <div className="relative w-full">
      <div
        className={cn(
          "rike-composer rounded-[1.6rem] border border-border bg-surface shadow-[var(--shadow-soft)]",
          variant === "hero" ? "p-3 sm:p-4" : "p-2.5 sm:p-3",
        )}
      >
        {attachments.length > 0 && (
          <ul className="mb-2 flex flex-wrap items-center gap-2 px-1" aria-label={dict.attach}>
            {attachments.map((file) => (
              <li key={file.id}>
                {file.kind === "image" && file.previewUrl ? (
                  <div className="relative h-16 w-16 overflow-hidden rounded-xl border border-border bg-surface-2">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={file.previewUrl}
                      alt={file.name}
                      className="h-full w-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => onRemoveAttachment(file.id)}
                      aria-label={fill(dict.removeAttachment, { name: file.name })}
                      className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-black/65 text-white transition-colors hover:bg-black/85"
                    >
                      <X size={12} />
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 rounded-xl border border-border bg-surface-2 py-1.5 pl-2.5 pr-1">
                    {file.kind === "image" ? (
                      <ImageIcon size={15} className="shrink-0 text-accent" aria-hidden="true" />
                    ) : (
                      <FileText size={15} className="shrink-0 text-accent" aria-hidden="true" />
                    )}
                    <span className="min-w-0">
                      <span className="block max-w-[150px] truncate text-xs font-medium text-fg">
                        {file.name}
                      </span>
                      <span className="block text-[10px] text-subtle">
                        {formatBytes(file.size)}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => onRemoveAttachment(file.id)}
                      aria-label={fill(dict.removeAttachment, { name: file.name })}
                      className="icon-btn-sm"
                    >
                      <X size={13} />
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}

        <textarea
          ref={textareaRef}
          rows={1}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            resize(e.target);
          }}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
          onCompositionStart={() => {
            composingRef.current = true;
          }}
          onCompositionEnd={() => {
            composingRef.current = false;
          }}
          placeholder={variant === "hero" ? dict.placeholderHero : dict.placeholder}
          aria-label={variant === "hero" ? dict.placeholderHero : dict.placeholder}
          className={cn(
            "block w-full resize-none bg-transparent px-2 text-[0.975rem] leading-relaxed text-fg outline-none placeholder:text-subtle",
            variant === "hero" ? "min-h-[3.25rem] max-h-[240px]" : "min-h-[2.5rem] max-h-[200px]",
          )}
        />

        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          {attachmentsEnabled && (
            <>
              <input
                ref={imageInputRef}
                type="file"
                accept={IMAGE_ACCEPT}
                multiple
                className="hidden"
                onChange={(e) => {
                  takeFiles(e.target.files);
                  e.target.value = "";
                }}
              />
              <input
                ref={documentInputRef}
                type="file"
                accept={DOCUMENT_ACCEPT}
                multiple
                className="hidden"
                onChange={(e) => {
                  takeFiles(e.target.files);
                  e.target.value = "";
                }}
              />
              <button
                type="button"
                className="icon-btn"
                onClick={() => imageInputRef.current?.click()}
                aria-label={dict.attachImage}
                title={dict.attachImage}
              >
                <ImageIcon size={18} />
              </button>
              <button
                type="button"
                className="icon-btn"
                onClick={() => documentInputRef.current?.click()}
                aria-label={dict.attachDocument}
                title={dict.attachDocument}
              >
                <FileText size={18} />
              </button>
            </>
          )}

          {voiceEnabled && (
            <VoicePad
              dict={dict}
              locale={locale}
              disabled={isStreaming}
              onStart={() => {
                voiceBaseRef.current = text;
              }}
              onLive={(spoken) => {
                showVoiceText(joinSpoken(voiceBaseRef.current, spoken));
              }}
              onInsert={(spoken) => {
                showVoiceText(joinSpoken(voiceBaseRef.current, spoken));
                voiceBaseRef.current = "";
              }}
              onCancel={() => {
                showVoiceText(voiceBaseRef.current);
                voiceBaseRef.current = "";
              }}
            />
          )}

          <button
            type="button"
            onClick={onToggleWebSearch}
            aria-pressed={webSearchEnabled}
            aria-label={webSearchEnabled ? dict.webSearchOn : dict.webSearchOff}
            title={webSearchEnabled ? dict.webSearchPrivacy : dict.webSearchOff}
            className={cn(
              "inline-flex h-8 items-center gap-1 rounded-full border px-2 text-[11px] font-medium transition-colors",
              webSearchEnabled
                ? "border-accent/40 bg-accent-soft text-accent"
                : "border-border text-muted hover:bg-surface-2 hover:text-fg",
            )}
          >
            <Globe size={14} aria-hidden="true" />
            <span>{dict.webSearchShort}</span>
          </button>

          <div className="relative ml-auto">
            <button
              type="button"
              onClick={() => setModelOpen((value) => !value)}
              className="inline-flex max-w-[11rem] items-center gap-1 rounded-full border border-border px-2.5 py-1 text-[11px] font-medium text-muted hover:bg-surface-2 hover:text-fg"
              aria-haspopup="listbox"
              aria-expanded={modelOpen}
              aria-label={dict.modelSelect}
            >
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent" aria-hidden="true" />
              <span className="truncate">{currentModel?.name ?? dict.modelName}</span>
              <ChevronDown size={12} aria-hidden="true" />
            </button>
            {modelOpen && (
              <ul
                role="listbox"
                className="absolute bottom-full right-0 z-20 mb-1.5 min-w-[13rem] rounded-xl border border-border bg-surface p-1 shadow-[var(--shadow-panel)]"
              >
                {models.map((model) => (
                  <li key={model.slug}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={model.slug === selectedModel}
                      onClick={() => {
                        onSelectModel(model.slug);
                        setModelOpen(false);
                      }}
                      className={cn(
                        "flex w-full flex-col rounded-lg px-2.5 py-1.5 text-left",
                        model.slug === selectedModel
                          ? "bg-accent-soft text-accent"
                          : "hover:bg-surface-2",
                      )}
                    >
                      <span className="text-xs font-semibold">{model.name}</span>
                      {model.description && (
                        <span className="text-[11px] text-subtle">{model.description}</span>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {isStreaming ? (
            <button
              type="button"
              onClick={onStop}
              aria-label={dict.stop}
              title={dict.stop}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-fg text-bg transition-transform duration-200 hover:scale-105 active:scale-95"
            >
              <Square size={13} fill="currentColor" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              onClick={submit}
              disabled={!canSend}
              aria-label={dict.send}
              title={dict.send}
              className="rike-send-btn flex h-9 w-9 items-center justify-center rounded-full disabled:bg-none disabled:bg-surface-2 disabled:text-subtle"
            >
              <ArrowUp size={18} strokeWidth={2.4} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {attachmentError && (
        <p role="alert" className="mt-2 px-2 text-xs text-danger">
          {attachmentError}
        </p>
      )}

      <p className="mt-2 px-2 text-center text-[11px] text-subtle">
        {dict.inputHint} · {dict.pasteHint}
      </p>
    </div>
  );
}

"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Code, Copy, Download, Eye, FileText, X } from "lucide-react";
import type { Dict } from "@/lib/i18n";
import type { PanelContent } from "@/lib/types";
import Markdown from "./Markdown";

function fileExtension(panel: PanelContent): string {
  if (panel.kind === "html") return "html";
  if (panel.kind === "document") return "md";
  const lang = (panel.language ?? "").toLowerCase();
  if (lang === "python" || lang === "py") return "py";
  if (lang === "javascript" || lang === "js") return "js";
  if (lang === "typescript" || lang === "ts") return "ts";
  if (lang && lang !== "text") return lang;
  return "txt";
}

export default function SidePanel({
  panel,
  dict,
  onClose,
}: {
  panel: PanelContent;
  dict: Dict;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(panel.content);
      setCopied(true);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore clipboard failures
    }
  };

  const download = () => {
    const blob = new Blob([panel.content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const safeName =
      panel.title.replace(/[^\w\u0980-\u09FF-]+/g, "-").replace(/^-+|-+$/g, "") || "rike-file";
    a.href = url;
    a.download = `${safeName}.${fileExtension(panel)}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const kindLabel =
    panel.kind === "html"
      ? dict.previewLabel
      : panel.kind === "document"
        ? dict.document
        : dict.codeLabel;

  return (
    <aside
      aria-label={panel.title}
      className="rike-panel-in fixed inset-0 z-50 flex flex-col bg-surface shadow-[var(--shadow-panel)] lg:relative lg:inset-auto lg:z-auto lg:h-auto lg:w-[400px] lg:shrink-0 lg:border-l lg:border-border lg:shadow-none xl:w-[470px]"
    >
      <div className="flex h-14 shrink-0 items-center gap-2.5 border-b border-border px-3 sm:px-4">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent">
          {panel.kind === "html" ? (
            <Eye size={16} aria-hidden="true" />
          ) : panel.kind === "document" ? (
            <FileText size={16} aria-hidden="true" />
          ) : (
            <Code size={16} aria-hidden="true" />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-fg">{panel.title}</p>
          <p className="text-[11px] text-subtle">{kindLabel}</p>
        </div>
        <button
          type="button"
          className="icon-btn"
          onClick={copy}
          aria-label={copied ? dict.copied : dict.copy}
          title={copied ? dict.copied : dict.copy}
        >
          {copied ? <Check size={16} /> : <Copy size={16} />}
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={download}
          aria-label={dict.download}
          title={dict.download}
        >
          <Download size={16} />
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={onClose}
          aria-label={dict.closePanel}
          title={dict.close}
        >
          <X size={18} />
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-auto">
        {panel.kind === "html" ? (
          <iframe
            title={panel.title}
            srcDoc={panel.content}
            sandbox="allow-scripts"
            className="h-full min-h-[50vh] w-full border-0 bg-white"
          />
        ) : panel.kind === "document" ? (
          <div className="p-5">
            <Markdown content={panel.content} dict={dict} />
          </div>
        ) : (
          <pre className="rike-code p-4 text-[0.82rem] leading-relaxed">
            <code>{panel.content}</code>
          </pre>
        )}
      </div>
    </aside>
  );
}

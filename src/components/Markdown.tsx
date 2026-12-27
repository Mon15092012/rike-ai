"use client";

import { isValidElement, useEffect, useRef, useState, type ReactNode } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import rehypeHighlight from "rehype-highlight";
import remarkGfm from "remark-gfm";
import { Check, Copy, Eye, PanelRight } from "lucide-react";
import type { Dict } from "@/lib/i18n";
import type { PanelContent } from "@/lib/types";

const LANGUAGE_LABELS: Record<string, string> = {
  js: "JavaScript",
  javascript: "JavaScript",
  jsx: "JSX",
  ts: "TypeScript",
  typescript: "TypeScript",
  tsx: "TSX",
  py: "Python",
  python: "Python",
  html: "HTML",
  css: "CSS",
  json: "JSON",
  bash: "Bash",
  sh: "Shell",
  sql: "SQL",
  md: "Markdown",
  markdown: "Markdown",
  text: "Text",
};

function extractText(node: ReactNode): string {
  if (typeof node === "string") return node;
  if (typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(extractText).join("");
  if (isValidElement<{ children?: ReactNode }>(node)) {
    return extractText(node.props.children);
  }
  return "";
}

function CodeBlock({
  code,
  language,
  className,
  children,
  dict,
  onOpenPanel,
}: {
  code: string;
  language: string;
  className?: string;
  children?: ReactNode;
  dict: Dict;
  onOpenPanel?: (panel: PanelContent) => void;
}) {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setCopyError(false);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopyError(true);
    }
  };

  const isHtml = language.toLowerCase() === "html";
  const label = language ? (LANGUAGE_LABELS[language.toLowerCase()] ?? language) : dict.codeLabel;

  return (
    <div className="my-3 overflow-hidden rounded-xl border border-border bg-code-bg">
      <div className="flex items-center justify-between gap-2 border-b border-border/70 px-3 py-1.5 text-xs text-subtle">
        <span className="sr-only" role="status" aria-live="polite">
          {copyError ? dict.copyFailed : copied ? dict.copied : ""}
        </span>
        <span className="font-mono">{label}</span>
        <div className="flex items-center gap-1">
          {onOpenPanel && (
            <button
              type="button"
              onClick={() =>
                onOpenPanel({
                  kind: isHtml ? "html" : "code",
                  title: isHtml ? `${dict.previewLabel} · HTML` : `${dict.codeLabel} · ${label}`,
                  content: code,
                  language: language || "text",
                })
              }
              className="pill-btn"
              aria-label={isHtml ? dict.preview : dict.openInPanel}
            >
              {isHtml ? <Eye size={13} /> : <PanelRight size={13} />}
              <span>{isHtml ? dict.preview : dict.openInPanel}</span>
            </button>
          )}
          <button
            type="button"
            onClick={copy}
            className="pill-btn"
            aria-label={copied ? dict.copied : dict.copyCode}
          >
            {copied ? <Check size={13} /> : <Copy size={13} />}
            <span>{copied ? dict.copied : dict.copy}</span>
          </button>
        </div>
      </div>
      <pre className="max-h-[420px] overflow-auto p-3.5 text-[0.82rem] leading-relaxed">
        <code className={className ?? "font-mono"}>{children}</code>
      </pre>
    </div>
  );
}

export default function Markdown({
  content,
  dict,
  onOpenPanel,
}: {
  content: string;
  dict: Dict;
  onOpenPanel?: (panel: PanelContent) => void;
}) {
  const components: Components = {
    pre({ children }) {
      const child = Array.isArray(children) ? children[0] : children;
      let language = "";
      let raw = "";
      let className: string | undefined;
      let codeChildren: ReactNode = null;

      if (isValidElement<{ className?: string; children?: ReactNode }>(child)) {
        className = child.props.className;
        language = /language-([\w+-]+)/.exec(className ?? "")?.[1] ?? "";
        codeChildren = child.props.children;
        raw = extractText(child.props.children).replace(/\n$/, "");
      } else {
        raw = extractText(children).replace(/\n$/, "");
        codeChildren = raw;
      }

      return (
        <CodeBlock
          code={raw}
          language={language}
          className={className}
          dict={dict}
          onOpenPanel={onOpenPanel}
        >
          {codeChildren}
        </CodeBlock>
      );
    },
    code({ children }) {
      return <code>{children}</code>;
    },
    a({ href, children }) {
      return (
        <a href={href} target="_blank" rel="noopener noreferrer">
          {children}
        </a>
      );
    },
  };

  return (
    <div className="rike-md">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[[rehypeHighlight, { detect: false, ignoreMissing: true }]]}
        components={components}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}

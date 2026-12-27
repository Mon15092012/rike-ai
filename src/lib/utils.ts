import clsx, { type ClassValue } from "clsx";

export function cn(...inputs: ClassValue[]): string {
  return clsx(inputs);
}

export function uid(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function makeChatTitle(text: string, fallback: string): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return fallback;
  return clean.length > 48 ? `${clean.slice(0, 48).trimEnd()}…` : clean;
}

/** Split conversations into date groups: today, yesterday, 7 days, 30 days, older. */
export type DateGroupKey = "today" | "yesterday" | "previous7" | "previous30" | "older";

export function getDateGroup(iso: string, now: Date = new Date()): DateGroupKey {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "older";
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startDate = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const days = Math.round((startToday - startDate) / 86_400_000);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 7) return "previous7";
  if (days < 30) return "previous30";
  return "older";
}

export const ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;
export const ATTACHMENT_MAX_COUNT = 6;

const TEXT_EXTENSIONS = [
  "txt",
  "md",
  "markdown",
  "csv",
  "json",
  "js",
  "ts",
  "tsx",
  "jsx",
  "py",
  "html",
  "css",
  "xml",
  "yaml",
  "yml",
  "log",
  "sql",
];

export function classifyFile(file: File): "image" | "text" | "file" {
  if (file.type.startsWith("image/")) return "image";
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (file.type.startsWith("text/") || TEXT_EXTENSIONS.includes(ext)) return "text";
  return "file";
}

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Could not read file"));
    reader.readAsDataURL(file);
  });
}

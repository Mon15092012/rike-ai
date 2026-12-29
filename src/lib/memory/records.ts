import type { MemoryItem, MemoryProvenance, SensitiveCategory, Settings } from "../types";
import { DEFAULT_SETTINGS } from "../types";

export const USER_ASSERTED_CONFIDENCE = 1;
export const MEMORY_CONTENT_MAX = 240;
export const LAWFUL_BASIS_MAX = 240;

export const SENSITIVE_CATEGORIES: SensitiveCategory[] = [
  "none",
  "health",
  "religion",
  "politics",
  "sexuality",
  "ethnicity",
  "biometric",
];

export interface MemoryDraft {
  content: unknown;
  consent: unknown;
  sensitiveCategory?: unknown;
  lawfulBasis?: unknown;
}

export type RecordResult<T> = { ok: true; value: T } | { ok: false; error: string };

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

export function normalizeContent(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.replace(/\s+/g, " ").trim().slice(0, MEMORY_CONTENT_MAX);
}

function normalizeLawfulBasis(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.replace(/\s+/g, " ").trim().slice(0, LAWFUL_BASIS_MAX);
}

function isSensitiveCategory(value: unknown): value is SensitiveCategory {
  return typeof value === "string" && SENSITIVE_CATEGORIES.includes(value as SensitiveCategory);
}

function isProvenance(value: unknown): value is MemoryProvenance {
  return value === "user_entered" || value === "legacy_local_note";
}

function isoNow(nowMs = Date.now()): string {
  return new Date(nowMs).toISOString();
}

export function validateMemoryDraft(draft: MemoryDraft): RecordResult<{
  content: string;
  consent: true;
  sensitiveCategory: SensitiveCategory;
  lawfulBasis: string;
}> {
  const content = normalizeContent(draft.content);
  if (!content) return { ok: false, error: "Memory content is required." };
  if (draft.consent !== true) return { ok: false, error: "Consent is required to save memory." };
  const sensitiveCategory = isSensitiveCategory(draft.sensitiveCategory)
    ? draft.sensitiveCategory
    : "none";
  const lawfulBasis = normalizeLawfulBasis(draft.lawfulBasis);
  if (sensitiveCategory !== "none" && !lawfulBasis) {
    return { ok: false, error: "Sensitive memory needs a lawful basis and consent." };
  }
  return {
    ok: true,
    value: { content, consent: true, sensitiveCategory, lawfulBasis },
  };
}

export function createMemoryRecord(
  draft: MemoryDraft,
  options: { id: string; nowMs?: number; provenanceSource?: MemoryProvenance },
): RecordResult<MemoryItem> {
  const checked = validateMemoryDraft(draft);
  if (!checked.ok) return checked;
  const now = isoNow(options.nowMs);
  return {
    ok: true,
    value: {
      id: options.id,
      content: checked.value.content,
      createdAt: now,
      updatedAt: now,
      provenanceSource: options.provenanceSource ?? "user_entered",
      confidence: USER_ASSERTED_CONFIDENCE,
      consent: true,
      sensitiveCategory: checked.value.sensitiveCategory,
      lawfulBasis: checked.value.lawfulBasis,
    },
  };
}

export function normalizeMemoryItem(value: unknown): MemoryItem | null {
  const record = asRecord(value);
  if (!record) return null;
  if (typeof record.id !== "string" || !record.id.trim()) return null;
  const content = normalizeContent(record.content);
  if (!content) return null;
  const createdAt =
    typeof record.createdAt === "string" && Number.isFinite(Date.parse(record.createdAt))
      ? record.createdAt
      : isoNow();
  const updatedAt =
    typeof record.updatedAt === "string" && Number.isFinite(Date.parse(record.updatedAt))
      ? record.updatedAt
      : createdAt;
  const provenanceSource = isProvenance(record.provenanceSource)
    ? record.provenanceSource
    : "legacy_local_note";
  const sensitiveCategory = isSensitiveCategory(record.sensitiveCategory)
    ? record.sensitiveCategory
    : "none";
  const lawfulBasis = normalizeLawfulBasis(record.lawfulBasis);
  const consent = record.consent === false ? false : true;
  return {
    id: record.id.trim(),
    content,
    createdAt,
    updatedAt,
    provenanceSource,
    confidence: USER_ASSERTED_CONFIDENCE,
    consent,
    sensitiveCategory,
    lawfulBasis,
  };
}

export function editMemoryRecord(
  item: MemoryItem,
  patch: MemoryDraft,
  nowMs = Date.now(),
): RecordResult<MemoryItem> {
  const nextDraft: MemoryDraft = {
    content: patch.content ?? item.content,
    consent: patch.consent ?? item.consent,
    sensitiveCategory: patch.sensitiveCategory ?? item.sensitiveCategory,
    lawfulBasis: patch.lawfulBasis ?? item.lawfulBasis,
  };
  if (nextDraft.consent === false) {
    const content = normalizeContent(nextDraft.content);
    if (!content) return { ok: false, error: "Memory content is required." };
    const sensitiveCategory = isSensitiveCategory(nextDraft.sensitiveCategory)
      ? nextDraft.sensitiveCategory
      : "none";
    return {
      ok: true,
      value: {
        ...item,
        content,
        sensitiveCategory,
        lawfulBasis: normalizeLawfulBasis(nextDraft.lawfulBasis),
        consent: false,
        updatedAt: isoNow(nowMs),
      },
    };
  }
  const checked = validateMemoryDraft(nextDraft);
  if (!checked.ok) return checked;
  return {
    ok: true,
    value: {
      ...item,
      content: checked.value.content,
      consent: true,
      sensitiveCategory: checked.value.sensitiveCategory,
      lawfulBasis: checked.value.lawfulBasis,
      updatedAt: isoNow(nowMs),
    },
  };
}

export function consentedMemoryNotes(items: MemoryItem[]): string[] {
  return items.filter((item) => item.consent).map((item) => item.content);
}

export function normalizeSettings(value: unknown): Settings {
  const record = asRecord(value) ?? {};
  const language = record.language;
  const theme = record.theme;
  const responseStyle = record.responseStyle;
  const userName = typeof record.userName === "string" ? record.userName.slice(0, 40) : "";
  const modelSlug =
    typeof record.modelSlug === "string" && record.modelSlug.trim()
      ? record.modelSlug.trim()
      : DEFAULT_SETTINGS.modelSlug;
  return {
    language: language === "bn" || language === "en" || language === "auto" ? language : "auto",
    theme: theme === "light" || theme === "dark" || theme === "system" ? theme : "system",
    userName,
    responseStyle:
      responseStyle === "concise" || responseStyle === "detailed" || responseStyle === "balanced"
        ? responseStyle
        : "balanced",
    modelSlug: modelSlug === "rike-demo-1" ? "rike-live-1" : modelSlug,
    reduceMotion: record.reduceMotion === true,
    highContrast: record.highContrast === true,
  };
}

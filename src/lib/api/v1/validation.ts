export interface ValidationIssue {
  field: string;
  issue: string;
}

export type ValidationResult<T> = { ok: true; value: T } | { ok: false; issues: ValidationIssue[] };

export interface GenerationSettingsInput {
  language?: "auto" | "bn" | "en";
  responseStyle?: "balanced" | "concise" | "detailed";
}

export interface SendMessageInput {
  content: string;
  attachmentIds?: string[];
  model?: string;
  settings?: GenerationSettingsInput;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MODEL_SLUG = /^[a-zA-Z0-9._-]+$/;
const IDEMPOTENCY_KEY = /^[A-Za-z0-9._~-]{16,128}$/;
const MAX_MESSAGE_LENGTH = 100_000;
const MAX_ATTACHMENTS = 6;
const characterLength = (value: string) => Array.from(value).length;

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function issuesForUnknownKeys(
  value: Record<string, unknown>,
  allowed: string[],
): ValidationIssue[] {
  return Object.keys(value)
    .filter((key) => !allowed.includes(key))
    .map((key) => ({ field: key, issue: "unknown_field" }));
}

export function validateCreateConversation(value: unknown): ValidationResult<{ title?: string }> {
  if (value === undefined) return { ok: true, value: {} };
  if (!object(value)) return { ok: false, issues: [{ field: "body", issue: "object_required" }] };
  const issues = issuesForUnknownKeys(value, ["title"]);
  let title: string | undefined;
  if (value.title !== undefined) {
    if (typeof value.title !== "string") {
      issues.push({ field: "title", issue: "string_required" });
    } else {
      title = value.title.trim();
      if (characterLength(title) < 1 || characterLength(value.title) > 500) {
        issues.push({ field: "title", issue: "length_out_of_range" });
      }
    }
  }
  return issues.length ? { ok: false, issues } : { ok: true, value: title ? { title } : {} };
}

export function validateSendMessage(value: unknown): ValidationResult<SendMessageInput> {
  if (!object(value)) return { ok: false, issues: [{ field: "body", issue: "object_required" }] };
  const issues = issuesForUnknownKeys(value, ["content", "attachmentIds", "model", "settings"]);
  let content = "";
  if (typeof value.content !== "string") {
    issues.push({ field: "content", issue: "string_required" });
  } else {
    if (characterLength(value.content) > MAX_MESSAGE_LENGTH) {
      issues.push({ field: "content", issue: "too_long" });
    }
    content = value.content.trim();
  }

  let attachmentIds: string[] | undefined;
  if (value.attachmentIds !== undefined) {
    if (
      !Array.isArray(value.attachmentIds) ||
      value.attachmentIds.length > MAX_ATTACHMENTS ||
      value.attachmentIds.some((id) => typeof id !== "string" || !UUID.test(id))
    ) {
      issues.push({ field: "attachmentIds", issue: "invalid_attachment_ids" });
    } else {
      attachmentIds = value.attachmentIds;
      if (new Set(attachmentIds).size !== attachmentIds.length) {
        issues.push({ field: "attachmentIds", issue: "duplicate_attachment_id" });
      }
    }
  }
  if (!content && (!attachmentIds || attachmentIds.length === 0)) {
    issues.push({ field: "content", issue: "content_or_attachment_required" });
  }

  let model: string | undefined;
  if (value.model !== undefined) {
    if (
      typeof value.model !== "string" ||
      value.model.length < 1 ||
      value.model.length > 120 ||
      !MODEL_SLUG.test(value.model)
    ) {
      issues.push({ field: "model", issue: "invalid_model_slug" });
    } else model = value.model;
  }

  let settings: GenerationSettingsInput | undefined;
  if (value.settings !== undefined) {
    if (!object(value.settings)) {
      issues.push({ field: "settings", issue: "object_required" });
    } else {
      issues.push(
        ...issuesForUnknownKeys(value.settings, ["language", "responseStyle"]).map((issue) => ({
          ...issue,
          field: `settings.${issue.field}`,
        })),
      );
      const next: GenerationSettingsInput = {};
      if (value.settings.language !== undefined) {
        if (
          value.settings.language === "auto" ||
          value.settings.language === "bn" ||
          value.settings.language === "en"
        ) {
          next.language = value.settings.language;
        } else issues.push({ field: "settings.language", issue: "invalid_enum" });
      }
      if (value.settings.responseStyle !== undefined) {
        if (
          value.settings.responseStyle === "balanced" ||
          value.settings.responseStyle === "concise" ||
          value.settings.responseStyle === "detailed"
        ) {
          next.responseStyle = value.settings.responseStyle;
        } else issues.push({ field: "settings.responseStyle", issue: "invalid_enum" });
      }
      settings = next;
    }
  }

  if (issues.length) return { ok: false, issues };
  return {
    ok: true,
    value: {
      content,
      ...(attachmentIds ? { attachmentIds } : {}),
      ...(model ? { model } : {}),
      ...(settings ? { settings } : {}),
    },
  };
}

export function validateEditMessage(value: unknown): ValidationResult<{ content: string }> {
  if (!object(value)) return { ok: false, issues: [{ field: "body", issue: "object_required" }] };
  const issues = issuesForUnknownKeys(value, ["content"]);
  const rawContent = typeof value.content === "string" ? value.content : "";
  const content = rawContent.trim();
  if (typeof value.content !== "string" || content.length < 1) {
    issues.push({ field: "content", issue: "non_empty_string_required" });
  } else if (characterLength(rawContent) > MAX_MESSAGE_LENGTH) {
    issues.push({ field: "content", issue: "too_long" });
  }
  return issues.length ? { ok: false, issues } : { ok: true, value: { content } };
}

export function validateIdempotencyKey(value: string | null): boolean {
  return value !== null && IDEMPOTENCY_KEY.test(value);
}

export function parsePageLimit(value: string | null): ValidationResult<number> {
  if (value === null) return { ok: true, value: 20 };
  if (!/^[0-9]+$/.test(value))
    return { ok: false, issues: [{ field: "limit", issue: "integer_required" }] };
  const limit = Number(value);
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
    return { ok: false, issues: [{ field: "limit", issue: "out_of_range" }] };
  }
  return { ok: true, value: limit };
}

export function validateCursor(value: string | null): boolean {
  return (
    value === null || (value.length >= 1 && value.length <= 2048 && /^[A-Za-z0-9_.-]+$/.test(value))
  );
}

const BLOCKED_KEYS = new Set([
  "content",
  "message",
  "messages",
  "prompt",
  "history",
  "text",
  "reply",
  "authorization",
  "cookie",
  "password",
  "secret",
  "apiKey",
  "api_key",
  "token",
  "email",
  "access_token",
  "refresh_token",
]);

const SECRET_PATTERNS: RegExp[] = [
  /Bearer\s+[A-Za-z0-9._\-+=/]+/gi,
  /sb_secret_[A-Za-z0-9]+/gi,
  /sb_publishable_[A-Za-z0-9]+/gi,
  /eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9._-]+\.[A-Za-z0-9._-]+/g,
  /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,
];

export function redactText(value: string): string {
  let next = value;
  for (const pattern of SECRET_PATTERNS) {
    next = next.replace(pattern, "[redacted]");
  }
  return next;
}

export function redactValue(value: unknown): unknown {
  if (typeof value === "string") return redactText(value);
  if (Array.isArray(value)) return value.map((item) => redactValue(item));
  if (value && typeof value === "object") {
    return redactRecord(value as Record<string, unknown>);
  }
  return value;
}

export function redactRecord(input: Record<string, unknown>): Record<string, unknown> {
  const next: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    if (BLOCKED_KEYS.has(key)) continue;
    next[key] = redactValue(value);
  }
  return next;
}

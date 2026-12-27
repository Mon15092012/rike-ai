import { createHmac, timingSafeEqual } from "node:crypto";

export type ConversationCursor = {
  tenantId: string;
  resource: "conversations" | "messages";
  sort: string;
  key: string;
  id: string;
};

export const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function parseLimit(value: string | null): number | null {
  if (value === null) return 50;
  if (!/^[0-9]+$/.test(value)) return null;
  const limit = Number(value);
  return Number.isSafeInteger(limit) && limit >= 1 && limit <= 100 ? limit : null;
}

function signature(payload: string, secret: string): Buffer {
  return createHmac("sha256", secret).update(payload).digest();
}

export function encodeCursor(cursor: ConversationCursor, secret: string): string {
  const payload = Buffer.from(JSON.stringify(cursor), "utf8").toString("base64url");
  return `${payload}.${signature(payload, secret).toString("base64url")}`;
}

export function decodeCursor(
  value: string | null,
  secret: string,
): ConversationCursor | null | false {
  if (value === null) return null;
  if (value.length > 2048 || !/^[A-Za-z0-9_.-]+$/.test(value)) return false;
  try {
    const [payload, suppliedSignature, extra] = value.split(".");
    if (!payload || !suppliedSignature || extra !== undefined) return false;
    const expectedSignature = signature(payload, secret);
    const actualSignature = Buffer.from(suppliedSignature, "base64url");
    if (
      actualSignature.length !== expectedSignature.length ||
      !timingSafeEqual(actualSignature, expectedSignature)
    )
      return false;
    const parsed = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8"),
    ) as Partial<ConversationCursor>;
    if (
      !parsed ||
      typeof parsed.tenantId !== "string" ||
      !UUID_PATTERN.test(parsed.tenantId) ||
      (parsed.resource !== "conversations" && parsed.resource !== "messages") ||
      typeof parsed.sort !== "string" ||
      typeof parsed.key !== "string" ||
      typeof parsed.id !== "string" ||
      !UUID_PATTERN.test(parsed.id)
    )
      return false;
    return parsed as ConversationCursor;
  } catch {
    return false;
  }
}

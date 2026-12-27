import type { Attachment, AttachmentKind } from "../types";
import type { ChatTurn } from "../services/chat";

const ATTACHMENT_KINDS = new Set<AttachmentKind>(["image", "text", "file"]);

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

export function sanitizeAttachments(value: unknown): Attachment[] {
  if (!Array.isArray(value)) return [];
  const attachments: Attachment[] = [];
  for (const item of value) {
    const record = asRecord(item);
    if (!record) continue;
    if (typeof record.name !== "string" || !record.name.trim()) continue;
    if (typeof record.kind !== "string" || !ATTACHMENT_KINDS.has(record.kind as AttachmentKind)) {
      continue;
    }
    const size = typeof record.size === "number" && Number.isFinite(record.size) ? record.size : 0;
    attachments.push({
      id: typeof record.id === "string" ? record.id : "",
      name: record.name.trim(),
      size,
      mime: typeof record.mime === "string" ? record.mime : "",
      kind: record.kind as AttachmentKind,
    });
  }
  return attachments;
}

export function sanitizeHistory(
  history: unknown,
  userId: string,
  conversationId: string,
): ChatTurn[] {
  if (!Array.isArray(history)) return [];
  const turns: ChatTurn[] = [];
  for (const item of history) {
    const record = asRecord(item);
    if (!record) continue;
    if (record.role !== "user" && record.role !== "assistant") continue;
    if (typeof record.ownerUserId === "string" && record.ownerUserId !== userId) continue;
    if (typeof record.conversationId === "string" && record.conversationId !== conversationId) {
      continue;
    }
    const content = typeof record.content === "string" ? record.content : "";
    const attachments = sanitizeAttachments(record.attachments);
    if (!content.trim() && attachments.length === 0) continue;
    turns.push({
      role: record.role,
      content,
      attachments: attachments.length > 0 ? attachments : undefined,
    });
  }
  return turns;
}

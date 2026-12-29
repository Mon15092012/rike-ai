import { extractAttachmentText } from "./extract";
import { sha256Hex } from "./hash";
import { ATTACHMENT_RETENTION_MS, validateUpload } from "./policy";
import { defaultMalwareScanner, type MalwareScanner } from "./scan";
import {
  deleteAllStoredAttachments,
  deleteStoredAttachment,
  listStoredAttachments,
  readStoredAttachment,
  readStoredBytes,
  writeStoredAttachment,
} from "./store";
import type { AttachmentRecord } from "./types";
import { toPublicAttachment, type PublicAttachment } from "./types";
import { wrapUntrustedAttachment } from "./untrusted";

export type PipelineResult<T> =
  { ok: true; value: T } | { ok: false; error: string; status: number };

function iso(nowMs: number): string {
  return new Date(nowMs).toISOString();
}

async function loadOwned(
  userId: string,
  id: string,
  nowMs: number,
): Promise<AttachmentRecord | null> {
  const record = await readStoredAttachment(userId, id);
  if (!record) return null;
  if (Date.parse(record.expiresAt) <= nowMs) {
    await deleteStoredAttachment(userId, id);
    return null;
  }
  return record;
}

export async function uploadAttachment(input: {
  userId: string;
  fileName: string;
  mediaType: string;
  bytes: Uint8Array;
  nowMs?: number;
  scanner?: MalwareScanner;
}): Promise<PipelineResult<PublicAttachment>> {
  const checked = validateUpload(input);
  if (!checked.ok) return { ok: false, error: checked.error, status: 400 };
  const scanner = input.scanner ?? defaultMalwareScanner;
  const scan = await scanner({
    bytes: input.bytes,
    fileName: checked.fileName,
    mediaType: checked.mediaType,
  });
  if (scan.status === "blocked") {
    return { ok: false, error: "File was blocked by malware scanning.", status: 400 };
  }
  const extracted = await extractAttachmentText(checked.mediaType, input.bytes);
  const nowMs = input.nowMs ?? Date.now();
  const record: AttachmentRecord = {
    id: crypto.randomUUID(),
    userId: input.userId,
    fileName: checked.fileName,
    mediaType: checked.mediaType,
    byteSize: input.bytes.byteLength,
    sha256: sha256Hex(input.bytes),
    scanStatus: scan.status,
    scanner: scan.scanner,
    extractStatus: extracted.status,
    extractedText: extracted.text,
    createdAt: iso(nowMs),
    expiresAt: iso(nowMs + ATTACHMENT_RETENTION_MS),
  };
  await writeStoredAttachment(record, input.bytes);
  return { ok: true, value: toPublicAttachment(record) };
}

export async function getAttachment(
  userId: string,
  id: string,
  nowMs = Date.now(),
): Promise<PipelineResult<PublicAttachment>> {
  const record = await loadOwned(userId, id, nowMs);
  if (!record) return { ok: false, error: "Attachment not found.", status: 404 };
  return { ok: true, value: toPublicAttachment(record) };
}

export async function downloadAttachment(
  userId: string,
  id: string,
  nowMs = Date.now(),
): Promise<PipelineResult<{ record: PublicAttachment; bytes: Uint8Array }>> {
  const record = await loadOwned(userId, id, nowMs);
  if (!record) return { ok: false, error: "Attachment not found.", status: 404 };
  const bytes = await readStoredBytes(userId, id);
  if (!bytes) return { ok: false, error: "Attachment not found.", status: 404 };
  return { ok: true, value: { record: toPublicAttachment(record), bytes } };
}

export async function deleteAttachment(
  userId: string,
  id: string,
  nowMs = Date.now(),
): Promise<PipelineResult<{ id: string }>> {
  const record = await loadOwned(userId, id, nowMs);
  if (!record) return { ok: false, error: "Attachment not found.", status: 404 };
  await deleteStoredAttachment(userId, id);
  return { ok: true, value: { id } };
}

export async function listAttachments(
  userId: string,
  nowMs = Date.now(),
): Promise<PublicAttachment[]> {
  const records = await listStoredAttachments(userId);
  const live: PublicAttachment[] = [];
  for (const record of records) {
    if (Date.parse(record.expiresAt) <= nowMs) {
      await deleteStoredAttachment(userId, record.id);
      continue;
    }
    live.push(toPublicAttachment(record));
  }
  return live;
}

export async function deleteUserAttachments(userId: string): Promise<number> {
  return deleteAllStoredAttachments(userId);
}

export async function untrustedExtractForOwner(
  userId: string,
  id: string,
  nowMs = Date.now(),
): Promise<string | null> {
  const record = await loadOwned(userId, id, nowMs);
  if (!record || record.extractStatus !== "extracted" || !record.extractedText) return null;
  return wrapUntrustedAttachment({
    fileName: record.fileName,
    sha256: record.sha256,
    text: record.extractedText,
  });
}

export async function imageForOwner(userId: string, id: string): Promise<string | null> {
  const record = await loadOwned(userId, id, Date.now());
  if (!record || !record.mediaType.startsWith("image/")) return null;
  const bytes = await readStoredBytes(userId, id);
  return bytes ? Buffer.from(bytes).toString("base64") : null;
}

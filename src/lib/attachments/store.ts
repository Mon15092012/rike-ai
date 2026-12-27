import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { AttachmentRecord } from "./types";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function attachmentStoreRoot(): string {
  return (
    process.env.ATTACHMENT_STORE_DIR ||
    path.join(/* turbopackIgnore: true */ process.cwd(), ".data", "attachments")
  );
}

function assertId(value: string, label: string): void {
  if (!UUID_PATTERN.test(value)) {
    throw new Error(`${label} is invalid.`);
  }
}

function userDir(userId: string): string {
  assertId(userId, "User id");
  return path.join(attachmentStoreRoot(), userId);
}

function metaPath(userId: string, id: string): string {
  assertId(id, "Attachment id");
  return path.join(userDir(userId), `${id}.json`);
}

function bytesPath(userId: string, id: string): string {
  assertId(id, "Attachment id");
  return path.join(userDir(userId), `${id}.bin`);
}

export async function writeStoredAttachment(
  record: AttachmentRecord,
  bytes: Uint8Array,
): Promise<void> {
  await mkdir(userDir(record.userId), { recursive: true });
  await writeFile(bytesPath(record.userId, record.id), bytes);
  await writeFile(metaPath(record.userId, record.id), JSON.stringify(record));
}

export async function readStoredAttachment(
  userId: string,
  id: string,
): Promise<AttachmentRecord | null> {
  try {
    const raw = await readFile(metaPath(userId, id), "utf8");
    const parsed = JSON.parse(raw) as AttachmentRecord;
    if (parsed.userId !== userId || parsed.id !== id) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function readStoredBytes(userId: string, id: string): Promise<Uint8Array | null> {
  try {
    return new Uint8Array(await readFile(bytesPath(userId, id)));
  } catch {
    return null;
  }
}

export async function deleteStoredAttachment(userId: string, id: string): Promise<boolean> {
  const existing = await readStoredAttachment(userId, id);
  if (!existing) return false;
  await rm(metaPath(userId, id), { force: true });
  await rm(bytesPath(userId, id), { force: true });
  return true;
}

export async function listStoredAttachments(userId: string): Promise<AttachmentRecord[]> {
  try {
    const names = await readdir(/* turbopackIgnore: true */ userDir(userId));
    const records: AttachmentRecord[] = [];
    for (const name of names) {
      if (!name.endsWith(".json")) continue;
      const id = name.slice(0, -5);
      const record = await readStoredAttachment(userId, id);
      if (record) records.push(record);
    }
    return records.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  } catch {
    return [];
  }
}

export async function deleteAllStoredAttachments(userId: string): Promise<number> {
  const records = await listStoredAttachments(userId);
  for (const record of records) {
    await deleteStoredAttachment(userId, record.id);
  }
  await rm(userDir(userId), { recursive: true, force: true });
  return records.length;
}

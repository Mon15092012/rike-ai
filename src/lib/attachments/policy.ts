export const ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;
export const ATTACHMENT_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
export const EXTRACT_TEXT_MAX = 4000;
export const ATTACHMENT_NAME_MAX = 255;

export const ALLOWED_MEDIA_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "text/plain",
  "text/markdown",
  "text/csv",
  "application/json",
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
] as const;

export const EXTRACTABLE_MEDIA_TYPES = [
  "text/plain",
  "text/markdown",
  "text/csv",
  "application/json",
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
] as const;

export type AllowedMediaType = (typeof ALLOWED_MEDIA_TYPES)[number];
export type ScanStatus = "not_configured" | "clean" | "blocked";
export type ExtractStatus = "extracted" | "unsupported" | "empty";

const EXT_TO_MEDIA: Record<string, AllowedMediaType> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  txt: "text/plain",
  md: "text/markdown",
  markdown: "text/markdown",
  csv: "text/csv",
  json: "application/json",
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

const BLOCKED_EXTENSIONS = new Set([
  "svg",
  "html",
  "htm",
  "js",
  "mjs",
  "cjs",
  "exe",
  "dll",
  "bat",
  "cmd",
  "sh",
  "msi",
  "com",
  "scr",
]);

export function fileExtension(fileName: string): string {
  const base = fileName.replace(/\\/g, "/").split("/").pop() ?? "";
  const parts = base.split(".");
  return parts.length > 1 ? (parts.pop() ?? "").toLowerCase() : "";
}

export function sanitizeFileName(fileName: string): string {
  const base = fileName.replace(/\\/g, "/").split("/").pop() ?? "";
  return base.replace(/[^\w.\- ()[\]]+/g, "_").slice(0, ATTACHMENT_NAME_MAX);
}

export function resolveMediaType(fileName: string, declared: string): AllowedMediaType | null {
  const ext = fileExtension(fileName);
  if (BLOCKED_EXTENSIONS.has(ext)) return null;
  const fromExt = EXT_TO_MEDIA[ext];
  const normalized = declared.trim().toLowerCase();
  if (normalized === "image/svg+xml" || normalized === "text/html") return null;
  if (
    fromExt &&
    (!normalized || normalized === "application/octet-stream" || normalized === fromExt)
  ) {
    return fromExt;
  }
  if (
    ALLOWED_MEDIA_TYPES.includes(normalized as AllowedMediaType) &&
    (!fromExt || fromExt === normalized)
  ) {
    return normalized as AllowedMediaType;
  }
  return fromExt ?? null;
}

function startsWith(bytes: Uint8Array, signature: number[]): boolean {
  return signature.every((value, index) => bytes[index] === value);
}

export function magicMatches(mediaType: AllowedMediaType, bytes: Uint8Array): boolean {
  if (mediaType === "image/png") return startsWith(bytes, [0x89, 0x50, 0x4e, 0x47]);
  if (mediaType === "image/jpeg") return startsWith(bytes, [0xff, 0xd8, 0xff]);
  if (mediaType === "image/gif") {
    const header = String.fromCharCode(...bytes.slice(0, 6));
    return header === "GIF87a" || header === "GIF89a";
  }
  if (mediaType === "image/webp") {
    const riff = String.fromCharCode(...bytes.slice(0, 4));
    const webp = String.fromCharCode(...bytes.slice(8, 12));
    return riff === "RIFF" && webp === "WEBP";
  }
  if (mediaType === "application/pdf") {
    return String.fromCharCode(...bytes.slice(0, 4)) === "%PDF";
  }
  if (
    [
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ].includes(mediaType)
  )
    return startsWith(bytes, [0x50, 0x4b, 0x03, 0x04]);
  return true;
}

export function validateUpload(input: {
  fileName: string;
  mediaType: string;
  bytes: Uint8Array;
}): { ok: true; fileName: string; mediaType: AllowedMediaType } | { ok: false; error: string } {
  const fileName = sanitizeFileName(input.fileName);
  if (!fileName) return { ok: false, error: "File name is required." };
  if (input.bytes.byteLength === 0) return { ok: false, error: "Empty files are not allowed." };
  if (input.bytes.byteLength > ATTACHMENT_MAX_BYTES) {
    return { ok: false, error: "File is larger than the 10 MB limit." };
  }
  const mediaType = resolveMediaType(fileName, input.mediaType);
  if (!mediaType) return { ok: false, error: "File type is not allowed." };
  if (!magicMatches(mediaType, input.bytes)) {
    return { ok: false, error: "File bytes do not match the declared type." };
  }
  return { ok: true, fileName, mediaType };
}

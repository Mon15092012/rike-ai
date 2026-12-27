import {
  EXTRACT_TEXT_MAX,
  EXTRACTABLE_MEDIA_TYPES,
  type AllowedMediaType,
  type ExtractStatus,
} from "./policy";

export interface ExtractResult {
  status: ExtractStatus;
  text: string;
}

export function extractAttachmentText(
  mediaType: AllowedMediaType,
  bytes: Uint8Array,
): ExtractResult {
  if (!EXTRACTABLE_MEDIA_TYPES.includes(mediaType as (typeof EXTRACTABLE_MEDIA_TYPES)[number])) {
    return { status: "unsupported", text: "" };
  }
  const decoded = new TextDecoder("utf-8", { fatal: false }).decode(bytes).replace(/\u0000/g, "");
  const text = decoded.replace(/\s+/g, " ").trim().slice(0, EXTRACT_TEXT_MAX);
  if (!text) return { status: "empty", text: "" };
  return { status: "extracted", text };
}

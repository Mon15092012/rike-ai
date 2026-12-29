import {
  EXTRACT_TEXT_MAX,
  EXTRACTABLE_MEDIA_TYPES,
  type AllowedMediaType,
  type ExtractStatus,
} from "./policy";
import { spawn } from "node:child_process";
import path from "node:path";

export interface ExtractResult {
  status: ExtractStatus;
  text: string;
}

export async function extractAttachmentText(
  mediaType: AllowedMediaType,
  bytes: Uint8Array,
): Promise<ExtractResult> {
  if (!EXTRACTABLE_MEDIA_TYPES.includes(mediaType as (typeof EXTRACTABLE_MEDIA_TYPES)[number])) {
    return { status: "unsupported", text: "" };
  }
  let decoded: string;
  if (
    mediaType === "application/pdf" ||
    mediaType.includes("wordprocessingml") ||
    mediaType.includes("spreadsheetml")
  ) {
    decoded = await new Promise<string>((resolve, reject) => {
      const child = spawn(process.env.PYTHON ?? "python", [
        path.join(process.cwd(), "scripts", "extract_attachment.py"),
        mediaType === "application/pdf"
          ? "file.pdf"
          : mediaType.includes("wordprocessingml")
            ? "file.docx"
            : "file.xlsx",
      ]);
      const chunks: Buffer[] = [];
      const errors: Buffer[] = [];
      child.stdout.on("data", (chunk: Buffer) => chunks.push(chunk));
      child.stderr.on("data", (chunk: Buffer) => errors.push(chunk));
      child.on("error", reject);
      child.on("close", (code) =>
        code === 0
          ? resolve(Buffer.concat(chunks).toString("utf8"))
          : reject(new Error(Buffer.concat(errors).toString("utf8"))),
      );
      child.stdin.end(bytes);
    }).catch(() => "");
  } else {
    decoded = new TextDecoder("utf-8", { fatal: false }).decode(bytes).replace(/\u0000/g, "");
  }
  const text = decoded.replace(/\s+/g, " ").trim().slice(0, EXTRACT_TEXT_MAX);
  if (!text) return { status: "empty", text: "" };
  return { status: "extracted", text };
}

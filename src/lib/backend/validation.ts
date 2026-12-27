import { ApiError } from "./errors";

export const DEFAULT_JSON_BODY_LIMIT_BYTES = 1_048_576;

export type JsonObject = Record<string, unknown>;

export function isPlainObject(value: unknown): value is JsonObject {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

/**
 * Read a JSON request body with a hard byte limit. Rejects oversized payloads
 * and malformed JSON with consistent ApiError values.
 */
export async function readJsonBody(
  request: Request,
  options: { maxBytes?: number } = {},
): Promise<unknown> {
  const maxBytes = options.maxBytes ?? DEFAULT_JSON_BODY_LIMIT_BYTES;

  if (!Number.isFinite(maxBytes) || maxBytes <= 0) {
    throw new ApiError({
      status: 500,
      code: "internal_error",
      message: "Server body limit is invalid.",
    });
  }

  const contentLength = request.headers.get("content-length");
  if (contentLength !== null) {
    const declared = Number(contentLength);
    if (!Number.isFinite(declared) || declared < 0) {
      throw new ApiError({
        status: 400,
        code: "bad_request",
        message: "Content-Length header is invalid.",
      });
    }
    if (declared > maxBytes) {
      throw new ApiError({
        status: 413,
        code: "payload_too_large",
        message: "Request body is too large.",
      });
    }
  }

  if (!request.body) {
    throw new ApiError({
      status: 400,
      code: "bad_request",
      message: "A JSON body is required.",
    });
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new ApiError({
          status: 413,
          code: "payload_too_large",
          message: "Request body is too large.",
        });
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    return JSON.parse(new TextDecoder().decode(bytes)) as unknown;
  } catch {
    throw new ApiError({
      status: 400,
      code: "bad_request",
      message: "Request body must be valid JSON.",
    });
  }
}

export async function readJsonObject(
  request: Request,
  options: { maxBytes?: number } = {},
): Promise<JsonObject> {
  const value = await readJsonBody(request, options);
  if (!isPlainObject(value)) {
    throw new ApiError({
      status: 400,
      code: "bad_request",
      message: "Request body must be a JSON object.",
    });
  }
  return value;
}

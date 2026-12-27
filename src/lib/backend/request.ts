export const REQUEST_ID_HEADER = "X-Request-Id";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isRequestId(value: string | null | undefined): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value.trim());
}

/**
 * Reuse a valid incoming UUID request ID, otherwise create one.
 * Invalid or attacker-controlled values are not echoed back.
 */
export function resolveRequestId(request?: Request | null): string {
  const incoming = request?.headers.get(REQUEST_ID_HEADER)?.trim();
  if (incoming && isRequestId(incoming)) return incoming;
  return crypto.randomUUID();
}

export function withRequestId(headers: HeadersInit | undefined, requestId: string): Headers {
  const next = new Headers(headers);
  next.set(REQUEST_ID_HEADER, requestId);
  return next;
}

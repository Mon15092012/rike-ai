import { REQUEST_ID_HEADER, withRequestId } from "./request";

export interface ErrorDetail {
  field: string;
  issue: string;
}

export interface ErrorPayload {
  error: {
    code: string;
    message: string;
    retryable: boolean;
    requestId: string;
    details?: ErrorDetail[];
  };
}

export interface ApiErrorOptions {
  status: number;
  code: string;
  message: string;
  retryable?: boolean;
  details?: ErrorDetail[];
  headers?: HeadersInit;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly retryable: boolean;
  readonly details?: ErrorDetail[];
  readonly headers?: HeadersInit;

  constructor(options: ApiErrorOptions) {
    super(options.message);
    this.name = "ApiError";
    this.status = options.status;
    this.code = options.code;
    this.retryable = options.retryable ?? false;
    this.details = options.details;
    this.headers = options.headers;
  }
}

function cleanText(value: string, maxLength: number, fallback: string): string {
  const trimmed = value.trim();
  if (!trimmed) return fallback;
  return trimmed.length > maxLength ? trimmed.slice(0, maxLength) : trimmed;
}

/**
 * Build a consistent JSON error envelope:
 * { error: { code, message, retryable, requestId, details? } }
 * Messages must be authored and safe for display. Never pass raw SQL,
 * stack traces, tokens, or provider error text here.
 */
const STATUS_CODES: Record<number, string> = {
  400: "bad_request",
  401: "unauthorized",
  403: "forbidden",
  404: "not_found",
  405: "method_not_allowed",
  409: "operation_conflict",
  412: "version_mismatch",
  413: "payload_too_large",
  415: "unsupported_media_type",
  422: "validation_failed",
  429: "rate_limited",
  500: "internal_error",
  502: "bad_gateway",
  503: "service_unavailable",
};

export function statusErrorCode(status: number): string {
  return STATUS_CODES[status] ?? (status >= 500 ? "service_unavailable" : "bad_request");
}

/**
 * Build an error response from an HTTP status code and a safe message.
 * Use this for simple route failures. Use errorResponse directly when an
 * error contract needs a specific code such as tenant_required or
 * version_mismatch.
 */
export function statusError(
  requestId: string,
  status: number,
  message: string,
  options: {
    code?: string;
    retryable?: boolean;
    details?: ErrorDetail[];
    headers?: HeadersInit;
  } = {},
): Response {
  return errorResponse(requestId, {
    status,
    code: options.code ?? statusErrorCode(status),
    message,
    retryable: options.retryable ?? (status === 429 || status === 502 || status === 503),
    details: options.details,
    headers: options.headers,
  });
}

export function errorResponse(requestId: string, options: ApiErrorOptions): Response {
  const body: ErrorPayload = {
    error: {
      code: cleanText(options.code, 80, "internal_error"),
      message: cleanText(options.message, 500, "Something went wrong. Try again."),
      retryable: Boolean(options.retryable),
      requestId,
      ...(options.details && options.details.length > 0
        ? {
            details: options.details.map((detail) => ({
              field: cleanText(detail.field, 120, "request"),
              issue: cleanText(detail.issue, 120, "invalid"),
            })),
          }
        : {}),
    },
  };

  return new Response(JSON.stringify(body), {
    status: options.status,
    headers: withRequestId(
      {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        ...(options.headers ? Object.fromEntries(new Headers(options.headers)) : {}),
      },
      requestId,
    ),
  });
}

export function jsonResponse<T>(
  data: T,
  options: { requestId: string; status?: number; headers?: HeadersInit },
): Response {
  return new Response(JSON.stringify(data), {
    status: options.status ?? 200,
    headers: withRequestId(
      {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        ...(options.headers ? Object.fromEntries(new Headers(options.headers)) : {}),
      },
      options.requestId,
    ),
  });
}

export function apiError(requestId: string, error: ApiError): Response {
  return errorResponse(requestId, {
    status: error.status,
    code: error.code,
    message: error.message,
    retryable: error.retryable,
    details: error.details,
    headers: error.headers,
  });
}

export function requestIdFromHeader(response: Response): string | null {
  return response.headers.get(REQUEST_ID_HEADER);
}

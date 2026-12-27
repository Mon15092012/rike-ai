import { ApiError, apiError, errorResponse } from "./errors";
import { createLogger, type AppLogger } from "./logger";
import { resolveRequestId, withRequestId } from "./request";

export interface ApiContext {
  requestId: string;
  logger: AppLogger;
}

export interface ApiHandlerOptions {
  logLevel?: import("./config").LogLevel;
  sink?: (line: string, level: "debug" | "info" | "warn" | "error") => void;
}

function pathOf(request: Request): string {
  try {
    return new URL(request.url).pathname;
  } catch {
    return "unknown";
  }
}

function safeErrorCode(error: unknown): string {
  return error instanceof ApiError ? error.code : "internal_error";
}

/**
 * Wrap a route handler with request IDs, structured request logs, and a
 * consistent error envelope. Unexpected errors never leak raw messages.
 */
export async function withApiHandler(
  request: Request,
  event: string,
  handler: (context: ApiContext) => Promise<Response>,
  options: ApiHandlerOptions = {},
): Promise<Response> {
  const requestId = resolveRequestId(request);
  const logger = createLogger(requestId, { level: options.logLevel, sink: options.sink });
  const startedAt = Date.now();

  const logCompletion = (response: Response) => {
    logger.info(`${event}.completed`, {
      method: request.method,
      path: pathOf(request),
      status: response.status,
      durationMs: Date.now() - startedAt,
    });
  };

  try {
    const response = await handler({ requestId, logger });
    const wrapped = new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: withRequestId(response.headers, requestId),
    });
    logCompletion(wrapped);
    return wrapped;
  } catch (error) {
    const response =
      error instanceof ApiError
        ? apiError(requestId, error)
        : errorResponse(requestId, {
            status: 500,
            code: "internal_error",
            message: "Something went wrong. Try again.",
          });

    if (error instanceof ApiError) {
      logger.warn(`${event}.failed`, {
        method: request.method,
        path: pathOf(request),
        status: response.status,
        code: error.code,
        durationMs: Date.now() - startedAt,
      });
    } else {
      logger.error(`${event}.failed`, {
        method: request.method,
        path: pathOf(request),
        status: response.status,
        code: safeErrorCode(error),
        durationMs: Date.now() - startedAt,
        errorName: error instanceof Error ? error.name : "unknown",
      });
    }
    return response;
  }
}

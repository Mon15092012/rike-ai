import { getBackendConfig, type LogLevel } from "./config";

export type LogFields = Record<string, unknown>;

export interface LoggerOptions {
  level?: LogLevel;
  sink?: (line: string, level: Exclude<LogLevel, "silent">) => void;
}

export interface AppLogger {
  debug(event: string, fields?: LogFields): void;
  info(event: string, fields?: LogFields): void;
  warn(event: string, fields?: LogFields): void;
  error(event: string, fields?: LogFields): void;
  child(fields: LogFields): AppLogger;
}

const LEVEL_WEIGHT: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
  silent: 99,
};

const REDACTED = "[redacted]";
const REDACT_KEY =
  /(secret|token|password|authorization|cookie|apikey|api_key|prompt|content|history|memory|email|message|body|headers|stack)/i;
const MAX_STRING_LENGTH = 300;
const MAX_ARRAY_LENGTH = 20;
const MAX_DEPTH = 4;

function sanitizeString(value: string): string {
  if (value.length <= MAX_STRING_LENGTH) return value;
  return `${value.slice(0, MAX_STRING_LENGTH)}…`;
}

function sanitizeValue(value: unknown, depth: number): unknown {
  if (value === null) return null;
  if (typeof value === "string") return sanitizeString(value);
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (value === undefined) return undefined;
  if (depth >= MAX_DEPTH) return "[truncated]";
  if (Array.isArray(value)) {
    return value.slice(0, MAX_ARRAY_LENGTH).map((item) => sanitizeValue(item, depth + 1));
  }
  if (typeof value === "object") {
    const output: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      output[key] = REDACT_KEY.test(key) ? REDACTED : sanitizeValue(entry, depth + 1);
    }
    return output;
  }
  return sanitizeString(String(value));
}

export function sanitizeLogFields(fields: LogFields): LogFields {
  const output: LogFields = {};
  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined) continue;
    output[key] = REDACT_KEY.test(key) ? REDACTED : sanitizeValue(value, 0);
  }
  return output;
}

export function formatLogEntry(
  level: Exclude<LogLevel, "silent">,
  event: string,
  fields: LogFields = {},
  requestId?: string,
): string {
  const entry: Record<string, unknown> = {
    ...sanitizeLogFields(fields),
    time: new Date().toISOString(),
    level,
    service: getBackendConfig().service,
    event,
  };
  if (requestId) entry.requestId = requestId;
  return JSON.stringify(entry);
}

function defaultSink(line: string, level: Exclude<LogLevel, "silent">): void {
  if (level === "warn" || level === "error") {
    console.error(line);
  } else {
    console.log(line);
  }
}

export function createLogger(requestId?: string, options: LoggerOptions = {}): AppLogger {
  const configuredLevel = options.level ?? getBackendConfig().logLevel;
  const sink = options.sink ?? defaultSink;

  const make = (baseFields: LogFields): AppLogger => {
    const write = (level: Exclude<LogLevel, "silent">, event: string, fields: LogFields = {}) => {
      if (LEVEL_WEIGHT[level] < LEVEL_WEIGHT[configuredLevel]) return;
      const line = formatLogEntry(level, event, { ...baseFields, ...fields }, requestId);
      sink(line, level);
    };

    return {
      debug: (event, fields) => write("debug", event, fields),
      info: (event, fields) => write("info", event, fields),
      warn: (event, fields) => write("warn", event, fields),
      error: (event, fields) => write("error", event, fields),
      child: (fields) => make({ ...baseFields, ...fields }),
    };
  };

  return make({});
}

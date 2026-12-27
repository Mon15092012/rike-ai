export const SERVICE_NAME = "rike-ai";
export const DEFAULT_OLLAMA_BASE_URL = "http://127.0.0.1:11434";

export type LogLevel = "debug" | "info" | "warn" | "error" | "silent";

export interface BackendConfig {
  service: string;
  environment: string;
  logLevel: LogLevel;
  supabase: {
    url: string;
    publishableKey: string;
    secretKeyConfigured: boolean;
  };
  model: {
    provider: "ollama";
    baseUrl: string;
    loopback: boolean;
  };
}

export interface ConfigIssue {
  field: string;
  issue: string;
}

const LOG_LEVELS: readonly LogLevel[] = ["debug", "info", "warn", "error", "silent"];

function parseLogLevel(value: string | undefined): LogLevel {
  const normalized = (value ?? "").trim().toLowerCase();
  return LOG_LEVELS.includes(normalized as LogLevel) ? (normalized as LogLevel) : "info";
}

function trimBaseUrl(value: string | undefined, fallback: string): string {
  const raw = (value ?? fallback).trim();
  return raw.replace(/\/+$/, "");
}

export function isLoopbackUrl(raw: string): boolean {
  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") return false;
    const host = url.hostname.toLowerCase();
    return host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]";
  } catch {
    return false;
  }
}

function isHttpUrl(raw: string): boolean {
  try {
    const url = new URL(raw);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Read backend configuration from environment variables.
 * Secret values are never stored in the returned object.
 */
export function getBackendConfig(env: NodeJS.ProcessEnv = process.env): BackendConfig {
  const url = (env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim().replace(/\/+$/, "");
  const publishableKey = (
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??
    ""
  ).trim();
  const secretKey = (env.SUPABASE_SECRET_KEY ?? env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();
  const baseUrl = trimBaseUrl(env.OLLAMA_BASE_URL, DEFAULT_OLLAMA_BASE_URL);

  return {
    service: SERVICE_NAME,
    environment: (env.APP_ENV ?? env.NODE_ENV ?? "development").trim() || "development",
    logLevel: parseLogLevel(env.LOG_LEVEL),
    supabase: {
      url,
      publishableKey,
      secretKeyConfigured: secretKey.length > 0,
    },
    model: {
      provider: "ollama",
      baseUrl,
      loopback: isLoopbackUrl(baseUrl),
    },
  };
}

/**
 * Validate the non-secret configuration shape. Issue values never include
 * configured values, so the result is safe to return or log.
 */
export function validateBackendConfig(config: BackendConfig): ConfigIssue[] {
  const issues: ConfigIssue[] = [];

  if (!config.supabase.url) {
    issues.push({ field: "supabase.url", issue: "missing" });
  } else if (!isHttpUrl(config.supabase.url)) {
    issues.push({ field: "supabase.url", issue: "invalid_url" });
  }

  if (!config.supabase.publishableKey) {
    issues.push({ field: "supabase.publishableKey", issue: "missing" });
  }

  if (!config.supabase.secretKeyConfigured) {
    issues.push({ field: "supabase.secretKey", issue: "missing" });
  }

  if (!config.model.baseUrl) {
    issues.push({ field: "model.baseUrl", issue: "missing" });
  } else if (!isHttpUrl(config.model.baseUrl)) {
    issues.push({ field: "model.baseUrl", issue: "invalid_url" });
  } else if (!config.model.loopback) {
    issues.push({ field: "model.baseUrl", issue: "not_local" });
  }

  return issues;
}

import { getBackendConfig, validateBackendConfig, type BackendConfig } from "./config";
import type { ErrorDetail } from "./errors";

export type CheckStatus = "ok" | "fail" | "skipped";

export interface ReadinessChecks {
  config: CheckStatus;
  supabase: CheckStatus;
  database: CheckStatus;
  model: CheckStatus;
}

export interface ReadinessReport {
  ready: boolean;
  checks: ReadinessChecks;
  issues: ErrorDetail[];
}

export interface ReadinessOptions {
  config?: BackendConfig;
  probeSupabase?: (config: BackendConfig) => Promise<boolean>;
  probeDatabase?: (config: BackendConfig) => Promise<boolean>;
  probeModel?: (config: BackendConfig) => Promise<boolean>;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

async function fetchOk(
  url: string,
  init: RequestInit,
  fetchImpl: typeof fetch = fetch,
): Promise<boolean> {
  try {
    const response = await fetchImpl(url, init);
    return response.ok;
  } catch {
    return false;
  }
}

async function probeSupabaseDefault(
  config: BackendConfig,
  timeoutMs: number,
  fetchImpl: typeof fetch,
): Promise<boolean> {
  if (!config.supabase.url || !config.supabase.publishableKey) return false;
  return fetchOk(
    `${config.supabase.url}/auth/v1/health`,
    {
      method: "GET",
      headers: { apikey: config.supabase.publishableKey },
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    },
    fetchImpl,
  );
}

async function probeDatabaseDefault(
  config: BackendConfig,
  timeoutMs: number,
  fetchImpl: typeof fetch,
): Promise<boolean> {
  if (!config.supabase.url || !config.supabase.publishableKey) return false;
  const url = new URL(`${config.supabase.url}/rest/v1/app_control`);
  url.searchParams.set("select", "id");
  url.searchParams.set("limit", "1");
  return fetchOk(
    url.toString(),
    {
      method: "GET",
      headers: {
        apikey: config.supabase.publishableKey,
        Accept: "application/json",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    },
    fetchImpl,
  );
}

async function probeModelDefault(
  config: BackendConfig,
  timeoutMs: number,
  fetchImpl: typeof fetch,
): Promise<boolean> {
  if (!config.model.baseUrl) return false;
  return fetchOk(
    `${config.model.baseUrl}/api/tags`,
    {
      method: "GET",
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    },
    fetchImpl,
  );
}

/**
 * Check configuration and dependency reachability. Only fixed status words and
 * field names are returned; secrets and dependency error text are never echoed.
 */
export async function checkReadiness(options: ReadinessOptions = {}): Promise<ReadinessReport> {
  const config = options.config ?? getBackendConfig();
  const timeoutMs = options.timeoutMs ?? 2000;
  const configIssues = validateBackendConfig(config);
  const fetchImpl = options.fetchImpl ?? fetch;

  if (configIssues.length > 0) {
    return {
      ready: false,
      checks: { config: "fail", supabase: "skipped", database: "skipped", model: "skipped" },
      issues: configIssues,
    };
  }

  const probeSupabase =
    options.probeSupabase ??
    ((value: BackendConfig) => probeSupabaseDefault(value, timeoutMs, fetchImpl));
  const probeDatabase =
    options.probeDatabase ??
    ((value: BackendConfig) => probeDatabaseDefault(value, timeoutMs, fetchImpl));
  const probeModel =
    options.probeModel ??
    ((value: BackendConfig) => probeModelDefault(value, timeoutMs, fetchImpl));

  const [supabaseOk, databaseOk, modelOk] = await Promise.all([
    probeSupabase(config).catch(() => false),
    probeDatabase(config).catch(() => false),
    probeModel(config).catch(() => false),
  ]);

  const issues: ErrorDetail[] = [];
  if (!supabaseOk) issues.push({ field: "supabase", issue: "unreachable" });
  if (!databaseOk) issues.push({ field: "database", issue: "unreachable" });
  if (!modelOk) issues.push({ field: "model", issue: "unreachable" });

  return {
    ready: issues.length === 0,
    checks: {
      config: "ok",
      supabase: supabaseOk ? "ok" : "fail",
      database: databaseOk ? "ok" : "fail",
      model: modelOk ? "ok" : "fail",
    },
    issues,
  };
}

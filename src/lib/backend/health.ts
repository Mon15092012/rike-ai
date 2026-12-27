import { getBackendConfig, type BackendConfig } from "./config";

export interface HealthPayload {
  status: "ok";
  service: string;
  environment: string;
  checks: { process: "ok" };
}

export function buildHealthPayload(config: BackendConfig = getBackendConfig()): HealthPayload {
  return {
    status: "ok",
    service: config.service,
    environment: config.environment,
    checks: { process: "ok" },
  };
}

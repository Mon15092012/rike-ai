export type ChatOutcome = "complete" | "aborted" | "error" | "rejected";

export interface ChatMetricInput {
  outcome: ChatOutcome;
  modelVersion: string | null;
  durationMs: number;
  firstTokenMs: number | null;
  deltaCount: number;
  promptTokens: number | null;
  completionTokens: number | null;
  errorCode: string | null;
  httpStatus: number;
  userId?: string | null;
}

export interface ChatMetricEvent {
  id: string;
  recordedAt: string;
  kind: "chat";
  outcome: ChatOutcome;
  modelVersion: string | null;
  durationMs: number;
  firstTokenMs: number | null;
  deltaCount: number;
  promptTokens: number | null;
  completionTokens: number | null;
  errorCode: string | null;
  httpStatus: number;
  userId: string | null;
}

export interface TelemetryAlert {
  id: string;
  severity: "warning";
  message: string;
}

export interface CostAttribution {
  hostedInferenceCalls: number;
  hostedInferencePrice: null;
  localOllamaRequests: number;
  localOllamaPromptTokens: number;
  localOllamaCompletionTokens: number;
  unitPrice: null;
  byModel: Array<{
    modelVersion: string;
    requestCount: number;
    promptTokens: number;
    completionTokens: number;
  }>;
}

export interface TelemetrySnapshot {
  recordedAt: string;
  requestCount: number;
  errorCount: number;
  abortCount: number;
  queueDepth: number;
  latencyMsP50: number | null;
  latencyMsP95: number | null;
  firstTokenMsP50: number | null;
  promptTokensTotal: number;
  completionTokensTotal: number;
  modelVersions: string[];
  rssBytes: number;
  heapUsedBytes: number;
  alerts: TelemetryAlert[];
  cost: CostAttribution;
  recent: ChatMetricEvent[];
}

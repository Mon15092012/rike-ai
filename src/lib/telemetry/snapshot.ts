import { ALERT_ERROR_COUNT, ALERT_QUEUE_DEPTH } from "./policy";
import { currentQueueDepth, listChatEvents } from "./store";
import type { ChatMetricEvent, CostAttribution, TelemetryAlert, TelemetrySnapshot } from "./types";

function percentile(values: number[], fraction: number): number | null {
  if (values.length === 0) return null;
  const sorted = values.slice().sort((a, b) => a - b);
  const index = Math.min(
    sorted.length - 1,
    Math.max(0, Math.floor((sorted.length - 1) * fraction)),
  );
  return sorted[index] ?? null;
}

function sumTokens(events: ChatMetricEvent[], key: "promptTokens" | "completionTokens"): number {
  return events.reduce((sum, event) => sum + (event[key] ?? 0), 0);
}

function costFrom(events: ChatMetricEvent[]): CostAttribution {
  const byModel = new Map<
    string,
    { requestCount: number; promptTokens: number; completionTokens: number }
  >();
  for (const event of events) {
    if (!event.modelVersion) continue;
    const current = byModel.get(event.modelVersion) ?? {
      requestCount: 0,
      promptTokens: 0,
      completionTokens: 0,
    };
    current.requestCount += 1;
    current.promptTokens += event.promptTokens ?? 0;
    current.completionTokens += event.completionTokens ?? 0;
    byModel.set(event.modelVersion, current);
  }
  return {
    hostedInferenceCalls: 0,
    hostedInferencePrice: null,
    localOllamaRequests: events.length,
    localOllamaPromptTokens: sumTokens(events, "promptTokens"),
    localOllamaCompletionTokens: sumTokens(events, "completionTokens"),
    unitPrice: null,
    byModel: [...byModel.entries()].map(([modelVersion, counts]) => ({
      modelVersion,
      ...counts,
    })),
  };
}

export function evaluateAlerts(snapshot: {
  errorCount: number;
  queueDepth: number;
}): TelemetryAlert[] {
  const alerts: TelemetryAlert[] = [];
  if (snapshot.errorCount >= ALERT_ERROR_COUNT) {
    alerts.push({
      id: "error_count",
      severity: "warning",
      message: `Error events in the current ring reached ${snapshot.errorCount}.`,
    });
  }
  if (snapshot.queueDepth >= ALERT_QUEUE_DEPTH) {
    alerts.push({
      id: "queue_depth",
      severity: "warning",
      message: `In-flight chat streams reached ${snapshot.queueDepth}.`,
    });
  }
  return alerts;
}

export function buildTelemetrySnapshot(): TelemetrySnapshot {
  const events = listChatEvents();
  const errorCount = events.filter(
    (event) => event.outcome === "error" || event.outcome === "rejected",
  ).length;
  const abortCount = events.filter((event) => event.outcome === "aborted").length;
  const durations = events.map((event) => event.durationMs);
  const firstTokens = events
    .map((event) => event.firstTokenMs)
    .filter((value): value is number => value !== null);
  const modelVersions = [
    ...new Set(
      events.map((event) => event.modelVersion).filter((value): value is string => !!value),
    ),
  ];
  const memory = process.memoryUsage();
  const queueDepth = currentQueueDepth();
  const snapshotBase = { errorCount, queueDepth };
  return {
    recordedAt: new Date().toISOString(),
    requestCount: events.length,
    errorCount,
    abortCount,
    queueDepth,
    latencyMsP50: percentile(durations, 0.5),
    latencyMsP95: percentile(durations, 0.95),
    firstTokenMsP50: percentile(firstTokens, 0.5),
    promptTokensTotal: sumTokens(events, "promptTokens"),
    completionTokensTotal: sumTokens(events, "completionTokens"),
    modelVersions,
    rssBytes: memory.rss,
    heapUsedBytes: memory.heapUsed,
    alerts: evaluateAlerts(snapshotBase),
    cost: costFrom(events),
    recent: events.slice(-20).reverse(),
  };
}

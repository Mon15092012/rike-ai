import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const { recordChatMetric, countCompletionTokens } = await import("../src/lib/telemetry/record.ts");
const { redactRecord, redactText } = await import("../src/lib/telemetry/redact.ts");
const { ALERT_ERROR_COUNT, ALERT_QUEUE_DEPTH } = await import("../src/lib/telemetry/policy.ts");
const { buildTelemetrySnapshot } = await import("../src/lib/telemetry/snapshot.ts");
const { beginChatStream, currentQueueDepth, endChatStream, resetTelemetryStore } =
  await import("../src/lib/telemetry/store.ts");

test.beforeEach(() => {
  resetTelemetryStore();
});

test("chat telemetry records latency and streaming fields", () => {
  const event = recordChatMetric({
    outcome: "complete",
    modelVersion: "qwen2.5:1.5b",
    durationMs: 40,
    firstTokenMs: 12,
    deltaCount: 3,
    promptTokens: 8,
    completionTokens: 5,
    errorCode: null,
    httpStatus: 200,
    userId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  });
  assert.equal(event.durationMs, 40);
  assert.equal(event.firstTokenMs, 12);
  assert.equal(event.deltaCount, 3);
  const snapshot = buildTelemetrySnapshot();
  assert.equal(snapshot.latencyMsP50, 40);
  assert.equal(snapshot.firstTokenMsP50, 12);
});

test("token counts are stored when available", async () => {
  recordChatMetric({
    outcome: "complete",
    modelVersion: "qwen2.5:1.5b",
    durationMs: 10,
    firstTokenMs: 4,
    deltaCount: 1,
    promptTokens: 11,
    completionTokens: 7,
    errorCode: null,
    httpStatus: 200,
  });
  recordChatMetric({
    outcome: "complete",
    modelVersion: "qwen2.5:1.5b",
    durationMs: 10,
    firstTokenMs: 4,
    deltaCount: 1,
    promptTokens: null,
    completionTokens: null,
    errorCode: null,
    httpStatus: 200,
  });
  const snapshot = buildTelemetrySnapshot();
  assert.equal(snapshot.promptTokensTotal, 11);
  assert.equal(snapshot.completionTokensTotal, 7);
  const counted = await countCompletionTokens("hello");
  assert.equal(typeof counted === "number" || counted === null, true);
  if (typeof counted === "number") assert.equal(counted > 0, true);
});

test("queue depth tracks in-flight streams", () => {
  assert.equal(currentQueueDepth(), 0);
  beginChatStream();
  beginChatStream();
  assert.equal(currentQueueDepth(), 2);
  assert.equal(buildTelemetrySnapshot().queueDepth, 2);
  endChatStream();
  endChatStream();
  assert.equal(currentQueueDepth(), 0);
});

test("model version and infrastructure usage are recorded", () => {
  recordChatMetric({
    outcome: "complete",
    modelVersion: "qwen2.5:1.5b",
    durationMs: 9,
    firstTokenMs: 3,
    deltaCount: 1,
    promptTokens: 2,
    completionTokens: 2,
    errorCode: null,
    httpStatus: 200,
  });
  const snapshot = buildTelemetrySnapshot();
  assert.deepEqual(snapshot.modelVersions, ["qwen2.5:1.5b"]);
  assert.equal(snapshot.rssBytes > 0, true);
  assert.equal(snapshot.heapUsedBytes > 0, true);
});

test("message content and secrets are redacted by default", () => {
  const redacted = redactText("prompt hello Bearer abc.def sb_secret_livevalue user@example.com");
  assert.equal(redacted.includes("Bearer abc.def"), false);
  assert.equal(redacted.includes("sb_secret_livevalue"), false);
  assert.equal(redacted.includes("user@example.com"), false);
  const cleaned = redactRecord({
    content: "secret reply",
    prompt: "hidden prompt",
    errorCode: "live_error",
    note: "Bearer tok_123",
  });
  assert.equal("content" in cleaned, false);
  assert.equal("prompt" in cleaned, false);
  assert.equal(cleaned.errorCode, "live_error");
  assert.equal(String(cleaned.note).includes("tok_123"), false);
  const event = recordChatMetric({
    outcome: "error",
    modelVersion: "qwen2.5:1.5b",
    durationMs: 5,
    firstTokenMs: null,
    deltaCount: 0,
    promptTokens: null,
    completionTokens: null,
    errorCode: "live_error",
    httpStatus: 200,
  });
  assert.equal("content" in event, false);
  assert.equal(JSON.stringify(event).includes("secret reply"), false);
});

test("error metrics record a code, not a reply body", () => {
  const event = recordChatMetric({
    outcome: "error",
    modelVersion: "qwen2.5:1.5b",
    durationMs: 6,
    firstTokenMs: null,
    deltaCount: 0,
    promptTokens: 4,
    completionTokens: 0,
    errorCode: "live_error",
    httpStatus: 200,
  });
  assert.equal(event.errorCode, "live_error");
  assert.equal("content" in event, false);
  assert.equal(buildTelemetrySnapshot().errorCount, 1);
});

test("alerts fire from policy constants", () => {
  for (let index = 0; index < ALERT_ERROR_COUNT; index += 1) {
    recordChatMetric({
      outcome: "rejected",
      modelVersion: null,
      durationMs: 1,
      firstTokenMs: null,
      deltaCount: 0,
      promptTokens: null,
      completionTokens: null,
      errorCode: "sign_in_required",
      httpStatus: 401,
    });
  }
  const errorSnapshot = buildTelemetrySnapshot();
  assert.equal(
    errorSnapshot.alerts.some((alert) => alert.id === "error_count"),
    true,
  );
  resetTelemetryStore();
  for (let index = 0; index < ALERT_QUEUE_DEPTH; index += 1) beginChatStream();
  const queueSnapshot = buildTelemetrySnapshot();
  assert.equal(
    queueSnapshot.alerts.some((alert) => alert.id === "queue_depth"),
    true,
  );
});

test("cost attribution does not invent a price", () => {
  recordChatMetric({
    outcome: "complete",
    modelVersion: "qwen2.5:1.5b",
    durationMs: 8,
    firstTokenMs: 2,
    deltaCount: 1,
    promptTokens: 9,
    completionTokens: 3,
    errorCode: null,
    httpStatus: 200,
  });
  const cost = buildTelemetrySnapshot().cost;
  assert.equal(cost.hostedInferenceCalls, 0);
  assert.equal(cost.hostedInferencePrice, null);
  assert.equal(cost.unitPrice, null);
  assert.equal(cost.localOllamaRequests, 1);
  assert.equal(cost.byModel[0]?.promptTokens, 9);
  assert.equal(cost.byModel[0]?.completionTokens, 3);
});

test("dashboard API and chat route stay privacy-aware", () => {
  const route = readFileSync("src/app/api/admin/telemetry/route.ts", "utf8");
  const chat = readFileSync("src/app/api/chat/stream/route.ts", "utf8");
  const panel = readFileSync("src/components/admin/AdminPanel.tsx", "utf8");
  assert.match(route, /requireSuperAdmin\(/);
  assert.match(chat, /recordChatMetric\(/);
  assert.match(chat, /beginChatStream\(/);
  assert.match(panel, /\/api\/admin\/telemetry/);
  assert.doesNotMatch(route, /history|prompt text|message content/);
});

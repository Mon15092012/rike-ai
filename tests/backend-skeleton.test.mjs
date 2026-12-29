import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";

import {
  getBackendConfig,
  isLoopbackUrl,
  validateBackendConfig,
} from "../src/lib/backend/config.ts";
import { buildHealthPayload } from "../src/lib/backend/health.ts";
import {
  ApiError,
  apiError,
  errorResponse,
  jsonResponse,
  statusError,
  statusErrorCode,
} from "../src/lib/backend/errors.ts";
import { withApiHandler } from "../src/lib/backend/http.ts";
import { createLogger, formatLogEntry, sanitizeLogFields } from "../src/lib/backend/logger.ts";
import { checkReadiness } from "../src/lib/backend/readiness.ts";
import { isRequestId, resolveRequestId, withRequestId } from "../src/lib/backend/request.ts";
import {
  DEFAULT_JSON_BODY_LIMIT_BYTES,
  isPlainObject,
  readJsonBody,
  readJsonObject,
} from "../src/lib/backend/validation.ts";
import {
  createLocalModelGateway,
  DEFAULT_STREAM_TIMEOUT_MS,
  ModelGatewayError,
} from "../src/lib/ai/gateway.ts";
import { resolveProvider, resolveWhisperTarget } from "../src/lib/ai/provider.ts";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const VALID_ENV = {
  NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
  SUPABASE_SECRET_KEY: "sb_secret_test_value_must_not_leak",
  OLLAMA_BASE_URL: "http://127.0.0.1:11434/",
  NODE_ENV: "test",
};

function jsonStreamResponse(lines, init = {}) {
  const encoder = new TextEncoder();
  const body = new ReadableStream({
    start(controller) {
      for (const line of lines) controller.enqueue(encoder.encode(`${line}\n`));
      controller.close();
    },
  });
  return new Response(body, {
    status: 200,
    headers: { "Content-Type": "application/x-ndjson" },
    ...init,
  });
}

// --- Criterion 1: configuration is validated without exposing secret values ---

test("config: reads valid env, normalizes URLs, and never stores the secret value", () => {
  const config = getBackendConfig(VALID_ENV);
  assert.equal(config.service, "rike-ai");
  assert.equal(config.environment, "test");
  assert.equal(config.logLevel, "info");
  assert.equal(config.supabase.url, "https://example.supabase.co");
  assert.equal(config.supabase.publishableKey, "sb_publishable_test");
  assert.equal(config.supabase.secretKeyConfigured, true);
  assert.equal(config.model.provider, "ollama");
  assert.equal(config.model.baseUrl, "http://127.0.0.1:11434");
  assert.equal(config.model.loopback, true);
  assert.equal(JSON.stringify(config).includes("sb_secret_test_value_must_not_leak"), false);
  assert.deepEqual(validateBackendConfig(config), []);
});

test("config: reports missing fields and rejects non-local model URLs", () => {
  const missing = getBackendConfig({});
  const issues = validateBackendConfig(missing);
  assert.deepEqual(issues.map((item) => `${item.field}:${item.issue}`).sort(), [
    "supabase.publishableKey:missing",
    "supabase.secretKey:missing",
    "supabase.url:missing",
  ]);
  assert.equal(missing.model.baseUrl, "http://127.0.0.1:11434");
  assert.equal(missing.model.loopback, true);
  assert.equal(missing.logLevel, "info");
  assert.deepEqual(
    validateBackendConfig({ ...missing, model: { ...missing.model, baseUrl: "" } }),
    [
      { field: "supabase.url", issue: "missing" },
      { field: "supabase.publishableKey", issue: "missing" },
      { field: "supabase.secretKey", issue: "missing" },
      { field: "model.baseUrl", issue: "missing" },
    ],
  );

  const hosted = validateBackendConfig(
    getBackendConfig({ ...VALID_ENV, OLLAMA_BASE_URL: "https://api.example.com" }),
  );
  assert.deepEqual(hosted, [{ field: "model.baseUrl", issue: "not_local" }]);

  const invalid = validateBackendConfig(
    getBackendConfig({ ...VALID_ENV, NEXT_PUBLIC_SUPABASE_URL: "not a url" }),
  );
  assert.deepEqual(invalid, [{ field: "supabase.url", issue: "invalid_url" }]);

  assert.equal(isLoopbackUrl("http://localhost:11434"), true);
  assert.equal(isLoopbackUrl("http://[::1]:11434"), true);
  assert.equal(isLoopbackUrl("http://192.168.1.20:11434"), false);
  assert.equal(isLoopbackUrl("ftp://127.0.0.1"), false);
  assert.equal(getBackendConfig({ ...VALID_ENV, LOG_LEVEL: "debug" }).logLevel, "debug");
  assert.equal(getBackendConfig({ ...VALID_ENV, LOG_LEVEL: "loud" }).logLevel, "info");
});

// --- Criterion 2: request IDs are generated or safely reused ---

test("request IDs: generate UUIDs, reuse valid headers, and replace untrusted values", () => {
  const generated = resolveRequestId(new Request("http://local.test/api/health"));
  assert.match(generated, UUID_PATTERN);

  const supplied = "123e4567-e89b-42d3-a456-426614174000";
  const reused = resolveRequestId(
    new Request("http://local.test/api/health", {
      headers: { "X-Request-Id": supplied },
    }),
  );
  assert.equal(reused, supplied);
  assert.equal(isRequestId(supplied), true);
  assert.equal(isRequestId("not-a-request-id"), false);
  assert.equal(isRequestId("<script>alert(1)</script>"), false);

  const replaced = resolveRequestId(
    new Request("http://local.test/api/health", {
      headers: { "X-Request-Id": "attacker-controlled" },
    }),
  );
  assert.notEqual(replaced, "attacker-controlled");
  assert.match(replaced, UUID_PATTERN);

  const headers = withRequestId({ "Content-Type": "application/json" }, supplied);
  assert.equal(headers.get("x-request-id"), supplied);
  assert.equal(headers.get("content-type"), "application/json");
});

// --- Criterion 3: structured logs are JSON and redact sensitive fields ---

test("logging: emits JSON lines and redacts secret, prompt, content, token, and email fields", () => {
  const fields = sanitizeLogFields({
    secretKey: "sb_secret_value",
    authorization: "Bearer abc.def",
    prompt: "private prompt text",
    messages: [{ content: "private reply" }],
    email: "person@example.com",
    nested: { token: "token-value", safe: "visible", content: "hidden" },
    status: 200,
  });
  const serialized = JSON.stringify(fields);
  assert.equal(serialized.includes("sb_secret_value"), false);
  assert.equal(serialized.includes("abc.def"), false);
  assert.equal(serialized.includes("private prompt text"), false);
  assert.equal(serialized.includes("private reply"), false);
  assert.equal(serialized.includes("person@example.com"), false);
  assert.equal(serialized.includes("token-value"), false);
  assert.equal(fields.nested.safe, "visible");
  assert.equal(fields.nested.token, "[redacted]");
  assert.equal(fields.status, 200);

  const line = formatLogEntry(
    "info",
    "test.event",
    { token: "hidden", durationMs: 12 },
    "123e4567-e89b-42d3-a456-426614174000",
  );
  const entry = JSON.parse(line);
  assert.equal(entry.level, "info");
  assert.equal(entry.service, "rike-ai");
  assert.equal(entry.event, "test.event");
  assert.equal(entry.requestId, "123e4567-e89b-42d3-a456-426614174000");
  assert.equal(entry.token, "[redacted]");
  assert.equal(entry.durationMs, 12);
  assert.match(entry.time, /^\d{4}-\d{2}-\d{2}T/);

  const lines = [];
  const logger = createLogger("req-1", {
    level: "warn",
    sink: (output, level) => lines.push({ output, level }),
  });
  logger.info("ignored", { secretKey: "hidden" });
  logger.warn("kept", { code: "test" });
  logger.child({ area: "chat" }).error("child-error", { code: "broken" });
  assert.equal(lines.length, 2);
  assert.equal(lines[0].level, "warn");
  assert.equal(JSON.parse(lines[0].output).event, "kept");
  assert.equal(JSON.parse(lines[1].output).area, "chat");
  assert.equal(JSON.parse(lines[1].output).level, "error");
});

// --- Criterion 4: errors use one envelope and unexpected errors stay generic ---

test("errors: envelope has code, message, retryable, requestId, details, and header", async () => {
  const requestId = "123e4567-e89b-42d3-a456-426614174001";
  const response = errorResponse(requestId, {
    status: 422,
    code: "validation_failed",
    message: "The request is invalid.",
    details: [{ field: "title", issue: "required" }],
  });
  assert.equal(response.status, 422);
  assert.equal(response.headers.get("x-request-id"), requestId);
  assert.match(response.headers.get("content-type"), /application\/json/);
  const body = await response.json();
  assert.deepEqual(body, {
    error: {
      code: "validation_failed",
      message: "The request is invalid.",
      retryable: false,
      requestId,
      details: [{ field: "title", issue: "required" }],
    },
  });

  const ok = jsonResponse({ status: "ok" }, { requestId });
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get("x-request-id"), requestId);
  assert.equal(ok.headers.get("cache-control"), "no-store");
  assert.deepEqual(await ok.json(), { status: "ok" });

  const wrapped = apiError(
    requestId,
    new ApiError({
      status: 409,
      code: "version_mismatch",
      message: "The conversation changed. Reload and try again.",
      retryable: true,
    }),
  );
  assert.equal(wrapped.status, 409);
  assert.equal((await wrapped.json()).error.retryable, true);
});

test("errors: status helper maps status codes and keeps the same envelope", async () => {
  assert.equal(statusErrorCode(400), "bad_request");
  assert.equal(statusErrorCode(403), "forbidden");
  assert.equal(statusErrorCode(413), "payload_too_large");
  assert.equal(statusErrorCode(503), "service_unavailable");
  assert.equal(statusErrorCode(418), "bad_request");
  assert.equal(statusErrorCode(599), "service_unavailable");

  const requestId = "123e4567-e89b-42d3-a456-426614174003";
  const response = statusError(requestId, 403, "Super Admin only.");
  assert.equal(response.status, 403);
  assert.equal(response.headers.get("x-request-id"), requestId);
  const body = await response.json();
  assert.equal(body.error.code, "forbidden");
  assert.equal(body.error.message, "Super Admin only.");
  assert.equal(body.error.retryable, false);
  assert.equal(body.error.requestId, requestId);

  const unavailable = statusError(requestId, 503, "Service is temporarily unavailable.");
  assert.equal((await unavailable.json()).error.retryable, true);
});

test("errors: handler wrapper adds request ID, logs outcomes, and hides raw exceptions", async () => {
  const requestId = "123e4567-e89b-42d3-a456-426614174002";
  const logs = [];
  const sink = (line, level) => logs.push({ line: JSON.parse(line), level });

  const ok = await withApiHandler(
    new Request("http://local.test/api/example", {
      headers: { "X-Request-Id": requestId },
    }),
    "test.example",
    async ({ requestId: id }) => {
      assert.equal(id, requestId);
      return jsonResponse({ ok: true }, { requestId: id });
    },
    { level: "debug", sink },
  );
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get("x-request-id"), requestId);
  assert.equal(logs.at(-1).line.event, "test.example.completed");
  assert.equal(logs.at(-1).line.status, 200);
  assert.equal(logs.at(-1).line.requestId, requestId);
  assert.equal(typeof logs.at(-1).line.durationMs, "number");

  const failed = await withApiHandler(
    new Request("http://local.test/api/example", { method: "POST" }),
    "test.example",
    async () => {
      throw new ApiError({
        status: 400,
        code: "bad_request",
        message: "The request is malformed.",
      });
    },
    { level: "debug", sink },
  );
  const failedBody = await failed.json();
  assert.equal(failed.status, 400);
  assert.equal(failedBody.error.code, "bad_request");
  assert.equal(failedBody.error.message, "The request is malformed.");
  assert.match(failedBody.error.requestId, UUID_PATTERN);
  assert.equal(failed.headers.get("x-request-id"), failedBody.error.requestId);
  assert.equal(logs.at(-1).line.event, "test.example.failed");
  assert.equal(logs.at(-1).line.level, "warn");

  const crash = await withApiHandler(
    new Request("http://local.test/api/example"),
    "test.example",
    async () => {
      throw new Error("postgres://user:secret@host/db failed at line 42");
    },
    { level: "debug", sink },
  );
  const crashText = await crash.text();
  assert.equal(crash.status, 500);
  assert.equal(crashText.includes("postgres"), false);
  assert.equal(crashText.includes("secret"), false);
  assert.equal(JSON.parse(crashText).error.code, "internal_error");
  assert.equal(JSON.parse(crashText).error.message, "Something went wrong. Try again.");
  assert.equal(logs.at(-1).line.level, "error");
  assert.equal(logs.at(-1).line.errorName, "Error");
});

// --- Criterion 5: JSON body validation enforces shape and size limits ---

test("validation: parses JSON objects, rejects bad JSON and non-objects, and caps body size", async () => {
  assert.equal(isPlainObject({ a: 1 }), true);
  assert.equal(isPlainObject([]), false);
  assert.equal(isPlainObject(null), false);
  assert.equal(DEFAULT_JSON_BODY_LIMIT_BYTES, 1_048_576);

  const parsed = await readJsonObject(
    new Request("http://local.test/api/example", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "ok" }),
    }),
  );
  assert.deepEqual(parsed, { title: "ok" });

  await assert.rejects(
    readJsonBody(
      new Request("http://local.test/api/example", {
        method: "POST",
        body: "{broken",
      }),
    ),
    (error) => error instanceof ApiError && error.status === 400 && error.code === "bad_request",
  );

  await assert.rejects(
    readJsonObject(
      new Request("http://local.test/api/example", {
        method: "POST",
        body: "[1,2,3]",
      }),
    ),
    (error) => error instanceof ApiError && error.status === 400 && error.code === "bad_request",
  );

  await assert.rejects(
    readJsonBody(
      new Request("http://local.test/api/example", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ value: "x".repeat(200) }),
      }),
      { maxBytes: 50 },
    ),
    (error) =>
      error instanceof ApiError && error.status === 413 && error.code === "payload_too_large",
  );

  await assert.rejects(
    readJsonBody(
      new Request("http://local.test/api/example", {
        method: "POST",
        headers: { "Content-Length": "1000" },
        body: "x",
      }),
      { maxBytes: 50 },
    ),
    (error) =>
      error instanceof ApiError && error.status === 413 && error.code === "payload_too_large",
  );

  await assert.rejects(
    readJsonBody(new Request("http://local.test/api/example", { method: "POST" })),
    (error) => error instanceof ApiError && error.status === 400 && error.code === "bad_request",
  );
});

// --- Criterion 6: readiness checks config and dependencies without leaking secrets ---

test("readiness: fails closed on bad config, reports dependency status, and never echoes secrets", async () => {
  const invalidConfig = getBackendConfig({ OLLAMA_BASE_URL: "http://127.0.0.1:11434" });
  let probesCalled = 0;
  const invalid = await checkReadiness({
    config: invalidConfig,
    probeSupabase: async () => {
      probesCalled += 1;
      return true;
    },
    probeDatabase: async () => {
      probesCalled += 1;
      return true;
    },
    probeModel: async () => {
      probesCalled += 1;
      return true;
    },
  });
  assert.equal(invalid.ready, false);
  assert.deepEqual(invalid.checks, {
    config: "fail",
    supabase: "skipped",
    database: "skipped",
    model: "skipped",
  });
  assert.ok(invalid.issues.length >= 3);
  assert.equal(probesCalled, 0);

  const config = getBackendConfig(VALID_ENV);
  const ready = await checkReadiness({
    config,
    probeSupabase: async () => true,
    probeDatabase: async () => true,
    probeModel: async () => true,
  });
  assert.deepEqual(ready, {
    ready: true,
    checks: { config: "ok", supabase: "ok", database: "ok", model: "ok" },
    issues: [],
  });

  const notReady = await checkReadiness({
    config,
    probeSupabase: async () => false,
    probeDatabase: async () => false,
    probeModel: async () => {
      throw new Error("provider secret detail");
    },
  });
  assert.equal(notReady.ready, false);
  assert.deepEqual(notReady.checks, {
    config: "ok",
    supabase: "fail",
    database: "fail",
    model: "fail",
  });
  assert.deepEqual(notReady.issues, [
    { field: "supabase", issue: "unreachable" },
    { field: "database", issue: "unreachable" },
    { field: "model", issue: "unreachable" },
  ]);
  assert.equal(JSON.stringify(notReady).includes("sb_secret_test_value_must_not_leak"), false);
  assert.equal(JSON.stringify(notReady).includes("provider secret detail"), false);
});

test("readiness: probes the database with the public key and a read-only control query", async () => {
  const config = getBackendConfig(VALID_ENV);
  const requests = [];
  const report = await checkReadiness({
    config,
    fetchImpl: async (input, init = {}) => {
      requests.push({ url: String(input), headers: new Headers(init.headers) });
      return new Response("[]", { status: 200 });
    },
  });

  assert.equal(report.ready, true);
  assert.equal(requests.length, 3);
  const databaseRequest = requests.find(({ url }) => url.includes("/rest/v1/app_control"));
  assert.ok(databaseRequest);
  const databaseUrl = new URL(databaseRequest.url);
  assert.equal(databaseUrl.searchParams.get("select"), "id");
  assert.equal(databaseUrl.searchParams.get("limit"), "1");
  assert.equal(
    databaseRequest.headers.get("apikey"),
    VALID_ENV.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  );
  assert.equal(databaseRequest.headers.get("authorization"), null);
  assert.equal(databaseRequest.url.includes("sb_secret_test_value_must_not_leak"), false);
});

test("health: liveness payload has no dependency calls or configuration secrets", () => {
  const payload = buildHealthPayload(getBackendConfig(VALID_ENV));
  assert.deepEqual(payload, {
    status: "ok",
    service: "rike-ai",
    environment: "test",
    checks: { process: "ok" },
  });
  assert.equal(JSON.stringify(payload).includes("sb_publishable_test"), false);
  assert.equal(JSON.stringify(payload).includes("sb_secret_test_value_must_not_leak"), false);
});

// --- Criterion 7: inference stays behind the internal local-only gateway ---

test("gateway: uses local Ollama only and streams text through the internal interface", async () => {
  const provider = resolveProvider();
  assert.equal(provider.kind, "ollama");
  assert.equal("apiKey" in provider, false);
  assert.equal(resolveWhisperTarget(), null);

  const requests = [];
  const fetchImpl = async (url, init = {}) => {
    requests.push({ url: String(url), init });
    if (String(url).endsWith("/api/chat")) {
      return jsonStreamResponse([
        JSON.stringify({ message: { content: "Hel" } }),
        JSON.stringify({ message: { content: "lo" } }),
      ]);
    }
    return new Response(
      JSON.stringify({ models: [{ name: "qwen2.5:1.5b" }, { name: "other:latest" }] }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  };

  const gateway = createLocalModelGateway({ baseUrl: "http://127.0.0.1:11434", fetchImpl });
  assert.equal(gateway.provider, "ollama");
  assert.equal(await gateway.isAvailable(), true);
  assert.equal(await gateway.resolveModel("rike-live-1"), "qwen2.5:1.5b");

  const chunks = [];
  for await (const chunk of gateway.streamChat({
    resolvedModel: "qwen2.5:1.5b",
    messages: [{ role: "user", content: "Hi" }],
    signal: new AbortController().signal,
    contextWindow: 4096,
  })) {
    chunks.push(chunk);
  }
  assert.equal(chunks.join(""), "Hello");

  const chatCall = requests.find((item) => item.url.endsWith("/api/chat"));
  assert.ok(chatCall);
  assert.equal(chatCall.url, "http://127.0.0.1:11434/api/chat");
  const sentBody = JSON.parse(chatCall.init.body);
  assert.equal(sentBody.model, "qwen2.5:1.5b");
  assert.equal(sentBody.stream, true);
  assert.equal(sentBody.options.num_ctx, 4096);
  const headerNames = Object.keys(chatCall.init.headers ?? {}).map((name) => name.toLowerCase());
  assert.equal(headerNames.includes("authorization"), false);
  assert.equal(
    requests.every((item) => item.url.startsWith("http://127.0.0.1:11434/")),
    true,
  );
});

test("gateway: refuses a non-loopback model URL without calling fetch", async () => {
  let calls = 0;
  const remote = createLocalModelGateway({
    baseUrl: "https://api.example.com",
    fetchImpl: async () => {
      calls += 1;
      return new Response("should not be called", { status: 500 });
    },
  });
  assert.equal(remote.baseUrl, "https://api.example.com");
  assert.equal(await remote.isAvailable(), false);
  assert.equal(calls, 0);
  await assert.rejects(
    () => remote.resolveModel("rike-live-1"),
    (error) =>
      error instanceof ModelGatewayError &&
      error.code === "model_unavailable" &&
      error.retryable === false,
  );
  await assert.rejects(
    async () => {
      let chunks = 0;
      for await (const chunk of remote.streamChat({
        resolvedModel: "qwen2.5:1.5b",
        messages: [{ role: "user", content: "Hi" }],
        signal: new AbortController().signal,
      })) {
        chunks += chunk.length;
      }
      assert.equal(chunks, 0);
    },
    (error) => error instanceof ModelGatewayError && error.code === "model_unavailable",
  );
  assert.equal(calls, 0);
});

test("gateway: reports availability, stream failures, and upstream timeouts as typed errors", async () => {
  let modelRequests = 0;
  const unavailable = createLocalModelGateway({
    baseUrl: "http://127.0.0.1:11434",
    fetchImpl: async () => {
      modelRequests += 1;
      throw new Error("connect ECONNREFUSED 127.0.0.1:11434");
    },
  });
  assert.equal(await unavailable.isAvailable(), false);
  assert.equal(modelRequests, 1);

  const failing = createLocalModelGateway({
    baseUrl: "http://127.0.0.1:11434",
    fetchImpl: async () => new Response("nope", { status: 500 }),
  });
  await assert.rejects(
    async () => {
      let chunks = 0;
      for await (const chunk of failing.streamChat({
        resolvedModel: "qwen2.5:1.5b",
        messages: [{ role: "user", content: "Hi" }],
        signal: new AbortController().signal,
      })) {
        chunks += chunk.length;
      }
      assert.equal(chunks, 0);
    },
    (error) =>
      error instanceof ModelGatewayError &&
      error.code === "model_stream_failed" &&
      error.retryable === true,
  );

  const slow = createLocalModelGateway({
    baseUrl: "http://127.0.0.1:11434",
    fetchImpl: (_url, init) =>
      new Promise((_resolve, reject) => {
        init.signal.addEventListener("abort", () => reject(init.signal.reason));
      }),
  });
  assert.equal(DEFAULT_STREAM_TIMEOUT_MS, 90_000);
  await assert.rejects(
    async () => {
      let chunks = 0;
      for await (const chunk of slow.streamChat({
        resolvedModel: "qwen2.5:1.5b",
        messages: [{ role: "user", content: "Hi" }],
        signal: new AbortController().signal,
        timeoutMs: 10,
      })) {
        chunks += chunk.length;
      }
      assert.equal(chunks, 0);
    },
    (error) =>
      error instanceof ModelGatewayError &&
      error.code === "upstream_timeout" &&
      error.retryable === true,
  );
});

// --- Criterion 8: no hosted AI inference code or public health/ready dependency ---

function collectRouteFiles(dir) {
  const files = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = `${dir}/${entry.name}`;
    if (entry.isDirectory()) files.push(...collectRouteFiles(full));
    else if (entry.name === "route.ts") files.push(full);
  }
  return files;
}

test("boundary: every API route uses the shared wrapper and no route uses NextResponse", () => {
  const routes = collectRouteFiles("src/app/api");
  assert.ok(routes.length >= 23);
  for (const route of routes) {
    const source = readFileSync(route, "utf8");
    assert.match(source, /withApiHandler\(/, `${route} must use withApiHandler`);
    assert.equal(source.includes("NextResponse"), false, `${route} must not use NextResponse`);
  }
});

test("boundary: health and ready are public; no hosted AI provider code remains in the gateway path", () => {
  const proxy = readFileSync("src/lib/supabase/proxy.ts", "utf8");
  assert.match(proxy, /pathname === "\/api\/health"/);
  assert.match(proxy, /pathname === "\/api\/ready"/);
  assert.match(proxy, /resolveRequestId\(request\)/);

  const healthRoute = readFileSync("src/app/api/health/route.ts", "utf8");
  const readyRoute = readFileSync("src/app/api/ready/route.ts", "utf8");
  assert.match(healthRoute, /withApiHandler\(/);
  assert.match(readyRoute, /checkReadiness\(/);
  assert.match(readyRoute, /errorResponse\(/);

  for (const file of [
    "src/lib/ai/provider.ts",
    "src/lib/ai/adapter.ts",
    "src/lib/ai/adapters/ollama.ts",
    "src/lib/ai/gateway.ts",
    "src/app/api/chat/stream/route.ts",
  ]) {
    const source = readFileSync(file, "utf8");
    for (const hosted of [
      "api.openai.com",
      "api.groq.com",
      "openrouter.ai",
      "generativelanguage.googleapis.com",
      "OPENAI_API_KEY",
      "GROQ_API_KEY",
      "GEMINI_API_KEY",
      "OPENROUTER_API_KEY",
    ]) {
      assert.equal(source.includes(hosted), false, `${file} must not reference ${hosted}`);
    }
  }
});

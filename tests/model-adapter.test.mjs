import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  DEFAULT_HEALTH_TIMEOUT_MS,
  DEFAULT_STREAM_TIMEOUT_MS,
  ModelAdapterError,
} from "../src/lib/ai/adapter.ts";
import { createOllamaModelAdapter } from "../src/lib/ai/adapters/ollama.ts";
import { createModelGateway } from "../src/lib/ai/gateway.ts";
import { modelPreferencesFor } from "../src/lib/ai/provider.ts";
import {
  countPromptTokens,
  countTokens,
  renderQwenChatPrompt,
  truncateToTokenLimit,
} from "../src/lib/ai/tokenizer.ts";

function jsonResponse(value, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function ndjsonResponse(chunks) {
  const encoder = new TextEncoder();
  const body = new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
  return new Response(body, {
    status: 200,
    headers: { "Content-Type": "application/x-ndjson" },
  });
}

function controllableChatResponse() {
  const encoder = new TextEncoder();
  const state = { upstreamAborted: false };
  const fetchImpl = async (url, init = {}) => {
    if (String(url).endsWith("/api/tags")) {
      return jsonResponse({ models: [{ name: "qwen2.5:1.5b" }] });
    }
    if (String(url).endsWith("/api/chat")) {
      const body = new ReadableStream({
        start(controller) {
          controller.enqueue(encoder.encode('{"message":{"content":"one"}}\n'));
          init.signal?.addEventListener(
            "abort",
            () => {
              state.upstreamAborted = true;
              try {
                controller.error(init.signal.reason ?? new Error("aborted"));
              } catch {
                // The stream already closed.
              }
            },
            { once: true },
          );
        },
      });
      return new Response(body, { status: 200 });
    }
    return new Response("not found", { status: 404 });
  };
  return { fetchImpl, state };
}

// --- AC-07-01: provider-neutral adapter contract and capability surface ---

test("adapter: exposes provider-neutral capabilities and local metadata", async () => {
  const fetchImpl = async (url) => {
    if (String(url).endsWith("/api/tags")) {
      return jsonResponse({ models: [{ name: "qwen2.5:1.5b" }, { name: "other:latest" }] });
    }
    return new Response("not found", { status: 404 });
  };
  const adapter = createOllamaModelAdapter({
    baseUrl: "http://127.0.0.1:11434",
    fetchImpl,
  });

  assert.equal(adapter.id, "ollama-local");
  assert.equal(adapter.runtime, "ollama");
  assert.equal(adapter.localOnly, true);
  for (const capability of ["tokenization", "prompt", "generation", "health", "metadata"]) {
    assert.equal(typeof adapter[capability], "object", `${capability} capability exists`);
  }
  for (const name of ["countTokens", "countPromptTokens", "truncateToTokenLimit"]) {
    assert.equal(typeof adapter.tokenization[name], "function");
  }
  assert.equal(typeof adapter.prompt.format, "function");
  assert.equal(typeof adapter.generation.resolveModel, "function");
  assert.equal(typeof adapter.generation.open, "function");
  assert.equal(typeof adapter.health.check, "function");
  assert.equal(typeof adapter.metadata.list, "function");
  assert.equal(typeof adapter.metadata.get, "function");

  const list = await adapter.metadata.list();
  assert.deepEqual(
    list.map((item) => item.modelId),
    ["qwen2.5:1.5b", "other:latest"],
  );
  const metadata = await adapter.metadata.get("rike-live-1");
  assert.deepEqual(metadata, {
    modelId: "qwen2.5:1.5b",
    slug: "rike-live-1",
    runtime: "ollama",
    local: true,
    contextWindowTokens: 4096,
    supportsStreaming: true,
    tokenizerId: "qwen2.5",
    promptFormat: "qwen-chat",
  });
  assert.equal(await adapter.generation.resolveModel("rike-live-1"), "qwen2.5:1.5b");
  assert.equal(await adapter.generation.resolveModel("rike-pro"), "qwen2.5:1.5b");
});

test("adapter: tokenization and prompt formatting match the shared local tokenizer", () => {
  const adapter = createOllamaModelAdapter({ baseUrl: "http://127.0.0.1:11434" });
  const messages = [
    { role: "system", content: "You are RIKE-AI." },
    { role: "user", content: "Hello, كيف حالك? বাংলা লেখা।" },
  ];
  const sample = "RIKE-AI বাংলাদেশ 123";

  assert.equal(adapter.tokenization.countTokens(sample), countTokens(sample));
  assert.equal(adapter.tokenization.countPromptTokens(messages), countPromptTokens(messages));
  assert.equal(
    adapter.tokenization.truncateToTokenLimit(sample, 3),
    truncateToTokenLimit(sample, 3),
  );
  assert.equal(adapter.prompt.format(messages), renderQwenChatPrompt(messages));
  assert.ok(adapter.tokenization.countTokens(sample) >= 1);
});

// --- AC-07-02: health checks report ok, unavailable, and misconfigured ---

test("adapter: health reports ok, unavailable, and misconfigured without remote calls", async () => {
  const ok = createOllamaModelAdapter({
    baseUrl: "http://127.0.0.1:11434",
    fetchImpl: async () => jsonResponse({ models: [] }),
  });
  assert.deepEqual(await ok.health.check(), { ok: true, status: "ok" });

  const down = createOllamaModelAdapter({
    baseUrl: "http://127.0.0.1:11434",
    fetchImpl: async () => {
      throw new Error("connect ECONNREFUSED 127.0.0.1:11434");
    },
  });
  assert.deepEqual(await down.health.check(), { ok: false, status: "unavailable" });

  const slow = createOllamaModelAdapter({
    baseUrl: "http://127.0.0.1:11434",
    fetchImpl: (_url, init) =>
      new Promise((_resolve, reject) => {
        init.signal.addEventListener("abort", () => reject(init.signal.reason));
      }),
  });
  assert.deepEqual(await slow.health.check({ timeoutMs: 5 }), {
    ok: false,
    status: "unavailable",
  });

  let calls = 0;
  const remote = createOllamaModelAdapter({
    baseUrl: "https://api.example.com",
    fetchImpl: async () => {
      calls += 1;
      return jsonResponse({ models: [] });
    },
  });
  assert.deepEqual(await remote.health.check(), { ok: false, status: "misconfigured" });
  assert.equal(calls, 0);
});

// --- AC-07-03: local-only NDJSON generation on loopback ---

test("adapter: streams split NDJSON from local loopback with no auth header", async () => {
  const requests = [];
  const fetchImpl = async (url, init = {}) => {
    requests.push({ url: String(url), init });
    if (String(url).endsWith("/api/chat")) {
      return ndjsonResponse(['{"message":{"content":"Hel"}}\n{"message":{"con', 'tent":"lo"}}\n']);
    }
    return jsonResponse({ models: [{ name: "qwen2.5:1.5b" }] });
  };
  const adapter = createOllamaModelAdapter({
    baseUrl: "http://127.0.0.1:11434",
    fetchImpl,
  });
  const session = adapter.generation.open({
    resolvedModel: "qwen2.5:1.5b",
    messages: [{ role: "user", content: "Hi" }],
    contextWindowTokens: 4096,
  });
  const chunks = [];
  for await (const chunk of session.stream) chunks.push(chunk);
  assert.deepEqual(chunks, ["Hel", "lo"]);

  const chatCall = requests.find((item) => item.url.endsWith("/api/chat"));
  assert.ok(chatCall);
  assert.equal(chatCall.url, "http://127.0.0.1:11434/api/chat");
  const body = JSON.parse(chatCall.init.body);
  assert.equal(body.model, "qwen2.5:1.5b");
  assert.equal(body.stream, true);
  assert.equal(body.options.num_ctx, 4096);
  const headerNames = Object.keys(chatCall.init.headers ?? {}).map((name) => name.toLowerCase());
  assert.equal(headerNames.includes("authorization"), false);
  assert.equal(
    requests.every((item) => item.url.startsWith("http://127.0.0.1:11434/")),
    true,
  );
});

test("adapter: resolves a requested slug from installed local models", async () => {
  const fetchImpl = async () =>
    jsonResponse({ models: [{ name: "hermes3:latest" }, { name: "qwen2.5:1.5b" }] });
  const adapter = createOllamaModelAdapter({
    baseUrl: "http://127.0.0.1:11434",
    fetchImpl,
  });
  assert.equal(await adapter.generation.resolveModel("rike-pro"), "hermes3:latest");
  assert.equal(await adapter.generation.resolveModel("rike-live-1"), "qwen2.5:1.5b");
  assert.deepEqual(modelPreferencesFor("rike-demo-1").slug, "rike-live-1");
});

// --- AC-07-04: explicit cancellation and caller abort stop the upstream request ---

test("adapter: explicit cancel stops generation and aborts the upstream request", async () => {
  const { fetchImpl, state } = controllableChatResponse();
  const adapter = createOllamaModelAdapter({
    baseUrl: "http://127.0.0.1:11434",
    fetchImpl,
  });
  const session = adapter.generation.open({
    resolvedModel: "qwen2.5:1.5b",
    messages: [{ role: "user", content: "Hi" }],
  });
  const iterator = session.stream[Symbol.asyncIterator]();
  assert.deepEqual(await iterator.next(), { value: "one", done: false });

  session.cancel();
  assert.equal(session.signal.aborted, true);
  const after = await iterator.next();
  assert.equal(after.done, true);
  assert.equal(state.upstreamAborted, true);
  session.cancel();
});

test("adapter: caller abort signal stops generation and aborts the upstream request", async () => {
  const { fetchImpl, state } = controllableChatResponse();
  const caller = new AbortController();
  const adapter = createOllamaModelAdapter({
    baseUrl: "http://127.0.0.1:11434",
    fetchImpl,
  });
  const session = adapter.generation.open({
    resolvedModel: "qwen2.5:1.5b",
    messages: [{ role: "user", content: "Hi" }],
    signal: caller.signal,
  });
  const iterator = session.stream[Symbol.asyncIterator]();
  assert.deepEqual(await iterator.next(), { value: "one", done: false });

  caller.abort();
  assert.equal(session.signal.aborted, true);
  const after = await iterator.next();
  assert.equal(after.done, true);
  assert.equal(state.upstreamAborted, true);
});

// --- AC-07-05: timeout and failure become typed adapter errors ---

test("adapter: timeout becomes a retryable upstream_timeout error", async () => {
  assert.equal(DEFAULT_STREAM_TIMEOUT_MS, 90_000);
  assert.equal(DEFAULT_HEALTH_TIMEOUT_MS, 5_000);

  const slow = createOllamaModelAdapter({
    baseUrl: "http://127.0.0.1:11434",
    fetchImpl: (_url, init) =>
      new Promise((_resolve, reject) => {
        init.signal.addEventListener("abort", () => reject(init.signal.reason));
      }),
  });
  await assert.rejects(
    async () => {
      const session = slow.generation.open({
        resolvedModel: "qwen2.5:1.5b",
        messages: [{ role: "user", content: "Hi" }],
        timeoutMs: 10,
      });
      for await (const chunk of session.stream) assert.fail(`unexpected chunk: ${chunk}`);
    },
    (error) =>
      error instanceof ModelAdapterError &&
      error.code === "upstream_timeout" &&
      error.retryable === true,
  );
});

test("adapter: invalid NDJSON and failed streams become retryable stream errors", async () => {
  const badJson = createOllamaModelAdapter({
    baseUrl: "http://127.0.0.1:11434",
    fetchImpl: async () => ndjsonResponse(["not-json\n"]),
  });
  await assert.rejects(
    async () => {
      const session = badJson.generation.open({
        resolvedModel: "qwen2.5:1.5b",
        messages: [{ role: "user", content: "Hi" }],
      });
      for await (const chunk of session.stream) assert.fail(`unexpected chunk: ${chunk}`);
    },
    (error) =>
      error instanceof ModelAdapterError &&
      error.code === "model_stream_failed" &&
      error.retryable === true,
  );

  const upstreamError = createOllamaModelAdapter({
    baseUrl: "http://127.0.0.1:11434",
    fetchImpl: async () => ndjsonResponse(['{"error":"model not found"}\n']),
  });
  await assert.rejects(
    async () => {
      const session = upstreamError.generation.open({
        resolvedModel: "missing:latest",
        messages: [{ role: "user", content: "Hi" }],
      });
      for await (const chunk of session.stream) assert.fail(`unexpected chunk: ${chunk}`);
    },
    (error) =>
      error instanceof ModelAdapterError &&
      error.code === "model_stream_failed" &&
      error.retryable === true,
  );
});

// --- AC-07-06: no hidden fallback; remote URLs are refused before any fetch ---

test("adapter: refuses non-loopback URLs before any fetch for every capability", async () => {
  let calls = 0;
  const remote = createOllamaModelAdapter({
    baseUrl: "https://api.example.com",
    fetchImpl: async () => {
      calls += 1;
      return jsonResponse({ models: [{ name: "qwen2.5:1.5b" }] });
    },
  });

  assert.equal(remote.localOnly, true);
  assert.deepEqual(await remote.metadata.list(), []);
  await assert.rejects(
    () => remote.metadata.get("rike-live-1"),
    (error) =>
      error instanceof ModelAdapterError &&
      error.code === "model_unavailable" &&
      error.retryable === false,
  );
  await assert.rejects(
    () => remote.generation.resolveModel("rike-live-1"),
    (error) =>
      error instanceof ModelAdapterError &&
      error.code === "model_unavailable" &&
      error.retryable === false,
  );
  assert.throws(
    () =>
      remote.generation.open({
        resolvedModel: "qwen2.5:1.5b",
        messages: [{ role: "user", content: "Hi" }],
      }),
    (error) =>
      error instanceof ModelAdapterError &&
      error.code === "model_unavailable" &&
      error.retryable === false,
  );
  assert.equal(calls, 0);
});

// --- AC-07-07: gateway facade works with any provider-neutral adapter ---

test("gateway facade: delegates to a fake non-Ollama adapter and always cancels", async () => {
  const calls = { open: 0, cancel: 0 };
  const fakeAdapter = {
    id: "fake-local",
    runtime: "fake-runtime",
    localOnly: true,
    tokenization: {
      countTokens: (text) => text.length,
      countPromptTokens: (messages) => messages.length,
      truncateToTokenLimit: (text) => text,
    },
    prompt: { format: (messages) => messages.map((message) => message.content).join("|") },
    generation: {
      async resolveModel() {
        return "fake-model";
      },
      open() {
        calls.open += 1;
        const controller = new AbortController();
        const stream = (async function* () {
          yield "a";
          yield "b";
          yield "c";
        })();
        return {
          stream,
          cancel() {
            calls.cancel += 1;
            if (!controller.signal.aborted) controller.abort();
          },
          signal: controller.signal,
        };
      },
    },
    health: {
      async check() {
        return { ok: true, status: "ok" };
      },
    },
    metadata: {
      async list() {
        return [];
      },
      async get() {
        return {
          modelId: "fake-model",
          runtime: "fake-runtime",
          local: true,
          contextWindowTokens: 1024,
          supportsStreaming: true,
          tokenizerId: "fake-tokenizer",
          promptFormat: "fake-format",
        };
      },
    },
  };

  const gateway = createModelGateway(fakeAdapter, { baseUrl: "fake://local" });
  assert.equal(gateway.provider, "fake-runtime");
  assert.equal(gateway.baseUrl, "fake://local");
  assert.equal(await gateway.isAvailable(), true);
  assert.equal(await gateway.resolveModel("anything"), "fake-model");

  const chunks = [];
  for await (const chunk of gateway.streamChat({
    messages: [{ role: "user", content: "Hi" }],
    signal: new AbortController().signal,
  })) {
    chunks.push(chunk);
  }
  assert.equal(chunks.join(""), "abc");
  assert.equal(calls.open, 1);
  assert.equal(calls.cancel, 1);

  let first = null;
  for await (const chunk of gateway.streamChat({
    messages: [{ role: "user", content: "Hi" }],
    signal: new AbortController().signal,
  })) {
    first = chunk;
    break;
  }
  assert.equal(first, "a");
  assert.equal(calls.open, 2);
  assert.equal(calls.cancel, 2);
});

// --- AC-07-08: adapter path stays local-only with no hosted provider references ---

test("boundary: adapter and gateway path have no hosted provider URLs or keys", () => {
  const adapter = readFileSync("src/lib/ai/adapter.ts", "utf8");
  const ollama = readFileSync("src/lib/ai/adapters/ollama.ts", "utf8");
  assert.match(adapter, /export interface ModelAdapter/);
  assert.match(ollama, /isLoopbackUrl\(baseUrl\)/);
  assert.match(ollama, /\/api\/tags/);
  assert.match(ollama, /\/api\/chat/);

  for (const file of [
    "src/lib/ai/adapter.ts",
    "src/lib/ai/adapters/ollama.ts",
    "src/lib/ai/provider.ts",
    "src/lib/ai/gateway.ts",
    "src/app/api/chat/stream/route.ts",
  ]) {
    const source = readFileSync(file, "utf8").toLowerCase();
    for (const hosted of [
      "api.openai.com",
      "api.groq.com",
      "openrouter.ai",
      "generativelanguage.googleapis.com",
      "anthropic.com",
      "openai_api_key",
      "groq_api_key",
      "gemini_api_key",
      "openrouter_api_key",
    ]) {
      assert.equal(source.includes(hosted), false, `${file} must not reference ${hosted}`);
    }
  }
});

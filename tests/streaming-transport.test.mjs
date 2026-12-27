import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { HttpChatService } from "../src/lib/services/httpChat.ts";

const input = {
  conversationId: "a2000000-0000-4000-8000-000000000001",
  history: [{ role: "user", content: "hello" }],
  settings: { language: "en", responseStyle: "balanced" },
};

function collect(service, handlers = {}) {
  return new Promise((resolve) => {
    const deltas = [];
    service.stream(input, {
      onDelta: (value) => deltas.push(value),
      onDone: (value) => resolve({ kind: "done", value, deltas }),
      onError: (error) => resolve({ kind: "error", error, deltas }),
      ...handlers,
    });
  });
}

test("parses split CRLF SSE chunks and completes exactly once", async () => {
  const previousFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    const chunks = [
      'event: start\r\ndata: {"messageId":"one"}\r\n\r\nevent: del',
      'ta\r\ndata: {"text":"hel"}\r\n\r\nevent: delta\r\ndata: {"text":"lo"}\r\n\r\nevent: done\r\ndata: {"messageId":"one","content":"hello"}\r\n\r\n',
    ];
    return new Response(
      new ReadableStream({
        pull(controller) {
          const chunk = chunks.shift();
          if (chunk) controller.enqueue(new TextEncoder().encode(chunk));
          else controller.close();
        },
      }),
    );
  };
  try {
    const result = await collect(new HttpChatService());
    assert.deepEqual(result, { kind: "done", value: "hello", deltas: ["hel", "lo"] });
    assert.equal(calls, 1, "the client does not reconnect and replay a generation request");
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test("preserves partial output and reports an incomplete stream", async () => {
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async () =>
    new Response('event: delta\ndata: {"text":"partial"}\n\n', {
      headers: { "Content-Type": "text/event-stream" },
    });
  try {
    const result = await collect(new HttpChatService());
    assert.equal(result.kind, "error");
    assert.match(result.error.message, /ended before completion/);
    assert.deepEqual(result.deltas, ["partial"]);
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test("stop cancels the response reader without completion or error callbacks", async () => {
  const previousFetch = globalThis.fetch;
  let canceled = false;
  globalThis.fetch = async () =>
    new Response(
      new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode("event: start\ndata: {}\n\n"));
        },
        cancel() {
          canceled = true;
        },
      }),
    );
  try {
    let callbacks = 0;
    const service = new HttpChatService();
    const controller = service.stream(input, {
      onDelta: () => callbacks++,
      onDone: () => callbacks++,
      onError: () => callbacks++,
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    controller.stop();
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(controller.stopped, true);
    assert.equal(canceled, true);
    assert.equal(callbacks, 0);
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test("server transport is pull-driven, bounded, and cancels the upstream model", () => {
  const route = readFileSync("src/app/api/chat/stream/route.ts", "utf8");
  const adapter = readFileSync("src/lib/ai/adapter.ts", "utf8");
  const ollama = readFileSync("src/lib/ai/adapters/ollama.ts", "utf8");
  assert.match(adapter, /DEFAULT_STREAM_TIMEOUT_MS = 90_000/);
  assert.match(ollama, /AbortSignal\.timeout\(request\.timeoutMs \?\? streamTimeoutMs\)/);
  assert.match(route, /async pull\(controller\)/);
  assert.match(route, /async cancel\(\)/);
  assert.match(route, /streamAbort\.abort\(\)/);
});

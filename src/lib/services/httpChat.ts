import type { ChatInput, ChatService, ChatStreamHandlers, StreamController } from "./chat";

function parseSseBlock(block: string): { event: string; data: string } | null {
  let event = "message";
  const dataLines: string[] = [];
  for (const line of block.split("\n")) {
    if (line.startsWith("event:")) event = line.slice(6).trim();
    else if (line.startsWith("data:")) dataLines.push(line.slice(5).trim());
  }
  if (dataLines.length === 0) return null;
  return { event, data: dataLines.join("\n") };
}

export class HttpChatService implements ChatService {
  private abort: AbortController | null = null;
  private active: StreamController | null = null;

  private run(input: ChatInput, handlers: ChatStreamHandlers): StreamController {
    this.stop();

    const abort = new AbortController();
    this.abort = abort;
    let streamReader: ReadableStreamDefaultReader<Uint8Array> | null = null;
    let stopped = false;
    let full = "";

    const controller: StreamController = {
      stop: () => {
        stopped = true;
        abort.abort();
        void streamReader?.cancel().catch(() => undefined);
        if (this.active === controller) this.active = null;
      },
      get stopped() {
        return stopped;
      },
    };
    this.active = controller;

    void (async () => {
      let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
      try {
        const response = await fetch("/api/chat/stream", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(input),
          signal: AbortSignal.any([abort.signal, AbortSignal.timeout(125_000)]),
        });

        if (!response.ok) {
          const payload = (await response.json().catch(() => null)) as {
            error?: string | { message?: string };
          } | null;
          const message =
            typeof payload?.error === "string" ? payload.error : payload?.error?.message;
          throw new Error(message || "Live reply failed. Try again.");
        }
        if (!response.body) throw new Error("Live reply stream was empty.");

        handlers.onStart?.();
        reader = response.body.getReader();
        streamReader = reader;
        const decoder = new TextDecoder();
        let buffer = "";
        let receivedDone = false;

        while (!stopped) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const parts = buffer.split(/\r?\n\r?\n/);
          buffer = parts.pop() ?? "";
          for (const part of parts) {
            const parsed = parseSseBlock(part);
            if (!parsed) continue;
            if (parsed.event === "delta") {
              const data = JSON.parse(parsed.data) as { text?: string };
              const text = data.text ?? "";
              if (!text) continue;
              full += text;
              handlers.onDelta(text);
            } else if (parsed.event === "error") {
              const data = JSON.parse(parsed.data) as { message?: string };
              throw new Error(data.message || "Live reply failed. Try again.");
            } else if (parsed.event === "done") {
              const data = JSON.parse(parsed.data) as { content?: string };
              if (data.content) full = data.content;
              receivedDone = true;
              break;
            }
          }
          if (receivedDone) break;
        }

        if (stopped) return;
        if (!receivedDone) {
          throw new Error(
            full
              ? "The stream ended before completion. Your partial reply is available; retry to continue."
              : "The stream ended before the reply started. Try again.",
          );
        }
        if (this.active === controller) this.active = null;
        handlers.onDone(full);
      } catch (error) {
        if (stopped || abort.signal.aborted) return;
        if (this.active === controller) this.active = null;
        handlers.onError(
          error instanceof Error ? error : new Error("Live reply failed. Try again."),
        );
      } finally {
        if (reader) {
          await reader.cancel().catch(() => undefined);
          reader.releaseLock();
          if (streamReader === reader) streamReader = null;
        }
      }
    })();

    return controller;
  }

  async send(input: ChatInput): Promise<string> {
    return new Promise((resolve, reject) => {
      this.stream(input, {
        onDelta: () => undefined,
        onDone: resolve,
        onError: reject,
      });
    });
  }

  stream(input: ChatInput, handlers: ChatStreamHandlers): StreamController {
    return this.run(input, handlers);
  }

  regenerate(input: ChatInput, handlers: ChatStreamHandlers): StreamController {
    return this.run(input, handlers);
  }

  stop(): void {
    if (this.active) {
      this.active.stop();
      this.active = null;
    }
    this.abort = null;
  }
}

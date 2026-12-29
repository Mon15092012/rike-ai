import { isLoopbackUrl } from "../../backend/config";
import {
  DEFAULT_HEALTH_TIMEOUT_MS,
  DEFAULT_STREAM_TIMEOUT_MS,
  ModelAdapterError,
  type GenerationRequest,
  type GenerationSession,
  type ModelAdapter,
  type ModelHealth,
  type ModelMetadata,
} from "../adapter";
import { CONTEXT_WINDOW_TOKENS } from "../assemble";
import { modelPreferencesFor, resolveProvider, type ChatProvider } from "../provider";
import {
  countPromptTokens as countPromptTokensWithTokenizer,
  countTokens as countTextTokens,
  renderQwenChatPrompt,
  truncateToTokenLimit as truncateTextToTokenLimit,
} from "../tokenizer";

export const OLLAMA_ADAPTER_ID = "ollama-local";
export const OLLAMA_RUNTIME = "ollama";
export const OLLAMA_TOKENIZER_ID = "qwen2.5";
export const OLLAMA_PROMPT_FORMAT = "qwen-chat";

export interface OllamaModelAdapterOptions {
  provider?: ChatProvider;
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  contextWindowTokens?: number;
  healthTimeoutMs?: number;
  streamTimeoutMs?: number;
}

/**
 * Local self-hosted Ollama adapter. It accepts a loopback base URL only and
 * never sends a request to a remote inference API.
 */
export function createOllamaModelAdapter(options: OllamaModelAdapterOptions = {}): ModelAdapter {
  const baseProvider = options.provider ?? resolveProvider();
  const baseUrl = (options.baseUrl ?? baseProvider.baseUrl).replace(/\/+$/, "");
  const fetchImpl = options.fetchImpl ?? fetch;
  const contextWindowTokens = options.contextWindowTokens ?? CONTEXT_WINDOW_TOKENS;
  const healthTimeoutMs = options.healthTimeoutMs ?? DEFAULT_HEALTH_TIMEOUT_MS;
  const streamTimeoutMs = options.streamTimeoutMs ?? DEFAULT_STREAM_TIMEOUT_MS;
  const localOnly = isLoopbackUrl(baseUrl);

  const assertLocal = () => {
    if (!localOnly) {
      throw new ModelAdapterError(
        "model_unavailable",
        "Live model must use a local loopback address.",
        false,
      );
    }
  };

  async function fetchInstalledModels(): Promise<string[]> {
    try {
      const response = await fetchImpl(`${baseUrl}/api/tags`, { cache: "no-store" });
      if (!response.ok) return [];
      const body = (await response.json()) as { models?: Array<{ name?: string }> };
      return (body.models ?? []).map((model) => model.name ?? "").filter(Boolean);
    } catch {
      return [];
    }
  }

  async function resolveModel(modelSlug?: string): Promise<string> {
    assertLocal();
    const preferences = modelPreferencesFor(modelSlug);
    const installed = await fetchInstalledModels();
    for (const name of preferences.preferred) {
      if (installed.includes(name)) return name;
    }
    return installed[0] ?? preferences.preferred[0];
  }

  function metadataFor(modelId: string, slug?: string): ModelMetadata {
    return {
      modelId,
      ...(slug ? { slug } : {}),
      runtime: OLLAMA_RUNTIME,
      local: true,
      contextWindowTokens,
      supportsStreaming: true,
      tokenizerId: OLLAMA_TOKENIZER_ID,
      promptFormat: OLLAMA_PROMPT_FORMAT,
    };
  }

  function openGeneration(request: GenerationRequest): GenerationSession {
    assertLocal();

    const controller = new AbortController();
    const external = request.signal;
    const onExternalAbort = () => controller.abort(external?.reason);
    if (external) {
      if (external.aborted) onExternalAbort();
      else external.addEventListener("abort", onExternalAbort, { once: true });
    }

    const timeoutSignal = AbortSignal.timeout(request.timeoutMs ?? streamTimeoutMs);
    const upstreamSignal = AbortSignal.any([controller.signal, timeoutSignal]);
    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      external?.removeEventListener("abort", onExternalAbort);
    };
    const cancel = () => {
      if (!controller.signal.aborted) controller.abort();
      cleanup();
    };

    const stream = (async function* () {
      let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
      let completed = false;
      try {
        const model = request.resolvedModel ?? (await resolveModel(request.modelSlug));
        const response = await fetchImpl(`${baseUrl}/api/chat`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            model,
            messages: request.messages.map((message) => ({
              role: message.role,
              content: message.content,
              ...(message.images?.length ? { images: message.images } : {}),
            })),
            stream: true,
            keep_alive: "30m",
            options: { num_ctx: request.contextWindowTokens ?? contextWindowTokens },
          }),
          signal: upstreamSignal,
        });
        if (!response.ok || !response.body) {
          throw new ModelAdapterError(
            "model_stream_failed",
            "Live model did not start. Check that Ollama is running.",
            true,
          );
        }

        const parseLine = (line: string): string => {
          const trimmed = line.trim();
          if (!trimmed) return "";
          let json: { message?: { content?: string }; error?: string };
          try {
            json = JSON.parse(trimmed) as typeof json;
          } catch {
            throw new ModelAdapterError(
              "model_stream_failed",
              "Live reply was not valid. Try again.",
              true,
            );
          }
          if (json.error) {
            throw new ModelAdapterError(
              "model_stream_failed",
              "Live reply failed. Try again.",
              true,
            );
          }
          return json.message?.content ?? "";
        };

        reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";
          for (const line of lines) {
            if (controller.signal.aborted) return;
            const text = parseLine(line);
            if (text) yield text;
          }
        }
        if (controller.signal.aborted) return;
        const tail = parseLine(buffer);
        if (tail) yield tail;
        completed = true;
      } catch (error) {
        if (error instanceof ModelAdapterError) throw error;
        if (controller.signal.aborted) return;
        if (timeoutSignal.aborted) {
          throw new ModelAdapterError(
            "upstream_timeout",
            "The model took too long to respond. Try again.",
            true,
          );
        }
        throw new ModelAdapterError(
          "model_stream_failed",
          "Live model did not start. Check that Ollama is running.",
          true,
        );
      } finally {
        if (reader) {
          if (!completed) await reader.cancel().catch(() => undefined);
          reader.releaseLock();
        }
        cleanup();
      }
    })();

    return { stream, cancel, signal: controller.signal };
  }

  return {
    id: OLLAMA_ADAPTER_ID,
    runtime: OLLAMA_RUNTIME,
    localOnly: true,

    tokenization: {
      countTokens: (text) => countTextTokens(text),
      countPromptTokens: (messages) => countPromptTokensWithTokenizer(messages),
      truncateToTokenLimit: (text, maxTokens) => truncateTextToTokenLimit(text, maxTokens),
    },

    prompt: {
      format: (messages) => renderQwenChatPrompt(messages),
    },

    generation: {
      resolveModel,
      open: openGeneration,
    },

    health: {
      async check(checkOptions = {}): Promise<ModelHealth> {
        if (!localOnly) return { ok: false, status: "misconfigured" };
        const timeoutSignal = AbortSignal.timeout(checkOptions.timeoutMs ?? healthTimeoutMs);
        const signal = checkOptions.signal
          ? AbortSignal.any([checkOptions.signal, timeoutSignal])
          : timeoutSignal;
        try {
          const response = await fetchImpl(`${baseUrl}/api/tags`, {
            cache: "no-store",
            signal,
          });
          return response.ok ? { ok: true, status: "ok" } : { ok: false, status: "unavailable" };
        } catch {
          return { ok: false, status: "unavailable" };
        }
      },
    },

    metadata: {
      async list(): Promise<ModelMetadata[]> {
        if (!localOnly) return [];
        const installed = await fetchInstalledModels();
        return installed.map((modelId) => metadataFor(modelId));
      },
      async get(modelSlug?: string): Promise<ModelMetadata> {
        assertLocal();
        const preferences = modelPreferencesFor(modelSlug);
        const modelId = await resolveModel(modelSlug);
        return metadataFor(modelId, preferences.slug);
      },
    },
  };
}

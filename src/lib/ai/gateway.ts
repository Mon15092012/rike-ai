import type { ModelAdapter, ModelMessage } from "./adapter";
import { createOllamaModelAdapter } from "./adapters/ollama";
import { resolveProvider, type ChatProvider } from "./provider";

export { DEFAULT_STREAM_TIMEOUT_MS, ModelAdapterError as ModelGatewayError } from "./adapter";
export type { ModelAdapterErrorCode as ModelGatewayErrorCode, ModelMessage } from "./adapter";

export interface StreamChatOptions {
  modelSlug?: string;
  resolvedModel?: string;
  messages: ModelMessage[];
  signal: AbortSignal;
  contextWindow?: number;
  timeoutMs?: number;
}

/**
 * Compatibility facade used by the chat route. It delegates every operation
 * to a provider-neutral ModelAdapter. The adapter is local Ollama only.
 */
export interface ModelGateway {
  readonly provider: string;
  readonly baseUrl: string;
  isAvailable(): Promise<boolean>;
  resolveModel(modelSlug?: string): Promise<string>;
  streamChat(options: StreamChatOptions): AsyncGenerator<string>;
}

export interface LocalModelGatewayOptions {
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  provider?: ChatProvider;
  adapter?: ModelAdapter;
}

export function createModelGateway(
  adapter: ModelAdapter,
  options: { baseUrl?: string } = {},
): ModelGateway {
  return {
    provider: adapter.runtime,
    baseUrl: options.baseUrl ?? adapter.id,

    async isAvailable() {
      return (await adapter.health.check()).ok;
    },

    resolveModel(modelSlug) {
      return adapter.generation.resolveModel(modelSlug);
    },

    async *streamChat({
      modelSlug,
      resolvedModel,
      messages,
      signal,
      contextWindow,
      timeoutMs,
    }: StreamChatOptions) {
      const session = adapter.generation.open({
        modelSlug,
        resolvedModel,
        messages,
        contextWindowTokens: contextWindow,
        timeoutMs,
        signal,
      });
      try {
        for await (const chunk of session.stream) yield chunk;
      } finally {
        session.cancel();
      }
    },
  };
}

export function createLocalModelGateway(options: LocalModelGatewayOptions = {}): ModelGateway {
  const baseProvider = options.provider ?? resolveProvider();
  const baseUrl = (options.baseUrl ?? baseProvider.baseUrl).replace(/\/+$/, "");
  const adapter =
    options.adapter ??
    createOllamaModelAdapter({
      provider: { ...baseProvider, baseUrl },
      fetchImpl: options.fetchImpl,
    });
  return createModelGateway(adapter, { baseUrl });
}

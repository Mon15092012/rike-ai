export interface ModelMessage {
  role: string;
  content: string;
  images?: string[];
}

export interface ModelMetadata {
  /** Runtime model identifier used by the local runtime. */
  modelId: string;
  /** Optional application model slug requested by a client. */
  slug?: string;
  /** Runtime family that serves the model. */
  runtime: string;
  /** True only for a local or self-hosted runtime. */
  local: boolean;
  contextWindowTokens: number;
  supportsStreaming: boolean;
  tokenizerId: string;
  promptFormat: string;
}

export type ModelHealthStatus = "ok" | "unavailable" | "misconfigured";

export interface ModelHealth {
  ok: boolean;
  status: ModelHealthStatus;
}

export type ModelAdapterErrorCode =
  "model_unavailable" | "model_stream_failed" | "upstream_timeout";

export class ModelAdapterError extends Error {
  readonly code: ModelAdapterErrorCode;
  readonly retryable: boolean;

  constructor(code: ModelAdapterErrorCode, message: string, retryable: boolean) {
    super(message);
    this.name = "ModelAdapterError";
    this.code = code;
    this.retryable = retryable;
  }
}

export interface TokenizationCapability {
  countTokens(text: string): number;
  countPromptTokens(messages: ModelMessage[]): number;
  truncateToTokenLimit(text: string, maxTokens: number): string;
}

export interface PromptFormatCapability {
  /** Render the prompt form used by this runtime's token counting. */
  format(messages: ModelMessage[]): string;
}

export interface GenerationRequest {
  modelSlug?: string;
  resolvedModel?: string;
  messages: ModelMessage[];
  contextWindowTokens?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export interface GenerationSession {
  stream: AsyncIterable<string>;
  /** Stop generation and release the upstream request. Safe to call more than once. */
  cancel(): void;
  /** Aborted when the caller cancels or the caller's signal stops generation. */
  readonly signal: AbortSignal;
}

export interface GenerationCapability {
  resolveModel(modelSlug?: string): Promise<string>;
  open(request: GenerationRequest): GenerationSession;
}

export interface HealthCapability {
  check(options?: { signal?: AbortSignal; timeoutMs?: number }): Promise<ModelHealth>;
}

export interface MetadataCapability {
  list(): Promise<ModelMetadata[]>;
  get(modelSlug?: string): Promise<ModelMetadata>;
}

/**
 * Provider-neutral internal interface for all model work.
 * Routes and services depend on this interface, not on a provider client.
 * Implementations must be local or self-hosted. No implementation may fall
 * back to an external inference API.
 */
export interface ModelAdapter {
  readonly id: string;
  readonly runtime: string;
  readonly localOnly: boolean;
  readonly tokenization: TokenizationCapability;
  readonly prompt: PromptFormatCapability;
  readonly generation: GenerationCapability;
  readonly health: HealthCapability;
  readonly metadata: MetadataCapability;
}

export const DEFAULT_STREAM_TIMEOUT_MS = 90_000;
export const DEFAULT_HEALTH_TIMEOUT_MS = 5_000;

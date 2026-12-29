import type { Attachment, Role, Settings } from "../types";

/** One turn sent to the model. */
export interface ChatTurn {
  role: Role;
  content: string;
  attachments?: Attachment[];
  /** Base64 image payloads added by the owner checked attachment loader. */
  images?: string[];
  /** Optional owner tag. Foreign owners are dropped during assembly. */
  ownerUserId?: string;
  /** Optional conversation tag. Foreign conversations are dropped during assembly. */
  conversationId?: string;
}

export interface ChatInput {
  conversationId: string;
  /** Full conversation history, oldest first. The last user turn is the prompt. */
  history: ChatTurn[];
  settings: Pick<Settings, "language" | "responseStyle">;
  /** Selected model slug from the composer. */
  model?: string;
  /** Memory notes from Settings, sent as context. */
  memory?: string[];
  /** Optional extractive or stored summary of omitted earlier turns. */
  summary?: string;
  /** Search the user's latest text with the configured local SearXNG service. */
  webSearch?: boolean;
}

export interface ChatStreamHandlers {
  /** Called when the reply starts (after request setup). */
  onStart?: () => void;
  /** Called for each streamed text piece. */
  onDelta: (delta: string) => void;
  /** Called once when the stream ends normally with the full text. */
  onDone: (fullText: string) => void;
  /** Called once when the stream fails. */
  onError: (error: Error) => void;
}

export interface StreamController {
  /** Stop the stream. No further handler is called after stop(). */
  stop: () => void;
  readonly stopped: boolean;
}

/**
 * Typed chat contract. The UI only depends on this interface.
 * HttpChatService talks to POST /api/chat/stream.
 * See docs/API.md for the HTTP contract this mirrors.
 */
export interface ChatService {
  /** Non-streaming send. Resolves with the full reply text. */
  send(input: ChatInput): Promise<string>;
  /** Streaming send. Deltas are pushed through handlers. */
  stream(input: ChatInput, handlers: ChatStreamHandlers): StreamController;
  /** Stop the active stream, if any. */
  stop(): void;
  /** Stream a fresh reply for the existing history (last turn is a user turn). */
  regenerate(input: ChatInput, handlers: ChatStreamHandlers): StreamController;
}

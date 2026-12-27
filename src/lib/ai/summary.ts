import { createHash } from "node:crypto";

/**
 * Pluggable conversation summary capability (Prompt 19).
 *
 * The default provider is deterministic and extractive. It copies complete
 * sentences from source messages and calls no model. A local-model provider
 * can be registered later through the registry, but it must clearly disclose
 * that it uses a local model. Hosted AI providers are not supported here.
 */

export type SummaryMessageRole = "user" | "assistant";
export type SummarizerKind = "extractive" | "local_model";

export interface SummarySourceMessage {
  id: string;
  role: SummaryMessageRole;
  content: string;
}

export interface SummaryInput {
  messages: SummarySourceMessage[];
}

export interface SummaryDraft {
  text: string;
  /** Source message ids whose sentences were selected for the text. */
  selectedMessageIds: string[];
}

export interface Summarizer {
  id: string;
  kind: SummarizerKind;
  /** Human-readable disclosure stored with every summary this provider makes. */
  disclosure: string;
  summarize(input: SummaryInput): SummaryDraft | Promise<SummaryDraft>;
}

export interface ConversationSummary {
  id: string;
  userId: string;
  conversationId: string;
  text: string;
  providerId: string;
  providerKind: SummarizerKind;
  disclosure: string;
  /** Ids of every source message that was summarized, in source order. */
  sourceMessageIds: string[];
  sourceMessageCount: number;
  /** Ids of source messages that contributed selected sentences. */
  selectedMessageIds: string[];
  /** SHA-256 over the sanitized source messages. Used to check freshness. */
  sourceDigest: string;
  generatedAt: string;
}

export type SummaryResult = { ok: true; value: ConversationSummary } | { ok: false; error: string };

export type FreshnessReason =
  "fresh" | "stale_digest" | "stale_source_ids" | "scope_mismatch" | "invalid_summary";

export interface FreshnessCheck {
  fresh: boolean;
  reason: FreshnessReason;
}

export const EXTRACTIVE_SUMMARIZER_ID = "extractive-v1";
export const DEFAULT_SUMMARIZER_ID = EXTRACTIVE_SUMMARIZER_ID;
export const EXTRACTIVE_DISCLOSURE =
  "Deterministic extractive summary. Sentences are copied from source messages. No model is used.";
export const SUMMARY_DEFAULT_MAX_SENTENCES = 3;
export const SUMMARY_DEFAULT_MAX_CHARS = 280;
export const SUMMARY_MIN_SENTENCE_CHARS = 8;

const STOPWORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "about",
  "what",
  "when",
  "where",
  "which",
  "who",
  "how",
  "is",
  "are",
  "was",
  "were",
  "of",
  "to",
  "in",
  "on",
  "a",
  "an",
  "do",
  "does",
  "did",
  "my",
  "me",
  "i",
  "you",
  "your",
  "it",
  "this",
  "that",
  "please",
  "tell",
  "explain",
  "আমি",
  "তুমি",
  "আপনি",
  "কি",
  "কী",
  "এবং",
  "ও",
  "এর",
  "এই",
  "সেই",
  "করে",
  "হয়",
  "না",
]);

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function collapse(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

export function sanitizeSummaryMessages(input: unknown): SummarySourceMessage[] {
  if (!Array.isArray(input)) return [];
  const messages: SummarySourceMessage[] = [];
  for (const item of input) {
    const record = asRecord(item);
    if (!record) continue;
    if (typeof record.id !== "string" || !record.id.trim()) continue;
    if (record.role !== "user" && record.role !== "assistant") continue;
    if (typeof record.content !== "string") continue;
    const content = collapse(record.content);
    if (!content) continue;
    messages.push({ id: record.id.trim(), role: record.role, content });
  }
  return messages;
}

function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

export function computeSummarySourceDigest(input: unknown): string {
  const messages = sanitizeSummaryMessages(input);
  return sha256Hex(
    JSON.stringify(messages.map((message) => [message.id, message.role, message.content])),
  );
}

function tokenize(text: string): string[] {
  return (text.toLowerCase().match(/[\p{L}\p{N}\p{M}]+/gu) ?? []).filter(
    (token) => token.length >= 2,
  );
}

function contentTokens(text: string): string[] {
  const tokens = tokenize(text);
  const meaningful = tokens.filter((token) => !STOPWORDS.has(token));
  return meaningful.length > 0 ? meaningful : tokens;
}

function splitSentences(content: string): string[] {
  return content
    .split(/(?<=[.!?।॥؟])\s+/u)
    .map((sentence) => collapse(sentence))
    .filter((sentence) => sentence.length >= SUMMARY_MIN_SENTENCE_CHARS);
}

interface CandidateSentence {
  messageId: string;
  messageIndex: number;
  sentenceIndex: number;
  text: string;
  score: number;
}

function extractSummary(
  messages: SummarySourceMessage[],
  options: { maxSentences?: number; maxChars?: number },
): SummaryDraft {
  const maxSentences = Math.max(
    1,
    Math.floor(options.maxSentences ?? SUMMARY_DEFAULT_MAX_SENTENCES),
  );
  const maxChars = Math.max(1, Math.floor(options.maxChars ?? SUMMARY_DEFAULT_MAX_CHARS));
  const frequency = new Map<string, number>();
  for (const message of messages) {
    for (const token of contentTokens(message.content)) {
      frequency.set(token, (frequency.get(token) ?? 0) + 1);
    }
  }
  const candidates: CandidateSentence[] = [];
  messages.forEach((message, messageIndex) => {
    splitSentences(message.content).forEach((sentence, sentenceIndex) => {
      const tokens = new Set(contentTokens(sentence));
      let score = 0;
      for (const token of tokens) score += frequency.get(token) ?? 0;
      candidates.push({
        messageId: message.id,
        messageIndex,
        sentenceIndex,
        text: sentence,
        score,
      });
    });
  });
  if (candidates.length === 0) return { text: "", selectedMessageIds: [] };

  const ranked = candidates
    .map((candidate, order) => ({ candidate, order }))
    .sort((left, right) => {
      if (right.candidate.score !== left.candidate.score) {
        return right.candidate.score - left.candidate.score;
      }
      return left.order - right.order;
    })
    .slice(0, maxSentences)
    .map((entry) => entry.candidate)
    .sort((left, right) => {
      if (left.messageIndex !== right.messageIndex) return left.messageIndex - right.messageIndex;
      return left.sentenceIndex - right.sentenceIndex;
    });

  let text = "";
  const selectedMessageIds: string[] = [];
  for (const candidate of ranked) {
    const separator = text ? " " : "";
    if (text.length + separator.length + candidate.text.length > maxChars) {
      const remaining = maxChars - text.length - separator.length;
      if (remaining > 0 && !text) {
        text = candidate.text.slice(0, remaining).trimEnd();
        if (!selectedMessageIds.includes(candidate.messageId)) {
          selectedMessageIds.push(candidate.messageId);
        }
      }
      break;
    }
    text += separator + candidate.text;
    if (!selectedMessageIds.includes(candidate.messageId)) {
      selectedMessageIds.push(candidate.messageId);
    }
  }
  return { text: collapse(text), selectedMessageIds };
}

export const extractiveSummarizer: Summarizer = {
  id: EXTRACTIVE_SUMMARIZER_ID,
  kind: "extractive",
  disclosure: EXTRACTIVE_DISCLOSURE,
  summarize(input) {
    return extractSummary(sanitizeSummaryMessages(input.messages), {});
  },
};

const registry = new Map<string, Summarizer>();

export function registerSummarizer(summarizer: Summarizer): void {
  if (!summarizer || typeof summarizer.id !== "string" || !summarizer.id.trim()) {
    throw new Error("A summarizer needs a non-empty id.");
  }
  if (summarizer.kind !== "extractive" && summarizer.kind !== "local_model") {
    throw new Error("Only extractive and local_model summarizers can be registered.");
  }
  if (typeof summarizer.disclosure !== "string" || !summarizer.disclosure.trim()) {
    throw new Error("A summarizer needs a disclosure string.");
  }
  if (summarizer.kind === "local_model" && !/local model/i.test(summarizer.disclosure)) {
    throw new Error("A local_model summarizer must disclose that it uses a local model.");
  }
  if (typeof summarizer.summarize !== "function") {
    throw new Error("A summarizer needs a summarize function.");
  }
  registry.set(summarizer.id.trim(), summarizer);
}

export function getSummarizer(id: string = DEFAULT_SUMMARIZER_ID): Summarizer | null {
  return registry.get(id.trim()) ?? null;
}

export function listSummarizers(): Array<Pick<Summarizer, "id" | "kind" | "disclosure">> {
  return [...registry.values()].map((summarizer) => ({
    id: summarizer.id,
    kind: summarizer.kind,
    disclosure: summarizer.disclosure,
  }));
}

export function resetSummarizers(): void {
  registry.clear();
  registerSummarizer(extractiveSummarizer);
}

resetSummarizers();

function validScopePart(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export async function createSummary(options: {
  userId: string;
  conversationId: string;
  messages: unknown;
  summarizerId?: string;
  summarizer?: Summarizer;
  nowMs?: number;
  id?: string;
}): Promise<SummaryResult> {
  const userId = validScopePart(options.userId);
  const conversationId = validScopePart(options.conversationId);
  if (!userId || !conversationId) {
    return { ok: false, error: "Summary scope (userId and conversationId) is required." };
  }
  const messages = sanitizeSummaryMessages(options.messages);
  if (messages.length === 0) {
    return { ok: false, error: "Source messages with ids are required for a summary." };
  }
  const summarizer =
    options.summarizer ?? getSummarizer(options.summarizerId ?? DEFAULT_SUMMARIZER_ID);
  if (!summarizer) {
    return {
      ok: false,
      error: `Unknown summarizer: ${options.summarizerId ?? DEFAULT_SUMMARIZER_ID}`,
    };
  }
  let draft: SummaryDraft;
  try {
    draft = await summarizer.summarize({ messages });
  } catch {
    return { ok: false, error: "The summarizer failed." };
  }
  const text = typeof draft?.text === "string" ? collapse(draft.text) : "";
  if (!text) {
    return { ok: false, error: "The summarizer returned an empty summary." };
  }
  const knownIds = new Set(messages.map((message) => message.id));
  const selectedMessageIds: string[] = [];
  if (Array.isArray(draft.selectedMessageIds)) {
    for (const id of draft.selectedMessageIds) {
      if (typeof id === "string" && knownIds.has(id) && !selectedMessageIds.includes(id)) {
        selectedMessageIds.push(id);
      }
    }
  }
  const nowMs = options.nowMs ?? Date.now();
  const id =
    typeof options.id === "string" && options.id.trim() ? options.id.trim() : crypto.randomUUID();
  return {
    ok: true,
    value: {
      id,
      userId,
      conversationId,
      text,
      providerId: summarizer.id,
      providerKind: summarizer.kind,
      disclosure: summarizer.disclosure,
      sourceMessageIds: messages.map((message) => message.id),
      sourceMessageCount: messages.length,
      selectedMessageIds,
      sourceDigest: computeSummarySourceDigest(messages),
      generatedAt: new Date(nowMs).toISOString(),
    },
  };
}

function isSummaryShape(value: unknown): value is ConversationSummary {
  const record = asRecord(value);
  if (!record) return false;
  return (
    typeof record.id === "string" &&
    record.id.length > 0 &&
    typeof record.userId === "string" &&
    record.userId.length > 0 &&
    typeof record.conversationId === "string" &&
    record.conversationId.length > 0 &&
    typeof record.text === "string" &&
    record.text.length > 0 &&
    typeof record.providerId === "string" &&
    record.providerId.length > 0 &&
    (record.providerKind === "extractive" || record.providerKind === "local_model") &&
    typeof record.disclosure === "string" &&
    record.disclosure.length > 0 &&
    typeof record.sourceDigest === "string" &&
    /^[0-9a-f]{64}$/.test(record.sourceDigest) &&
    Array.isArray(record.sourceMessageIds) &&
    record.sourceMessageIds.every((id) => typeof id === "string" && id.length > 0) &&
    Array.isArray(record.selectedMessageIds) &&
    record.selectedMessageIds.every((id) => typeof id === "string" && id.length > 0)
  );
}

export function checkSummaryFreshness(
  summary: unknown,
  currentMessages: unknown,
  scope?: { userId?: string; conversationId?: string },
): FreshnessCheck {
  if (!isSummaryShape(summary)) return { fresh: false, reason: "invalid_summary" };
  if (scope) {
    if (scope.userId !== undefined && scope.userId.trim() !== summary.userId) {
      return { fresh: false, reason: "scope_mismatch" };
    }
    if (
      scope.conversationId !== undefined &&
      scope.conversationId.trim() !== summary.conversationId
    ) {
      return { fresh: false, reason: "scope_mismatch" };
    }
  }
  const messages = sanitizeSummaryMessages(currentMessages);
  const currentDigest = computeSummarySourceDigest(messages);
  if (currentDigest !== summary.sourceDigest) return { fresh: false, reason: "stale_digest" };
  const currentIds = messages.map((message) => message.id);
  if (
    currentIds.length !== summary.sourceMessageIds.length ||
    currentIds.some((id, index) => id !== summary.sourceMessageIds[index])
  ) {
    return { fresh: false, reason: "stale_source_ids" };
  }
  return { fresh: true, reason: "fresh" };
}

export function isSummaryFresh(
  summary: unknown,
  currentMessages: unknown,
  scope?: { userId?: string; conversationId?: string },
): boolean {
  return checkSummaryFreshness(summary, currentMessages, scope).fresh;
}

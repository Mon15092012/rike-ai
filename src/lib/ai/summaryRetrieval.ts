import { checkSummaryFreshness, type ConversationSummary } from "./summary";

/**
 * Deterministic, user-scoped retrieval over stored conversation summaries.
 * A summary is a candidate only when it is fresh against the current source
 * messages for its conversation. Ranking uses query-term coverage.
 */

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

export const SUMMARY_RETRIEVAL_DEFAULT_LIMIT = 5;
export const SUMMARY_RETRIEVAL_MAX_LIMIT = 20;

export interface SummaryRetrievalHit {
  summary: ConversationSummary;
  /** Fraction of query terms found in the summary text, from 0 to 1. */
  score: number;
  matchedTerms: string[];
}

export function tokenizeQuery(text: string): string[] {
  const tokens = (text.toLowerCase().match(/[\p{L}\p{N}\p{M}]+/gu) ?? []).filter(
    (token) => token.length >= 2,
  );
  const meaningful = tokens.filter((token) => !STOPWORDS.has(token));
  return [...new Set(meaningful.length > 0 ? meaningful : tokens)];
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function currentMessagesFor(
  source: Record<string, unknown> | Map<string, unknown> | undefined,
  conversationId: string,
): unknown {
  if (!source) return undefined;
  if (source instanceof Map) return source.get(conversationId);
  const record = asRecord(source);
  if (!record) return undefined;
  return Object.prototype.hasOwnProperty.call(record, conversationId)
    ? record[conversationId]
    : undefined;
}

export function retrieveSummaries(input: {
  userId: string;
  query: string;
  summaries: unknown;
  currentMessagesByConversation: Record<string, unknown> | Map<string, unknown>;
  conversationId?: string;
  limit?: number;
}): SummaryRetrievalHit[] {
  const userId = typeof input.userId === "string" ? input.userId.trim() : "";
  if (!userId) return [];
  const queryTerms = tokenizeQuery(typeof input.query === "string" ? input.query : "");
  if (queryTerms.length === 0) return [];
  if (!Array.isArray(input.summaries)) return [];
  const requestedLimit = Number.isFinite(input.limit)
    ? Math.floor(input.limit as number)
    : SUMMARY_RETRIEVAL_DEFAULT_LIMIT;
  const limit = Math.min(Math.max(1, requestedLimit), SUMMARY_RETRIEVAL_MAX_LIMIT);
  const conversationFilter =
    typeof input.conversationId === "string" && input.conversationId.trim()
      ? input.conversationId.trim()
      : null;

  const hits: SummaryRetrievalHit[] = [];
  for (const raw of input.summaries) {
    const record = asRecord(raw);
    if (!record) continue;
    if (record.userId !== userId) continue;
    if (typeof record.conversationId !== "string" || !record.conversationId) continue;
    if (conversationFilter && record.conversationId !== conversationFilter) continue;
    const currentMessages = currentMessagesFor(
      input.currentMessagesByConversation,
      record.conversationId,
    );
    if (currentMessages === undefined) continue;
    const freshness = checkSummaryFreshness(raw, currentMessages, {
      userId,
      conversationId: record.conversationId,
    });
    if (!freshness.fresh) continue;
    const summary = raw as ConversationSummary;
    const summaryTerms = new Set(tokenizeQuery(summary.text));
    const matchedTerms = queryTerms.filter((term) => summaryTerms.has(term));
    if (matchedTerms.length === 0) continue;
    hits.push({
      summary,
      score: Number((matchedTerms.length / queryTerms.length).toFixed(4)),
      matchedTerms,
    });
  }

  hits.sort((left, right) => {
    if (right.score !== left.score) return right.score - left.score;
    if (right.matchedTerms.length !== left.matchedTerms.length) {
      return right.matchedTerms.length - left.matchedTerms.length;
    }
    const timeLeft = Date.parse(left.summary.generatedAt);
    const timeRight = Date.parse(right.summary.generatedAt);
    if (Number.isFinite(timeRight) && Number.isFinite(timeLeft) && timeRight !== timeLeft) {
      return timeRight - timeLeft;
    }
    return left.summary.id.localeCompare(right.summary.id);
  });

  return hits.slice(0, limit);
}

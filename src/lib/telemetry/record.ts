import { redactRecord, redactText } from "./redact";
import { pushChatEvent } from "./store";
import type { ChatMetricEvent, ChatMetricInput } from "./types";

function finiteOrNull(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export function recordChatMetric(input: ChatMetricInput): ChatMetricEvent {
  const sanitized = redactRecord({
    outcome: input.outcome,
    modelVersion: input.modelVersion ? redactText(input.modelVersion) : null,
    durationMs: input.durationMs,
    firstTokenMs: input.firstTokenMs,
    deltaCount: input.deltaCount,
    promptTokens: input.promptTokens,
    completionTokens: input.completionTokens,
    errorCode: input.errorCode ? redactText(input.errorCode) : null,
    httpStatus: input.httpStatus,
    userId: input.userId ?? null,
    content: "must-not-store",
    prompt: "must-not-store",
  });

  const event: ChatMetricEvent = {
    id: crypto.randomUUID(),
    recordedAt: new Date().toISOString(),
    kind: "chat",
    outcome: sanitized.outcome as ChatMetricEvent["outcome"],
    modelVersion: typeof sanitized.modelVersion === "string" ? sanitized.modelVersion : null,
    durationMs: typeof sanitized.durationMs === "number" ? sanitized.durationMs : 0,
    firstTokenMs: finiteOrNull(sanitized.firstTokenMs as number | null),
    deltaCount: typeof sanitized.deltaCount === "number" ? sanitized.deltaCount : 0,
    promptTokens: finiteOrNull(sanitized.promptTokens as number | null),
    completionTokens: finiteOrNull(sanitized.completionTokens as number | null),
    errorCode: typeof sanitized.errorCode === "string" ? sanitized.errorCode : null,
    httpStatus: typeof sanitized.httpStatus === "number" ? sanitized.httpStatus : 0,
    userId: typeof sanitized.userId === "string" ? sanitized.userId : null,
  };
  pushChatEvent(event);
  return event;
}

export async function countCompletionTokens(text: string): Promise<number | null> {
  if (!text) return 0;
  try {
    const { countTokens } = await import("../ai/tokenizer");
    return countTokens(text);
  } catch {
    return null;
  }
}

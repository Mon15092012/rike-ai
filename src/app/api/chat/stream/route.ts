import { getSignedInUser } from "@/lib/admin/guard";
import { assembleContext, CONTEXT_WINDOW_TOKENS } from "@/lib/ai/assemble";
import { sanitizeHistory } from "@/lib/ai/history";
import { enrichHistoryWithAttachments } from "@/lib/attachments/enrich";
import { rememberWorkingMemory, retrieveWorkingMemory } from "@/lib/ai/workingMemory";
import { createLocalModelGateway, ModelGatewayError } from "@/lib/ai/gateway";
import { resolveProvider } from "@/lib/ai/provider";
import { mapControl } from "@/lib/control/map";
import { ApiError } from "@/lib/backend/errors";
import { withApiHandler } from "@/lib/backend/http";
import { readJsonObject } from "@/lib/backend/validation";
import type { ChatInput } from "@/lib/services/chat";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSupabaseSecretKey } from "@/lib/supabase/env";
import { countCompletionTokens, recordChatMetric } from "@/lib/telemetry/record";
import { beginChatStream, endChatStream } from "@/lib/telemetry/store";
import {
  formatSearchContext,
  formatSearchSources,
  searchWeb,
  type WebSearchOutcome,
} from "@/lib/webSearch/searxng";

export const maxDuration = 120;

function sse(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

function isChatInput(value: unknown): value is ChatInput {
  if (!value || typeof value !== "object") return false;
  const body = value as ChatInput;
  return typeof body.conversationId === "string" && Array.isArray(body.history);
}

async function maintenanceOn(): Promise<boolean> {
  if (!getSupabaseSecretKey()) return false;
  try {
    const admin = createAdminClient();
    const { data } = await admin.from("app_control").select("*").eq("id", 1).maybeSingle();
    return mapControl(data as Record<string, unknown> | null).maintenanceMode;
  } catch {
    return false;
  }
}

function recordRejected(input: {
  started: number;
  httpStatus: number;
  errorCode: string;
  userId?: string | null;
  modelVersion?: string | null;
}): void {
  recordChatMetric({
    outcome: "rejected",
    modelVersion: input.modelVersion ?? null,
    durationMs: Date.now() - input.started,
    firstTokenMs: null,
    deltaCount: 0,
    promptTokens: null,
    completionTokens: null,
    errorCode: input.errorCode,
    httpStatus: input.httpStatus,
    userId: input.userId ?? null,
  });
}

export async function POST(request: Request) {
  return withApiHandler(request, "api.chat.stream", async ({ requestId, logger }) => {
    const started = Date.now();
    const user = await getSignedInUser();
    if (!user) {
      recordRejected({ started, httpStatus: 401, errorCode: "sign_in_required" });
      throw new ApiError({
        status: 401,
        code: "unauthorized",
        message: "Sign in required.",
      });
    }

    if (await maintenanceOn()) {
      recordRejected({
        started,
        httpStatus: 503,
        errorCode: "maintenance",
        userId: user.id,
      });
      throw new ApiError({
        status: 503,
        code: "service_unavailable",
        message: "RIKE-AI is under maintenance.",
        retryable: true,
      });
    }

    let body: Record<string, unknown>;
    try {
      body = await readJsonObject(request);
    } catch (error) {
      if (error instanceof ApiError) {
        recordRejected({
          started,
          httpStatus: error.status,
          errorCode: error.code,
          userId: user.id,
        });
      }
      throw error;
    }
    if (!isChatInput(body) || body.history.length === 0) {
      recordRejected({
        started,
        httpStatus: 400,
        errorCode: "chat_message_required",
        userId: user.id,
      });
      throw new ApiError({
        status: 400,
        code: "bad_request",
        message: "A chat message is required.",
      });
    }

    const input: ChatInput = body;
    const gateway = createLocalModelGateway({ provider: resolveProvider() });
    if (!(await gateway.isAvailable())) {
      recordRejected({
        started,
        httpStatus: 503,
        errorCode: "model_offline",
        userId: user.id,
      });
      throw new ApiError({
        status: 503,
        code: "service_unavailable",
        message: "Live model is offline. Start Ollama, then try again.",
        retryable: true,
      });
    }

    const history = await enrichHistoryWithAttachments(
      sanitizeHistory(input.history, user.id, input.conversationId),
      user.id,
    );
    const latestUserTurn = [...history].reverse().find((turn) => turn.role === "user");
    const webSearchRequested = input.webSearch === true;
    const webSearchSkippedForAttachment = Boolean(
      webSearchRequested && (latestUserTurn?.attachments?.length || latestUserTurn?.images?.length),
    );
    const inferredSearchLanguage =
      input.settings?.language === "bn" ||
      (input.settings?.language !== "en" && /[\u0980-\u09ff]/.test(latestUserTurn?.content ?? ""))
        ? "bn"
        : "en";
    let webSearchOutcome: WebSearchOutcome | null = null;
    if (webSearchRequested && !webSearchSkippedForAttachment && latestUserTurn?.content.trim()) {
      webSearchOutcome = await searchWeb(latestUserTurn.content, {
        language: inferredSearchLanguage,
      });
    }
    const hasImages = history.some((turn) => turn.images?.length);
    const model = await gateway.resolveModel(hasImages ? "rike-vision" : input.model);
    rememberWorkingMemory({
      userId: user.id,
      conversationId: input.conversationId,
      history,
    });
    const workingMemory = retrieveWorkingMemory({
      userId: user.id,
      conversationId: input.conversationId,
    });
    const assembled = assembleContext({
      userId: user.id,
      conversationId: input.conversationId,
      history,
      settings: input.settings,
      memory: input.memory,
      summary: input.summary,
      workingMemory,
      externalContext: webSearchOutcome?.ok
        ? formatSearchContext(webSearchOutcome.results)
        : webSearchRequested
          ? "Web search was requested but no usable web results were available. Do not claim that the answer was checked against the web. Be clear if current facts cannot be verified."
          : undefined,
    });
    const messages = assembled.messages;
    if (!messages.some((message) => message.role === "user" && message.content.trim())) {
      recordRejected({
        started,
        httpStatus: 400,
        errorCode: "chat_message_required",
        userId: user.id,
        modelVersion: model,
      });
      throw new ApiError({
        status: 400,
        code: "bad_request",
        message: "A chat message is required.",
      });
    }
    const messageId = crypto.randomUUID();
    const encoder = new TextEncoder();
    const promptTokens = assembled.inputTokens;
    const streamAbort = new AbortController();
    const abortFromRequest = () => streamAbort.abort(request.signal.reason);
    if (request.signal.aborted) abortFromRequest();
    else request.signal.addEventListener("abort", abortFromRequest, { once: true });

    let iterator: AsyncGenerator<string> | null = null;
    let streamStarted = false;
    let finished = false;
    let full = "";
    let firstTokenMs: number | null = null;
    let deltaCount = 0;
    let outcome: "complete" | "aborted" | "error" = "complete";
    let errorCode: string | null = null;
    const finish = async () => {
      if (finished) return;
      finished = true;
      request.signal.removeEventListener("abort", abortFromRequest);
      recordChatMetric({
        outcome,
        modelVersion: model,
        durationMs: Date.now() - started,
        firstTokenMs,
        deltaCount,
        promptTokens,
        completionTokens: await countCompletionTokens(full),
        errorCode,
        httpStatus: 200,
        userId: user.id,
      });
      endChatStream();
      logger.info("api.chat.stream.finished", {
        outcome,
        durationMs: Date.now() - started,
        errorCode,
      });
    };

    const stream = new ReadableStream({
      start() {
        beginChatStream();
      },
      async pull(controller) {
        if (finished) return;
        try {
          if (!streamStarted) {
            streamStarted = true;
            controller.enqueue(
              encoder.encode(sse("start", { messageId, model: input.model || "rike-live-1" })),
            );
            iterator = gateway.streamChat({
              modelSlug: input.model,
              resolvedModel: model,
              messages,
              signal: streamAbort.signal,
              contextWindow: CONTEXT_WINDOW_TOKENS,
            });
            return;
          }
          const next = await iterator!.next();
          if (streamAbort.signal.aborted) {
            outcome = "aborted";
            await finish();
            controller.close();
            return;
          }
          if (next.done) {
            const webSearchSuffix = webSearchOutcome?.ok
              ? formatSearchSources(webSearchOutcome.results, inferredSearchLanguage)
              : webSearchSkippedForAttachment
                ? inferredSearchLanguage === "bn"
                  ? "\n\nওয়েব সার্চ বন্ধ রাখা হয়েছে, কারণ এই বার্তায় ফাইল বা ছবি আছে।"
                  : "\n\nWeb search was skipped because this message includes a file or image."
                : webSearchRequested
                  ? inferredSearchLanguage === "bn"
                    ? "\n\nওয়েব সার্চ সেবা পাওয়া যায়নি; উত্তরটি ওয়েব থেকে যাচাই করা হয়নি।"
                    : "\n\nWeb search was unavailable; this reply was not checked against the web."
                  : "";
            if (webSearchSuffix) {
              full += webSearchSuffix;
              controller.enqueue(encoder.encode(sse("delta", { text: webSearchSuffix })));
            }
            controller.enqueue(
              encoder.encode(sse("done", { messageId, content: full, finishReason: "complete" })),
            );
            await finish();
            controller.close();
            return;
          }
          if (firstTokenMs === null) firstTokenMs = Date.now() - started;
          deltaCount += 1;
          full += next.value;
          controller.enqueue(encoder.encode(sse("delta", { text: next.value })));
        } catch (error) {
          if (streamAbort.signal.aborted) {
            outcome = "aborted";
          } else {
            outcome = "error";
            errorCode =
              error instanceof ModelGatewayError
                ? error.code === "upstream_timeout"
                  ? "upstream_timeout"
                  : "live_error"
                : error instanceof DOMException && error.name === "TimeoutError"
                  ? "upstream_timeout"
                  : "live_error";
            logger.error("api.chat.stream.failed", { code: errorCode });
            controller.enqueue(
              encoder.encode(
                sse("error", {
                  message:
                    errorCode === "upstream_timeout"
                      ? "The model took too long to respond. Try again."
                      : "Live reply failed. Try again.",
                  code: errorCode,
                  retryable: true,
                  requestId,
                }),
              ),
            );
          }
          await finish();
          controller.close();
        }
      },
      async cancel() {
        streamAbort.abort();
        outcome = "aborted";
        await finish();
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
      },
    });
  });
}

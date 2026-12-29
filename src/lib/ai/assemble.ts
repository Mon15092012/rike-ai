import type { ChatInput, ChatTurn } from "../services/chat";
import { sanitizeHistory } from "./history";
import { buildSystemPrompt } from "./prompt";
import { countPromptTokens, countTokens, truncateToTokenLimit } from "./tokenizer";
import { formatWorkingMemory, type WorkingMemoryItem } from "./workingMemory";

export { sanitizeHistory };

export const CONTEXT_WINDOW_TOKENS = 4096;
export const OUTPUT_RESERVE_TOKENS = 512;
export const INPUT_BUDGET_TOKENS = CONTEXT_WINDOW_TOKENS - OUTPUT_RESERVE_TOKENS;

export interface AssembleRequest {
  userId: string;
  conversationId: string;
  history: unknown;
  settings?: Partial<ChatInput["settings"]> | null;
  memory?: unknown;
  summary?: unknown;
  workingMemory?: WorkingMemoryItem[] | null;
  externalContext?: string | null;
  inputBudgetTokens?: number;
}

export interface AssembledContext {
  messages: Array<{ role: "system" | "user" | "assistant"; content: string; images?: string[] }>;
  inputTokens: number;
  inputBudgetTokens: number;
  droppedTurns: number;
  truncatedLatestUser: boolean;
  usedSummary: boolean;
  usedWorkingMemory: boolean;
}

function sanitizeSettings(value: AssembleRequest["settings"]): ChatInput["settings"] {
  const language = value?.language;
  const responseStyle = value?.responseStyle;
  return {
    language: language === "bn" || language === "en" || language === "auto" ? language : "auto",
    responseStyle:
      responseStyle === "concise" || responseStyle === "detailed" || responseStyle === "balanced"
        ? responseStyle
        : "balanced",
  };
}

function sanitizeMemory(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter(Boolean);
}

function sanitizeSummary(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function attachmentNote(attachments: NonNullable<ChatTurn["attachments"]>): string {
  const names = attachments
    .map((file) => `${file.name} (${file.kind}, ${file.size} bytes)`)
    .join(", ");
  return `Attached files: ${names}. File bytes are not available in this turn. Use the file names and the user's message.`;
}

function turnContent(turn: ChatTurn): string {
  const text = turn.content.trim();
  if (!turn.attachments || turn.attachments.length === 0) return text;
  const note = attachmentNote(turn.attachments);
  return text ? `${text}\n\n${note}` : note;
}

function omittedNote(count: number): { role: "system"; content: string } {
  return {
    role: "system",
    content: `Earlier turns were omitted to fit the token budget. Omitted turn count: ${count}.`,
  };
}

function toMessages(
  turns: ChatTurn[],
): Array<{ role: "user" | "assistant"; content: string; images?: string[] }> {
  return turns.map((turn) => ({
    role: turn.role,
    content: turn.role === "user" ? turnContent(turn) : turn.content,
    ...(turn.images?.length ? { images: turn.images } : {}),
  }));
}

export function assembleContext(request: AssembleRequest): AssembledContext {
  const settings = sanitizeSettings(request.settings);
  const memory = sanitizeMemory(request.memory);
  const summary = sanitizeSummary(request.summary);
  const inputBudgetTokens = request.inputBudgetTokens ?? INPUT_BUDGET_TOKENS;
  const history = sanitizeHistory(request.history, request.userId, request.conversationId);

  const prefix: Array<{ role: "system" | "user" | "assistant"; content: string }> = [
    {
      role: "system",
      content: buildSystemPrompt({
        conversationId: request.conversationId,
        history: [],
        settings,
        memory,
      }),
    },
  ];
  if (summary) {
    prefix.push({ role: "system", content: `Conversation summary:\n${summary}` });
  }
  const workingMemoryText = formatWorkingMemory(
    Array.isArray(request.workingMemory) ? request.workingMemory : [],
  );
  if (workingMemoryText) {
    prefix.push({ role: "system", content: workingMemoryText });
  }
  const externalContext = sanitizeSummary(request.externalContext);
  if (externalContext) prefix.push({ role: "system", content: externalContext });

  let latestUserIndex = -1;
  for (let index = history.length - 1; index >= 0; index -= 1) {
    if (history[index]?.role === "user") {
      latestUserIndex = index;
      break;
    }
  }

  if (latestUserIndex < 0) {
    return {
      messages: prefix,
      inputTokens: countPromptTokens(prefix),
      inputBudgetTokens,
      droppedTurns: 0,
      truncatedLatestUser: false,
      usedSummary: Boolean(summary),
      usedWorkingMemory: Boolean(workingMemoryText),
    };
  }

  let kept = history.slice();
  let droppedTurns = 0;
  let truncatedLatestUser = false;

  const build = () => {
    const messages = [...prefix];
    if (droppedTurns > 0 && !summary) messages.push(omittedNote(droppedTurns));
    messages.push(...toMessages(kept));
    return messages;
  };

  let messages = build();
  while (countPromptTokens(messages) > inputBudgetTokens) {
    const latestKeptUser = [...kept].reverse().find((turn) => turn.role === "user");
    const oldest = kept[0];
    if (kept.length > 1 && oldest && oldest !== latestKeptUser) {
      kept = kept.slice(1);
      droppedTurns += 1;
      messages = build();
      continue;
    }
    if (kept.length > 1) {
      kept = kept.slice(1);
      droppedTurns += 1;
      messages = build();
      continue;
    }
    break;
  }

  messages = build();
  if (countPromptTokens(messages) > inputBudgetTokens && kept.length === 1) {
    const latest = kept[0];
    if (latest) {
      const original = latest.role === "user" ? turnContent(latest) : latest.content;
      let low = 0;
      let high = countTokens(original);
      let best = "";
      while (low <= high) {
        const mid = Math.floor((low + high) / 2);
        const candidate = truncateToTokenLimit(original, mid);
        kept = [{ ...latest, content: candidate, attachments: undefined }];
        messages = build();
        if (countPromptTokens(messages) <= inputBudgetTokens) {
          best = candidate;
          low = mid + 1;
        } else {
          high = mid - 1;
        }
      }
      truncatedLatestUser = best !== original;
      kept = [{ ...latest, content: best, attachments: undefined }];
      messages = build();
    }
  }

  return {
    messages,
    inputTokens: countPromptTokens(messages),
    inputBudgetTokens,
    droppedTurns,
    truncatedLatestUser,
    usedSummary: Boolean(summary),
    usedWorkingMemory: Boolean(workingMemoryText),
  };
}

export function buildChatMessages(
  input: ChatInput,
  userId = "",
): Array<{ role: "system" | "user" | "assistant"; content: string }> {
  return assembleContext({
    userId,
    conversationId: input.conversationId,
    history: input.history,
    settings: input.settings,
    memory: input.memory,
    summary: input.summary,
  }).messages;
}

import { sanitizeHistory } from "./history";

/** Idle TTL policy: 1,800,000 ms. Not a measured session length. */
export const WORKING_MEMORY_TTL_MS = 1_800_000;
export const LAST_USER_GOAL_MAX_CHARS = 240;
export const MAX_ATTACHMENT_NAMES = 8;

export type WorkingMemoryKind = "turn_count" | "last_user_goal" | "attachments";

export interface WorkingMemoryItem {
  kind: WorkingMemoryKind;
  text: string;
}

interface WorkingMemoryRecord {
  userId: string;
  conversationId: string;
  updatedAtMs: number;
  items: WorkingMemoryItem[];
}

const store = new Map<string, WorkingMemoryRecord>();

function storeKey(userId: string, conversationId: string): string | null {
  const user = userId.trim();
  const conversation = conversationId.trim();
  if (!user || !conversation) return null;
  return `${user}::${conversation}`;
}

function capText(value: string, maxChars: number): string {
  const trimmed = value.trim();
  if (trimmed.length <= maxChars) return trimmed;
  return trimmed.slice(0, maxChars);
}

export function deriveWorkingMemory(
  history: unknown,
  userId: string,
  conversationId: string,
): WorkingMemoryItem[] {
  const turns = sanitizeHistory(history, userId, conversationId);
  if (turns.length === 0) return [];

  const items: WorkingMemoryItem[] = [{ kind: "turn_count", text: String(turns.length) }];

  let lastUserGoal = "";
  for (let index = turns.length - 1; index >= 0; index -= 1) {
    const turn = turns[index];
    if (turn?.role === "user" && turn.content.trim()) {
      lastUserGoal = capText(turn.content, LAST_USER_GOAL_MAX_CHARS);
      break;
    }
  }
  if (lastUserGoal) {
    items.push({ kind: "last_user_goal", text: lastUserGoal });
  }

  const names: string[] = [];
  for (const turn of turns) {
    for (const attachment of turn.attachments ?? []) {
      if (!names.includes(attachment.name)) names.push(attachment.name);
      if (names.length >= MAX_ATTACHMENT_NAMES) break;
    }
    if (names.length >= MAX_ATTACHMENT_NAMES) break;
  }
  if (names.length > 0) {
    items.push({ kind: "attachments", text: names.join(", ") });
  }

  return items;
}

export function formatWorkingMemory(items: WorkingMemoryItem[]): string {
  if (items.length === 0) return "";
  const lines = items.map((item) => {
    if (item.kind === "turn_count") return `Turn count: ${item.text}`;
    if (item.kind === "last_user_goal") return `Last user goal: ${item.text}`;
    return `Attachments: ${item.text}`;
  });
  return `Working memory:\n${lines.join("\n")}`;
}

export function rememberWorkingMemory(input: {
  userId: string;
  conversationId: string;
  history: unknown;
  nowMs?: number;
}): WorkingMemoryItem[] {
  const key = storeKey(input.userId, input.conversationId);
  if (!key) return [];
  const items = deriveWorkingMemory(input.history, input.userId, input.conversationId);
  if (items.length === 0) {
    store.delete(key);
    return [];
  }
  store.set(key, {
    userId: input.userId.trim(),
    conversationId: input.conversationId.trim(),
    updatedAtMs: input.nowMs ?? Date.now(),
    items,
  });
  return items.map((item) => ({ ...item }));
}

export function retrieveWorkingMemory(input: {
  userId: string;
  conversationId: string;
  nowMs?: number;
}): WorkingMemoryItem[] {
  const key = storeKey(input.userId, input.conversationId);
  if (!key) return [];
  const record = store.get(key);
  if (!record) return [];
  const nowMs = input.nowMs ?? Date.now();
  if (nowMs - record.updatedAtMs > WORKING_MEMORY_TTL_MS) {
    store.delete(key);
    return [];
  }
  return record.items.map((item) => ({ ...item }));
}

/** Test helper: drop every working-memory record. */
export function resetWorkingMemoryStore(): void {
  store.clear();
}

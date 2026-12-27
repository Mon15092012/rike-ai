import { normalizeMemoryItem, normalizeSettings } from "../memory/records";
import { DEFAULT_SETTINGS, type Conversation, type MemoryItem, type Settings } from "../types";
import type { StorageService } from "./storage";

const PREFIX = "rike.v1";

function read<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(`${PREFIX}.${key}`);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): void {
  if (typeof window === "undefined") {
    throw new Error("Browser storage is not available.");
  }
  try {
    window.localStorage.setItem(`${PREFIX}.${key}`, JSON.stringify(value));
  } catch {
    throw new Error("Could not save to this browser. Local storage may be full.");
  }
}

/** Phase 1 storage: everything stays in this browser's localStorage. */
export class LocalStorageService implements StorageService {
  async listConversations(): Promise<Conversation[]> {
    const list = read<Conversation[]>("conversations", []);
    if (!Array.isArray(list)) return [];
    return list
      .filter((c) => c && typeof c.id === "string" && Array.isArray(c.messages))
      .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
  }

  async saveConversation(conversation: Conversation): Promise<Conversation> {
    const list = read<Conversation[]>("conversations", []);
    const stored = { ...conversation, revision: conversation.revision ?? 0 };
    const next = [stored, ...list.filter((c) => c.id !== conversation.id)];
    write("conversations", next);
    return stored;
  }

  async setConversationArchived(id: string, archived: boolean): Promise<string | null> {
    const list = read<Conversation[]>("conversations", []);
    const next = list.map((conversation) =>
      conversation.id === id
        ? { ...conversation, archivedAt: archived ? new Date().toISOString() : null }
        : conversation,
    );
    write("conversations", next);
    return next.find((conversation) => conversation.id === id)?.archivedAt ?? null;
  }

  async searchConversations(
    query: string,
    archived: "active" | "archived" | "all",
  ): Promise<string[]> {
    const normalized = query.trim().toLowerCase();
    return (await this.listConversations())
      .filter(
        (conversation) =>
          archived === "all" || Boolean(conversation.archivedAt) === (archived === "archived"),
      )
      .filter(
        (conversation) =>
          !normalized ||
          conversation.title.toLowerCase().includes(normalized) ||
          conversation.messages.some((message) =>
            message.content.toLowerCase().includes(normalized),
          ),
      )
      .map((conversation) => conversation.id);
  }

  async deleteConversation(id: string): Promise<void> {
    const list = read<Conversation[]>("conversations", []);
    write(
      "conversations",
      list.filter((c) => c.id !== id),
    );
  }

  async getSettings(): Promise<Settings> {
    const stored = read<Partial<Settings> | null>("settings", null);
    if (!stored || typeof stored !== "object") return { ...DEFAULT_SETTINGS };
    return normalizeSettings({ ...DEFAULT_SETTINGS, ...stored });
  }

  async saveSettings(settings: Settings): Promise<void> {
    write("settings", settings);
  }

  async getMemory(): Promise<MemoryItem[]> {
    const list = read<unknown[]>("memory", []);
    if (!Array.isArray(list)) return [];
    return list
      .map((item) => normalizeMemoryItem(item))
      .filter((item): item is MemoryItem => item !== null);
  }

  async saveMemory(items: MemoryItem[]): Promise<void> {
    write("memory", items);
  }
}

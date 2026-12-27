import type { Conversation, MemoryItem, Message, Settings } from "../types";
import type { StorageService } from "./storage";
import { LocalStorageService } from "./localStore";

type Page<T> = { items: T[]; nextCursor: string | null };
type ConversationRow = {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  revision: number;
  archivedAt: string | null;
};
type MessageRow = {
  id: string;
  role: "user" | "assistant";
  content: string;
  status: "complete" | "stopped" | "error";
  feedback: "up" | "down" | null;
  createdAt: string;
  model?: string;
};

async function json<T>(response: Response): Promise<T> {
  const value = (await response.json().catch(() => null)) as
    (T & { error?: { code?: string } }) | null;
  if (!response.ok || value === null) {
    const code = value && "error" in value ? value.error?.code : undefined;
    throw new Error(
      code === "version_mismatch"
        ? "This conversation changed in another session. Reload it before saving more changes."
        : "Could not sync conversations. Your latest changes are still visible here; retry after reconnecting.",
    );
  }
  return value;
}

export class HttpStorageService implements StorageService {
  private readonly local = new LocalStorageService();
  private tenantPromise: Promise<string> | null = null;
  private readonly saveQueues = new Map<string, Promise<Conversation>>();
  private readonly revisions = new Map<string, number>();

  private tenantId(): Promise<string> {
    if (!this.tenantPromise) {
      this.tenantPromise = fetch("/api/v1/tenants/current", { cache: "no-store" })
        .then((response) => json<{ tenantId: string }>(response))
        .then((payload) => payload.tenantId)
        .catch((error) => {
          this.tenantPromise = null;
          throw error;
        });
    }
    return this.tenantPromise;
  }

  private async request(path: string, init: RequestInit = {}): Promise<Response> {
    const tenantId = await this.tenantId();
    const headers = new Headers(init.headers);
    headers.set("X-Tenant-ID", tenantId);
    if (init.body !== undefined) headers.set("Content-Type", "application/json");
    return fetch(path, { ...init, headers, cache: "no-store", credentials: "same-origin" });
  }

  private async allPages<T>(path: string): Promise<T[]> {
    const items: T[] = [];
    let cursor: string | null = null;
    do {
      const url = new URL(path, "http://local.invalid");
      url.searchParams.set("limit", "100");
      if (cursor) url.searchParams.set("cursor", cursor);
      const page = await json<Page<T>>(await this.request(`${url.pathname}${url.search}`));
      items.push(...page.items);
      cursor = page.nextCursor;
    } while (cursor);
    return items;
  }

  async listConversations(): Promise<Conversation[]> {
    const rows = await this.allPages<ConversationRow>("/api/v1/conversations?archived=all");
    for (const row of rows) this.revisions.set(row.id, row.revision);
    const conversations: Conversation[] = [];
    // Message pages are consumed in order and capped by the API so each history
    // remains deterministic across reloads and does not depend on localStorage.
    for (const row of rows) {
      const messages = await this.allPages<MessageRow>(`/api/v1/conversations/${row.id}/messages`);
      conversations.push({
        id: row.id,
        title: row.title,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
        revision: Number(row.revision),
        archivedAt: row.archivedAt,
        messages: messages.map((message): Message => ({
          id: message.id,
          role: message.role,
          content: message.content,
          createdAt: message.createdAt,
          status: message.status,
          feedback: message.feedback,
          model: message.model,
        })),
      });
    }
    return conversations;
  }

  async searchConversations(
    query: string,
    archived: "active" | "archived" | "all",
  ): Promise<string[]> {
    const params = new URLSearchParams({ q: query, archived, limit: "100" });
    const rows = await this.allPages<Pick<ConversationRow, "id">>(
      `/api/v1/conversations?${params}`,
    );
    return rows.map((row) => row.id);
  }

  async setConversationArchived(id: string, archived: boolean): Promise<string | null> {
    const response = await this.request(`/api/v1/conversations/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ archived }),
    });
    const result = await json<{ archivedAt: string | null }>(response);
    return result.archivedAt;
  }

  async saveConversation(conversation: Conversation): Promise<Conversation> {
    const pending = this.saveQueues.get(conversation.id) ?? Promise.resolve(conversation);
    const save = pending
      .catch(() => conversation)
      .then(async (latest) => {
        const snapshot = {
          ...conversation,
          title: conversation.title.trim() || "New chat",
          revision:
            this.revisions.get(conversation.id) ?? latest.revision ?? conversation.revision ?? null,
        };
        const body = JSON.stringify(snapshot);
        let lastError: unknown;
        for (let attempt = 0; attempt < 2; attempt += 1) {
          try {
            const response = await this.request(`/api/v1/conversations/${conversation.id}`, {
              method: "PUT",
              body,
            });
            const saved = await json<{ revision: number }>(response);
            this.revisions.set(conversation.id, saved.revision);
            return { ...conversation, revision: saved.revision };
          } catch (error) {
            lastError = error;
            if (error instanceof Error && error.message.startsWith("This conversation changed"))
              break;
          }
        }
        throw lastError instanceof Error ? lastError : new Error("Could not sync conversation.");
      });
    this.saveQueues.set(conversation.id, save);
    try {
      return await save;
    } finally {
      if (this.saveQueues.get(conversation.id) === save) this.saveQueues.delete(conversation.id);
    }
  }

  async deleteConversation(id: string): Promise<void> {
    const pending = this.saveQueues.get(id);
    if (pending) await pending.catch(() => undefined);
    const response = await this.request(`/api/v1/conversations/${id}`, { method: "DELETE" });
    await json<{ ok: true }>(response);
    this.revisions.delete(id);
  }

  getSettings(): Promise<Settings> {
    return this.local.getSettings();
  }

  saveSettings(settings: Settings): Promise<void> {
    return this.local.saveSettings(settings);
  }

  getMemory(): Promise<MemoryItem[]> {
    return this.local.getMemory();
  }

  saveMemory(items: MemoryItem[]): Promise<void> {
    return this.local.saveMemory(items);
  }
}

import type { Conversation, MemoryItem, Settings } from "../types";

/**
 * Typed storage contract. Phase 1 uses LocalStorageService; Phase 2 can swap in
 * a SupabaseStorageService (see docs/API.md) without touching the UI.
 */
export interface StorageService {
  listConversations(): Promise<Conversation[]>;
  saveConversation(conversation: Conversation): Promise<Conversation>;
  setConversationArchived(id: string, archived: boolean): Promise<string | null>;
  searchConversations(query: string, archived: "active" | "archived" | "all"): Promise<string[]>;
  deleteConversation(id: string): Promise<void>;
  getSettings(): Promise<Settings>;
  saveSettings(settings: Settings): Promise<void>;
  getMemory(): Promise<MemoryItem[]>;
  saveMemory(items: MemoryItem[]): Promise<void>;
}

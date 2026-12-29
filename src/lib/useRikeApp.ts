"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getDict, resolveLocale, type Dict, type Locale } from "./i18n";
import type { ChatService, ChatTurn, StreamController } from "./services/chat";
import {
  consentedMemoryNotes,
  createMemoryRecord,
  editMemoryRecord,
  normalizeMemoryItem,
  normalizeSettings,
} from "./memory/records";
import { HttpStorageService } from "./services/httpStorage";
import { HttpChatService } from "./services/httpChat";
import type { StorageService } from "./services/storage";
import {
  DEFAULT_SETTINGS,
  MODEL_NAME,
  type Attachment,
  type AttachmentDraft,
  type Conversation,
  type Feedback,
  type MemoryItem,
  type Message,
  type PanelContent,
  type Settings,
} from "./types";
import { makeChatTitle, uid } from "./utils";

interface StreamingRef {
  conversationId: string;
  messageId: string;
}

function toTurn(message: Message): ChatTurn {
  return {
    role: message.role,
    content: message.content,
    attachments: message.attachments,
  };
}

function stripDraft(attachments: AttachmentDraft[]): Attachment[] {
  return attachments.map(({ id, name, size, mime, kind }) => ({ id, name, size, mime, kind }));
}

export function useRikeApp() {
  const [chat] = useState<ChatService>(() => new HttpChatService());
  const [storage] = useState<StorageService>(() => new HttpStorageService());

  const [hydrated, setHydrated] = useState(false);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [memory, setMemory] = useState<MemoryItem[]>([]);
  const [streaming, setStreaming] = useState<StreamingRef | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [panel, setPanel] = useState<PanelContent | null>(null);

  // Refs mirror state so stream callbacks never read stale values.
  const conversationsRef = useRef<Conversation[]>([]);
  const activeIdRef = useRef<string | null>(null);
  const settingsRef = useRef<Settings>(DEFAULT_SETTINGS);
  const memoryRef = useRef<MemoryItem[]>([]);
  const streamingRef = useRef<StreamingRef | null>(null);
  const controllerRef = useRef<StreamController | null>(null);
  const persistedConversationsRef = useRef(new Map<string, Conversation>());

  const locale: Locale = resolveLocale(settings.language);
  const dict: Dict = getDict(locale);
  const storageError = dict.storageError;
  const createTitleFallback = dict.createTitleFallback;

  /* ---------------------------- hydration ---------------------------- */

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const [conversationResult, settingsResult, memoryResult] = await Promise.allSettled([
          storage.listConversations(),
          storage.getSettings(),
          storage.getMemory(),
        ]);
        if (cancelled) return;
        const convs = conversationResult.status === "fulfilled" ? conversationResult.value : [];
        const storedSettings =
          settingsResult.status === "fulfilled" ? settingsResult.value : DEFAULT_SETTINGS;
        const storedMemory = memoryResult.status === "fulfilled" ? memoryResult.value : [];
        conversationsRef.current = convs;
        persistedConversationsRef.current = new Map(
          convs.map((conversation) => [conversation.id, conversation]),
        );
        settingsRef.current = storedSettings;
        memoryRef.current = storedMemory;
        setConversations(convs);
        setSettings(storedSettings);
        setMemory(storedMemory);
        if (
          conversationResult.status === "rejected" ||
          settingsResult.status === "rejected" ||
          memoryResult.status === "rejected"
        ) {
          setNotice("Could not sync saved data. Check your connection and try again.");
        }
        try {
          const [memoryRes, settingsRes] = await Promise.all([
            fetch("/api/memory"),
            fetch("/api/settings"),
          ]);
          if (!cancelled && memoryRes.ok) {
            const remoteMemory = (await memoryRes.json()) as unknown;
            if (Array.isArray(remoteMemory)) {
              const nextMemory = remoteMemory
                .map((item) => normalizeMemoryItem(item))
                .filter((item): item is MemoryItem => item !== null);
              if (nextMemory.length > 0 || storedMemory.length === 0) {
                memoryRef.current = nextMemory;
                setMemory(nextMemory);
                void storage.saveMemory(nextMemory);
              }
            }
          }
          if (!cancelled && settingsRes.ok) {
            const remoteSettings = normalizeSettings(await settingsRes.json());
            settingsRef.current = remoteSettings;
            setSettings(remoteSettings);
            void storage.saveSettings(remoteSettings);
          }
        } catch {
          // Browser storage remains the fallback when the memory API is unavailable.
        }
        const firstId = convs[0]?.id ?? null;
        activeIdRef.current = firstId;
        setActiveId(firstId);
      } catch {
        if (!cancelled)
          setNotice("Could not sync saved data. Check your connection and try again.");
      } finally {
        if (!cancelled) setHydrated(true);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [storage]);

  /* ------------------------ theme + document lang ------------------------ */

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.reduceMotion = settings.reduceMotion ? "true" : "false";
    root.dataset.contrast = settings.highContrast ? "high" : "normal";
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const resolved =
        settings.theme === "system" ? (media.matches ? "dark" : "light") : settings.theme;
      root.dataset.theme = resolved;
      root.style.colorScheme = resolved;
    };
    apply();
    if (settings.theme !== "system") return;
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [settings.theme, settings.reduceMotion, settings.highContrast]);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  /* ----------------------------- helpers ----------------------------- */

  const commitConversations = useCallback((next: Conversation[]) => {
    conversationsRef.current = next;
    setConversations(next);
  }, []);

  const setActive = useCallback((id: string | null) => {
    activeIdRef.current = id;
    setActiveId(id);
  }, []);

  const persistConversation = useCallback(
    async (conversation: Conversation): Promise<boolean> => {
      try {
        const saved = await storage.saveConversation(conversation);
        persistedConversationsRef.current.set(saved.id, saved);
        const current = conversationsRef.current.find((item) => item.id === saved.id);
        if (current && current.revision !== saved.revision) {
          commitConversations(
            conversationsRef.current.map((item) =>
              item.id === saved.id ? { ...item, revision: saved.revision } : item,
            ),
          );
        }
        return true;
      } catch (err) {
        setNotice(err instanceof Error ? err.message : storageError);
        // Keep the optimistic snapshot in memory so the notice's retry action can
        // submit it after connectivity or the backend recovers.
        return false;
      }
    },
    [commitConversations, storageError, storage],
  );

  const retrySync = useCallback(async () => {
    if (syncing) return;
    setSyncing(true);
    try {
      const current = conversationsRef.current;
      if (current.length === 0) {
        const saved = await storage.listConversations();
        persistedConversationsRef.current = new Map(saved.map((item) => [item.id, item]));
        commitConversations(saved);
        setActive(saved[0]?.id ?? null);
      } else {
        const saved = await Promise.all(current.map((item) => storage.saveConversation(item)));
        persistedConversationsRef.current = new Map(saved.map((item) => [item.id, item]));
        commitConversations(saved);
      }
      setNotice(null);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : storageError);
    } finally {
      setSyncing(false);
    }
  }, [commitConversations, setActive, storage, storageError, syncing]);

  const patchConversation = useCallback(
    (
      conversationId: string,
      updater: (conversation: Conversation) => Conversation,
      moveToTop = false,
    ): Conversation | null => {
      const current = conversationsRef.current;
      const target = current.find((c) => c.id === conversationId);
      if (!target) return null;
      const updated = updater(target);
      const rest = current.filter((c) => c.id !== conversationId);
      commitConversations(
        moveToTop
          ? [updated, ...rest]
          : current.map((c) => (c.id === conversationId ? updated : c)),
      );
      return updated;
    },
    [commitConversations],
  );

  const patchMessage = useCallback(
    (
      conversationId: string,
      messageId: string,
      updater: (message: Message) => Message,
      moveToTop = false,
    ): Conversation | null => {
      return patchConversation(
        conversationId,
        (conv) => ({
          ...conv,
          messages: conv.messages.map((m) => (m.id === messageId ? updater(m) : m)),
        }),
        moveToTop,
      );
    },
    [patchConversation],
  );

  /* ---------------------------- streaming ---------------------------- */

  const stopStreaming = useCallback(() => {
    controllerRef.current?.stop();
    controllerRef.current = null;
    const current = streamingRef.current;
    if (!current) return;
    streamingRef.current = null;
    setStreaming(null);

    const now = new Date().toISOString();
    const updated = patchMessage(
      current.conversationId,
      current.messageId,
      (m) => ({
        ...m,
        status: "stopped",
        error: null,
      }),
      true,
    );
    if (updated) {
      const stamped = { ...updated, updatedAt: now };
      patchConversation(updated.id, () => stamped);
      void persistConversation(stamped);
    }
  }, [patchConversation, patchMessage, persistConversation]);

  const streamReply = useCallback(
    (
      conversation: Conversation,
      baseMessages: Message[],
      history: ChatTurn[],
      webSearch = true,
    ) => {
      const now = new Date().toISOString();
      const assistantId = uid();
      const placeholder: Message = {
        id: assistantId,
        role: "assistant",
        content: "",
        createdAt: now,
        status: "streaming",
        feedback: null,
        model: settingsRef.current.modelSlug || MODEL_NAME,
      };
      const withPlaceholder: Conversation = {
        ...conversation,
        messages: [...baseMessages, placeholder],
        updatedAt: now,
      };
      patchConversation(conversation.id, () => withPlaceholder, true);
      const durableBase: Conversation = { ...conversation, messages: baseMessages, updatedAt: now };

      const ref: StreamingRef = { conversationId: conversation.id, messageId: assistantId };
      streamingRef.current = ref;
      setStreaming(ref);

      const finish = (updater: (m: Message) => Message) => {
        if (streamingRef.current?.messageId !== assistantId) return;
        streamingRef.current = null;
        controllerRef.current = null;
        setStreaming(null);
        const doneAt = new Date().toISOString();
        const updated = patchMessage(conversation.id, assistantId, updater, true);
        if (updated) {
          const stamped = { ...updated, updatedAt: doneAt };
          patchConversation(conversation.id, () => stamped);
          void persistConversation(stamped);
        }
      };

      void persistConversation(durableBase).then((saved) => {
        if (!saved || streamingRef.current?.messageId !== assistantId) {
          if (!saved && streamingRef.current?.messageId === assistantId) {
            streamingRef.current = null;
            setStreaming(null);
          }
          return;
        }
        controllerRef.current = chat.stream(
          {
            conversationId: conversation.id,
            history,
            settings: {
              language: settingsRef.current.language,
              responseStyle: settingsRef.current.responseStyle,
            },
            model: settingsRef.current.modelSlug,
            memory: consentedMemoryNotes(memoryRef.current),
            webSearch,
          },
          {
            onDelta: (delta) => {
              if (streamingRef.current?.messageId !== assistantId) return;
              patchMessage(conversation.id, assistantId, (m) => ({
                ...m,
                content: m.content + delta,
              }));
            },
            onDone: (full) => {
              finish((m) => ({
                ...m,
                content: m.content || full,
                status: "complete",
                error: null,
              }));
            },
            onError: (error) => {
              finish((m) => ({
                ...m,
                status: "error",
                error: error.message,
              }));
            },
          },
        );
      });
    },
    [chat, patchConversation, patchMessage, persistConversation],
  );

  /* -------------------------- conversations -------------------------- */

  const selectConversation = useCallback(
    (id: string) => {
      if (streamingRef.current) stopStreaming();
      setActive(id);
      setPanel(null);
    },
    [setActive, stopStreaming],
  );

  const newChat = useCallback((): string => {
    if (streamingRef.current) stopStreaming();
    const current = conversationsRef.current.find((c) => c.id === activeIdRef.current);
    setPanel(null);
    if (current && current.messages.length === 0) return current.id;

    const now = new Date().toISOString();
    const conv: Conversation = {
      id: uid(),
      title: "",
      createdAt: now,
      updatedAt: now,
      messages: [],
    };
    commitConversations([conv, ...conversationsRef.current]);
    setActive(conv.id);
    void persistConversation(conv);
    return conv.id;
  }, [commitConversations, persistConversation, setActive, stopStreaming]);

  const renameConversation = useCallback(
    (id: string, rawTitle: string) => {
      const title = rawTitle.replace(/\s+/g, " ").trim();
      if (!title) return;
      const updated = patchConversation(id, (c) => ({ ...c, title }));
      if (updated) void persistConversation(updated);
    },
    [patchConversation, persistConversation],
  );

  const deleteConversation = useCallback(
    (id: string) => {
      if (streamingRef.current?.conversationId === id) stopStreaming();
      const previous = conversationsRef.current;
      const removed = previous.find((conversation) => conversation.id === id);
      const wasActive = activeIdRef.current === id;
      const remaining = previous.filter((c) => c.id !== id);
      commitConversations(remaining);
      if (activeIdRef.current === id) {
        setActive(remaining[0]?.id ?? null);
        setPanel(null);
      }
      void storage
        .deleteConversation(id)
        .then(() => {
          persistedConversationsRef.current.delete(id);
        })
        .catch((err) => {
          setNotice(err instanceof Error ? err.message : storageError);
          if (removed) {
            commitConversations(previous);
            if (wasActive) setActive(id);
          }
        });
    },
    [commitConversations, storageError, setActive, storage, stopStreaming],
  );

  const setConversationArchived = useCallback(
    (id: string, archived: boolean) => {
      const current = conversationsRef.current.find((item) => item.id === id);
      if (!current) return;
      const previousArchivedAt = current.archivedAt ?? null;
      const optimistic: Conversation = {
        ...current,
        archivedAt: archived ? new Date().toISOString() : null,
      };
      patchConversation(id, () => optimistic);
      void storage
        .setConversationArchived(id, archived)
        .then((archivedAt) => {
          patchConversation(id, (conversation) => ({ ...conversation, archivedAt }));
        })
        .catch((error) => {
          patchConversation(id, (conversation) => ({
            ...conversation,
            archivedAt: previousArchivedAt,
          }));
          setNotice(error instanceof Error ? error.message : storageError);
        });
    },
    [storageError, patchConversation, storage],
  );

  const searchConversations = useCallback(
    (query: string, archived: "active" | "archived" | "all") =>
      storage.searchConversations(query, archived),
    [storage],
  );

  const sendMessage = useCallback(
    (rawText: string, attachments: AttachmentDraft[] = [], webSearch = true) => {
      const text = rawText.trim();
      if (!text && attachments.length === 0) return;
      if (streamingRef.current) return;

      const sentAttachments = stripDraft(attachments);
      let conversation = conversationsRef.current.find((c) => c.id === activeIdRef.current);

      if (!conversation) {
        const now = new Date().toISOString();
        conversation = { id: uid(), title: "", createdAt: now, updatedAt: now, messages: [] };
        commitConversations([conversation, ...conversationsRef.current]);
        setActive(conversation.id);
      }

      const userMessage: Message = {
        id: uid(),
        role: "user",
        content: text,
        createdAt: new Date().toISOString(),
        status: "complete",
        attachments: sentAttachments.length > 0 ? sentAttachments : undefined,
      };

      const title =
        conversation.title ||
        makeChatTitle(text || sentAttachments[0]?.name || "", createTitleFallback);

      const baseMessages = [...conversation.messages, userMessage];
      const history = baseMessages.map(toTurn);
      const convWithTitle: Conversation = {
        ...conversation,
        title,
        messages: baseMessages,
        updatedAt: new Date().toISOString(),
      };

      setPanel(null);
      commitConversations([
        convWithTitle,
        ...conversationsRef.current.filter((item) => item.id !== convWithTitle.id),
      ]);
      streamReply(convWithTitle, baseMessages, history, webSearch);
    },
    [commitConversations, createTitleFallback, setActive, streamReply],
  );

  const regenerate = useCallback(
    (messageId: string) => {
      if (streamingRef.current) return;
      const conversation = conversationsRef.current.find((c) => c.id === activeIdRef.current);
      if (!conversation) return;
      const index = conversation.messages.findIndex((m) => m.id === messageId);
      if (index < 0) return;
      const before = conversation.messages.slice(0, index);
      const history = before.map(toTurn);
      if (!history.some((turn) => turn.role === "user")) return;
      streamReply(conversation, before, history);
    },
    [streamReply],
  );

  const retryMessage = useCallback(
    (messageId: string) => {
      regenerate(messageId);
    },
    [regenerate],
  );

  const editUserMessage = useCallback(
    (messageId: string, rawText: string) => {
      const text = rawText.trim();
      if (!text || streamingRef.current) return;
      const conversation = conversationsRef.current.find((c) => c.id === activeIdRef.current);
      if (!conversation) return;
      const index = conversation.messages.findIndex((m) => m.id === messageId);
      if (index < 0) return;
      const original = conversation.messages[index];
      if (original.role !== "user") return;
      const edited: Message = { ...original, content: text, createdAt: new Date().toISOString() };
      const before = [...conversation.messages.slice(0, index), edited];
      const history = before.map(toTurn);
      const updatedConv: Conversation = {
        ...conversation,
        title: conversation.title || makeChatTitle(text, createTitleFallback),
      };
      streamReply(updatedConv, before, history);
    },
    [createTitleFallback, streamReply],
  );

  const setFeedback = useCallback(
    (messageId: string, value: Exclude<Feedback, null>) => {
      const convId = activeIdRef.current;
      if (!convId) return;
      const updated = patchMessage(convId, messageId, (m) => ({
        ...m,
        feedback: m.feedback === value ? null : value,
      }));
      if (updated) void persistConversation(updated);
    },
    [patchMessage, persistConversation],
  );

  /* ---------------------------- settings ---------------------------- */

  const updateSettings = useCallback(
    (patch: Partial<Settings>) => {
      const next = { ...settingsRef.current, ...patch };
      settingsRef.current = next;
      setSettings(next);
      void storage.saveSettings(next).catch((err) => {
        setNotice(err instanceof Error ? err.message : storageError);
      });
      void fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(next),
      }).catch(() => undefined);
    },
    [storageError, storage],
  );

  /* ----------------------------- memory ----------------------------- */

  const persistMemory = useCallback(
    (next: MemoryItem[]) => {
      memoryRef.current = next;
      setMemory(next);
      void storage.saveMemory(next).catch((err) => {
        setNotice(err instanceof Error ? err.message : storageError);
      });
    },
    [storageError, storage],
  );

  const addMemory = useCallback(
    (
      rawContent: string,
      consent: boolean,
      sensitiveCategory: MemoryItem["sensitiveCategory"] = "none",
      lawfulBasis = "",
    ) => {
      const created = createMemoryRecord(
        { content: rawContent, consent, sensitiveCategory, lawfulBasis },
        { id: uid() },
      );
      if (!created.ok) {
        setNotice(created.error);
        return;
      }
      persistMemory([created.value, ...memoryRef.current]);
      void fetch("/api/memory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: created.value.id,
          content: created.value.content,
          consent: true,
          sensitiveCategory: created.value.sensitiveCategory,
          lawfulBasis: created.value.lawfulBasis,
        }),
      }).catch(() => undefined);
    },
    [persistMemory],
  );

  const editMemory = useCallback(
    (
      id: string,
      patch: {
        content?: string;
        consent?: boolean;
        sensitiveCategory?: MemoryItem["sensitiveCategory"];
        lawfulBasis?: string;
      },
    ) => {
      const current = memoryRef.current.find((item) => item.id === id);
      if (!current) return;
      const edited = editMemoryRecord(current, {
        content: patch.content ?? current.content,
        consent: patch.consent ?? current.consent,
        sensitiveCategory: patch.sensitiveCategory ?? current.sensitiveCategory,
        lawfulBasis: patch.lawfulBasis ?? current.lawfulBasis,
      });
      if (!edited.ok) {
        setNotice(edited.error);
        return;
      }
      persistMemory(memoryRef.current.map((item) => (item.id === id ? edited.value : item)));
      void fetch(`/api/memory/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      }).catch(() => undefined);
    },
    [persistMemory],
  );

  const deleteMemory = useCallback(
    (id: string) => {
      persistMemory(memoryRef.current.filter((item) => item.id !== id));
      void fetch(`/api/memory/${id}`, { method: "DELETE" }).catch(() => undefined);
    },
    [persistMemory],
  );

  const clearMemory = useCallback(() => {
    persistMemory([]);
    void fetch("/api/memory", { method: "DELETE" }).catch(() => undefined);
  }, [persistMemory]);

  /* ----------------------------- panel ----------------------------- */

  const openPanel = useCallback((content: PanelContent) => setPanel(content), []);
  const closePanel = useCallback(() => setPanel(null), []);

  /* ----------------------------- derived ----------------------------- */

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeId) ?? null,
    [conversations, activeId],
  );

  const sortedConversations = useMemo(
    () => [...conversations].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1)),
    [conversations],
  );

  const isStreaming = streaming !== null;

  return {
    hydrated,
    locale,
    dict,
    conversations: sortedConversations,
    activeConversation,
    activeId,
    settings,
    memory,
    isStreaming,
    streaming,
    notice,
    syncing,
    retrySync,
    panel,
    dismissNotice: () => setNotice(null),
    selectConversation,
    newChat,
    renameConversation,
    deleteConversation,
    setConversationArchived,
    searchConversations,
    sendMessage,
    stopStreaming,
    regenerate,
    retryMessage,
    editUserMessage,
    setFeedback,
    updateSettings,
    addMemory,
    editMemory,
    deleteMemory,
    clearMemory,
    openPanel,
    closePanel,
  };
}

export type RikeApp = ReturnType<typeof useRikeApp>;

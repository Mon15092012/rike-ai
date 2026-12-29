export type Role = "user" | "assistant";

export type MessageStatus = "complete" | "streaming" | "stopped" | "error";

export type AttachmentKind = "image" | "text" | "file";

export interface Attachment {
  id: string;
  name: string;
  size: number;
  mime: string;
  kind: AttachmentKind;
}

/** Attachment while it is being composed (not yet sent). */
export interface AttachmentDraft extends Attachment {
  /** Data URL, only kept in memory for image previews. */
  previewUrl?: string;
}

export type Feedback = "up" | "down" | null;

export interface Message {
  id: string;
  role: Role;
  content: string;
  createdAt: string;
  status: MessageStatus;
  attachments?: Attachment[];
  feedback?: Feedback;
  error?: string | null;
  model?: string;
}

export interface Conversation {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: Message[];
  /** Backend optimistic concurrency token. Missing for legacy local fixtures. */
  revision?: number;
  archivedAt?: string | null;
}

export type ThemePreference = "light" | "dark" | "system";
export type LanguagePreference = "auto" | "bn" | "en";
export type ResponseStyle = "balanced" | "concise" | "detailed";

export interface Settings {
  language: LanguagePreference;
  theme: ThemePreference;
  userName: string;
  responseStyle: ResponseStyle;
  modelSlug: string;
  reduceMotion: boolean;
  highContrast: boolean;
}

export type MemoryProvenance = "user_entered" | "legacy_local_note";

export type SensitiveCategory =
  "none" | "health" | "religion" | "politics" | "sexuality" | "ethnicity" | "biometric";

export interface MemoryItem {
  id: string;
  content: string;
  createdAt: string;
  updatedAt: string;
  provenanceSource: MemoryProvenance;
  confidence: number;
  consent: boolean;
  sensitiveCategory: SensitiveCategory;
  lawfulBasis: string;
}

export interface PanelContent {
  kind: "code" | "document" | "html";
  title: string;
  content: string;
  language?: string;
}

export const DEFAULT_SETTINGS: Settings = {
  language: "auto",
  theme: "system",
  userName: "",
  responseStyle: "balanced",
  modelSlug: "rike-live-1",
  reduceMotion: false,
  highContrast: false,
};

export const MODEL_NAME = "RIKE Live 1.0";
export const LIVE_LABEL = "Live";

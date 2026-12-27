export type ProviderKind = "ollama";

export interface ChatProvider {
  kind: ProviderKind;
  baseUrl: string;
}

export interface ProviderModel {
  slug: string;
  ollama: string[];
}

const MODEL_MAP: ProviderModel[] = [
  {
    slug: "rike-live-1",
    ollama: ["qwen2.5:1.5b", "qwen2:1.5b", "hermes3:latest", "qwen2:0.5b"],
  },
  {
    slug: "rike-fast",
    ollama: ["qwen2.5:1.5b", "qwen2:1.5b", "hermes3:latest"],
  },
  {
    slug: "rike-pro",
    ollama: ["hermes3:latest", "qwen2.5:1.5b", "qwen2:1.5b"],
  },
  {
    slug: "rike-vision",
    ollama: ["moondream:latest", "qwen2.5:1.5b", "hermes3:latest"],
  },
];

export function ollamaBaseUrl(): string {
  return (process.env.OLLAMA_BASE_URL ?? "http://127.0.0.1:11434").replace(/\/+$/, "");
}

export function resolveProvider(): ChatProvider {
  // Local self-hosted Ollama only. Do not add hosted AI providers here.
  return { kind: "ollama", baseUrl: ollamaBaseUrl() };
}

export async function ollamaReachable(
  baseUrl = ollamaBaseUrl(),
  timeoutMs?: number,
): Promise<boolean> {
  try {
    const response = await fetch(`${baseUrl}/api/tags`, {
      cache: "no-store",
      ...(timeoutMs ? { signal: AbortSignal.timeout(timeoutMs) } : {}),
    });
    return response.ok;
  } catch {
    return false;
  }
}

export async function listOllamaModels(baseUrl = ollamaBaseUrl()): Promise<string[]> {
  try {
    const response = await fetch(`${baseUrl}/api/tags`, { cache: "no-store" });
    if (!response.ok) return [];
    const body = (await response.json()) as { models?: Array<{ name?: string }> };
    return (body.models ?? []).map((model) => model.name ?? "").filter(Boolean);
  } catch {
    return [];
  }
}

function pickInstalled(preferred: string[], installed: string[]): string | null {
  for (const name of preferred) {
    if (installed.includes(name)) return name;
  }
  return installed[0] ?? null;
}

export function modelPreferencesFor(slug: string | undefined): {
  slug: string;
  preferred: string[];
} {
  const key = slug === "rike-demo-1" ? "rike-live-1" : slug || "rike-live-1";
  const mapped = MODEL_MAP.find((item) => item.slug === key) ?? MODEL_MAP[0];
  return { slug: mapped.slug, preferred: mapped.ollama };
}

export async function resolveChatModel(
  slug: string | undefined,
  provider: ChatProvider,
): Promise<string> {
  const preferences = modelPreferencesFor(slug);
  const installed = await listOllamaModels(provider.baseUrl);
  return pickInstalled(preferences.preferred, installed) ?? preferences.preferred[0];
}

export function resolveWhisperTarget(): { baseUrl: string; apiKey: string; model: string } | null {
  // Browser speech stays local. Do not send audio to a third-party AI API.
  return null;
}

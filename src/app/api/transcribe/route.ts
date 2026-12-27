import { getSignedInUser } from "@/lib/admin/guard";
import { resolveWhisperTarget } from "@/lib/ai/provider";
import { jsonResponse, statusError } from "@/lib/backend/errors";
import { withApiHandler } from "@/lib/backend/http";

export async function GET(request: Request) {
  return withApiHandler(request, "api.transcribe.status", async ({ requestId }) => {
    const user = await getSignedInUser();
    if (!user) return statusError(requestId, 401, "Sign in required.");
    return jsonResponse({ available: Boolean(resolveWhisperTarget()) }, { requestId });
  });
}

export async function POST(request: Request) {
  return withApiHandler(request, "api.transcribe.post", async ({ requestId }) => {
    const user = await getSignedInUser();
    if (!user) return statusError(requestId, 401, "Sign in required.");

    const whisper = resolveWhisperTarget();
    if (!whisper) {
      return statusError(requestId, 503, "Server transcription is not configured.");
    }

    const form = await request.formData().catch(() => null);
    const file = form?.get("audio");
    if (!(file instanceof Blob) || file.size < 64) {
      return statusError(requestId, 400, "Audio is required.");
    }
    if (file.size > 12 * 1024 * 1024) {
      return statusError(requestId, 413, "Audio clip is too large.");
    }

    const language = String(form?.get("language") ?? "");
    const outbound = new FormData();
    outbound.set("file", file, "speech.webm");
    outbound.set("model", whisper.model);
    if (language === "bn" || language === "bn-BD") outbound.set("language", "bn");
    if (language === "en" || language === "en-US") outbound.set("language", "en");

    const response = await fetch(`${whisper.baseUrl}/audio/transcriptions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${whisper.apiKey}` },
      body: outbound,
    });
    if (!response.ok) {
      return statusError(requestId, 502, "Could not transcribe that audio.");
    }
    const payload = (await response.json()) as { text?: string };
    return jsonResponse({ text: (payload.text ?? "").trim() }, { requestId });
  });
}

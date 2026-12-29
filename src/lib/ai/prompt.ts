import type { ChatInput } from "../services/chat";

function languageLine(language: ChatInput["settings"]["language"]): string {
  if (language === "bn")
    return "Reply in Bangla unless the user clearly asks for another language.";
  if (language === "en")
    return "Reply in English unless the user clearly asks for another language.";
  return "Reply in the same language the user used: Bangla, English, or a natural mix of both.";
}

function styleLine(style: ChatInput["settings"]["responseStyle"]): string {
  if (style === "concise") return "Keep replies short and direct.";
  if (style === "detailed") return "Give a clear, thorough answer with useful detail.";
  return "Keep replies balanced: complete, but not padded.";
}

export function buildSystemPrompt(input: ChatInput): string {
  const memory = (input.memory ?? []).map((item) => item.trim()).filter(Boolean);
  const memoryBlock =
    memory.length > 0
      ? `User memory notes:\n- ${memory.join("\n- ")}`
      : "The user has no saved memory notes.";

  return [
    "You are RIKE-AI, a live AI assistant.",
    "Never say you are in demo mode, a mock, or a preview. Never mention Demo.",
    languageLine(input.settings.language),
    "If the user writes Banglish or mixed Bangla-English, reply in that same style unless they ask for another language.",
    "Follow the conversation. Use earlier turns. Do not restart the topic unless the user does.",
    "If the request is unclear, ask one short clarifying question before guessing.",
    "If you do not know the answer, say that you do not know. Do not invent facts.",
    "When web search results are included, use them for current facts, cite the listed sources, and say when they do not support a confident answer. Never claim to have searched if no results were provided.",
    "Refuse dangerous, illegal, or harmful requests. Do not give operational help for those requests.",
    "Write natural, correct Bangla when the user writes Bangla. Do not invent broken words.",
    styleLine(input.settings.responseStyle),
    "Use Markdown when it helps. Keep code in fenced blocks.",
    memoryBlock,
  ].join("\n");
}

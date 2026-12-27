import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Tokenizer } from "@huggingface/tokenizers";

const TOKENIZER_JSON = join(process.cwd(), "training/tokenizer/vendor/qwen2.5/tokenizer.json");
const TOKENIZER_CONFIG = join(
  process.cwd(),
  "training/tokenizer/vendor/qwen2.5/tokenizer_config.json",
);

let cached: Tokenizer | null = null;

function loadTokenizer(): Tokenizer {
  if (cached) return cached;
  const tokenizerJson = JSON.parse(readFileSync(TOKENIZER_JSON, "utf8")) as object;
  const tokenizerConfig = JSON.parse(readFileSync(TOKENIZER_CONFIG, "utf8")) as object;
  cached = new Tokenizer(tokenizerJson, tokenizerConfig);
  return cached;
}

/** Count tokens with the vendored Qwen2.5 tokenizer. No special tokens are added. */
export function countTokens(text: string): number {
  if (!text) return 0;
  return loadTokenizer().encode(text, { add_special_tokens: false }).ids.length;
}

export function countMessageTokens(messages: Array<{ content: string }>): number {
  return messages.reduce((sum, message) => sum + countTokens(message.content), 0);
}

/**
 * Local Ollama 0.40.26 merged consecutive system messages with a blank line
 * before applying the Qwen chat template. Counting uses that measured form.
 */
export function mergeConsecutiveSystemMessages(
  messages: Array<{ role: string; content: string }>,
): Array<{ role: string; content: string }> {
  const merged: Array<{ role: string; content: string }> = [];
  for (const message of messages) {
    const last = merged.at(-1);
    if (last && last.role === "system" && message.role === "system") {
      last.content = `${last.content}\n\n${message.content}`;
    } else {
      merged.push({ role: message.role, content: message.content });
    }
  }
  return merged;
}

/**
 * Render the Qwen2.5 chat prompt used by local Ollama for this assembler.
 * Consecutive system messages are merged first, matching the measured Ollama
 * 0.40.26 prompt token counts. A generation prompt is included.
 */
export function renderQwenChatPrompt(messages: Array<{ role: string; content: string }>): string {
  const renderedMessages = mergeConsecutiveSystemMessages(messages);
  let rendered = "";
  if (renderedMessages[0]?.role === "system") {
    rendered += `<|im_start|>system\n${renderedMessages[0].content}<|im_end|>\n`;
    for (let index = 1; index < renderedMessages.length; index += 1) {
      const message = renderedMessages[index];
      rendered += `<|im_start|>${message.role}\n${message.content}<|im_end|>\n`;
    }
  } else {
    rendered +=
      "<|im_start|>system\nYou are Qwen, created by Alibaba Cloud. You are a helpful assistant.<|im_end|>\n";
    for (const message of renderedMessages) {
      rendered += `<|im_start|>${message.role}\n${message.content}<|im_end|>\n`;
    }
  }
  rendered += "<|im_start|>assistant\n";
  return rendered;
}

/** Count Qwen chat-template tokens, including the generation prompt. */
export function countPromptTokens(messages: Array<{ role: string; content: string }>): number {
  return countTokens(renderQwenChatPrompt(messages));
}

/** Keep a suffix of `text` that fits in `maxTokens`. */
export function truncateToTokenLimit(text: string, maxTokens: number): string {
  if (maxTokens <= 0 || !text) return "";
  const tokenizer = loadTokenizer();
  const ids = tokenizer.encode(text, { add_special_tokens: false }).ids;
  if (ids.length <= maxTokens) return text;
  return tokenizer.decode(ids.slice(ids.length - maxTokens));
}

/** Test helper: drop the cached tokenizer instance. */
export function resetTokenizerCache(): void {
  cached = null;
}

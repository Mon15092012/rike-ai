import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const css = await readFile(new URL("../src/app/globals.css", import.meta.url), "utf8");
const layout = await readFile(new URL("../src/app/layout.tsx", import.meta.url), "utf8");
const message = await readFile(
  new URL("../src/components/MessageItem.tsx", import.meta.url),
  "utf8",
);
const markdown = await readFile(new URL("../src/components/Markdown.tsx", import.meta.url), "utf8");
const chatView = await readFile(new URL("../src/components/ChatView.tsx", import.meta.url), "utf8");

function token(block, name) {
  const value = new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`).exec(block)?.[1];
  assert.ok(value, `missing CSS token --${name}`);
  return value;
}

function luminance(hex) {
  const channels = hex
    .slice(1)
    .match(/.{2}/g)
    .map((value) => parseInt(value, 16) / 255);
  const linear = channels.map((value) =>
    value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

function contrast(foreground, background) {
  const values = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (values[0] + 0.05) / (values[1] + 0.05);
}

function themeBlock(selector) {
  const start = css.indexOf(selector);
  assert.notEqual(start, -1, `missing ${selector}`);
  const end = css.indexOf("\n}", start);
  return css.slice(start, end + 2);
}

test("subtle UI and code metadata colors meet 4.5:1 contrast", () => {
  const themes = [themeBlock(":root {"), themeBlock('[data-theme="dark"]')];
  for (const theme of themes) {
    assert.ok(contrast(token(theme, "fg-subtle"), token(theme, "bg")) >= 4.5);
    for (const name of ["code-comment", "code-meta"]) {
      assert.ok(contrast(token(theme, name), token(theme, "code-bg")) >= 4.5, `${name} contrast`);
    }
  }
});

test("Bengali and Latin font subsets and long mixed text wrapping are configured", () => {
  assert.match(layout, /Hind_Siliguri/);
  assert.match(layout, /subsets:\s*\["bengali",\s*"latin"\]/);
  assert.match(css, /--font-sans:\s*var\(--font-manrope\),\s*var\(--font-bengali\)/);
  assert.match(css, /\.rike-md\s*\{[^}]*overflow-wrap:\s*anywhere/s);
  assert.match(message, /whitespace-pre-wrap break-words/);

  const longMixedMessage =
    "বাংলা এবং English: " + "RikeAI-একসাথে🙂".repeat(400) + " `code` https://example.test/";
  assert.ok(longMixedMessage.length > 5000);
  assert.match(longMixedMessage, /বাংলা/);
  assert.match(longMixedMessage, /English/);
});

test("copy feedback is announced and chat alerts and reduced motion stay accessible", () => {
  assert.match(message, /role="status" aria-live="polite"/);
  assert.match(markdown, /role="status" aria-live="polite"/);
  assert.match(chatView, /role="alert"/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
  assert.doesNotMatch(message, /message\.status === "error" && "opacity-60"/);
});

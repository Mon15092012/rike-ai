import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const appShell = readFileSync(new URL("../src/components/AppShell.tsx", import.meta.url), "utf8");
const chatView = readFileSync(new URL("../src/components/ChatView.tsx", import.meta.url), "utf8");
const composer = readFileSync(new URL("../src/components/Composer.tsx", import.meta.url), "utf8");

test("mobile sidebar is a named modal drawer with background isolation", () => {
  assert.match(appShell, /role="dialog"/);
  assert.match(appShell, /aria-modal="true"/);
  assert.match(appShell, /aria-label=\{app\.dict\.sidebarNav\}/);
  assert.match(appShell, /inert=\{mobileOpen\}/);
});

test("mobile drawer supports Escape, Tab containment, and focus return", () => {
  assert.match(appShell, /event\.key === "Escape"/);
  assert.match(appShell, /event\.key !== "Tab"/);
  assert.match(appShell, /last\.focus\(\)/);
  assert.match(appShell, /first\.focus\(\)/);
  assert.match(appShell, /sidebarToggleRef\.current\?\.focus\(\)/);
});

test("composer preserves multiline and IME-safe Enter behavior", () => {
  assert.match(composer, /e\.key !== "Enter" \|\| e\.shiftKey/);
  assert.match(composer, /composingRef\.current \|\| native\.isComposing/);
});

test("chat shell exposes loading, empty, and streaming status states", () => {
  assert.match(chatView, /role="status"[\s\S]*dict\.loading/);
  assert.match(chatView, /messageCount === 0/);
  assert.match(chatView, /dict\.responding/);
});

test("message history is a named keyboard-focusable region", () => {
  assert.match(chatView, /role="region"\s+aria-label=\{headerTitle\}\s+tabIndex=\{0\}/);
});

test("composer toolbar wraps its controls on narrow screens", () => {
  assert.match(composer, /mt-1\.5 flex flex-wrap items-center gap-1\.5/);
});

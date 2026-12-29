import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const composer = readFileSync("src/components/Composer.tsx", "utf8");
const login = readFileSync("src/app/login/page.tsx", "utf8");
const css = readFileSync("src/app/globals.css", "utf8");
const admin = readFileSync("src/components/admin/AdminPanel.tsx", "utf8");
const settings = readFileSync("src/components/SettingsModal.tsx", "utf8");
const chatView = readFileSync("src/components/ChatView.tsx", "utf8");
const appHook = readFileSync("src/lib/useRikeApp.ts", "utf8");

test("composer exposes send, stop, and attach labels", () => {
  assert.match(composer, /aria-label=\{dict\.send\}/);
  assert.match(composer, /aria-label=\{dict\.stop\}/);
  assert.match(composer, /aria-label=\{dict\.attachImage\}/);
  assert.match(composer, /aria-label=\{dict\.attachDocument\}/);
});

test("composer textarea has an accessible name", () => {
  assert.match(
    composer,
    /aria-label=\{variant === "hero" \? dict\.placeholderHero : dict\.placeholder\}/,
  );
});

test("login email field has a visible label", () => {
  assert.match(login, /htmlFor="login-email"/);
  assert.match(login, /id="login-email"/);
});

test("settings language control is a named radio group", () => {
  assert.match(settings, /role="radiogroup"/);
  assert.match(settings, /aria-label=\{label\}/);
});

test("admin telemetry tab is present", () => {
  assert.match(admin, /id: "telemetry"/);
  assert.match(admin, /\/api\/admin\/telemetry/);
});

test("reduced motion preference is honored in CSS", () => {
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
});

test("conversation sync failures keep a retry action for visible local snapshots", () => {
  assert.match(chatView, /onClick=\{\(\) => void app\.retrySync\(\)\}/);
  assert.match(chatView, /disabled=\{app\.syncing\}/);
  assert.match(appHook, /const retrySync = useCallback/);
  assert.match(appHook, /current\.map\(\(item\) => storage\.saveConversation\(item\)\)/);
  assert.match(appHook, /Keep the optimistic snapshot in memory/);
});

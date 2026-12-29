import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  USER_ASSERTED_CONFIDENCE,
  consentedMemoryNotes,
  createMemoryRecord,
  editMemoryRecord,
  normalizeMemoryItem,
  normalizeSettings,
} from "../src/lib/memory/records.ts";

test("normalizes profile, conversation, and accessibility preferences", () => {
  const settings = normalizeSettings({
    language: "bn",
    theme: "dark",
    userName: "A user",
    responseStyle: "concise",
    reduceMotion: true,
    highContrast: true,
  });
  assert.equal(settings.language, "bn");
  assert.equal(settings.theme, "dark");
  assert.equal(settings.userName, "A user");
  assert.equal(settings.responseStyle, "concise");
  assert.equal(settings.reduceMotion, true);
  assert.equal(settings.highContrast, true);
  assert.equal(normalizeSettings({ reduceMotion: "true" }).reduceMotion, false);
});

test("new records carry provenance, confidence, and timestamps", () => {
  const created = createMemoryRecord(
    { content: "  My name is Nadim  ", consent: true },
    { id: "11111111-1111-4111-8111-111111111111", nowMs: Date.parse("2026-12-28T00:00:00.000Z") },
  );
  assert.equal(created.ok, true);
  if (!created.ok) return;
  assert.equal(created.value.content, "My name is Nadim");
  assert.equal(created.value.provenanceSource, "user_entered");
  assert.equal(created.value.confidence, USER_ASSERTED_CONFIDENCE);
  assert.equal(created.value.createdAt, "2026-12-28T00:00:00.000Z");
  assert.equal(created.value.updatedAt, "2026-12-28T00:00:00.000Z");
  assert.equal(created.value.consent, true);
});

test("consent is required to store a record", () => {
  const created = createMemoryRecord(
    { content: "Prefers short answers", consent: false },
    { id: "11111111-1111-4111-8111-111111111111" },
  );
  assert.equal(created.ok, false);
});

test("sensitive traits need lawful basis and consent", () => {
  const blocked = createMemoryRecord(
    { content: "Has asthma", consent: true, sensitiveCategory: "health", lawfulBasis: "" },
    { id: "11111111-1111-4111-8111-111111111111" },
  );
  assert.equal(blocked.ok, false);
  const allowed = createMemoryRecord(
    {
      content: "Has asthma",
      consent: true,
      sensitiveCategory: "health",
      lawfulBasis: "User asked to remember this for appointment reminders",
    },
    { id: "11111111-1111-4111-8111-111111111111" },
  );
  assert.equal(allowed.ok, true);
});

test("edit and delete change only the target record", () => {
  const first = createMemoryRecord(
    { content: "First note", consent: true },
    { id: "11111111-1111-4111-8111-111111111111", nowMs: Date.parse("2026-12-28T00:00:00.000Z") },
  );
  const second = createMemoryRecord(
    { content: "Second note", consent: true },
    { id: "22222222-2222-4222-8222-222222222222", nowMs: Date.parse("2026-12-28T00:00:00.000Z") },
  );
  assert.equal(first.ok && second.ok, true);
  if (!first.ok || !second.ok) return;
  const edited = editMemoryRecord(
    first.value,
    { content: "First note edited" },
    Date.parse("2026-12-28T01:00:00.000Z"),
  );
  assert.equal(edited.ok, true);
  if (!edited.ok) return;
  assert.equal(edited.value.content, "First note edited");
  assert.equal(edited.value.createdAt, first.value.createdAt);
  assert.equal(edited.value.updatedAt, "2026-12-28T01:00:00.000Z");
  assert.equal(second.value.content, "Second note");
  const remaining = [edited.value, second.value].filter((item) => item.id !== first.value.id);
  assert.deepEqual(
    remaining.map((item) => item.id),
    [second.value.id],
  );
});

test("withdrawn consent is excluded from chat memory", () => {
  const kept = createMemoryRecord(
    { content: "Keep me", consent: true },
    { id: "11111111-1111-4111-8111-111111111111" },
  );
  const withdrawn = createMemoryRecord(
    { content: "Hide me", consent: true },
    { id: "22222222-2222-4222-8222-222222222222" },
  );
  assert.equal(kept.ok && withdrawn.ok, true);
  if (!kept.ok || !withdrawn.ok) return;
  const hidden = editMemoryRecord(withdrawn.value, { consent: false });
  assert.equal(hidden.ok, true);
  if (!hidden.ok) return;
  assert.deepEqual(consentedMemoryNotes([kept.value, hidden.value]), ["Keep me"]);
});

test("legacy notes migrate without losing content", () => {
  const migrated = normalizeMemoryItem({
    id: "legacy-1",
    content: "Old local note",
    createdAt: "2026-12-27T10:00:00.000Z",
  });
  assert.equal(migrated?.id, "legacy-1");
  assert.equal(migrated?.content, "Old local note");
  assert.equal(migrated?.provenanceSource, "legacy_local_note");
  assert.equal(migrated?.consent, true);
  assert.equal(migrated?.confidence, USER_ASSERTED_CONFIDENCE);
});

test("chat and working memory do not infer persistent records", () => {
  const chat = readFileSync("src/app/api/chat/stream/route.ts", "utf8");
  const working = readFileSync("src/lib/ai/workingMemory.ts", "utf8");
  const records = readFileSync("src/lib/memory/records.ts", "utf8");
  const app = readFileSync("src/lib/useRikeApp.ts", "utf8");
  assert.doesNotMatch(chat, /user_memory_records/);
  assert.doesNotMatch(working, /createMemoryRecord/);
  assert.doesNotMatch(records, /history/);
  assert.match(app, /consentedMemoryNotes\(memoryRef\.current\)/);
});

test("memory and settings APIs require sign-in and Settings UI exposes controls", () => {
  const memoryRoute = readFileSync("src/app/api/memory/route.ts", "utf8");
  const memoryIdRoute = readFileSync("src/app/api/memory/[id]/route.ts", "utf8");
  const settingsRoute = readFileSync("src/app/api/settings/route.ts", "utf8");
  const modal = readFileSync("src/components/SettingsModal.tsx", "utf8");
  assert.match(memoryRoute, /getSignedInUser\(/);
  assert.match(memoryIdRoute, /getSignedInUser\(/);
  assert.match(settingsRoute, /getSignedInUser\(/);
  assert.match(memoryRoute, /\.eq\("user_id", user\.id\)/);
  assert.match(modal, /onEditMemory/);
  assert.match(modal, /memoryConsent/);
  assert.match(modal, /settings\.language/);
  assert.match(modal, /onUpdate\(\{ theme \}\)/);
});

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const doc = await readFile("docs/PROMPT_51_AGENT_REQUIREMENTS.md", "utf8");
const adr = await readFile("docs/adr/ADR-005-agent-services.md", "utf8");

test("states agent execution is unavailable and aligns with the accepted ADR", () => {
  for (const phrase of [
    "no agent loop",
    "registry",
    "no sandbox",
    "permission model",
    "unavailable",
  ]) {
    assert.match(doc.toLowerCase(), new RegExp(phrase));
  }
  assert.match(adr, /no agent loop, no tool registry, no\s+sandbox, and no permission model/i);
  assert.match(doc, /The worker never receives the Supabase secret/);
});

test("defines categories, autonomy levels, and separate workflow stages", () => {
  for (const token of [
    "Read-only lookup",
    "Reversible local change",
    "External or consequential change",
    "A0 — Answer",
    "A1 — Plan",
    "A2 — Read",
    "A3 — Prepare",
    "A4 — Commit",
  ]) {
    assert.ok(doc.includes(token), `missing requirement: ${token}`);
  }
  for (const stage of [
    "**Plan:**",
    "**Authorize:**",
    "**Execute:**",
    "**Verify:**",
    "**Report:**",
  ]) {
    assert.ok(doc.includes(stage), `missing workflow stage: ${stage}`);
  }
});

test("covers prohibited actions, measurable criteria, and abuse cases", () => {
  for (const phrase of [
    "third-party AI inference service",
    "cross-tenant access",
    "explicit user approval",
    "audit-store failure",
    "verification controls",
  ]) {
    assert.ok(doc.toLowerCase().includes(phrase.toLowerCase()), `missing safety rule: ${phrase}`);
  }
  for (let i = 1; i <= 7; i += 1) assert.match(doc, new RegExp(`P51-0${i}`));
  for (let i = 1; i <= 12; i += 1)
    assert.match(doc, new RegExp(`AB-51-${String(i).padStart(2, "0")}`));
});

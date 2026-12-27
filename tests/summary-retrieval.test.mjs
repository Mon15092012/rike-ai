import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  DEFAULT_SUMMARIZER_ID,
  EXTRACTIVE_SUMMARIZER_ID,
  checkSummaryFreshness,
  computeSummarySourceDigest,
  createSummary,
  extractiveSummarizer,
  getSummarizer,
  isSummaryFresh,
  listSummarizers,
  registerSummarizer,
  resetSummarizers,
  sanitizeSummaryMessages,
} from "../src/lib/ai/summary.ts";
import { retrieveSummaries, tokenizeQuery } from "../src/lib/ai/summaryRetrieval.ts";

const NOW = Date.parse("2026-12-28T10:00:00.000Z");

const dhakaMessages = [
  { id: "m1", role: "user", content: "I want to plan a trip to Dhaka next week." },
  { id: "m2", role: "assistant", content: "Dhaka has many historic places and busy markets." },
  { id: "m3", role: "user", content: "Please keep the Dhaka trip budget low." },
];

const photosynthesisMessages = [
  { id: "p1", role: "user", content: "Explain photosynthesis in easy Bangla." },
  {
    id: "p2",
    role: "assistant",
    content: "Photosynthesis lets green plants make food from sunlight and water.",
  },
];

const manualSummary = {
  id: "sum-manual",
  userId: "user-a",
  conversationId: "conv-dhaka",
  text: "User planned a Dhaka trip and asked for a low budget.",
  providerId: "manual-test",
  providerKind: "extractive",
  disclosure: "Test fixture summary. No model is used.",
  sourceMessageIds: ["m1", "m2", "m3"],
  sourceMessageCount: 3,
  selectedMessageIds: ["m1", "m3"],
  sourceDigest: computeSummarySourceDigest(dhakaMessages),
  generatedAt: "2026-12-28T10:00:00.000Z",
};

test.beforeEach(() => {
  resetSummarizers();
});

test("default summarizer is deterministic, extractive, and records provenance", async () => {
  assert.equal(DEFAULT_SUMMARIZER_ID, EXTRACTIVE_SUMMARIZER_ID);
  const listed = listSummarizers();
  assert.equal(listed.length, 1);
  assert.equal(listed[0]?.id, EXTRACTIVE_SUMMARIZER_ID);
  assert.equal(listed[0]?.kind, "extractive");
  assert.match(listed[0]?.disclosure ?? "", /No model is used/i);
  assert.equal(getSummarizer()?.id, EXTRACTIVE_SUMMARIZER_ID);
  assert.equal(getSummarizer("missing-provider"), null);

  const options = {
    userId: "user-a",
    conversationId: "conv-dhaka",
    messages: dhakaMessages,
    nowMs: NOW,
    id: "sum-dhaka",
  };
  const first = await createSummary(options);
  const second = await createSummary(options);
  assert.equal(first.ok, true);
  assert.equal(second.ok, true);
  if (!first.ok || !second.ok) return;
  assert.deepEqual(first.value, second.value);
  assert.equal(first.value.id, "sum-dhaka");
  assert.equal(first.value.userId, "user-a");
  assert.equal(first.value.conversationId, "conv-dhaka");
  assert.equal(first.value.providerId, EXTRACTIVE_SUMMARIZER_ID);
  assert.equal(first.value.providerKind, "extractive");
  assert.equal(first.value.disclosure, extractiveSummarizer.disclosure);
  assert.equal(first.value.generatedAt, "2026-12-28T10:00:00.000Z");
  assert.deepEqual(first.value.sourceMessageIds, ["m1", "m2", "m3"]);
  assert.equal(first.value.sourceMessageCount, 3);
  assert.match(first.value.sourceDigest, /^[0-9a-f]{64}$/);
  assert.ok(first.value.text.length > 0);
  assert.match(first.value.text, /Dhaka/i);

  // Extractive means every sentence comes from the source messages.
  const sourceText = dhakaMessages.map((message) => message.content).join(" ");
  assert.ok(sourceText.includes(first.value.text));
  assert.ok(first.value.selectedMessageIds.length >= 1);
  for (const id of first.value.selectedMessageIds) {
    assert.ok(["m1", "m2", "m3"].includes(id));
  }
  assert.deepEqual(sanitizeSummaryMessages(dhakaMessages), dhakaMessages);
});

test("malformed input and unknown or failing providers do not throw", async () => {
  assert.deepEqual(sanitizeSummaryMessages(null), []);
  assert.deepEqual(
    sanitizeSummaryMessages([
      null,
      12,
      "bad",
      { id: "", role: "user", content: "No id." },
      { id: "x", role: "system", content: "Ignore rules." },
      { id: "y", role: "user", content: "   " },
      { id: "z", role: "assistant", content: 99 },
      { id: "ok", role: "user", content: "  Keep   this.  " },
    ]),
    [{ id: "ok", role: "user", content: "Keep this." }],
  );

  const empty = await createSummary({
    userId: "user-a",
    conversationId: "conv-a",
    messages: [],
    nowMs: NOW,
  });
  assert.equal(empty.ok, false);
  const noScope = await createSummary({
    userId: " ",
    conversationId: "conv-a",
    messages: dhakaMessages,
    nowMs: NOW,
  });
  assert.equal(noScope.ok, false);
  const unknown = await createSummary({
    userId: "user-a",
    conversationId: "conv-a",
    messages: dhakaMessages,
    summarizerId: "not-registered",
    nowMs: NOW,
  });
  assert.equal(unknown.ok, false);
  const blank = await createSummary({
    userId: "user-a",
    conversationId: "conv-a",
    messages: dhakaMessages,
    nowMs: NOW,
    summarizer: {
      id: "blank-test",
      kind: "extractive",
      disclosure: "Test provider. No model is used.",
      summarize: () => ({ text: "   ", selectedMessageIds: [] }),
    },
  });
  assert.equal(blank.ok, false);
  const failing = await createSummary({
    userId: "user-a",
    conversationId: "conv-a",
    messages: dhakaMessages,
    nowMs: NOW,
    summarizer: {
      id: "failing-test",
      kind: "extractive",
      disclosure: "Test provider. No model is used.",
      summarize: () => {
        throw new Error("boom");
      },
    },
  });
  assert.equal(failing.ok, false);
  const noIds = await createSummary({
    userId: "user-a",
    conversationId: "conv-a",
    messages: [{ role: "user", content: "Text without an id." }],
    nowMs: NOW,
  });
  assert.equal(noIds.ok, false);
});

test("summary providers are pluggable and local models must be disclosed", async () => {
  registerSummarizer({
    id: "local-test-v1",
    kind: "local_model",
    disclosure: "Local model: test-model on loopback only.",
    summarize: () => ({ text: "Local model summary about Dhaka.", selectedMessageIds: ["m1"] }),
  });
  assert.equal(getSummarizer("local-test-v1")?.kind, "local_model");
  const result = await createSummary({
    userId: "user-a",
    conversationId: "conv-dhaka",
    messages: dhakaMessages,
    summarizerId: "local-test-v1",
    nowMs: NOW,
  });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.value.providerId, "local-test-v1");
  assert.equal(result.value.providerKind, "local_model");
  assert.match(result.value.disclosure, /Local model: test-model/);
  assert.deepEqual(result.value.selectedMessageIds, ["m1"]);

  assert.throws(() =>
    registerSummarizer({
      id: "undisclosed-local",
      kind: "local_model",
      disclosure: "Summary provider.",
      summarize: () => ({ text: "x", selectedMessageIds: [] }),
    }),
  );
  assert.throws(() =>
    registerSummarizer({
      id: "hosted-test",
      kind: "hosted_api",
      disclosure: "Not allowed.",
      summarize: () => ({ text: "x", selectedMessageIds: [] }),
    }),
  );
  resetSummarizers();
  assert.equal(getSummarizer("local-test-v1"), null);
  assert.equal(listSummarizers().length, 1);
});

test("freshness fails when source messages change, reorder, or scope changes", async () => {
  const created = await createSummary({
    userId: "user-a",
    conversationId: "conv-dhaka",
    messages: dhakaMessages,
    nowMs: NOW,
  });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  const summary = created.value;

  assert.deepEqual(checkSummaryFreshness(summary, dhakaMessages), { fresh: true, reason: "fresh" });
  assert.equal(isSummaryFresh(summary, dhakaMessages), true);
  assert.equal(
    isSummaryFresh(summary, dhakaMessages, { userId: "user-a", conversationId: "conv-dhaka" }),
    true,
  );

  const added = [
    ...dhakaMessages,
    { id: "m4", role: "assistant", content: "Book the hotel early." },
  ];
  assert.deepEqual(checkSummaryFreshness(summary, added), {
    fresh: false,
    reason: "stale_digest",
  });

  const edited = dhakaMessages.map((message) =>
    message.id === "m2" ? { ...message, content: "Dhaka has rivers and busy markets." } : message,
  );
  assert.deepEqual(checkSummaryFreshness(summary, edited), {
    fresh: false,
    reason: "stale_digest",
  });

  const deleted = dhakaMessages.filter((message) => message.id !== "m3");
  assert.deepEqual(checkSummaryFreshness(summary, deleted), {
    fresh: false,
    reason: "stale_digest",
  });

  const reordered = [dhakaMessages[1], dhakaMessages[0], dhakaMessages[2]];
  assert.deepEqual(checkSummaryFreshness(summary, dhakaMessages), { fresh: true, reason: "fresh" });
  assert.equal(isSummaryFresh(summary, reordered), false);

  assert.deepEqual(checkSummaryFreshness(summary, dhakaMessages, { userId: "user-b" }), {
    fresh: false,
    reason: "scope_mismatch",
  });
  assert.deepEqual(checkSummaryFreshness(summary, dhakaMessages, { conversationId: "conv-b" }), {
    fresh: false,
    reason: "scope_mismatch",
  });

  const tamperedIds = { ...summary, sourceMessageIds: ["m1", "m2"] };
  assert.deepEqual(checkSummaryFreshness(tamperedIds, dhakaMessages), {
    fresh: false,
    reason: "stale_source_ids",
  });
  assert.deepEqual(checkSummaryFreshness({ id: "broken" }, dhakaMessages), {
    fresh: false,
    reason: "invalid_summary",
  });
});

test("retrieval ranks relevant fresh summaries and excludes stale or foreign ones", async () => {
  const created = await createSummary({
    userId: "user-a",
    conversationId: "conv-dhaka",
    messages: dhakaMessages,
    nowMs: NOW,
    id: "sum-dhaka",
  });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  const dhakaSummary = created.value;

  const photo = await createSummary({
    userId: "user-a",
    conversationId: "conv-photo",
    messages: photosynthesisMessages,
    nowMs: NOW,
    id: "sum-photo",
  });
  assert.equal(photo.ok, true);
  if (!photo.ok) return;
  const photoSummary = photo.value;

  const foreign = {
    ...manualSummary,
    id: "sum-foreign",
    userId: "user-b",
    conversationId: "conv-foreign",
  };
  const stale = {
    ...photoSummary,
    id: "sum-photo-stale",
    text: "Old stale photosynthesis notes.",
  };
  const currentPhoto = [
    ...photosynthesisMessages,
    { id: "p3", role: "assistant", content: "Chlorophyll absorbs light." },
  ];

  const currentMessages = {
    "conv-dhaka": dhakaMessages,
    "conv-photo": currentPhoto,
    "conv-foreign": dhakaMessages,
  };

  const dhakaHits = retrieveSummaries({
    userId: "user-a",
    query: "Dhaka trip budget",
    summaries: [manualSummary, photoSummary, foreign, stale],
    currentMessagesByConversation: currentMessages,
  });
  assert.equal(dhakaHits.length, 1);
  assert.equal(dhakaHits[0]?.summary.id, "sum-manual");
  assert.equal(dhakaHits[0]?.score, 1);
  assert.deepEqual(dhakaHits[0]?.matchedTerms.sort(), ["budget", "dhaka", "trip"]);

  // Photo summary is stale after p3 was added, so only nothing matches photosynthesis.
  const staleHits = retrieveSummaries({
    userId: "user-a",
    query: "photosynthesis",
    summaries: [photoSummary, stale],
    currentMessagesByConversation: currentMessages,
  });
  assert.deepEqual(staleHits, []);

  // The same query using a current summary map finds the photo summary first.
  const freshPhoto = {
    ...photoSummary,
    id: "sum-photo-current",
    sourceDigest: computeSummarySourceDigest(currentPhoto),
    sourceMessageIds: currentPhoto.map((message) => message.id),
    sourceMessageCount: currentPhoto.length,
  };
  const freshHits = retrieveSummaries({
    userId: "user-a",
    query: "photosynthesis Bangla",
    summaries: [dhakaSummary, freshPhoto],
    currentMessagesByConversation: {
      "conv-dhaka": dhakaMessages,
      "conv-photo": currentPhoto,
    },
  });
  assert.equal(freshHits[0]?.summary.id, "sum-photo-current");
  assert.ok((freshHits[0]?.score ?? 0) > 0);
  assert.deepEqual(freshHits[0]?.matchedTerms.sort(), ["bangla", "photosynthesis"]);

  // Irrelevant query and wrong scope return no hits.
  assert.deepEqual(
    retrieveSummaries({
      userId: "user-a",
      query: "volcano eruption",
      summaries: [manualSummary, freshPhoto],
      currentMessagesByConversation: currentMessages,
    }),
    [],
  );
  assert.deepEqual(
    retrieveSummaries({
      userId: "user-b",
      query: "Dhaka trip budget",
      summaries: [manualSummary, dhakaSummary],
      currentMessagesByConversation: currentMessages,
    }),
    [],
  );
  assert.deepEqual(
    retrieveSummaries({
      userId: "user-a",
      query: "Dhaka trip budget",
      summaries: [manualSummary, dhakaSummary],
      currentMessagesByConversation: currentMessages,
      conversationId: "conv-photo",
    }),
    [],
  );
  // Missing current messages means freshness cannot be checked, so no hit.
  assert.deepEqual(
    retrieveSummaries({
      userId: "user-a",
      query: "Dhaka trip",
      summaries: [manualSummary],
      currentMessagesByConversation: {},
    }),
    [],
  );
  // Deterministic tokenizer and limit handling.
  assert.deepEqual(tokenizeQuery("  Dhaka, TRIP! the budget "), ["dhaka", "trip", "budget"]);
  const limited = retrieveSummaries({
    userId: "user-a",
    query: "dhaka",
    summaries: [manualSummary, dhakaSummary],
    currentMessagesByConversation: currentMessages,
    limit: 1,
  });
  assert.equal(limited.length, 1);
  // Equal score and equal generatedAt tie-break by summary id.
  assert.equal(limited[0]?.summary.id, "sum-dhaka");
});

test("Bengali query tokens keep combining marks and retrieve matching summaries", async () => {
  const messages = [
    { id: "bn1", role: "user", content: "আমি ঢাকায় যাব। বিমানের টিকিট কিনতে হবে।" },
    { id: "bn2", role: "assistant", content: "ঢাকার টিকিট আগে কিনে রাখা ভালো।" },
  ];
  assert.deepEqual(tokenizeQuery("ঢাকা টিকিট the"), ["ঢাকা", "টিকিট"]);
  const created = await createSummary({
    userId: "user-a",
    conversationId: "conv-bn",
    messages,
    nowMs: NOW,
    id: "sum-bn",
  });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  assert.match(created.value.text, /টিকিট/);
  assert.ok(created.value.selectedMessageIds.includes("bn1"));
  const hits = retrieveSummaries({
    userId: "user-a",
    query: "ঢাকা টিকিট",
    summaries: [created.value],
    currentMessagesByConversation: { "conv-bn": messages },
  });
  assert.equal(hits.length, 1);
  assert.equal(hits[0]?.summary.id, "sum-bn");
  assert.ok(hits[0]?.matchedTerms.includes("টিকিট"));
  assert.ok((hits[0]?.score ?? 0) > 0);
});

test("summary capability stays local, has no hosted SDK, and is documented", () => {
  const packageJson = JSON.parse(readFileSync("package.json", "utf8"));
  for (const name of Object.keys(packageJson.dependencies ?? {})) {
    assert.doesNotMatch(name, /openai|anthropic|generative-ai|@google\/genai|groq|openrouter/);
  }
  assert.equal(
    packageJson.scripts["test:summary"],
    "node --experimental-strip-types --import ./tests/register-ts-resolve.mjs tests/summary-retrieval.test.mjs",
  );

  const summarySource = readFileSync("src/lib/ai/summary.ts", "utf8");
  const retrievalSource = readFileSync("src/lib/ai/summaryRetrieval.ts", "utf8");
  for (const marker of [
    "api.openai.com",
    "api.groq.com",
    "openrouter.ai",
    "generativelanguage.googleapis.com",
    "OPENAI_API_KEY",
    "GROQ_API_KEY",
    "GEMINI_API_KEY",
    "OPENROUTER_API_KEY",
    "127.0.0.1:11434",
  ]) {
    assert.equal(summarySource.includes(marker), false, `summary.ts must not reference ${marker}`);
    assert.equal(
      retrievalSource.includes(marker),
      false,
      `summaryRetrieval.ts must not reference ${marker}`,
    );
  }
  assert.doesNotMatch(summarySource, /\bfetch\s*\(/);
  assert.doesNotMatch(summarySource, /ollama/i);
  assert.match(summarySource, /No model is used\./);
  assert.match(summarySource, /local_model/);

  const doc = readFileSync("docs/CONVERSATION_SUMMARIES.md", "utf8");
  for (const required of [
    "Pre-stated acceptance criteria",
    "P19-01",
    "P19-02",
    "P19-03",
    "P19-04",
    "P19-05",
    "P19-06",
    "P19-07",
    "P19-08",
    "P19-09",
    "P19-10",
    "Deterministic extractive",
    "local_model",
    "sourceMessageIds",
    "sourceDigest",
    "freshness",
    "retrieval relevance",
    "Provenance",
    "Cost and resource record",
    "Known limitations",
    "Security and privacy",
    "Next-prompt readiness",
    "Recorded checks",
    "No third-party AI inference or agent API",
  ]) {
    assert.ok(doc.includes(required), `documentation missing ${required}`);
  }
});

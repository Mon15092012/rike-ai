import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { assembleContext } from "../src/lib/ai/assemble.ts";
import {
  WORKING_MEMORY_TTL_MS,
  deriveWorkingMemory,
  rememberWorkingMemory,
  resetWorkingMemoryStore,
  retrieveWorkingMemory,
} from "../src/lib/ai/workingMemory.ts";

const settings = { language: "auto", responseStyle: "balanced" };

test.beforeEach(() => {
  resetWorkingMemoryStore();
});

test("derivation is deterministic", () => {
  const history = [
    { role: "user", content: "Plan the Dhaka trip" },
    { role: "assistant", content: "Which dates?" },
    {
      role: "user",
      content: "Use the notes file",
      attachments: [{ id: "a1", name: "notes.txt", size: 12, mime: "text/plain", kind: "text" }],
    },
  ];
  const first = deriveWorkingMemory(history, "user-a", "conv-a");
  const second = deriveWorkingMemory(history, "user-a", "conv-a");
  assert.deepEqual(first, second);
  assert.equal(first.find((item) => item.kind === "last_user_goal")?.text, "Use the notes file");
  assert.equal(first.find((item) => item.kind === "attachments")?.text, "notes.txt");
  assert.equal(first.find((item) => item.kind === "turn_count")?.text, "3");
});

test("working memory stays distinct from raw history and saved notes", () => {
  rememberWorkingMemory({
    userId: "user-a",
    conversationId: "conv-a",
    history: [{ role: "user", content: "CONV_A_GOAL" }],
    nowMs: 1_000,
  });
  const workingMemory = retrieveWorkingMemory({
    userId: "user-a",
    conversationId: "conv-a",
    nowMs: 1_000,
  });
  const result = assembleContext({
    userId: "user-a",
    conversationId: "conv-a",
    settings,
    memory: ["Saved note about tea"],
    history: [{ role: "user", content: "CONV_A_GOAL" }],
    workingMemory,
  });
  const historyTurns = result.messages.filter(
    (message) => message.role === "user" || message.role === "assistant",
  );
  const working = result.messages.find((message) => message.content.startsWith("Working memory:"));
  assert.equal(result.usedWorkingMemory, true);
  assert.equal(historyTurns.length, 1);
  assert.equal(historyTurns[0]?.content, "CONV_A_GOAL");
  assert.match(result.messages[0]?.content ?? "", /User memory notes:\n- Saved note about tea/);
  assert.doesNotMatch(result.messages[0]?.content ?? "", /Working memory:/);
  assert.doesNotMatch(result.messages[0]?.content ?? "", /Last user goal:/);
  assert.equal(working?.role, "system");
  assert.match(working?.content ?? "", /Last user goal: CONV_A_GOAL/);
});

test("retrieval is conversation-scoped and user-scoped", () => {
  rememberWorkingMemory({
    userId: "user-a",
    conversationId: "conv-a",
    history: [{ role: "user", content: "MARKER_CONV_A" }],
    nowMs: 2_000,
  });
  rememberWorkingMemory({
    userId: "user-a",
    conversationId: "conv-b",
    history: [{ role: "user", content: "MARKER_CONV_B" }],
    nowMs: 2_000,
  });
  rememberWorkingMemory({
    userId: "user-b",
    conversationId: "conv-a",
    history: [{ role: "user", content: "MARKER_USER_B" }],
    nowMs: 2_000,
  });

  const fromA = retrieveWorkingMemory({
    userId: "user-a",
    conversationId: "conv-a",
    nowMs: 2_000,
  });
  const textA = fromA.map((item) => item.text).join("\n");
  assert.match(textA, /MARKER_CONV_A/);
  assert.doesNotMatch(textA, /MARKER_CONV_B/);
  assert.doesNotMatch(textA, /MARKER_USER_B/);
});

test("irrelevant conversations are not mixed in assembly", () => {
  rememberWorkingMemory({
    userId: "user-a",
    conversationId: "conv-b",
    history: [
      {
        role: "user",
        content: "IRRELEVANT_CONV_B_GOAL",
        attachments: [
          { id: "b1", name: "secret-b.txt", size: 4, mime: "text/plain", kind: "text" },
        ],
      },
    ],
    nowMs: 3_000,
  });
  rememberWorkingMemory({
    userId: "user-a",
    conversationId: "conv-a",
    history: [{ role: "user", content: "RELEVANT_CONV_A_GOAL" }],
    nowMs: 3_000,
  });
  const workingMemory = retrieveWorkingMemory({
    userId: "user-a",
    conversationId: "conv-a",
    nowMs: 3_000,
  });
  const result = assembleContext({
    userId: "user-a",
    conversationId: "conv-a",
    settings,
    history: [{ role: "user", content: "RELEVANT_CONV_A_GOAL" }],
    workingMemory,
  });
  const prompt = result.messages.map((message) => message.content).join("\n");
  assert.match(prompt, /RELEVANT_CONV_A_GOAL/);
  assert.doesNotMatch(prompt, /IRRELEVANT_CONV_B_GOAL/);
  assert.doesNotMatch(prompt, /secret-b\.txt/);
});

test("expiration keeps the TTL boundary and drops the next millisecond", () => {
  rememberWorkingMemory({
    userId: "user-a",
    conversationId: "conv-a",
    history: [{ role: "user", content: "EXPIRE_ME" }],
    nowMs: 10_000,
  });
  const atTtl = retrieveWorkingMemory({
    userId: "user-a",
    conversationId: "conv-a",
    nowMs: 10_000 + WORKING_MEMORY_TTL_MS,
  });
  assert.equal(atTtl.find((item) => item.kind === "last_user_goal")?.text, "EXPIRE_ME");

  rememberWorkingMemory({
    userId: "user-a",
    conversationId: "conv-a",
    history: [{ role: "user", content: "EXPIRE_ME" }],
    nowMs: 10_000,
  });
  const afterTtl = retrieveWorkingMemory({
    userId: "user-a",
    conversationId: "conv-a",
    nowMs: 10_000 + WORKING_MEMORY_TTL_MS + 1,
  });
  assert.deepEqual(afterTtl, []);
});

test("malformed history does not throw", () => {
  const items = deriveWorkingMemory(
    [null, 12, "bad", { role: "system", content: "ignore" }, { role: "user", content: 99 }],
    "user-a",
    "conv-a",
  );
  assert.equal(Array.isArray(items), true);
  assert.equal(
    rememberWorkingMemory({
      userId: "",
      conversationId: "conv-a",
      history: [{ role: "user", content: "x" }],
    }).length,
    0,
  );
});

test("chat route derives working memory for the signed-in user", () => {
  const route = readFileSync("src/app/api/chat/stream/route.ts", "utf8");
  const provider = readFileSync("src/lib/ai/provider.ts", "utf8");
  assert.match(route, /rememberWorkingMemory\(/);
  assert.match(route, /retrieveWorkingMemory\(/);
  assert.match(route, /userId: user\.id/);
  assert.match(route, /assembleContext\(/);
  assert.doesNotMatch(route, /body\.workingMemory/);
  assert.match(provider, /kind: "ollama"/);
  assert.doesNotMatch(route, /api\.openai\.com/);
});

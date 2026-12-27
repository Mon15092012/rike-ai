import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { assembleContext, INPUT_BUDGET_TOKENS, sanitizeHistory } from "../src/lib/ai/assemble.ts";
import { countPromptTokens, countTokens } from "../src/lib/ai/tokenizer.ts";

const settings = { language: "auto", responseStyle: "balanced" };

function baseRequest(overrides = {}) {
  return {
    userId: "user-a",
    conversationId: "conv-a",
    settings,
    memory: [],
    history: [{ role: "user", content: "Hello" }],
    ...overrides,
  };
}

test("assembly is deterministic", () => {
  const request = baseRequest({
    history: [
      { role: "user", content: "First question" },
      { role: "assistant", content: "First answer" },
      { role: "user", content: "Second question" },
    ],
    memory: ["Prefers short answers"],
    summary: " earlier topic ",
  });
  const first = assembleContext(request);
  const second = assembleContext(request);
  assert.deepEqual(first, second);
});

test("system instructions stay first", () => {
  const result = assembleContext(baseRequest());
  assert.equal(result.messages[0]?.role, "system");
  assert.match(result.messages[0]?.content ?? "", /You are RIKE-AI, a live AI assistant\./);
  assert.equal(result.messages.at(-1)?.role, "user");
  assert.equal(result.messages.at(-1)?.content, "Hello");
});

test("supplied summary is assembled as a system message", () => {
  const result = assembleContext(baseRequest({ summary: "User asked about Dhaka." }));
  assert.equal(result.usedSummary, true);
  assert.equal(result.messages[1]?.role, "system");
  assert.match(
    result.messages[1]?.content ?? "",
    /Conversation summary:\nUser asked about Dhaka\./,
  );
});

test("attachment references keep metadata and drop bytes", () => {
  const result = assembleContext(
    baseRequest({
      history: [
        {
          role: "user",
          content: "Please read this",
          attachments: [
            {
              id: "att-1",
              name: "notes.txt",
              size: 42,
              mime: "text/plain",
              kind: "text",
              previewUrl: "data:text/plain;base64,SECRETBYTES",
            },
          ],
        },
      ],
    }),
  );
  const prompt = result.messages.map((message) => message.content).join("\n");
  assert.match(prompt, /notes\.txt \(text, 42 bytes\)/);
  assert.doesNotMatch(prompt, /SECRETBYTES/);
  assert.doesNotMatch(prompt, /data:text\/plain/);
});

test("long conversations drop oldest turns first", () => {
  const history = [];
  for (let index = 0; index < 30; index += 1) {
    history.push({ role: "user", content: `USER_TURN_${index} ${"alpha ".repeat(40)}` });
    history.push({ role: "assistant", content: `ASSISTANT_TURN_${index} ${"beta ".repeat(40)}` });
  }
  history.push({ role: "user", content: "LATEST_USER_TURN" });
  const full = assembleContext(baseRequest({ history }));
  const result = assembleContext(
    baseRequest({
      history,
      inputBudgetTokens: Math.max(countTokens(full.messages[0].content) + 80, 280),
    }),
  );
  const prompt = result.messages.map((message) => message.content).join("\n");
  assert.equal(result.messages.at(-1)?.content, "LATEST_USER_TURN");
  assert.ok(result.droppedTurns > 0);
  assert.doesNotMatch(prompt, /USER_TURN_0/);
  assert.match(prompt, /Omitted turn count:/);
  assert.ok(result.inputTokens <= result.inputBudgetTokens);
  const keptUsers = result.messages
    .filter((message) => message.role === "user")
    .map((message) => message.content);
  assert.equal(keptUsers.at(-1), "LATEST_USER_TURN");
});

test("token budget boundary keeps equal size and shrinks when one token smaller", () => {
  const request = baseRequest({
    history: [
      { role: "user", content: "Older unique turn about roses." },
      { role: "assistant", content: "Older answer about roses." },
      { role: "user", content: "Newest question about rivers and mountains." },
    ],
  });
  const full = assembleContext(request);
  const equal = assembleContext({ ...request, inputBudgetTokens: full.inputTokens });
  assert.equal(equal.inputTokens, full.inputTokens);
  assert.deepEqual(equal.messages, full.messages);

  const tighter = assembleContext({ ...request, inputBudgetTokens: full.inputTokens - 1 });
  assert.ok(tighter.inputTokens <= full.inputTokens - 1);
  assert.ok(tighter.droppedTurns > 0 || tighter.truncatedLatestUser);
  assert.equal(tighter.messages[0]?.role, "system");
});

test("malformed history does not throw", () => {
  const result = assembleContext(
    baseRequest({
      history: [
        null,
        12,
        "bad",
        { role: "system", content: "ignore me" },
        { role: "user", content: 99 },
        { role: "assistant", content: "kept assistant" },
        { role: "user", content: "valid user" },
      ],
    }),
  );
  const prompt = result.messages.map((message) => message.content).join("\n");
  assert.match(prompt, /valid user/);
  assert.doesNotMatch(prompt, /ignore me/);
  assert.equal(sanitizeHistory("nope", "user-a", "conv-a").length, 0);
});

test("foreign user and conversation turns are excluded", () => {
  const resultA = assembleContext(
    baseRequest({
      history: [
        {
          role: "user",
          content: "FOREIGN_OWNER_SECRET",
          ownerUserId: "user-b",
        },
        {
          role: "user",
          content: "FOREIGN_CONVERSATION_SECRET",
          conversationId: "conv-b",
        },
        { role: "user", content: "OWNER_A_MARKER" },
      ],
    }),
  );
  const promptA = resultA.messages.map((message) => message.content).join("\n");
  assert.match(promptA, /OWNER_A_MARKER/);
  assert.doesNotMatch(promptA, /FOREIGN_OWNER_SECRET/);
  assert.doesNotMatch(promptA, /FOREIGN_CONVERSATION_SECRET/);

  const resultB = assembleContext({
    userId: "user-b",
    conversationId: "conv-b",
    settings,
    history: [{ role: "user", content: "OWNER_B_MARKER" }],
  });
  const promptB = resultB.messages.map((message) => message.content).join("\n");
  assert.match(promptB, /OWNER_B_MARKER/);
  assert.doesNotMatch(promptB, /OWNER_A_MARKER/);
});

test("default assembled input stays inside the measured budget", () => {
  const result = assembleContext(baseRequest());
  assert.equal(result.inputBudgetTokens, INPUT_BUDGET_TOKENS);
  assert.equal(result.inputTokens, countPromptTokens(result.messages));
  assert.ok(result.inputTokens <= INPUT_BUDGET_TOKENS);
  assert.ok(countTokens("Hello") >= 1);
});

test("packed short turns cannot overflow the prompt-token budget", () => {
  const history = [];
  for (let index = 0; index < 900; index += 1) {
    history.push({
      role: index % 2 === 0 ? "user" : "assistant",
      content: `t${index}`,
    });
  }
  if (history.at(-1)?.role !== "user") history.push({ role: "user", content: "latest" });
  const result = assembleContext(baseRequest({ history }));
  assert.ok(result.droppedTurns > 0);
  assert.equal(result.messages.at(-1)?.role, "user");
  assert.equal(result.inputTokens, countPromptTokens(result.messages));
  assert.ok(result.inputTokens <= INPUT_BUDGET_TOKENS);
  assert.ok(result.inputTokens <= 3584);
});

test("chat route uses assembler and local Ollama context window", () => {
  const route = readFileSync("src/app/api/chat/stream/route.ts", "utf8");
  const adapter = readFileSync("src/lib/ai/adapters/ollama.ts", "utf8");
  const provider = readFileSync("src/lib/ai/provider.ts", "utf8");
  assert.match(route, /assembleContext\(/);
  assert.match(route, /contextWindow: CONTEXT_WINDOW_TOKENS/);
  assert.match(adapter, /num_ctx: request\.contextWindowTokens \?\? contextWindowTokens/);
  assert.match(provider, /kind: "ollama"/);
  assert.doesNotMatch(route, /api\.openai\.com/);
  assert.doesNotMatch(route, /openrouter\.ai\/api/);
});

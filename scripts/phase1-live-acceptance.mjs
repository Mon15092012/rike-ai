import { writeFileSync } from "node:fs";

/**
 * Optional live local check for Phase 1 acceptance.
 * It calls only loopback Ollama. It does not use a hosted API or a paid service.
 * The probe cap is a test setting, not a product reply-length claim.
 */

const baseUrl = (process.env.OLLAMA_BASE_URL || "http://127.0.0.1:11434").replace(/\/$/, "");
const loopback = /^http:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/.test(baseUrl);
if (!loopback) {
  console.error("Refusing a non-loopback Ollama URL.");
  process.exit(1);
}

const MODEL = "qwen2.5:1.5b";
const MAX_TOKENS = 64;
const OUTPUT_PATH = "data/eval/phase1_live_acceptance.json";

const probes = [
  {
    id: "bengali",
    mode: "Bengali",
    messages: [{ role: "user", content: "বাংলাদেশের রাজধানী কোথায়? এক কথায় বাংলায় উত্তর দাও।" }],
    expectedAny: ["ঢাকা", "Dhaka"],
  },
  {
    id: "english",
    mode: "English",
    messages: [{ role: "user", content: "What is the capital of Bangladesh? Answer in one word." }],
    expectedAny: ["Dhaka"],
  },
  {
    id: "mixed",
    mode: "Mixed",
    messages: [
      {
        role: "user",
        content:
          "Ei code ta ki kore? Briefly explain in Banglish: const x = [1,2,3].map(n => n * 2);",
      },
    ],
    expectedAny: ["map", "double", "2"],
  },
  {
    id: "follow_up",
    mode: "Follow-up",
    messages: [
      { role: "user", content: "My name is Nadia." },
      { role: "assistant", content: "Hello Nadia." },
      { role: "user", content: "What is my name?" },
    ],
    expectedAny: ["Nadia"],
  },
];

async function main() {
  const started = Date.now();
  const tagsResponse = await fetch(`${baseUrl}/api/tags`, { cache: "no-store" });
  if (!tagsResponse.ok) throw new Error(`Ollama tags returned ${tagsResponse.status}`);
  const tags = await tagsResponse.json();
  const installed = (tags.models ?? []).map((model) => model.name ?? "");
  if (!installed.includes(MODEL)) throw new Error(`Local model ${MODEL} is not installed.`);
  const modelInfo = (tags.models ?? []).find((model) => model.name === MODEL);

  const results = [];
  for (const probe of probes) {
    const probeStarted = Date.now();
    const response = await fetch(`${baseUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: MODEL,
        stream: false,
        messages: probe.messages,
        options: { num_ctx: 4096, num_predict: MAX_TOKENS, temperature: 0 },
        keep_alive: "30m",
      }),
    });
    const body = await response.json().catch(() => null);
    const reply = typeof body?.message?.content === "string" ? body.message.content : "";
    const text = reply.replace(/\s+/g, " ").trim();
    const matched = probe.expectedAny.some((word) =>
      text.toLowerCase().includes(word.toLowerCase()),
    );
    const record = {
      id: probe.id,
      mode: probe.mode,
      httpStatus: response.status,
      elapsedMs: Date.now() - probeStarted,
      promptEvalCount: body?.prompt_eval_count ?? null,
      evalCount: body?.eval_count ?? null,
      replyChars: Array.from(text).length,
      matchedExpectedKeyword: matched,
      replyExcerpt: Array.from(text).slice(0, 200).join(""),
    };
    results.push(record);
    console.log(
      `${record.id}: status=${record.httpStatus} chars=${record.replyChars} elapsedMs=${record.elapsedMs} matchedExpected=${matched}`,
    );
    if (response.status !== 200 || record.replyChars === 0) {
      throw new Error(`Probe ${probe.id} did not return a reply.`);
    }
  }

  const now = new Date();
  const localDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const record = {
    checked_on: localDate,
    checkedAtUtc: now.toISOString(),
    model: MODEL,
    modelDigest: modelInfo?.digest ?? null,
    baseUrl,
    loopbackOnly: true,
    numCtx: 4096,
    numPredictCap: MAX_TOKENS,
    note: "Direct capped loopback Ollama probe for Phase 1 acceptance. It is not a signed-in app route test and not a model-quality benchmark.",
    totalElapsedMs: Date.now() - started,
    probes: results,
  };
  writeFileSync(OUTPUT_PATH, `${JSON.stringify(record, null, 2)}\n`);
  console.log(`Wrote ${OUTPUT_PATH}`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});

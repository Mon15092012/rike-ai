import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { validateModelFeasibility } from "../scripts/check-model-feasibility.mjs";

const manifest = JSON.parse(readFileSync("data/model_feasibility.json", "utf8"));
const doc = readFileSync("docs/MODEL_FEASIBILITY.md", "utf8");
const packageJson = JSON.parse(readFileSync("package.json", "utf8"));
const candidates = manifest.candidates;
const byId = new Map(candidates.map((candidate) => [candidate.id, candidate]));
const HOST_RAM_BYTES = manifest.host.ram_bytes;

test("manifest and documentation declare borrowed weights and pass the structure check", () => {
  const result = validateModelFeasibility();
  assert.equal(result.candidateCount, candidates.length);
  assert.ok(result.candidateCount >= 12);
  assert.equal(result.excludedCount, manifest.excluded.length);
  assert.equal(result.decision, "keep_qwen2_5_1_5b_trial_qwen3_5_2b");
  assert.equal(manifest.borrowed_weights_declaration.all_candidates_are_borrowed, true);
  assert.equal(manifest.borrowed_weights_declaration.original_rike_ai_weights, false);
  assert.match(manifest.borrowed_weights_declaration.statement, /borrowed upstream open-weight/i);
  assert.match(manifest.borrowed_weights_declaration.statement, /not.*original RIKE-AI weights/i);
  for (const candidate of candidates) {
    assert.equal(candidate.weights_origin, "borrowed", `${candidate.id} must be borrowed`);
    assert.equal(candidate.original_rike_ai_weights, false, `${candidate.id} must not be original`);
  }
  assert.equal(manifest.live_serving_model.ollama_name, "qwen2.5:1.5b");
  assert.equal(manifest.live_serving_model.weights_origin, "borrowed");
  assert.equal(manifest.live_serving_model.original_rike_ai_weights, false);
  assert.match(doc, /Borrowed weights/);
  assert.match(doc, /not original RIKE-AI weights/i);
  assert.match(doc, /keep_qwen2_5_1_5b_trial_qwen3_5_2b/);
});

test("licenses record commercial restrictions, redistribution conditions, and exclusions", () => {
  const { licenses } = manifest;
  assert.equal(licenses["apache-2.0"].commercial_use, "allowed");
  assert.match(licenses["apache-2.0"].conditions.join(" "), /copy of the Apache License 2\.0/i);
  assert.match(licenses["apache-2.0"].conditions.join(" "), /modified files/i);
  assert.match(licenses["apache-2.0"].conditions.join(" "), /NOTICE/i);

  assert.equal(licenses["gemma-terms"].commercial_use, "allowed_with_conditions");
  assert.match(licenses["gemma-terms"].conditions.join(" "), /Section 3\.2/i);
  assert.match(licenses["gemma-terms"].conditions.join(" "), /Notice text file/i);
  assert.match(licenses["gemma-terms"].notes, /last modified 2026-04-01/i);
  assert.match(licenses["gemma-terms"].notes, /Gemma 4 moved to Apache 2\.0/i);

  assert.equal(licenses["llama-3.2-community"].commercial_use, "allowed_with_conditions");
  assert.match(licenses["llama-3.2-community"].conditions.join(" "), /Built with Llama/i);
  assert.match(licenses["llama-3.2-community"].conditions.join(" "), /700 million/i);
  assert.match(licenses["llama-3.2-community"].notes, /separate Meta license/i);

  assert.equal(licenses.mit.commercial_use, "allowed");
  assert.match(licenses.mit.conditions.join(" "), /copyright/i);

  assert.equal(licenses["qwen-research"].commercial_use, "not_allowed");
  assert.match(licenses["qwen-research"].notes, /non-commercial/i);
  const excluded = manifest.excluded.find((item) => item.id === "Qwen2.5-3B-Instruct");
  assert.ok(excluded);
  assert.equal(excluded.license_id, "qwen-research");
  assert.match(excluded.reason, /non-commercial/i);

  for (const candidate of candidates) {
    assert.notEqual(
      candidate.license_id,
      "qwen-research",
      `${candidate.id} must not use non-commercial license`,
    );
    assert.ok(licenses[candidate.license_id], `${candidate.id} license missing`);
    assert.ok(candidate.sources.length >= 1, `${candidate.id} needs a source`);
  }
  const gemma4 = candidates.filter((candidate) => candidate.id.startsWith("Gemma-4-"));
  assert.equal(gemma4.length, 2);
  for (const candidate of gemma4) {
    assert.equal(candidate.license_id, "apache-2.0");
  }
});

test("recommendations respect Bengali-first support and keep the current model", () => {
  const selection = manifest.model_selection;
  assert.equal(selection.model_downloaded, false);
  assert.equal(selection.model_swapped, false);
  assert.equal(selection.inference_run, false);
  assert.equal(selection.planned_base_changed_in_this_step, false);
  assert.equal(byId.get(selection.keep_live_model).recommendation, "current_live");
  assert.equal(
    byId.get(selection.planned_fine_tune_base).recommendation,
    "planned_adaptation_base",
  );
  assert.equal(byId.get(selection.primary_trial_candidate).id, "Qwen3.5-2B");
  assert.equal(
    byId.get(selection.primary_trial_candidate).recommendation,
    "primary_trial_candidate",
  );
  for (const id of selection.secondary_trial_candidates) {
    assert.ok(
      ["secondary_trial_candidate", "trial_candidate"].includes(byId.get(id).recommendation),
    );
  }
  for (const id of [
    "Llama-3.2-1B-Instruct",
    "Llama-3.2-3B-Instruct",
    "Phi-4-mini-instruct",
    "SmolLM2-1.7B-Instruct",
  ]) {
    assert.equal(byId.get(id).languages.bengali_explicit, false);
    assert.match(byId.get(id).recommendation, /^not_recommended/);
  }
  for (const candidate of candidates) {
    if (!candidate.recommendation.startsWith("not_recommended")) {
      assert.notEqual(
        candidate.languages.bengali_explicit,
        false,
        `${candidate.id} is recommended but Bengali is not supported`,
      );
    }
  }
  for (const id of ["Qwen3-1.7B", "Qwen3-4B", "Qwen3.5-2B", "Qwen3.5-4B"]) {
    assert.equal(byId.get(id).languages.bengali_explicit, true, `${id} must list Bengali`);
  }
});

test("memory floors are computed from parameter counts and compared with host RAM", () => {
  const host = manifest.host;
  assert.equal(host.cpu_count, 6);
  assert.equal(host.ram_bytes, 17034575872);
  assert.equal(host.ram_gb_decimal, 17.035);
  assert.equal(host.ram_gib, 15.86);
  assert.equal(host.nvidia_gpu, false);
  assert.equal(host.cuda_available, false);

  for (const candidate of candidates) {
    const expectedBf16 = Number((candidate.parameters_billions * 2).toFixed(3));
    const expected4bit = Number((candidate.parameters_billions * 0.5).toFixed(3));
    assert.ok(
      Math.abs(candidate.memory_floor_gb_bf16 - expectedBf16) < 0.001,
      `${candidate.id} BF16 floor does not match parameters * 2 bytes`,
    );
    assert.ok(
      Math.abs(candidate.memory_floor_gb_4bit - expected4bit) < 0.001,
      `${candidate.id} 4-bit floor does not match parameters * 0.5 bytes`,
    );
  }

  const shareOfRam = (id) => (byId.get(id).memory_floor_gb_bf16 * 1e9) / HOST_RAM_BYTES;
  assert.ok(shareOfRam("Qwen2.5-7B-Instruct") > 0.85 && shareOfRam("Qwen2.5-7B-Instruct") < 0.95);
  assert.ok(shareOfRam("Gemma-4-E4B") > 0.9 && shareOfRam("Gemma-4-E4B") < 0.98);
  assert.ok(shareOfRam("Qwen2.5-1.5B-Instruct") < 0.25);
  assert.ok(shareOfRam("Qwen3.5-2B") < 0.3);
  assert.equal(byId.get("Qwen2.5-1.5B-Instruct").memory_floor_gb_bf16, 3.08);
  assert.equal(byId.get("Qwen2.5-7B-Instruct").memory_floor_gb_bf16, 15.22);
  assert.equal(byId.get("Qwen3.5-2B").memory_floor_gb_bf16, 4);

  const live = manifest.live_serving_model;
  assert.equal(live.file_bytes, 986061892);
  assert.match(live.digest, /^[0-9a-f]{64}$/);
  assert.ok(live.file_bytes < byId.get("Qwen2.5-1.5B-Instruct").memory_floor_gb_bf16 * 1e9);
  assert.match(doc, /KV cache/);
  assert.match(doc, /excludes/i);
});

test("Bengali benchmark evidence is bounded, cited, and not invented", () => {
  const expected = {
    "Qwen2.5-1.5B-Instruct": { score: 35, source: "liltii_blog", level: "third_party_blog" },
    "Qwen3-1.7B": { score: 36.25, source: "bnmmlu_paper", level: "peer_reviewed" },
    "Qwen3-4B": { score: 47.27, source: "bnmmlu_paper", level: "peer_reviewed" },
    "Gemma-3-4B-IT": { score: 44.07, source: "bnmmlu_paper", level: "peer_reviewed" },
    "Gemma-3-1B-IT": { score: 31, source: "liltii_blog", level: "third_party_blog" },
    "Llama-3.2-1B-Instruct": { score: 26.69, source: "bnmmlu_paper", level: "peer_reviewed" },
    "Llama-3.2-3B-Instruct": { score: 37.68, source: "bnmmlu_paper", level: "peer_reviewed" },
  };
  for (const [id, value] of Object.entries(expected)) {
    const benchmark = byId.get(id).bengali_benchmark;
    assert.ok(benchmark, `${id} benchmark missing`);
    assert.equal(benchmark.score_percent, value.score);
    assert.equal(benchmark.source, value.source);
    assert.equal(benchmark.evidence_level, value.level);
    assert.ok(benchmark.score_percent > 25 && benchmark.score_percent < 60);
  }
  assert.equal(manifest.sources.bnmmlu_paper.kind, "peer_reviewed_benchmark");
  assert.equal(manifest.sources.liltii_blog.kind, "third_party_benchmark_blog");
  assert.match(manifest.sources.bnmmlu_paper.url, /aclanthology\.org/);
  for (const id of [
    "Qwen2.5-7B-Instruct",
    "Qwen3.5-2B",
    "Qwen3.5-4B",
    "Gemma-4-E2B",
    "Gemma-4-E4B",
    "Phi-4-mini-instruct",
    "SmolLM2-1.7B-Instruct",
  ]) {
    assert.equal(byId.get(id).bengali_benchmark, null, `${id} must not claim an unverified score`);
    assert.ok(byId.get(id).bengali_benchmark_note.length > 10);
  }
  assert.match(doc, /0-shot Direct \(Non-Reasoning\)/);
  assert.match(doc, /third-party/i);
  assert.match(doc, /not a measurement by this project/i);
});

test("documentation records required sections, sources, and criteria", () => {
  for (const required of [
    "Pre-stated acceptance criteria",
    "MF-01",
    "MF-02",
    "MF-03",
    "MF-04",
    "MF-05",
    "MF-06",
    "MF-07",
    "MF-08",
    "MF-09",
    "MF-10",
    "License terms",
    "Hardware and context",
    "Language performance",
    "Provenance",
    "Cost and resource record",
    "Known limitations",
    "Security and privacy",
    "Next-prompt readiness",
    "Recorded checks",
    "qwen2.5:1.5b",
    "65ec06548149b04c096a120e4a6da9d4017ea809c91734ea5631e89f96ddc57b",
    "Qwen2.5-3B-Instruct",
    "https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct",
  ]) {
    assert.ok(doc.includes(required), `documentation missing ${required}`);
  }
  for (const candidate of candidates) {
    assert.ok(doc.includes(candidate.id), `documentation missing candidate ${candidate.id}`);
  }
  for (const source of Object.values(manifest.sources)) {
    assert.match(source.url, /^https:\/\//);
    assert.match(source.accessed_on, /^2026-12-28$/);
  }
  assert.match(doc, /2026-12-28/);
  assert.match(doc, /No model was downloaded/i);
});

test("no third-party inference API, model swap, or dependency is introduced", () => {
  for (const [name, version] of Object.entries(packageJson.dependencies ?? {})) {
    assert.doesNotMatch(name, /openai|anthropic|generative-ai|@google\/genai|groq|openrouter/);
    assert.ok(typeof version === "string" && version.length > 0);
  }
  assert.equal(
    packageJson.scripts["check:model-feasibility"],
    "node scripts/check-model-feasibility.mjs",
  );
  assert.equal(
    packageJson.scripts["test:model-feasibility"],
    "node tests/model-feasibility.test.mjs",
  );

  const hostedMarkers = [
    "api.openai.com",
    "api.groq.com",
    "openrouter.ai",
    "generativelanguage.googleapis.com",
    "OPENAI_API_KEY",
    "GROQ_API_KEY",
    "GEMINI_API_KEY",
    "OPENROUTER_API_KEY",
  ];
  for (const file of [
    "src/lib/ai/adapter.ts",
    "src/lib/ai/adapters/ollama.ts",
    "src/lib/ai/provider.ts",
    "src/lib/ai/gateway.ts",
    "src/app/api/chat/stream/route.ts",
  ]) {
    const source = readFileSync(file, "utf8");
    for (const marker of hostedMarkers) {
      assert.equal(source.includes(marker), false, `${file} must not reference ${marker}`);
    }
  }
  const adapter = readFileSync("src/lib/ai/adapters/ollama.ts", "utf8");
  assert.match(adapter, /isLoopbackUrl\(baseUrl\)/);
  assert.match(adapter, /localOnly: true/);
  const selection = manifest.model_selection;
  assert.equal(selection.model_downloaded, false);
  assert.equal(selection.model_swapped, false);
  assert.equal(selection.inference_run, false);
  assert.match(doc, /No model was downloaded/i);
  assert.match(doc, /No paid service/i);
});

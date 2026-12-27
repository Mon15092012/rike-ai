import { readFileSync } from "node:fs";

const MANIFEST_PATH = "data/model_feasibility.json";
const DOC_PATH = "docs/MODEL_FEASIBILITY.md";
const RECOMMENDED_BENGALI_ROLES = new Set([
  "current_live",
  "planned_adaptation_base",
  "primary_trial_candidate",
  "secondary_trial_candidate",
  "trial_candidate",
  "alternative",
]);
const KNOWN_BENCHMARKS = {
  "Qwen2.5-1.5B-Instruct": { score: 35, name: "BanglaMMLU", source: "liltii_blog" },
  "Qwen3-1.7B": { score: 36.25, name: "BnMMLU (BnMMLU-FULL)", source: "bnmmlu_paper" },
  "Qwen3-4B": { score: 47.27, name: "BnMMLU (BnMMLU-FULL)", source: "bnmmlu_paper" },
  "Gemma-3-4B-IT": { score: 44.07, name: "BnMMLU (BnMMLU-FULL)", source: "bnmmlu_paper" },
  "Gemma-3-1B-IT": { score: 31, name: "BanglaMMLU", source: "liltii_blog" },
  "Llama-3.2-1B-Instruct": { score: 26.69, name: "BnMMLU (BnMMLU-FULL)", source: "bnmmlu_paper" },
  "Llama-3.2-3B-Instruct": { score: 37.68, name: "BnMMLU (BnMMLU-FULL)", source: "bnmmlu_paper" },
};
const UNSCORED_CANDIDATES = [
  "Qwen2.5-7B-Instruct",
  "Qwen3.5-2B",
  "Qwen3.5-4B",
  "Gemma-4-E2B",
  "Gemma-4-E4B",
  "Phi-4-mini-instruct",
  "SmolLM2-1.7B-Instruct",
];
const HOSTED_MARKERS = [
  "api.openai.com",
  "api.groq.com",
  "openrouter.ai",
  "generativelanguage.googleapis.com",
  "anthropic.com",
  "OPENAI_API_KEY",
  "GROQ_API_KEY",
  "GEMINI_API_KEY",
  "OPENROUTER_API_KEY",
];
const MODEL_PATH_FILES = [
  "src/lib/ai/adapter.ts",
  "src/lib/ai/adapters/ollama.ts",
  "src/lib/ai/provider.ts",
  "src/lib/ai/gateway.ts",
  "src/app/api/chat/stream/route.ts",
];

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function isObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isHttpsUrl(value) {
  return typeof value === "string" && value.startsWith("https://") && value.length > 10;
}

export function validateModelFeasibility() {
  const manifest = JSON.parse(readFileSync(MANIFEST_PATH, "utf8"));
  const doc = readFileSync(DOC_PATH, "utf8");
  const packageJson = JSON.parse(readFileSync("package.json", "utf8"));

  assert(manifest.schema_version === 1, "manifest schema_version must be 1");
  assert(/^\d{4}-\d{2}-\d{2}$/.test(manifest.checked_on), "manifest checked_on must be a date");
  assert(
    typeof manifest.scope === "string" && manifest.scope.length > 10,
    "manifest scope missing",
  );
  assert(
    Array.isArray(manifest.hard_rules) && manifest.hard_rules.length >= 3,
    "hard rules missing",
  );

  const declaration = manifest.borrowed_weights_declaration;
  assert(isObject(declaration), "borrowed weights declaration missing");
  assert(
    declaration.all_candidates_are_borrowed === true,
    "all candidates must be declared borrowed",
  );
  assert(declaration.original_rike_ai_weights === false, "weights must not be called original");
  assert(
    /borrowed/i.test(declaration.statement) &&
      /original RIKE-AI weights/i.test(declaration.statement),
    "borrowed weights statement must be explicit",
  );

  const host = manifest.host;
  assert(isObject(host), "host record missing");
  assert(host.cpu_count === 6, "host cpu_count must match the measured value 6");
  assert(
    host.ram_bytes === 17034575872,
    "host ram_bytes must match the measured value 17034575872",
  );
  assert(host.nvidia_gpu === false, "host nvidia_gpu must be false");
  assert(host.cuda_available === false, "host cuda_available must be false");
  assert(
    Math.abs(host.ram_gb_decimal - host.ram_bytes / 1e9) < 0.001,
    "host ram_gb_decimal must equal ram_bytes / 1e9",
  );
  assert(
    Math.abs(host.ram_gib - host.ram_bytes / 1024 ** 3) < 0.01,
    "host ram_gib must equal ram_bytes / 1024^3",
  );

  const live = manifest.live_serving_model;
  assert(isObject(live), "live serving model record missing");
  assert(live.ollama_name === "qwen2.5:1.5b", "live ollama name must be qwen2.5:1.5b");
  assert(
    live.upstream_model === "Qwen/Qwen2.5-1.5B-Instruct",
    "live upstream model must be Qwen2.5-1.5B-Instruct",
  );
  assert(/^[0-9a-f]{64}$/.test(live.digest), "live model digest must be a SHA-256 hex string");
  assert(live.file_bytes === 986061892, "live model file_bytes must match measured 986061892");
  assert(live.quantization === "Q4_K_M", "live model quantization must be Q4_K_M");
  assert(live.weights_origin === "borrowed", "live model must be declared borrowed");
  assert(
    live.original_rike_ai_weights === false,
    "live model must not be original RIKE-AI weights",
  );
  assert(live.app_serving_context_tokens === 4096, "app serving context must be 4096");

  const sources = manifest.sources;
  assert(isObject(sources) && Object.keys(sources).length >= 15, "source table too small");
  for (const [key, source] of Object.entries(sources)) {
    assert(isObject(source), `source ${key} must be an object`);
    assert(isHttpsUrl(source.url), `source ${key} must have an https URL`);
    assert(typeof source.kind === "string" && source.kind.length > 0, `source ${key} needs kind`);
    assert(/^\d{4}-\d{2}-\d{2}$/.test(source.accessed_on), `source ${key} needs accessed_on date`);
  }

  const licenses = manifest.licenses;
  assert(isObject(licenses) && Object.keys(licenses).length >= 4, "license table missing");
  for (const [key, license] of Object.entries(licenses)) {
    assert(isObject(license), `license ${key} must be an object`);
    assert(typeof license.label === "string" && license.label.length > 0, `${key} needs label`);
    assert(typeof license.spdx === "string" && license.spdx.length > 0, `${key} needs spdx`);
    assert(
      ["allowed", "allowed_with_conditions", "not_allowed"].includes(license.commercial_use),
      `${key} has invalid commercial_use`,
    );
    assert(isHttpsUrl(license.url), `${key} needs an https license URL`);
    assert(
      Array.isArray(license.conditions) && license.conditions.length >= 1,
      `${key} needs redistribution or use conditions`,
    );
    for (const condition of license.conditions) {
      assert(typeof condition === "string" && condition.length > 10, `${key} has a weak condition`);
    }
    assert(typeof license.notes === "string" && license.notes.length > 10, `${key} needs notes`);
  }
  const apacheConditions = licenses["apache-2.0"].conditions.join(" ").toLowerCase();
  assert(apacheConditions.includes("copy of the apache license"), "apache copy condition missing");
  assert(apacheConditions.includes("modified files"), "apache modification notice missing");
  assert(apacheConditions.includes("notice"), "apache notice condition missing");
  const gemmaConditions = licenses["gemma-terms"].conditions.join(" ").toLowerCase();
  assert(gemmaConditions.includes("3.2"), "gemma use restriction condition missing");
  assert(gemmaConditions.includes("notice text file"), "gemma notice file condition missing");
  const llamaConditions = licenses["llama-3.2-community"].conditions.join(" ").toLowerCase();
  assert(llamaConditions.includes("built with llama"), "llama attribution missing");
  assert(llamaConditions.includes("700 million"), "llama commercial threshold missing");
  const mitConditions = licenses.mit.conditions.join(" ").toLowerCase();
  assert(mitConditions.includes("copyright"), "mit copyright notice condition missing");
  assert(
    licenses["qwen-research"].commercial_use === "not_allowed",
    "qwen-research license must be recorded as non-commercial",
  );

  const candidates = manifest.candidates;
  assert(Array.isArray(candidates), "candidates array missing");
  assert(candidates.length >= 12, "expected at least 12 evaluated candidates");
  const seen = new Set();
  for (const candidate of candidates) {
    assert(isObject(candidate), "candidate must be an object");
    assert(typeof candidate.id === "string" && candidate.id.length > 0, "candidate id missing");
    assert(!seen.has(candidate.id), `duplicate candidate id: ${candidate.id}`);
    seen.add(candidate.id);
    assert(
      typeof candidate.upstream_id === "string" && candidate.upstream_id.includes("/"),
      `${candidate.id} needs upstream_id`,
    );
    assert(
      typeof candidate.publisher === "string" && candidate.publisher.length > 0,
      `${candidate.id} needs publisher`,
    );
    assert(candidate.weights_origin === "borrowed", `${candidate.id} must be borrowed`);
    assert(
      candidate.original_rike_ai_weights === false,
      `${candidate.id} must not be declared original`,
    );
    assert(
      typeof candidate.recommendation === "string" && candidate.recommendation.length > 0,
      `${candidate.id} needs recommendation`,
    );
    assert(
      candidate.license_id in licenses,
      `${candidate.id} references unknown license ${candidate.license_id}`,
    );
    assert(
      licenses[candidate.license_id].commercial_use !== "not_allowed",
      `${candidate.id} uses a non-commercial license`,
    );
    assert(
      typeof candidate.parameters_billions === "number" && candidate.parameters_billions > 0,
      `${candidate.id} needs parameters_billions`,
    );
    const expectedBf16 = Number((candidate.parameters_billions * 2).toFixed(3));
    const expected4bit = Number((candidate.parameters_billions * 0.5).toFixed(3));
    assert(
      Math.abs(candidate.memory_floor_gb_bf16 - expectedBf16) < 0.001,
      `${candidate.id} BF16 floor must equal parameters * 2 bytes`,
    );
    assert(
      Math.abs(candidate.memory_floor_gb_4bit - expected4bit) < 0.001,
      `${candidate.id} 4-bit floor must equal parameters * 0.5 bytes`,
    );
    for (const field of ["parameters_basis", "bengali_benchmark_note", "recommendation"]) {
      if (field in candidate) {
        assert(
          typeof candidate[field] === "string" && candidate[field].length > 0,
          `${candidate.id} ${field} must be a non-empty string`,
        );
      }
    }
    const context = candidate.context;
    assert(isObject(context), `${candidate.id} context missing`);
    assert(
      typeof context.native_tokens === "number" && context.native_tokens > 0,
      `${candidate.id} native_tokens missing`,
    );
    assert(
      context.extended_tokens === null ||
        (typeof context.extended_tokens === "number" &&
          context.extended_tokens >= context.native_tokens),
      `${candidate.id} extended_tokens invalid`,
    );
    assert(
      typeof context.notes === "string" && context.notes.length > 0,
      `${candidate.id} context notes`,
    );
    assert(context.source in sources, `${candidate.id} context source unknown`);
    const languages = candidate.languages;
    assert(isObject(languages), `${candidate.id} languages missing`);
    assert(
      typeof languages.claim === "string" && languages.claim.length > 0,
      `${candidate.id} language claim`,
    );
    assert(
      languages.bengali_explicit === true ||
        languages.bengali_explicit === false ||
        languages.bengali_explicit === null,
      `${candidate.id} bengali_explicit invalid`,
    );
    assert(
      typeof languages.notes === "string" && languages.notes.length > 0,
      `${candidate.id} language notes`,
    );
    assert(languages.source in sources, `${candidate.id} language source unknown`);
    assert(isObject(candidate.provenance), `${candidate.id} provenance missing`);
    for (const field of ["base_model", "repo_url", "release", "local_status"]) {
      assert(
        typeof candidate.provenance[field] === "string" && candidate.provenance[field].length > 0,
        `${candidate.id} provenance.${field} missing`,
      );
    }
    assert(
      /^https:\/\//.test(candidate.provenance.repo_url),
      `${candidate.id} provenance repo_url must be https`,
    );
    assert(
      Array.isArray(candidate.sources) && candidate.sources.length >= 1,
      `${candidate.id} sources missing`,
    );
    for (const key of candidate.sources) {
      assert(key in sources, `${candidate.id} references unknown source ${key}`);
    }
    const benchmark = candidate.bengali_benchmark;
    if (benchmark === null) {
      assert(
        typeof candidate.bengali_benchmark_note === "string" &&
          candidate.bengali_benchmark_note.length > 10,
        `${candidate.id} needs a note when no Bengali benchmark is recorded`,
      );
    } else {
      assert(isObject(benchmark), `${candidate.id} benchmark must be null or an object`);
      assert(
        typeof benchmark.name === "string" && benchmark.name.length > 0,
        `${candidate.id} benchmark name`,
      );
      assert(
        typeof benchmark.score_percent === "number" &&
          benchmark.score_percent >= 0 &&
          benchmark.score_percent <= 100,
        `${candidate.id} benchmark score must be 0-100`,
      );
      assert(
        typeof benchmark.setting === "string" && benchmark.setting.length > 0,
        `${candidate.id} benchmark setting`,
      );
      assert(benchmark.source in sources, `${candidate.id} benchmark source unknown`);
      assert(
        ["peer_reviewed", "third_party_blog"].includes(benchmark.evidence_level),
        `${candidate.id} benchmark evidence_level invalid`,
      );
      assert(
        typeof benchmark.notes === "string" && benchmark.notes.length > 0,
        `${candidate.id} benchmark notes`,
      );
    }
    if (candidate.recommendation.startsWith("not_recommended")) {
      assert(
        languages.bengali_explicit === false,
        `${candidate.id} is marked not recommended but has explicit Bengali support`,
      );
    }
    assert(
      RECOMMENDED_BENGALI_ROLES.has(candidate.recommendation) ||
        candidate.recommendation.startsWith("not_recommended"),
      `${candidate.id} has an unknown recommendation role`,
    );
    if (RECOMMENDED_BENGALI_ROLES.has(candidate.recommendation)) {
      assert(
        languages.bengali_explicit !== false,
        `${candidate.id} is recommended but Bengali is not supported`,
      );
    }
  }

  for (const [id, expected] of Object.entries(KNOWN_BENCHMARKS)) {
    const candidate = candidates.find((item) => item.id === id);
    assert(candidate, `missing benchmark candidate ${id}`);
    assert(candidate.bengali_benchmark, `${id} must have a recorded Bengali benchmark`);
    assert(candidate.bengali_benchmark.name === expected.name, `${id} benchmark name mismatch`);
    assert(
      candidate.bengali_benchmark.score_percent === expected.score,
      `${id} benchmark score mismatch`,
    );
    assert(
      candidate.bengali_benchmark.source === expected.source,
      `${id} benchmark source mismatch`,
    );
  }
  for (const id of UNSCORED_CANDIDATES) {
    const candidate = candidates.find((item) => item.id === id);
    assert(candidate, `missing unscored candidate ${id}`);
    assert(
      candidate.bengali_benchmark === null,
      `${id} must not claim an unverified Bengali benchmark score`,
    );
  }
  const qwen35 = candidates.filter((item) => item.id.startsWith("Qwen3.5-"));
  assert(qwen35.length === 2, "Qwen3.5 small-model candidates missing");
  for (const candidate of qwen35) {
    assert(
      candidate.languages.bengali_explicit === true,
      `${candidate.id} must record Bengali support`,
    );
    assert(candidate.license_id === "apache-2.0", `${candidate.id} must record Apache 2.0`);
    assert(
      candidate.context.native_tokens === 262144,
      `${candidate.id} native context must be 262144`,
    );
  }
  const gemma4 = candidates.filter((item) => item.id.startsWith("Gemma-4-"));
  assert(gemma4.length === 2, "Gemma 4 candidates missing");
  for (const candidate of gemma4) {
    assert(candidate.license_id === "apache-2.0", `${candidate.id} must record Apache 2.0`);
  }

  const excluded = manifest.excluded;
  assert(Array.isArray(excluded) && excluded.length >= 1, "excluded candidates missing");
  const excludedQwen3b = excluded.find((item) => item.id === "Qwen2.5-3B-Instruct");
  assert(excludedQwen3b, "Qwen2.5-3B-Instruct must be listed as excluded");
  assert(
    excludedQwen3b.license_id === "qwen-research",
    "excluded Qwen2.5-3B must cite qwen-research",
  );
  assert(excludedQwen3b.weights_origin === "borrowed", "excluded entry must be borrowed");
  assert(excludedQwen3b.original_rike_ai_weights === false, "excluded entry must not be original");
  for (const item of excluded) {
    assert(
      typeof item.reason === "string" && item.reason.length > 10,
      `${item.id} exclusion reason missing`,
    );
    for (const key of item.sources) {
      assert(key in sources, `${item.id} references unknown source ${key}`);
    }
  }

  const selection = manifest.model_selection;
  assert(isObject(selection), "model_selection missing");
  assert(
    typeof selection.decision === "string" && selection.decision.length > 0,
    "decision missing",
  );
  assert(selection.model_downloaded === false, "model_downloaded must be false");
  assert(selection.model_swapped === false, "model_swapped must be false");
  assert(selection.inference_run === false, "inference_run must be false");
  assert(selection.planned_base_changed_in_this_step === false, "planned base must not change");
  const byId = new Map(candidates.map((item) => [item.id, item]));
  assert(
    byId.get(selection.keep_live_model)?.recommendation === "current_live",
    "keep_live_model mismatch",
  );
  assert(
    byId.get(selection.planned_fine_tune_base)?.recommendation === "planned_adaptation_base",
    "planned_fine_tune_base mismatch",
  );
  assert(
    byId.get(selection.primary_trial_candidate)?.recommendation === "primary_trial_candidate",
    "primary_trial_candidate mismatch",
  );
  for (const id of selection.secondary_trial_candidates) {
    assert(
      ["secondary_trial_candidate", "trial_candidate"].includes(byId.get(id)?.recommendation),
      `secondary trial candidate mismatch: ${id}`,
    );
  }

  for (const required of [
    "Borrowed weights",
    "not original RIKE-AI weights",
    selection.decision,
    "Pre-stated acceptance criteria",
    "MF-01",
    "MF-10",
    "License terms",
    "commercial",
    "redistribution",
    "Hardware and context",
    "Language performance",
    "Provenance",
    "Cost and resource record",
    "Known limitations",
    "Security and privacy",
    "Next-prompt readiness",
    "Recorded checks",
  ]) {
    assert(doc.includes(required), `documentation missing required text: ${required}`);
  }
  for (const candidate of candidates) {
    assert(doc.includes(candidate.id), `documentation missing candidate: ${candidate.id}`);
  }
  for (const item of excluded) {
    assert(doc.includes(item.id), `documentation missing excluded candidate: ${item.id}`);
  }

  assert(
    packageJson.scripts["check:model-feasibility"] === "node scripts/check-model-feasibility.mjs",
    "package.json check:model-feasibility script missing",
  );
  assert(
    packageJson.scripts["test:model-feasibility"] === "node tests/model-feasibility.test.mjs",
    "package.json test:model-feasibility script missing",
  );
  for (const dependency of Object.keys(packageJson.dependencies ?? {})) {
    assert(
      !/openai|anthropic|generative-ai|@google\/genai|groq|openrouter/.test(dependency),
      `hosted AI SDK dependency present: ${dependency}`,
    );
  }
  for (const file of MODEL_PATH_FILES) {
    const source = readFileSync(file, "utf8");
    for (const marker of HOSTED_MARKERS) {
      assert(!source.includes(marker), `${file} must not reference ${marker}`);
    }
  }

  return {
    candidateCount: candidates.length,
    excludedCount: excluded.length,
    licenseCount: Object.keys(licenses).length,
    sourceCount: Object.keys(sources).length,
    decision: selection.decision,
  };
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/check-model-feasibility.mjs")) {
  try {
    const result = validateModelFeasibility();
    console.log(
      `Model feasibility check passed: ${result.candidateCount} candidates, ${result.excludedCount} excluded, ${result.licenseCount} licenses, ${result.sourceCount} sources, decision ${result.decision}.`,
    );
  } catch (error) {
    console.error(
      `Model feasibility check failed: ${error instanceof Error ? error.message : String(error)}`,
    );
    process.exitCode = 1;
  }
}

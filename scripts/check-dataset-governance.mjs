import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const inventoryPath = resolve("data/dataset_inventory.json");
const sourcesPath = resolve("data/SOURCES.md");
const preparePath = resolve("training/prepare_licensed.py");
const buildPath = resolve("training/build_sft_data.py");
const downloadPath = resolve("training/download_sources.py");
const trainPath = resolve("data/train.jsonl");
const validationPath = resolve("data/validation.jsonl");
const englishPath = resolve("datasets/english/english_train.jsonl");

const usedStatuses = new Set(["used_for_training", "used_not_in_current_sft_build"]);
const failures = [];

function fail(message) {
  failures.push(message);
}

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

function countLabels(path) {
  const counts = new Map();
  let rows = 0;
  const text = readFileSync(path, "utf8");
  for (const line of text.split(/\n/)) {
    if (!line.trim()) continue;
    rows += 1;
    const source = JSON.parse(line).source ?? "<missing>";
    counts.set(source, (counts.get(source) ?? 0) + 1);
  }
  return { rows, counts };
}

if (!existsSync(inventoryPath)) {
  console.error("Dataset governance check failed: missing data/dataset_inventory.json");
  process.exit(1);
}

const inventory = readJson(inventoryPath);
const requiredFields = inventory.required_fields ?? [];
const requiredDomains = inventory.domains_required ?? [];
const sources = inventory.sources ?? [];

if (requiredFields.length === 0) fail("inventory required_fields is empty");
if (sources.length === 0) fail("inventory sources is empty");

const byId = new Map();
for (const source of sources) {
  if (!source.id) {
    fail("source missing id");
    continue;
  }
  if (byId.has(source.id)) fail(`duplicate source id: ${source.id}`);
  byId.set(source.id, source);
  for (const field of requiredFields) {
    const value = source[field];
    if (value === undefined || value === null || value === "") {
      fail(`${source.id} missing ${field}`);
    }
  }
  if (usedStatuses.has(source.status)) {
    if (source.rights_status === "unclear") {
      fail(`${source.id} is used but rights_status is unclear`);
    }
    if (source.license === "not_independently_verified") {
      fail(`${source.id} is used but license is not independently verified`);
    }
  }
  if (source.status === "excluded" && source.train_label) {
    fail(`${source.id} is excluded but has train_label ${source.train_label}`);
  }
}

for (const domain of requiredDomains) {
  const coverage = inventory.domain_coverage?.[domain];
  if (!coverage) {
    fail(`missing domain coverage: ${domain}`);
    continue;
  }
  const ids = coverage.used_source_ids ?? [];
  if (ids.length === 0 && !coverage.gap) {
    fail(`domain ${domain} has no used source and no gap`);
  }
  for (const id of ids) {
    const source = byId.get(id);
    if (!source) fail(`domain ${domain} names unknown source ${id}`);
    else if (!usedStatuses.has(source.status)) {
      fail(`domain ${domain} names non-used source ${id}`);
    }
  }
}

const usedTrainLabels = new Set(
  sources
    .filter((source) => source.status === "used_for_training" && source.train_label)
    .map((source) => source.train_label),
);
const excludedLabels = new Set(
  sources.filter((source) => source.status === "excluded").map((source) => source.id),
);

const prepareText = readFileSync(preparePath, "utf8");
const buildText = readFileSync(buildPath, "utf8");
const downloadText = readFileSync(downloadPath, "utf8");
const sourcesText = readFileSync(sourcesPath, "utf8");

for (const label of ["oasst2", "dolly", "gsm8k", "mbpp", "tydiqa", "aya", "bquad", "banglaquad"]) {
  if (!prepareText.includes(`"${label}"`) && !prepareText.includes(`"${label}",`)) {
    if (!prepareText.includes(label)) fail(`prepare_licensed.py missing source label ${label}`);
  }
  if (!usedTrainLabels.has(label)) fail(`inventory missing used train label ${label}`);
}
if (!buildText.includes('"source": "user"')) fail("build_sft_data.py missing user source label");
if (!usedTrainLabels.has("user")) fail("inventory missing used train label user");

if (downloadText.includes("cot_bangla.jsonl")) {
  fail("download_sources.py still downloads excluded cot_bangla.jsonl");
}
if (prepareText.includes("cot_bangla") || prepareText.includes("bangla_cot")) {
  // prepare may mention exclusion in a print line; it must not load the file
  if (
    prepareText.includes('RAW / "cot_bangla.jsonl"') ||
    prepareText.includes("cot_bangla.jsonl")
  ) {
    fail("prepare_licensed.py loads excluded cot_bangla.jsonl");
  }
}

if (!sourcesText.includes("dataset_inventory.json")) {
  fail("data/SOURCES.md does not point to dataset_inventory.json");
}

function assertFileLabels(path, kind) {
  if (!existsSync(path)) {
    console.log(`${kind} file absent: ${path}`);
    return;
  }
  const { rows, counts } = countLabels(path);
  console.log(`${kind} rows ${rows}`);
  for (const [label, count] of [...counts.entries()].sort()) {
    console.log(`  ${label} ${count}`);
    if (!usedTrainLabels.has(label)) fail(`${kind} label ${label} is not a used train label`);
    if (excludedLabels.has(label) || label === "bangla_cot" || label === "cot") {
      fail(`${kind} contains excluded label ${label}`);
    }
  }
}

assertFileLabels(trainPath, "train");
assertFileLabels(validationPath, "validation");

if (existsSync(englishPath)) {
  const { rows, counts } = countLabels(englishPath);
  console.log(`english rows ${rows}`);
  for (const [label, count] of [...counts.entries()].sort()) {
    console.log(`  ${label} ${count}`);
    if (label !== "self-generated") fail(`english label ${label} is not self-generated`);
  }
} else {
  console.log("english file absent: datasets/english/english_train.jsonl");
}

if (failures.length > 0) {
  console.error("Dataset governance check failed:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

const usedCount = sources.filter((source) => usedStatuses.has(source.status)).length;
const excludedCount = sources.filter((source) => source.status === "excluded").length;
console.log(
  `Dataset governance check passed: ${sources.length} sources, ${usedCount} used, ${excludedCount} excluded.`,
);

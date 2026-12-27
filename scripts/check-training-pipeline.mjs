import { existsSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { resolve } from "node:path";

const docPath = resolve("docs/TRAINING_DATA_PIPELINE.md");
const chatSchemaPath = resolve("data/schemas/chat_example.schema.json");
const packedSchemaPath = resolve("data/schemas/packed_sequence.schema.json");
const scriptPath = resolve("training/dataset_pipeline.py");
const manifestPath = resolve("data/dataset_pipeline_manifest.json");
const resultsPath = resolve("data/eval/training_pipeline_results.json");
const tokenizerPath = resolve("training/tokenizer/vendor/qwen2.5/tokenizer.json");
const trainPath = resolve("data/train.jsonl");
const validationPath = resolve("data/validation.jsonl");
const testPath = resolve("data/eval/eval_full.jsonl");
const failures = [];

function fail(message) {
  failures.push(message);
}

function sha256File(path) {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

for (const path of [docPath, chatSchemaPath, packedSchemaPath, scriptPath, tokenizerPath]) {
  if (!existsSync(path)) fail(`missing ${path}`);
}

if (failures.length > 0) {
  console.error("Training pipeline check failed:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

const doc = readFileSync(docPath, "utf8");
const script = readFileSync(scriptPath, "utf8");
for (const criterion of [
  "P34-01",
  "P34-02",
  "P34-03",
  "P34-04",
  "P34-05",
  "P34-06",
  "P34-07",
  "P34-08",
]) {
  if (!doc.includes(criterion)) fail(`doc missing ${criterion}`);
}
if (!script.includes("does not call a hosted AI API")) {
  fail("pipeline script missing hosted-API statement");
}

if (!existsSync(manifestPath) || !existsSync(resultsPath)) {
  fail("missing committed pipeline manifest or results");
} else {
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  const results = JSON.parse(readFileSync(resultsPath, "utf8"));
  if (manifest.decision !== "pipeline_ready") fail("manifest decision is not pipeline_ready");
  if (results.decision !== manifest.decision) fail("results decision does not match manifest");
  if (manifest.leakage?.total_leakage_events !== 0) fail("filtered splits still leak");
  if (typeof manifest.raw_leakage?.total_leakage_events !== "number") {
    fail("manifest missing raw leakage count");
  }
  if (manifest.tokenizer?.sha256 !== sha256File(tokenizerPath)) {
    fail("tokenizer fingerprint mismatch");
  }
  if (existsSync(trainPath) && existsSync(validationPath) && existsSync(testPath)) {
    if (sha256File(trainPath) !== manifest.sources.train.sha256) fail("train fingerprint mismatch");
    if (sha256File(validationPath) !== manifest.sources.validation.sha256) {
      fail("validation fingerprint mismatch");
    }
    if (sha256File(testPath) !== manifest.sources.test.sha256) fail("test fingerprint mismatch");
  } else {
    console.log("local split files absent; checked committed fingerprints only");
  }
}

if (failures.length > 0) {
  console.error("Training pipeline check failed:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log("Training pipeline check passed.");

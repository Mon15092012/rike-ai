import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const docPath = resolve("docs/DISTRIBUTED_TRAINING.md");
const scriptPath = resolve("training/distributed_optimize.py");
const configPath = resolve("training/distributed_optimize_config.json");
const resultsPath = resolve("data/eval/distributed_training_results.json");
const failures = [];

function fail(message) {
  failures.push(message);
}

for (const path of [docPath, scriptPath, configPath, resultsPath]) {
  if (!existsSync(path)) fail(`missing ${path}`);
}

if (failures.length > 0) {
  console.error("Distributed training check failed:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

const doc = readFileSync(docPath, "utf8");
const script = readFileSync(scriptPath, "utf8");
const config = JSON.parse(readFileSync(configPath, "utf8"));
const results = JSON.parse(readFileSync(resultsPath, "utf8"));

for (const criterion of [
  "P36-01",
  "P36-02",
  "P36-03",
  "P36-04",
  "P36-05",
  "P36-06",
  "P36-07",
  "P36-08",
  "P36-09",
  "P36-10",
  "P36-11",
  "P36-12",
]) {
  if (!doc.includes(criterion)) fail(`doc missing ${criterion}`);
}
if (!doc.toLowerCase().includes("prototype")) fail("doc missing prototype label");
if (!script.includes("does not call a hosted AI API")) {
  fail("optimize script missing hosted-API statement");
}
if (config.prototype !== true) fail("config is not labeled prototype");
if (results.prototype !== true) fail("result is not labeled prototype");
if (results.production_intelligence_claimed !== false) {
  fail("result claims production intelligence");
}
if (results.test_split_used !== false) fail("result used the test split");
if (results.multi_gpu_claimed !== false) fail("result claims multi-GPU training");
if (results.baseline_losses_match !== true) fail("baseline losses did not match");
if (!results.config_sha256) fail("missing config sha256");
if (results.checkpoint?.step !== 4) fail("baseline checkpoint step is not 4");
if (results.failure_recovery?.resume_ok !== true) fail("failure recovery failed");
if (results.failure_recovery?.child_exit_status !== 17) {
  fail("recovery child exit status is not 17");
}
if (results.ddp?.finished !== true) fail("DDP run did not finish");
if (typeof results.fsdp?.finished !== "boolean") fail("FSDP result missing finished flag");
if (results.fsdp.finished === false && !results.fsdp.error) {
  fail("FSDP failure is missing a measured error");
}
for (const name of ["amp_bf16_adamw", "amp_fp16_adamw"]) {
  const variant = results.variants?.[name];
  if (!variant) fail(`missing variant ${name}`);
  else if (variant.finished !== true && !variant.error) {
    fail(`${name} missing finished flag or measured error`);
  }
}
for (const name of ["baseline_fp32_adamw_accum1", "fp32_adamw_accum2", "fp32_adam", "fp32_sgd"]) {
  const variant = results.variants?.[name];
  if (!variant) fail(`missing variant ${name}`);
  else {
    if (!Number.isFinite(variant.tokens_per_second)) fail(`${name} throughput missing`);
    if (!Number.isFinite(variant.peak_wset_bytes)) fail(`${name} memory missing`);
  }
}

if (failures.length > 0) {
  console.error("Distributed training check failed:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log(
  `Distributed training check passed: baseline_match ${results.baseline_losses_match}, ddp ${results.ddp.finished}, fsdp ${results.fsdp.finished}.`,
);

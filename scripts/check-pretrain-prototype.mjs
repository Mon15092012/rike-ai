import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const docPath = resolve("docs/PRETRAINING_PROTOTYPE.md");
const scriptPath = resolve("training/pretrain_prototype.py");
const resultsPath = resolve("data/eval/pretrain_prototype_results.json");
const failures = [];

function fail(message) {
  failures.push(message);
}

for (const path of [docPath, scriptPath, resultsPath]) {
  if (!existsSync(path)) fail(`missing ${path}`);
}

if (failures.length > 0) {
  console.error("Pretraining prototype check failed:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

const doc = readFileSync(docPath, "utf8");
const script = readFileSync(scriptPath, "utf8");
const results = JSON.parse(readFileSync(resultsPath, "utf8"));

for (const criterion of [
  "P35-01",
  "P35-02",
  "P35-03",
  "P35-04",
  "P35-05",
  "P35-06",
  "P35-07",
  "P35-08",
  "P35-09",
]) {
  if (!doc.includes(criterion)) fail(`doc missing ${criterion}`);
}
if (!doc.toLowerCase().includes("prototype")) fail("doc missing prototype label");
if (!script.includes("does not call a hosted AI API")) {
  fail("prototype script missing hosted-API statement");
}
if (results.prototype !== true) fail("result is not labeled prototype");
if (results.production_intelligence_claimed !== false) {
  fail("result claims production intelligence");
}
if (results.test_split_used !== false) fail("result used the test split");
if (results.resume_ok !== true) fail("resume check failed");
if (!Array.isArray(results.step_losses) || results.step_losses.length !== 20) {
  fail("expected 20 recorded step losses");
}
if (!Number.isFinite(results.mean_train_loss)) fail("mean train loss is not finite");
if (!Number.isFinite(results.tokens_per_second)) fail("throughput is not finite");

if (failures.length > 0) {
  console.error("Pretraining prototype check failed:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log(
  `Pretraining prototype check passed: steps ${results.step_losses.length}, resume_ok ${results.resume_ok}.`,
);

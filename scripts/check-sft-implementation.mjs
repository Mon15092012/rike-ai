import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const docPath = resolve("docs/SFT_IMPLEMENTATION.md");
const scriptPath = resolve("training/sft_preliminary.py");
const configPath = resolve("training/sft_preliminary_config.json");
const resultsPath = resolve("data/eval/sft_implementation_results.json");
const failures = [];

function fail(message) {
  failures.push(message);
}

for (const path of [docPath, scriptPath, configPath, resultsPath]) {
  if (!existsSync(path)) fail(`missing ${path}`);
}

if (failures.length > 0) {
  console.error("SFT implementation check failed:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

const doc = readFileSync(docPath, "utf8");
const script = readFileSync(scriptPath, "utf8");
const config = JSON.parse(readFileSync(configPath, "utf8"));
const results = JSON.parse(readFileSync(resultsPath, "utf8"));

for (let index = 1; index <= 11; index += 1) {
  const criterion = `P40-${String(index).padStart(2, "0")}`;
  if (!doc.includes(criterion)) fail(`doc missing ${criterion}`);
}
if (!doc.toLowerCase().includes("preliminary")) fail("doc missing preliminary label");
if (!doc.toLowerCase().includes("cannot guarantee")) {
  fail("doc missing non-guarantee statement");
}
if (!script.includes("does not call a hosted AI API")) {
  fail("SFT script missing hosted-API statement");
}
if (config.preliminary !== true || config.final_sft !== false) {
  fail("config is not labeled preliminary");
}
if (results.preliminary !== true) fail("result is not labeled preliminary");
if (results.final_sft !== false) fail("result claims final SFT");
if (results.production_intelligence_claimed !== false) {
  fail("result claims production intelligence");
}
if (results.test_split_used !== false) fail("result used the test split");
if (!results.config_sha256) fail("missing config sha256");
if (!Array.isArray(results.train_losses) || results.train_losses.length === 0) {
  fail("missing train losses");
}
if (!Array.isArray(results.eval_history) || results.eval_history.length < 2) {
  fail("missing evaluation history");
}
if (!Number.isFinite(results.initial_validation_loss)) {
  fail("initial validation loss is not finite");
}
if (!Number.isFinite(results.best_validation_loss)) {
  fail("best validation loss is not finite");
}
if (!Number.isFinite(results.final_validation_loss)) {
  fail("final validation loss is not finite");
}
if (typeof results.stopped_early !== "boolean") fail("missing early-stopping outcome");
if (typeof results.best_better_than_initial !== "boolean") {
  fail("missing regression comparison flag");
}
if (!Array.isArray(results.checkpoints) || results.checkpoints.length < 2) {
  fail("missing evaluation checkpoints");
}
if (results.finite_losses !== true) fail("recorded losses are not finite");

if (failures.length > 0) {
  console.error("SFT implementation check failed:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log(
  `SFT implementation check passed: steps ${results.optimizer_steps}, stopped_early ${results.stopped_early}.`,
);

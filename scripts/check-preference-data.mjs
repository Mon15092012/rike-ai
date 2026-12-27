import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const docPath = resolve("docs/PREFERENCE_DATA.md");
const scriptPath = resolve("training/preference_workflow.py");
const schemaPath = resolve("data/preference_schema.json");
const resultsPath = resolve("data/eval/preference_data_results.json");
const failures = [];

function fail(message) {
  failures.push(message);
}

for (const path of [docPath, scriptPath, schemaPath, resultsPath]) {
  if (!existsSync(path)) fail(`missing ${path}`);
}

if (failures.length > 0) {
  console.error("Preference data check failed:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

const doc = readFileSync(docPath, "utf8");
const script = readFileSync(scriptPath, "utf8");
const schema = JSON.parse(readFileSync(schemaPath, "utf8"));
const results = JSON.parse(readFileSync(resultsPath, "utf8"));

for (let index = 1; index <= 11; index += 1) {
  const criterion = `P42-${String(index).padStart(2, "0")}`;
  if (!doc.includes(criterion)) fail(`doc missing ${criterion}`);
}
if (!doc.toLowerCase().includes("preliminary")) fail("doc missing preliminary label");
if (!doc.toLowerCase().includes("human oversight")) {
  fail("doc missing human oversight");
}
if (!script.includes("does not call a hosted AI API")) {
  fail("workflow script missing hosted-API statement");
}
if (schema.preliminary !== true) fail("schema is not labeled preliminary");
if (results.preliminary !== true) fail("result is not labeled preliminary");
if (results.final_preference_optimization !== false) {
  fail("result claims final preference optimization");
}
if (results.preference_optimization_ran !== false) {
  fail("preference optimization ran");
}
if (results.oasst2_used_as_preference_train !== false) {
  fail("OASST2 ranks were used as preference train data");
}
if (results.live_chat_capture_enabled !== false) {
  fail("live chat capture is enabled");
}
if (results.decision !== "do_not_run_preference_optimization") {
  fail("unexpected decision");
}
if (results.fixture_accepted !== 1) fail("expected 1 accepted fixture");
if (results.fixture_rejected !== 6) fail("expected 6 rejected fixtures");
if (results.lawful_reviewed_pairs !== 0) {
  fail("lawful reviewed pair count changed without a recorded collection");
}

if (failures.length > 0) {
  console.error("Preference data check failed:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log(
  `Preference data check passed: decision ${results.decision}, fixtures accepted ${results.fixture_accepted}.`,
);

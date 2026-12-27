import { existsSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

const reportPath = resolve("data/bengali_corpus_assessment.json");
const docPath = resolve("docs/BENGALI_CORPUS_ASSESSMENT.md");
const trainPath = resolve("data/train.jsonl");
const valPath = resolve("data/validation.jsonl");
const requiredAxes = [
  "standard_bengali",
  "regional_variation",
  "spelling_variation",
  "transliteration",
  "code_switching",
  "registers",
  "domain_diversity",
];
const failures = [];

function fail(message) {
  failures.push(message);
}

if (!existsSync(reportPath)) {
  console.error("Bengali corpus check failed: missing data/bengali_corpus_assessment.json");
  process.exit(1);
}

const report = JSON.parse(readFileSync(reportPath, "utf8"));
const doc = readFileSync(docPath, "utf8");

for (const axis of requiredAxes) {
  if (!report.axes?.[axis]) fail(`missing axis ${axis}`);
  else if (!report.axes[axis].status) fail(`axis ${axis} missing status`);
}

if (report.axes?.regional_variation?.status !== "unmeasured") {
  fail("regional variation must stay unmeasured unless region labels exist");
}
if ((report.train?.region_labeled_rows ?? 0) !== 0) {
  fail("train region labels were expected to be 0 in this corpus");
}
if (!Array.isArray(report.gaps) || report.gaps.length === 0) fail("gaps missing");
if (!report.improvement_plan?.allowed?.length) fail("improvement plan missing");

const excluded = new Set(report.inventory_excluded_source_ids ?? []);
for (const id of report.inventory_used_bengali_source_ids ?? []) {
  if (excluded.has(id)) fail(`used Bengali source ${id} is also excluded`);
}
for (const id of report.improvement_plan?.forbidden_source_ids ?? []) {
  if (!excluded.has(id)) fail(`forbidden source ${id} is not in the excluded inventory list`);
}

const planText = JSON.stringify(report.improvement_plan ?? {});
if (!planText.includes("model-written answers")) {
  fail("improvement plan does not forbid model-written answers");
}
if (
  !doc.includes("Regional coverage is not claimed") &&
  !doc.includes("Regional variation is unmeasured")
) {
  fail("assessment doc does not keep regional coverage unclaimed");
}
if (!doc.includes("model-written"))
  fail("assessment doc does not forbid model-written gap filling");

if (existsSync(trainPath) && existsSync(valPath)) {
  const before = readFileSync(reportPath, "utf8");
  const result = spawnSync("python", ["training/assess_bengali_corpus.py"], {
    encoding: "utf8",
  });
  if (result.status !== 0) {
    fail(`assessment script failed: ${result.stderr || result.stdout}`);
  } else {
    const after = JSON.parse(readFileSync(reportPath, "utf8"));
    const previous = JSON.parse(before);
    if (after.train.bn_rows !== previous.train.bn_rows) {
      fail("recomputed train bn_rows changed");
    }
    if (after.validation.bn_rows !== previous.validation.bn_rows) {
      fail("recomputed validation bn_rows changed");
    }
    if (after.user_csv.rows !== previous.user_csv.rows) {
      fail("recomputed csv rows changed");
    }
    console.log(result.stdout.trim());
  }
} else {
  console.log("train or validation file absent; checked committed assessment only");
}

if (failures.length > 0) {
  console.error("Bengali corpus check failed:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log(
  `Bengali corpus check passed: train bn ${report.train.bn_rows}, validation bn ${report.validation.bn_rows}, csv ${report.user_csv.rows}.`,
);

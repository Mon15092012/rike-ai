import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

const REQUIRED_AXES = [
  "standard_bengali",
  "regional_variation",
  "spelling_variation",
  "transliteration",
  "code_switching",
  "registers",
  "domain_diversity",
];

function countJsonl(path) {
  const langCounts = new Map();
  let rows = 0;
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    if (!line.trim()) continue;
    const row = JSON.parse(line);
    rows += 1;
    const lang = row.lang ?? "<missing>";
    langCounts.set(lang, (langCounts.get(lang) ?? 0) + 1);
  }
  return { rows, langCounts };
}

function countCsvRows(path) {
  const text = readFileSync(path, "utf8");
  let rows = 0;
  let inQuotes = false;
  let hasRecordContent = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === '"') {
      if (inQuotes && text[index + 1] === '"') {
        index += 1;
        hasRecordContent = true;
      } else {
        inQuotes = !inQuotes;
        hasRecordContent = true;
      }
    } else if ((char === "\n" || char === "\r") && !inQuotes) {
      if (char === "\r" && text[index + 1] === "\n") index += 1;
      if (hasRecordContent) rows += 1;
      hasRecordContent = false;
    } else {
      hasRecordContent ||= !inQuotes || char !== "\n";
    }
  }
  if (hasRecordContent) rows += 1;
  return Math.max(0, rows - 1);
}

export function validateBengaliCorpus(root = process.cwd()) {
  const reportPath = resolve(root, "data/bengali_corpus_assessment.json");
  const docPath = resolve(root, "docs/BENGALI_CORPUS_ASSESSMENT.md");
  const trainPath = resolve(root, "data/train.jsonl");
  const valPath = resolve(root, "data/validation.jsonl");
  const csvPath = resolve(root, "data/my_examples.csv");
  const failures = [];
  const fail = (message) => failures.push(message);

  if (!existsSync(reportPath)) {
    return { failures: ["missing data/bengali_corpus_assessment.json"], message: "" };
  }

  const report = JSON.parse(readFileSync(reportPath, "utf8"));
  const doc = readFileSync(docPath, "utf8");
  for (const axis of REQUIRED_AXES) {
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

  if (!JSON.stringify(report.improvement_plan ?? {}).includes("model-written answers")) {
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

  if (!existsSync(csvPath)) fail("owner CSV input is absent");
  else if (countCsvRows(csvPath) !== report.user_csv.rows) fail("recomputed csv row count changed");

  // Train and validation JSONL are gitignored local artifacts. CI checks the
  // committed assessment; recount only when those files are present.
  if (existsSync(trainPath) && existsSync(valPath)) {
    const train = countJsonl(trainPath);
    const validation = countJsonl(valPath);
    if (train.rows !== report.train.rows)
      fail("recomputed train row count differs from assessment");
    if (train.langCounts.get("bn") !== report.train.bn_rows)
      fail("recomputed train bn_rows changed");
    if (validation.rows !== report.validation.rows)
      fail("recomputed validation row count differs from assessment");
    if (validation.langCounts.get("bn") !== report.validation.bn_rows)
      fail("recomputed validation bn_rows changed");
  }

  return {
    failures,
    message: `Bengali corpus check passed: train bn ${report.train.bn_rows}, validation bn ${report.validation.bn_rows}, csv ${report.user_csv.rows}.`,
  };
}

function main() {
  const result = validateBengaliCorpus();
  if (result.failures.length > 0) {
    console.error("Bengali corpus check failed:");
    for (const failure of result.failures) console.error(`- ${failure}`);
    process.exitCode = 1;
    return;
  }
  console.log(result.message);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}

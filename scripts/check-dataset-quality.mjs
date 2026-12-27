import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const reportPath = path.join(root, "data", "eval", "dataset_quality_report.json");
const docPath = path.join(root, "docs", "DATASET_QUALITY.md");
const modulePath = path.join(root, "training", "dataset_quality.py");
if (![reportPath, docPath, modulePath].every((item) => fs.existsSync(item))) {
  throw new Error(
    "Dataset quality artifacts are missing; run npm run audit:dataset-quality first.",
  );
}
const report = JSON.parse(fs.readFileSync(reportPath, "utf8"));
const doc = fs.readFileSync(docPath, "utf8");
const moduleSource = fs.readFileSync(modulePath, "utf8");
const expectedSplits = ["train", "validation", "test"];
if (report.schema_version !== "dataset-quality-v1")
  throw new Error("Unexpected report schema version.");
if (report.audit_policy !== "review-only; source rows and evaluation split are unchanged") {
  throw new Error("Audit must remain review-only.");
}
if (report.hosted_ai_api_calls !== 0)
  throw new Error("Dataset audit must not call hosted inference APIs.");
if (!Number.isFinite(report.audit_elapsed_seconds) || report.audit_elapsed_seconds < 0) {
  throw new Error("Audit duration measurement is missing or invalid.");
}
for (const split of expectedSplits) {
  if (!report.split_summary?.[split] || report.split_summary[split].rows < 0) {
    throw new Error(`Missing aggregate report for ${split}.`);
  }
}
for (const id of Array.from({ length: 8 }, (_, index) => `P29-0${index + 1}`)) {
  if (!doc.includes(id)) throw new Error(`Documented acceptance criterion is missing: ${id}`);
}
for (const phrase of [
  "near_duplicate_policy",
  "cross_split_exact_duplicate_rows",
  "rows_by_source",
]) {
  if (!moduleSource.includes(phrase) && !JSON.stringify(report).includes(phrase)) {
    throw new Error(`Required audit feature is missing: ${phrase}`);
  }
}
console.log("Dataset quality check passed.");
console.log(
  `Rows: ${expectedSplits.map((split) => `${split}=${report.split_summary[split].rows}`).join(", ")}`,
);
console.log(
  `Exact cross-split duplicate counts: ${JSON.stringify(report.cross_split_exact_duplicate_rows)}`,
);
console.log(
  `Near candidate counts: ${JSON.stringify(report.cross_split_near_duplicate_candidate_pairs)}`,
);

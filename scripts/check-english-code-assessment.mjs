import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const reportPath = path.join(root, "data", "eval", "english_code_assessment.json");
const docPath = path.join(root, "docs", "ENGLISH_CODE_ASSESSMENT.md");
const report = JSON.parse(fs.readFileSync(reportPath, "utf8"));
const doc = fs.readFileSync(docPath, "utf8");
if (report.schema_version !== "english-code-assessment-v1")
  throw new Error("Unexpected assessment schema.");
if (report.hosted_ai_api_calls !== 0) throw new Error("Assessment must not call hosted AI APIs.");
for (const split of ["train", "validation", "test"]) {
  if (!Number.isInteger(report.split_summary?.[split]?.rows))
    throw new Error(`Missing ${split} counts.`);
}
if (report.english_synthetic_status.rows_in_current_sft_splits !== 0) {
  throw new Error("Self-generated corpus unexpectedly appears in current SFT splits.");
}
if (!report.benchmark_id_audit.gsm8k || !report.benchmark_id_audit.mbpp) {
  throw new Error("Missing benchmark ID audit.");
}
for (const id of Array.from({ length: 8 }, (_, index) => `P31-0${index + 1}`)) {
  if (!doc.includes(id)) throw new Error(`Missing documented acceptance criterion ${id}.`);
}
console.log("English/code assessment check passed.");
console.log(
  `Rows: train=${report.split_summary.train.rows}, validation=${report.split_summary.validation.rows}, test=${report.split_summary.test.rows}`,
);
console.log(
  `English train by source: ${JSON.stringify(report.split_summary.train.english_rows_by_source)}`,
);
console.log(
  `Hard exclusion candidates: ${JSON.stringify(report.screening_summary.hard_exclusion_candidate_counts)}`,
);

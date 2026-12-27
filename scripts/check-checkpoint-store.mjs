import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const reportPath = path.join(root, "data", "eval", "checkpoint_tracking_results.json");
const docPath = path.join(root, "docs", "CHECKPOINT_TRACKING.md");
const report = JSON.parse(fs.readFileSync(reportPath, "utf8"));
const doc = fs.readFileSync(docPath, "utf8");
if (!report.prototype || report.hosted_ai_api_calls !== 0 || !report.synthetic_payload_only) {
  throw new Error("Checkpoint smoke report must be local and labeled as a prototype.");
}
if (!report.restore_ok || !report.retention_plan_deletes_nothing) {
  throw new Error("Checkpoint restore or retention policy validation failed.");
}
if (report.checkpoint_total_bytes !== report.artifact_bytes + report.manifest_bytes) {
  throw new Error("Checkpoint storage byte measurements do not add up.");
}
for (const id of Array.from({ length: 8 }, (_, index) => `P40-0${index + 1}`)) {
  if (!doc.includes(id)) throw new Error(`Missing checkpoint acceptance criterion ${id}.`);
}
console.log("Checkpoint store check passed.");
console.log(
  `Experiment ${report.experiment_id}, step ${report.step}, ${report.checkpoint_total_bytes} bytes, restore_ok=${report.restore_ok}.`,
);

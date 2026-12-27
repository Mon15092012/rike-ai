import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const report = JSON.parse(
  fs.readFileSync(path.join(root, "data", "eval", "architecture_prototype_results.json"), "utf8"),
);
const doc = fs.readFileSync(path.join(root, "docs", "MODEL_ARCHITECTURE_RESEARCH.md"), "utf8");
if (!report.accepted || !report.prototype || report.production_intelligence_claimed) {
  throw new Error("Architecture smoke prototype did not pass or is not labeled as a prototype.");
}
if (report.hosted_ai_api_calls !== 0 || !report.synthetic_data_only) {
  throw new Error(
    "Architecture prototype must use synthetic local tokens and no hosted inference.",
  );
}
if (!report.causal_future_token_invariance || !report.context_overflow_rejected) {
  throw new Error("Causal-mask or context-boundary validation failed.");
}
if (!report.stability_probe.all_runs_finite || report.stability_probe.seeds.length !== 3) {
  throw new Error("Three-seed finite training smoke test is missing.");
}
for (const id of Array.from({ length: 8 }, (_, index) => `P33-0${index + 1}`)) {
  if (!doc.includes(id)) throw new Error(`Missing architecture acceptance criterion ${id}.`);
}
console.log("Architecture prototype check passed.");
console.log(
  `Parameters: ${report.parameter_count}; finite seeds: ${report.stability_probe.seeds.length}; elapsed: ${report.elapsed_seconds}s.`,
);

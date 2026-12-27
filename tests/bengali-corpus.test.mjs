import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import test from "node:test";

const report = JSON.parse(readFileSync("data/bengali_corpus_assessment.json", "utf8"));
const doc = readFileSync("docs/BENGALI_CORPUS_ASSESSMENT.md", "utf8");

test("assessment records all seven Bengali coverage axes", () => {
  for (const axis of [
    "standard_bengali",
    "regional_variation",
    "spelling_variation",
    "transliteration",
    "code_switching",
    "registers",
    "domain_diversity",
  ]) {
    assert.ok(report.axes[axis], axis);
    assert.ok(report.axes[axis].status, axis);
  }
});

test("regional coverage stays unclaimed without region labels", () => {
  assert.equal(report.axes.regional_variation.status, "unmeasured");
  assert.equal(report.train.region_labeled_rows, 0);
  assert.equal(report.validation.region_labeled_rows, 0);
  assert.match(report.axes.regional_variation.note, /not claimed/);
});

test("gaps and lawful plan stay explicit", () => {
  assert.ok(report.gaps.length > 0);
  assert.ok(report.improvement_plan.allowed.length > 0);
  assert.ok(report.improvement_plan.forbidden_methods.includes("model-written answers"));
  for (const id of report.inventory_used_bengali_source_ids) {
    assert.equal(report.inventory_excluded_source_ids.includes(id), false, id);
  }
  assert.match(doc, /model-written/);
});

test("published bn counts match local train files when those files exist", () => {
  if (!existsSync("data/train.jsonl")) return;
  assert.equal(report.train.rows, 58078);
  assert.equal(report.train.bn_rows, 27450);
  assert.equal(report.validation.bn_rows, 3048);
  assert.equal(report.user_csv.rows, 40);
  assert.equal(report.train.bn_source_counts.oasst2, 24);
  assert.equal(report.axes.domain_diversity.train_bn_domain_counts.reading_qa, 26777);
});

test("bengali corpus check script exits 0", () => {
  const result = spawnSync(process.execPath, ["scripts/check-bengali-corpus.mjs"], {
    encoding: "utf8",
  });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /Bengali corpus check passed/);
});

import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

const inventory = JSON.parse(readFileSync("data/dataset_inventory.json", "utf8"));
const required = inventory.required_fields;
const used = inventory.sources.filter(
  (source) =>
    source.status === "used_for_training" || source.status === "used_not_in_current_sft_build",
);

test("every inventory source records the required governance fields", () => {
  assert.ok(inventory.sources.length > 0);
  for (const source of inventory.sources) {
    for (const field of required) {
      assert.notEqual(source[field], undefined, `${source.id} missing ${field}`);
      assert.notEqual(source[field], null, `${source.id} null ${field}`);
      assert.notEqual(source[field], "", `${source.id} empty ${field}`);
    }
  }
});

test("used sources have verified rights and excluded sources stay out of training", () => {
  for (const source of used) {
    assert.notEqual(source.rights_status, "unclear");
    assert.notEqual(source.license, "not_independently_verified");
  }
  const excluded = inventory.sources.filter((source) => source.status === "excluded");
  assert.ok(excluded.length > 0);
  for (const source of excluded) {
    assert.equal(source.train_label, null);
    assert.match(source.permitted_use, /Not permitted for RIKE-AI training/);
  }
});

test("inventory covers Bengali, English, code, math, and general knowledge", () => {
  for (const domain of ["bengali", "english", "code", "math", "general_knowledge"]) {
    const coverage = inventory.domain_coverage[domain];
    assert.ok(coverage, domain);
    assert.ok(coverage.used_source_ids.length > 0, domain);
  }
});

test("used-source licenses match the recorded evidence strings", () => {
  const expected = {
    oasst2: "Apache-2.0",
    dolly: "CC BY-SA 3.0",
    gsm8k: "MIT",
    mbpp: "CC-BY-4.0",
    tydiqa: "Apache-2.0",
    aya: "Apache-2.0",
    bquad: "MIT",
    banglaquad: "MIT",
    user: "owner-provided",
    english_synthetic: "project-original",
  };
  for (const [id, license] of Object.entries(expected)) {
    const source = inventory.sources.find((row) => row.id === id);
    assert.ok(source, id);
    assert.equal(source.license, license);
    assert.ok(source.license_evidence.length > 0);
  }
});

test("governance check entry point contains current inventory and corpus validation", () => {
  const checker = readFileSync("scripts/check-dataset-governance.mjs", "utf8");
  assert.match(checker, /Dataset governance check passed/);
  assert.match(checker, /rights_status/);
  assert.match(checker, /assertFileLabels\(trainPath/);
  assert.match(checker, /domain_coverage/);
});

test("built train labels stay inside the used inventory when train files exist", () => {
  if (!existsSync("data/train.jsonl")) {
    return;
  }
  const allowed = new Set(
    inventory.sources
      .filter((source) => source.status === "used_for_training")
      .map((source) => source.train_label),
  );
  const labels = new Set();
  for (const line of readFileSync("data/train.jsonl", "utf8").split(/\n/)) {
    if (!line.trim()) continue;
    labels.add(JSON.parse(line).source);
  }
  for (const label of labels) {
    assert.ok(allowed.has(label), label);
  }
  assert.equal(labels.has("bangla_cot"), false);
  assert.equal(labels.has("cot"), false);
});

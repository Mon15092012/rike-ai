import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const strategy = await readFile(new URL("../docs/MODEL_STRATEGY.md", import.meta.url), "utf8");
const model = await readFile(new URL("../docs/MODEL.md", import.meta.url), "utf8");

test("strategy A and B are distinct and compare all requested dimensions", () => {
  assert.match(strategy, /A\. Train from random initialization/);
  assert.match(strategy, /B\. Adapt a legally usable open-weight model/);
  for (const dimension of [
    "Starting point",
    "Ownership",
    "Licensing",
    "Compute",
    "Data",
    "Schedule",
    "Quality",
    "Operational cost",
  ]) {
    assert.ok(strategy.includes(`| ${dimension} |`), `comparison lacks ${dimension}`);
  }
  assert.match(strategy, /tiny CPU pretraining exercise is only a prototype/);
  assert.match(strategy, /does not transfer ownership of the\s+upstream model/);
});

test("recommendation is gated by license, data, compute, and measured evaluation", () => {
  assert.match(strategy, /Keep \*\*strategy B, legal adaptation of an open-weight model\*\*/);
  assert.match(strategy, /not approval to download or train a new model, spend money/);
  assert.match(strategy, /source legal and personal-data review is still open/);
  assert.match(strategy, /No duration is estimated here/);
  assert.match(strategy, /no price is estimated/);
  assert.match(strategy, /held-out evaluation is run before and after adaptation/);
  assert.match(strategy, /adds no third-party AI inference or agent API/);
  assert.match(model, /MODEL_STRATEGY\.md/);
});

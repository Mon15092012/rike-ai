import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const input = JSON.parse(
  await readFile(new URL("../data/compute_budget_inputs.json", import.meta.url), "utf8"),
);
const doc = await readFile(
  new URL("../docs/COMPUTE_BUDGET_ASSESSMENT.md", import.meta.url),
  "utf8",
);

function nextPowerOfTwo(value) {
  return 2 ** Math.ceil(Math.log2(value));
}

test("model memory, sharded accelerator counts, and checkpoint floors match formulas", () => {
  const a = input.trainingAssumptions;
  const rows = input.modelSizesBillions.map((parameters) => {
    const stateGb = parameters * a.fullTrainingStateBytesPerParameter;
    const rawGpuCount = Math.ceil(stateGb / (a.gpuMemoryGb * a.usableGpuMemoryFraction));
    return {
      parameters,
      bf16Gb: parameters * 2,
      int4FloorGb: parameters * 0.5,
      stateGb,
      gpuCount: nextPowerOfTwo(rawGpuCount),
      checkpointGb: stateGb * a.checkpointCopiesForStorageFloor,
    };
  });
  assert.deepEqual(
    rows.map((row) => row.gpuCount),
    [1, 2, 4, 16, 32],
  );
  assert.deepEqual(
    rows.map((row) => row.checkpointGb),
    [72, 336, 672, 1536, 3360],
  );
  assert.deepEqual(
    rows.map((row) =>
      Number((row.checkpointGb * input.rates.runpodNetworkStorageStandardPerGbMonth).toFixed(2)),
    ),
    [6.48, 30.24, 60.48, 138.24, 302.4],
  );
  for (const row of rows) {
    assert.ok(doc.includes(`| ${row.parameters}B |`));
    assert.ok(doc.includes(`| ${row.gpuCount} |`));
  }
});

test("dense compute scenarios use the dated peak, utilization band, and overhead", () => {
  const a = input.trainingAssumptions;
  const runpodH100PodRate = input.rates.runpodSecureH100Sxm80PerGpuHour;
  const runpodH100ClusterRate = input.rates.runpodClusterH100Sxm80PerGpuHour;
  for (const parameters of input.modelSizesBillions) {
    const gpuHours = a.sustainedComputeUtilizationScenarios.map(
      (utilization) =>
        ((6 * parameters * 1e18) / (a.h100SxmFp16PeakTflops * 1e12 * utilization * 3600)) *
        a.checkpointValidationIoOverheadFactor,
    );
    assert.ok(gpuHours[0] > gpuHours[1]);
    assert.ok(gpuHours[0] > 0 && gpuHours[1] > 0);
    const gpuCount = nextPowerOfTwo(
      Math.ceil(
        (parameters * a.fullTrainingStateBytesPerParameter) /
          (a.gpuMemoryGb * a.usableGpuMemoryFraction),
      ),
    );
    const hourlyRate = gpuCount >= 16 ? runpodH100ClusterRate : runpodH100PodRate;
    const lowHours = Math.min(...gpuHours);
    const highHours = Math.max(...gpuHours);
    const format = (number) =>
      number.toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
    const expectedRow = `| ${parameters}B | ${parameters * 6} EFLOP | ${lowHours.toFixed(2)}–${highHours.toFixed(2)} | $${format(lowHours * hourlyRate)}–$${format(highHours * hourlyRate)} |`;
    assert.ok(doc.includes(expectedRow), `missing modeled row: ${expectedRow}`);
  }
  assert.equal(a.sustainedComputeUtilizationScenarios[0], 0.3);
  assert.equal(a.sustainedComputeUtilizationScenarios[1], 0.45);
  assert.equal(a.checkpointValidationIoOverheadFactor, 1.15);
  assert.match(doc, /not measured RIKE-AI utilization/);
  assert.match(doc, /does not invent a token target or wall-clock runtime/);
});

test("provider price, storage, and inference budget arithmetic is reproducible", () => {
  const r = input.rates;
  assert.equal(input.checked_utc.slice(0, 10), "2026-12-27");
  assert.equal(
    input.planningCapsGpuHours.benchmarkSmoke * r.runpodSecureA100Pcie80PerGpuHour,
    16.72,
  );
  assert.equal(
    input.planningCapsGpuHours.pilotExperimentTotal * r.runpodSecureA100Pcie80PerGpuHour,
    83.6,
  );
  assert.equal(
    Number(
      (
        input.planningCapsGpuHours.pilotExperimentTotal * r.runpodSecureH100Pcie80PerGpuHour
      ).toFixed(2),
    ),
    115.6,
  );
  assert.equal(input.referenceMonthHours * r.runpodSecureL4PerGpuHour, 503.7);
  assert.equal(
    Number((input.referenceMonthHours * r.runpodSecureA100Pcie80PerGpuHour).toFixed(2)),
    1525.7,
  );
  assert.equal(
    Number((input.referenceMonthHours * r.runpodSecureH100Pcie80PerGpuHour).toFixed(2)),
    2109.7,
  );
  assert.equal(r.awsP5EightH100InstancePerHour / 8, 5.969625);
  assert.ok(Object.values(input.sourceUrls).every((url) => url.startsWith("https://")));
  assert.match(doc, /actual live slot not checked/);
  assert.match(doc, /no job was launched/);
});

test("on-prem power formula and unresolved engineering/cost inputs are explicit", () => {
  assert.match(doc, /GPU watts \+ measured host watts/);
  assert.match(doc, /on-prem dollar TCO is \*\*not\s+estimable\*\*/);
  assert.match(doc, /No defensible person-hour estimate is available/);
  assert.match(doc, /no cloud pilot or comparable\s+project time log exists/);
});

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { resolve } from "node:path";

const resultPath = resolve("data/eval/tokenizer_research_results.json");
const manifestPath = resolve("training/tokenizer/experimental/v0.1.0/manifest.json");
const docPath = resolve("docs/TOKENIZER_RESEARCH.md");
const adrPath = resolve("docs/adr/ADR-008-tokenizer.md");
const livePath = resolve("src/lib/ai/tokenizer.ts");
const qwenPath = resolve("training/tokenizer/vendor/qwen2.5/tokenizer.json");
const artifactDir = resolve("training/tokenizer/experimental/v0.1.0");
const srcDir = resolve("src");
const failures = [];

function fail(message) {
  failures.push(message);
}

function sha256File(path) {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

function walk(dir) {
  const files = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = resolve(dir, entry.name);
    if (entry.isDirectory()) files.push(...walk(path));
    else files.push(path);
  }
  return files;
}

for (const path of [resultPath, manifestPath, docPath, adrPath, livePath, qwenPath]) {
  if (!existsSync(path)) fail(`missing ${path}`);
}

if (failures.length > 0) {
  console.error("Tokenizer research check failed:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

const result = JSON.parse(readFileSync(resultPath, "utf8"));
const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
const doc = readFileSync(docPath, "utf8");
const adr = readFileSync(adrPath, "utf8");
const live = readFileSync(livePath, "utf8");

if (result.decision?.label !== "retain_qwen_tokenizer_for_adaptation") {
  fail("result decision is not retain_qwen_tokenizer_for_adaptation");
}
if (manifest.decision?.label !== result.decision?.label) {
  fail("manifest decision does not match the result file");
}
if (result.candidates?.["qwen2.5"]?.fixture?.nfc_roundtrip_ok !== 48) {
  fail("Qwen2.5 fixture NFC round-trip is not 48/48");
}
if (!live.includes("training/tokenizer/vendor/qwen2.5/tokenizer.json")) {
  fail("live tokenizer path is not the vendored Qwen2.5 file");
}
if (live.includes("experimental/v0.1.0")) {
  fail("live tokenizer loader references experimental artifacts");
}

const qwenHash = "c0382117ea329cdf097041132f6d735924b697924d6f6fc3945713e96ce87539";
if (sha256File(qwenPath) !== qwenHash) fail("vendored Qwen2.5 tokenizer hash changed");
if (manifest.live_tokenizer?.sha256 !== qwenHash) fail("manifest Qwen hash mismatch");

for (const [name, candidate] of Object.entries(manifest.candidates ?? {})) {
  if (name === "qwen2.5") continue;
  for (const [filename, meta] of Object.entries(candidate.files ?? {})) {
    const path = resolve(artifactDir, filename);
    if (!existsSync(path)) {
      fail(`missing artifact ${filename}`);
      continue;
    }
    if (sha256File(path) !== meta.sha256) fail(`checksum mismatch for ${filename}`);
  }
}

for (const tkId of Array.from(
  { length: 18 },
  (_, index) => `TK-${String(index + 1).padStart(2, "0")}`,
)) {
  if (!doc.includes(tkId)) fail(`research doc missing ${tkId}`);
}
if (!doc.includes("retain_qwen_tokenizer_for_adaptation")) {
  fail("research doc missing the decision label");
}
if (!adr.includes("retain_qwen_tokenizer_for_adaptation")) {
  fail("ADR missing the decision label");
}

for (const file of walk(srcDir)) {
  if (!file.endsWith(".ts") && !file.endsWith(".tsx") && !file.endsWith(".js")) continue;
  const text = readFileSync(file, "utf8");
  if (text.includes("training/tokenizer/experimental")) {
    fail(`source file loads experimental tokenizer: ${file}`);
  }
}

if (failures.length > 0) {
  console.error("Tokenizer research check failed:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log(
  `Tokenizer research check passed: decision ${result.decision.label}, Qwen NFC ${result.candidates["qwen2.5"].fixture.nfc_roundtrip_ok}/48.`,
);

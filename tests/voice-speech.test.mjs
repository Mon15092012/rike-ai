import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import {
  cleanTranscript,
  configureRecognition,
  fallbackSpeechLang,
  mergeSpoken,
  pickBestTranscript,
  resolveSpeechLang,
} from "../src/lib/voice/speech.ts";

const voicePad = readFileSync("src/components/VoicePad.tsx", "utf8");

test("automatic speech language follows the selected app locale", () => {
  assert.equal(resolveSpeechLang("auto", "bn"), "bn-BD");
  assert.equal(resolveSpeechLang("auto", "en"), "en-US");
});

test("explicit Bengali and English speech language choices are preserved", () => {
  assert.equal(resolveSpeechLang("bn-BD", "en"), "bn-BD");
  assert.equal(resolveSpeechLang("en-US", "bn"), "en-US");
});

test("Bengali recognition falls back through supported locale tags", () => {
  assert.equal(fallbackSpeechLang("bn-BD"), "bn-IN");
  assert.equal(fallbackSpeechLang("bn-IN"), "bn");
  assert.equal(fallbackSpeechLang("en-US"), null);
});

test("recognition is configured for continuous free dictation", () => {
  const recognition = {};
  configureRecognition(recognition, "bn-BD", true);
  assert.equal(recognition.lang, "bn-BD");
  assert.equal(recognition.continuous, true);
  assert.equal(recognition.interimResults, true);
  assert.equal(recognition.maxAlternatives, 5);
  assert.equal(recognition.quality, "dictation");
});

test("transcript selection favors the requested script and confidence", () => {
  const result = {
    isFinal: true,
    length: 2,
    0: { transcript: "hello there", confidence: 0.95 },
    1: { transcript: "হ্যালো বন্ধু", confidence: 0.4 },
  };
  assert.equal(pickBestTranscript(result, "bn-BD").text, "হ্যালো বন্ধু");
});

test("transcript cleanup and overlap merging preserve Bengali text", () => {
  assert.equal(cleanTranscript("  হ্যালো   বন্ধু ।।  "), "হ্যালো বন্ধু।");
  assert.equal(mergeSpoken("হ্যালো বন্ধু", "বন্ধু কেমন আছো"), "হ্যালো বন্ধু কেমন আছো");
});

test("voice startup does not wait for server preflight or async mic metering", () => {
  assert.doesNotMatch(voicePad, /fetch\("\/api\/transcribe"\)/);
  const recognitionStart = voicePad.indexOf(
    "startRecognition();",
    voicePad.indexOf("Start from the button's activation"),
  );
  const meterWait = voicePad.indexOf("const chain = await openListenChain();", recognitionStart);
  assert.ok(recognitionStart >= 0);
  assert.ok(meterWait > recognitionStart);
});

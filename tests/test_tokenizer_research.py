"""Prompt 32 tokenizer research checks."""

from __future__ import annotations

import hashlib
import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RESULTS = ROOT / "data" / "eval" / "tokenizer_research_results.json"
MANIFEST = ROOT / "training" / "tokenizer" / "experimental" / "v0.1.0" / "manifest.json"
ARTIFACT = ROOT / "training" / "tokenizer" / "experimental" / "v0.1.0"
DOC = ROOT / "docs" / "TOKENIZER_RESEARCH.md"
ADR = ROOT / "docs" / "adr" / "ADR-008-tokenizer.md"
SCRIPT = ROOT / "training" / "tokenizer" / "research_tokenizers.py"
LIVE = ROOT / "src" / "lib" / "ai" / "tokenizer.ts"
QWEN = ROOT / "training" / "tokenizer" / "vendor" / "qwen2.5" / "tokenizer.json"
FIXTURES = ROOT / "data" / "eval" / "tokenizer_fixtures.json"
REQUIRED = [
    "bengali_script",
    "conjunct",
    "diacritic",
    "punctuation",
    "english",
    "code",
    "mixed",
]
CANDIDATES = [
    "qwen2.5",
    "hf_bpe_16000",
    "hf_unigram_16000",
    "hf_byte_bpe_16000",
    "hf_byte_bpe_8000",
    "sentencepiece_unigram_16000",
]
TK_IDS = [f"TK-{index:02d}" for index in range(1, 19)]
CRITERIA = [f"P32-0{index}" for index in range(1, 8)]


def load_json(path: Path) -> dict:
    with path.open(encoding="utf-8") as handle:
        return json.load(handle)


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


class TokenizerResearchTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.results = load_json(RESULTS)
        cls.manifest = load_json(MANIFEST)
        cls.fixtures = load_json(FIXTURES)["fixtures"]
        cls.doc = DOC.read_text(encoding="utf-8")
        cls.adr = ADR.read_text(encoding="utf-8")
        cls.live = LIVE.read_text(encoding="utf-8")
        cls.script = SCRIPT.read_text(encoding="utf-8")

    def test_criteria_and_tk_ids_are_documented(self) -> None:
        for criterion in CRITERIA:
            self.assertIn(criterion, self.doc)
        for tk_id in TK_IDS:
            self.assertIn(tk_id, self.doc)
        self.assertIn("retain_qwen_tokenizer_for_adaptation", self.doc)
        self.assertIn("retain_qwen_tokenizer_for_adaptation", self.adr)

    def test_research_script_has_no_hosted_ai_api(self) -> None:
        forbidden = [
            "api.openai.com",
            "openai.com/v1",
            "anthropic.com",
            "generativelanguage.googleapis.com",
            "api.groq.com",
            "openrouter.ai",
            "huggingface.co/api/inference",
        ]
        for item in forbidden:
            self.assertNotIn(item, self.script)
        self.assertIn("does not call a hosted AI API", self.script)
        self.assertEqual(self.results["inference_calls"], 0)
        self.assertEqual(self.results["hosted_ai_api_calls"], 0)

    def test_live_chat_still_uses_qwen_tokenizer(self) -> None:
        self.assertIn("training/tokenizer/vendor/qwen2.5/tokenizer.json", self.live)
        self.assertNotIn("experimental/v0.1.0", self.live)
        self.assertNotIn("hf_byte_bpe", self.live)
        self.assertFalse(self.results["decision"]["live_chat_tokenizer_changed"])
        self.assertTrue(self.results["decision"]["keep_qwen_tokenizer_for_adaptation"])
        self.assertFalse(self.results["decision"]["separate_language_tokenizers"])

    def test_decision_follows_qwen_nfc_rule(self) -> None:
        qwen = self.results["candidates"]["qwen2.5"]["fixture_categories"]
        failures = [
            name
            for name in REQUIRED
            if qwen[name]["nfc_roundtrip_ok"] != qwen[name]["items"]
        ]
        self.assertEqual(failures, [])
        self.assertEqual(
            self.results["decision"]["label"],
            "retain_qwen_tokenizer_for_adaptation",
        )
        self.assertEqual(self.manifest["decision"]["label"], self.results["decision"]["label"])

    def test_candidates_record_required_metrics(self) -> None:
        for name in CANDIDATES:
            candidate = self.results["candidates"][name]
            for field in (
                "tokens_per_word",
                "tokens_per_char",
                "nfc_roundtrip_ok",
                "unk_tokens",
                "tokens_per_second",
                "encode_seconds",
            ):
                self.assertIn(field, candidate["fixture"], name)
                self.assertIn(field, candidate["heldout"], name)
            self.assertIn("unseen_unicode", candidate)
            self.assertIn("fragmentation_bengali_fixtures", candidate)
            self.assertGreater(candidate["vocab_size"], 0)

    def test_manifest_has_compatibility_metadata(self) -> None:
        for field in (
            "version",
            "corpus",
            "config",
            "seed",
            "metrics",
            "live_tokenizer",
            "decision",
        ):
            self.assertIn(field, self.manifest)
        self.assertEqual(self.manifest["version"], "v0.1.0")
        self.assertEqual(self.manifest["seed"], 20261228)
        self.assertFalse(self.manifest["live_tokenizer"]["compatible_with_experimental"])
        self.assertEqual(
            self.manifest["live_tokenizer"]["sha256"],
            "c0382117ea329cdf097041132f6d735924b697924d6f6fc3945713e96ce87539",
        )
        self.assertEqual(sha256_file(QWEN), self.manifest["live_tokenizer"]["sha256"])

    def test_artifact_checksums_match_files(self) -> None:
        for name, candidate in self.manifest["candidates"].items():
            if name == "qwen2.5":
                continue
            for filename, meta in candidate["files"].items():
                path = ARTIFACT / filename
                self.assertTrue(path.exists(), filename)
                self.assertEqual(sha256_file(path), meta["sha256"], filename)
                self.assertEqual(path.stat().st_size, meta["bytes"], filename)

    def test_recompute_qwen_fixture_metrics(self) -> None:
        import sys

        sys.path.insert(0, str(ROOT / "training" / "tokenizer"))
        import research_tokenizers
        from tokenizers import Tokenizer

        tokenizer = Tokenizer.from_file(str(QWEN))
        measured = research_tokenizers.measure_texts(tokenizer, self.fixtures)
        recorded = self.results["candidates"]["qwen2.5"]["fixture"]
        self.assertEqual(measured["items"], recorded["items"])
        self.assertEqual(measured["tokens"], recorded["tokens"])
        self.assertEqual(measured["nfc_roundtrip_ok"], recorded["nfc_roundtrip_ok"])
        self.assertEqual(measured["exact_roundtrip_ok"], recorded["exact_roundtrip_ok"])
        self.assertEqual(measured["unk_tokens"], recorded["unk_tokens"])
        self.assertEqual(measured["nfc_roundtrip_ok"], 48)

    def test_recompute_byte_bpe_fixture_roundtrip(self) -> None:
        import sys

        sys.path.insert(0, str(ROOT / "training" / "tokenizer"))
        import research_tokenizers
        from tokenizers import Tokenizer

        tokenizer = Tokenizer.from_file(str(ARTIFACT / "hf_byte_bpe_16000.json"))
        measured = research_tokenizers.measure_texts(tokenizer, self.fixtures)
        recorded = self.results["candidates"]["hf_byte_bpe_16000"]["fixture"]
        self.assertEqual(measured["tokens"], recorded["tokens"])
        self.assertEqual(measured["nfc_roundtrip_ok"], 48)
        self.assertEqual(measured["nfc_roundtrip_ok"], recorded["nfc_roundtrip_ok"])

    def test_qwen_unseen_unicode_roundtrip(self) -> None:
        unseen = self.results["candidates"]["qwen2.5"]["unseen_unicode"]
        self.assertEqual(unseen["items"], 5)
        self.assertEqual(unseen["nfc_roundtrip_ok"], 5)
        byte_bpe = self.results["candidates"]["hf_byte_bpe_16000"]["unseen_unicode"]
        self.assertEqual(byte_bpe["nfc_roundtrip_ok"], 5)


if __name__ == "__main__":
    unittest.main()

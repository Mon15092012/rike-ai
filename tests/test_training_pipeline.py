"""Prompt 34 training data pipeline checks."""

from __future__ import annotations

import json
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FIXTURES = ROOT / "tests" / "fixtures" / "training_pipeline"
DOC = ROOT / "docs" / "TRAINING_DATA_PIPELINE.md"
SCRIPT = ROOT / "training" / "dataset_pipeline.py"
CHAT_SCHEMA = ROOT / "data" / "schemas" / "chat_example.schema.json"
PACKED_SCHEMA = ROOT / "data" / "schemas" / "packed_sequence.schema.json"
MANIFEST = ROOT / "data" / "dataset_pipeline_manifest.json"
RESULTS = ROOT / "data" / "eval" / "training_pipeline_results.json"


def load_json(path: Path) -> dict:
    with path.open(encoding="utf-8") as handle:
        return json.load(handle)


class TrainingPipelineTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        import sys

        sys.path.insert(0, str(ROOT / "training"))
        import dataset_pipeline

        cls.pipeline = dataset_pipeline
        cls.doc = DOC.read_text(encoding="utf-8")
        cls.script = SCRIPT.read_text(encoding="utf-8")

    def test_criteria_are_documented(self) -> None:
        for criterion in [f"P34-0{index}" for index in range(1, 9)]:
            self.assertIn(criterion, self.doc)
        self.assertTrue(CHAT_SCHEMA.exists())
        self.assertTrue(PACKED_SCHEMA.exists())

    def test_pipeline_script_has_no_hosted_ai_api(self) -> None:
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

    def test_invalid_fixture_rows_fail_schema(self) -> None:
        errors = []
        for line_no, row in self.pipeline.iter_jsonl(FIXTURES / "invalid.jsonl"):
            errors.extend(self.pipeline.validate_chat_row(row, "train", line_no))
        self.assertGreaterEqual(len(errors), 2)

    def test_valid_fixture_rows_pass_schema(self) -> None:
        for split in ("train", "validation", "test"):
            for line_no, row in self.pipeline.iter_jsonl(FIXTURES / f"{split}.jsonl"):
                self.assertEqual(self.pipeline.validate_chat_row(row, split, line_no), [])

    def test_fixture_pipeline_packs_shards_and_streams(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            packed_dir = tmp_path / "packed"
            manifest_path = tmp_path / "manifest.json"
            result = self.pipeline.run_pipeline(
                {
                    "train": FIXTURES / "train.jsonl",
                    "validation": FIXTURES / "validation.jsonl",
                    "test": FIXTURES / "test.jsonl",
                },
                packed_dir,
                manifest_path,
            )
            self.assertEqual(result["decision"], "pipeline_ready")
            self.assertEqual(result["row_counts"], {"train": 3, "validation": 2, "test": 2})
            self.assertEqual(result["filtered_row_counts"], {"train": 3, "validation": 2, "test": 2})
            self.assertEqual(result["dropped_rows"], {"train": 0, "validation": 0, "test": 0})
            self.assertEqual(result["leakage"]["total_leakage_events"], 0)
            manifest = load_json(manifest_path)
            self.assertEqual(manifest["max_seq_len"], 1024)
            streamed = list(self.pipeline.stream_packed_split(packed_dir, "train"))
            self.assertEqual(len(streamed), result["pack_counts"]["train"])
            for row in streamed:
                self.assertEqual(self.pipeline.validate_packed_row(row), [])
                self.assertLessEqual(row["token_count"], 1024)
                self.assertEqual(len(row["input_ids"]), len(row["labels"]))
                self.assertTrue(any(label != -100 for label in row["labels"]))
            first = load_json(manifest_path)
            second_manifest = tmp_path / "manifest2.json"
            self.pipeline.run_pipeline(
                {
                    "train": FIXTURES / "train.jsonl",
                    "validation": FIXTURES / "validation.jsonl",
                    "test": FIXTURES / "test.jsonl",
                },
                packed_dir,
                second_manifest,
            )
            second = load_json(second_manifest)
            self.assertEqual(self.pipeline.compare_manifests(first, second), [])

    def test_leakage_detector_finds_shared_id(self) -> None:
        splits = {
            "train": [
                {
                    "id": "same",
                    "source": "fixture",
                    "lang": "en",
                    "messages": [
                        {"role": "user", "content": "A"},
                        {"role": "assistant", "content": "B"},
                    ],
                }
            ],
            "validation": [
                {
                    "id": "same",
                    "source": "fixture",
                    "lang": "en",
                    "messages": [
                        {"role": "user", "content": "C"},
                        {"role": "assistant", "content": "D"},
                    ],
                }
            ],
            "test": [
                {
                    "id": "other",
                    "source": "fixture",
                    "lang": "en",
                    "messages": [
                        {"role": "user", "content": "E"},
                        {"role": "assistant", "content": "F"},
                    ],
                }
            ],
        }
        leakage = self.pipeline.measure_leakage(splits)
        self.assertGreater(leakage["shared_ids"]["train_validation"], 0)
        self.assertGreater(leakage["total_leakage_events"], 0)

    def test_streaming_jsonl_is_lazy(self) -> None:
        stream = self.pipeline.stream_jsonl(FIXTURES / "train.jsonl")
        first = next(stream)
        self.assertEqual(first["id"], "fx-train-01")

    def test_committed_manifest_matches_local_sources_when_present(self) -> None:
        if not MANIFEST.exists() or not RESULTS.exists():
            self.skipTest("full pipeline artifacts are absent")
        manifest = load_json(MANIFEST)
        results = load_json(RESULTS)
        self.assertEqual(manifest["decision"], "pipeline_ready")
        self.assertEqual(results["decision"], "pipeline_ready")
        self.assertEqual(results["hosted_ai_api_calls"], 0)
        train = ROOT / "data" / "train.jsonl"
        if train.exists():
            self.assertEqual(
                self.pipeline.sha256_file(train),
                manifest["sources"]["train"]["sha256"],
            )
            self.assertEqual(manifest["row_counts"]["train"], results["row_counts"]["train"])


if __name__ == "__main__":
    unittest.main()

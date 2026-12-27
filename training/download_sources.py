"""Download licensed human-made source files into data/raw/."""

from __future__ import annotations

import ssl
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "raw"

SOURCES = {
    "oasst2_all.messages.jsonl.gz": (
        "https://huggingface.co/datasets/OpenAssistant/oasst2/resolve/main/"
        "2023-11-05_oasst2_all.messages.jsonl.gz"
    ),
    "databricks-dolly-15k.jsonl": (
        "https://huggingface.co/datasets/databricks/databricks-dolly-15k/resolve/main/"
        "databricks-dolly-15k.jsonl"
    ),
    "gsm8k_train.jsonl": (
        "https://raw.githubusercontent.com/openai/grade-school-math/master/"
        "grade_school_math/data/train.jsonl"
    ),
    "gsm8k_test.jsonl": (
        "https://raw.githubusercontent.com/openai/grade-school-math/master/"
        "grade_school_math/data/test.jsonl"
    ),
    "mbpp.jsonl": (
        "https://raw.githubusercontent.com/google-research/google-research/master/mbpp/mbpp.jsonl"
    ),
    "tydiqa_secondary_train.parquet": (
        "https://huggingface.co/datasets/google-research-datasets/tydiqa/resolve/main/"
        "secondary_task/train-00000-of-00001.parquet"
    ),
    "tydiqa_secondary_validation.parquet": (
        "https://huggingface.co/datasets/google-research-datasets/tydiqa/resolve/main/"
        "secondary_task/validation-00000-of-00001.parquet"
    ),
    # bangla_cot_dataset is excluded: every previously downloaded record had drafted_by=claude.
    "aya_train.parquet": (
        "https://huggingface.co/datasets/CohereLabs/aya_dataset/resolve/main/"
        "data/train-00000-of-00001.parquet"
    ),
    "bquad.json": (
        "https://raw.githubusercontent.com/arnabx007/BQuAD-A-Bangla-QA-Dataset/master/bquad.json"
    ),
    "banglaquad_train.json": (
        "https://raw.githubusercontent.com/banglaAI/BanglaQuAD-v1.0/main/BanglaQuADv1.0-train.json"
    ),
    "banglaquad_test.json": (
        "https://raw.githubusercontent.com/banglaAI/BanglaQuAD-v1.0/main/BanglaQuADv1.0-test.json"
    ),
}


def download(url: str, dest: Path) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.exists() and dest.stat().st_size > 0:
        print(f"skip {dest.name} ({dest.stat().st_size} bytes)")
        return
    print(f"get {dest.name}")
    req = urllib.request.Request(url, headers={"User-Agent": "RIKE-AI-finetune/1.0"})
    ctx = ssl.create_default_context()
    with urllib.request.urlopen(req, context=ctx, timeout=180) as response:
        dest.write_bytes(response.read())
    print(f"saved {dest.name} ({dest.stat().st_size} bytes)")


def main() -> None:
    RAW.mkdir(parents=True, exist_ok=True)
    for name, url in SOURCES.items():
        download(url, RAW / name)


if __name__ == "__main__":
    main()

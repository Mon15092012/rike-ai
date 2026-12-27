"""One command: download, convert licensed data, validate user CSV, write train/val JSONL.

User file: data/my_examples.csv
Required columns: question,answer
Encoding: UTF-8

This script never rewrites user answers. Suspicious rows are reported only.
"""

from __future__ import annotations

import csv
import io
import json
import random
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "raw"
PROCESSED = ROOT / "data" / "processed"
EVAL = ROOT / "data" / "eval"
CSV_PATH = ROOT / "data" / "my_examples.csv"
TRAIN_PATH = PROCESSED / "train.jsonl"
VAL_PATH = PROCESSED / "validation.jsonl"
REPORT_PATH = PROCESSED / "build_report.txt"

SYSTEM = (
    "You are RIKE-AI. Reply in the user's language: Bangla, English, mixed, or Banglish. "
    "Follow the conversation. If the request is unclear, ask a short question. "
    "If you do not know, say so. Refuse dangerous or illegal requests."
)

RAW_FILES = [
    "oasst2_all.messages.jsonl.gz",
    "databricks-dolly-15k.jsonl",
    "gsm8k_train.jsonl",
    "gsm8k_test.jsonl",
    "mbpp.jsonl",
    "tydiqa_secondary_train.parquet",
    "tydiqa_secondary_validation.parquet",
    "aya_train.parquet",
    "bquad.json",
    "banglaquad_train.json",
    "banglaquad_test.json",
]


def run(script: str) -> None:
    result = subprocess.run([sys.executable, str(ROOT / "training" / script)], cwd=ROOT)
    if result.returncode != 0:
        raise SystemExit(result.returncode)


def ensure_inputs() -> None:
    if any(not (RAW / name).exists() for name in RAW_FILES):
        run("download_sources.py")
    if not (PROCESSED / "licensed.jsonl").exists() or not (EVAL / "eval.jsonl").exists():
        run("prepare_licensed.py")
    if not CSV_PATH.exists():
        CSV_PATH.parent.mkdir(parents=True, exist_ok=True)
        CSV_PATH.write_text("question,answer\n", encoding="utf-8")


def read_jsonl(path: Path) -> list[dict]:
    rows: list[dict] = []
    with path.open(encoding="utf-8") as handle:
        for line in handle:
            if line.strip():
                rows.append(json.loads(line))
    return rows


def write_jsonl(path: Path, rows: list[dict]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="\n") as handle:
        for row in rows:
            handle.write(json.dumps(row, ensure_ascii=False) + "\n")


def first_user(row: dict) -> str:
    for message in row.get("messages", []):
        if message.get("role") == "user":
            return str(message.get("content") or "")
    return ""


def last_assistant(row: dict) -> str:
    text = ""
    for message in row.get("messages", []):
        if message.get("role") == "assistant":
            text = str(message.get("content") or "")
    return text


def norm(text: str) -> str:
    return " ".join(text.split()).strip().lower()


def load_user_csv() -> tuple[list[dict], list[str]]:
    errors: list[str] = []
    rows: list[dict] = []
    raw = CSV_PATH.read_bytes()
    if raw.startswith(b"\xff\xfe") or raw.startswith(b"\xfe\xff"):
        errors.append("CSV is UTF-16. Save data/my_examples.csv as UTF-8.")
        return [], errors
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        errors.append("CSV is not valid UTF-8. Save data/my_examples.csv as UTF-8.")
        return [], errors

    # Keep quoted newlines. splitlines() would drop them and change user answers.
    reader = csv.DictReader(io.StringIO(text, newline=""))
    if reader.fieldnames is None:
        errors.append("CSV has no header. First line must be: question,answer")
        return [], errors
    fields = [name.strip().lower() for name in reader.fieldnames]
    if fields[:2] != ["question", "answer"] and set(fields) != {"question", "answer"}:
        errors.append("CSV columns must be question,answer")
        return [], errors

    seen: set[str] = set()
    for line_no, rec in enumerate(reader, start=2):
        question = (rec.get("question") or rec.get("Question") or "").strip()
        answer = (rec.get("answer") or rec.get("Answer") or "").strip()
        if not question and not answer:
            continue
        if not question or not answer:
            errors.append(f"line {line_no}: question or answer is empty")
            continue
        key = norm(question)
        if key in seen:
            errors.append(f"line {line_no}: duplicate question skipped")
            continue
        seen.add(key)
        if answer == question:
            errors.append(f"line {line_no}: answer copies the question; left unchanged, please check")
        if len(answer) < 2:
            errors.append(f"line {line_no}: answer is very short; left unchanged, please check")
        rows.append(
            {
                "id": f"user:{line_no}",
                "source": "user",
                "lang": "und",
                "messages": [
                    {"role": "system", "content": SYSTEM},
                    {"role": "user", "content": question},
                    {"role": "assistant", "content": answer},
                ],
            }
        )
    return rows, errors


def dedupe(rows: list[dict]) -> tuple[list[dict], int]:
    kept: list[dict] = []
    seen: set[str] = set()
    dropped = 0
    for row in rows:
        key = f"{norm(first_user(row))}||{norm(last_assistant(row))}"
        if key in seen:
            dropped += 1
            continue
        seen.add(key)
        kept.append(row)
    return kept, dropped


def main() -> None:
    ensure_inputs()
    licensed = read_jsonl(PROCESSED / "licensed.jsonl")
    eval_ids = {row["id"] for row in read_jsonl(EVAL / "eval_full.jsonl")}
    licensed = [row for row in licensed if row["id"] not in eval_ids]
    user_rows, csv_errors = load_user_csv()
    combined, dropped = dedupe([*user_rows, *licensed])

    rng = random.Random(42)
    rng.shuffle(combined)
    cut = max(1, int(len(combined) * 0.9)) if combined else 0
    train = combined[:cut]
    val = combined[cut:]
    write_jsonl(TRAIN_PATH, train)
    write_jsonl(VAL_PATH, val)
    shutil.copyfile(TRAIN_PATH, ROOT / "data" / "train.jsonl")
    shutil.copyfile(VAL_PATH, ROOT / "data" / "validation.jsonl")

    report = [
        f"user rows kept: {len(user_rows)}",
        f"licensed rows: {len(licensed)}",
        f"duplicates removed: {dropped}",
        f"train: {len(train)}",
        f"validation: {len(val)}",
        f"eval held out: {len(eval_ids)}",
        "csv notes:",
        *(csv_errors or ["none"]),
    ]
    REPORT_PATH.write_text("\n".join(report) + "\n", encoding="utf-8")
    print("\n".join(report))
    if any("not valid UTF-8" in item or "UTF-16" in item or "columns must" in item for item in csv_errors):
        raise SystemExit(1)


if __name__ == "__main__":
    main()

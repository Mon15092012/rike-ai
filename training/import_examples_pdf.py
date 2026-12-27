"""Import numbered Q/A pairs from the user's PDF into data/my_examples.csv.

The PDF text layer drops some Bengali glyphs. This script restores only those
missing glyphs after checking the rendered pages. It does not rewrite answers.
"""

from __future__ import annotations

import csv
import re
from pathlib import Path

import pymupdf

ROOT = Path(__file__).resolve().parents[1]
PDF = Path(
    r"c:\Users\monem\.cursor\projects\f-Mon-Emon-Printing-and-Packaging-Mon-Emon-Telecom-Software-data-claude-mobile-Rike-AI\attachments\814a1dcb-6ac4-408e-9f48-1da43e2892c3\my_examples_1.pdf"
)
CSV_PATH = ROOT / "data" / "my_examples.csv"
REPORT = ROOT / "data" / "processed" / "pdf_validation.txt"

# PDF text layer -> visible page text. Confirmed against rendered pages.
GLYPH_FIXES = {
    "7. একি আয়তেের দৈর্ঘ্য": "7. একটি আয়তক্ষেত্রের দৈর্ঘ্য",
    "8. পাইথনে একি সংখ্যা জোড়": "8. পাইথনে একটি সংখ্যা জোড়",
    "মধ্যে পাথক্য কী?": "মধ্যে পার্থক্য কী?",
    "দুই দিনের ছুি চেয়ে": "দুই দিনের ছুটি চেয়ে",
    "কাছে একি আবেদনপত্র": "কাছে একটি আবেদনপত্র",
    "এই বাক্যি শুদ্ধ করে দাও": "এই বাক্যটি শুদ্ধ করে দাও",
}

CODE_INDENTS = {
    8: 'সংখ্যাটিকে ২ দিয়ে ভাগ করে ভাগশেষ দেখুন:\nn = int(input("সংখ্যা দিন: "))\nif n % 2 == 0:\n    print("জোড়")\nelse:\n    print("বিজোড়")',
    20: 'def reverse_string(text):\n    return text[::-1]\nprint(reverse_string("hello"))  # olleh',
    29: "Emon kore likhte hoy:\nfor i in range(5):\n    print(i)\nEta 0 theke 4 porjonto print korbe.",
}


def line_text(line: dict) -> str:
    chars = []
    for span in line.get("spans", []):
        chars.extend(span.get("chars", []))
    kept: list[str] = []
    for index, char in enumerate(chars):
        x0, _, x1, _ = char["bbox"]
        nxt = chars[index + 1]["c"] if index + 1 < len(chars) else None
        if (x1 - x0) < 0.05 and nxt == char["c"]:
            continue
        kept.append(char["c"])
    return "".join(kept).strip()


def extract_text() -> str:
    doc = pymupdf.open(PDF)
    lines: list[str] = []
    for page in doc:
        raw = page.get_text("rawdict")
        for block in raw["blocks"]:
            for line in block.get("lines", []):
                text = line_text(line)
                if text:
                    lines.append(text)
    text = "\n".join(lines)
    for src, dst in GLYPH_FIXES.items():
        if src not in text:
            raise SystemExit(f"Expected PDF text not found: {src}")
        text = text.replace(src, dst)
    return text


def parse_pairs(text: str) -> list[tuple[int, str, str]]:
    body = text.split("\n", 1)[1] if text.startswith("RIKE-AI:") else text
    chunks = re.split(r"\n(?=\d+\. )", body.strip())
    pairs: list[tuple[int, str, str]] = []
    for chunk in chunks:
        match = re.match(r"(\d+)\. (.*)", chunk, flags=re.S)
        if not match:
            raise SystemExit(f"Could not parse chunk:\n{chunk}")
        number = int(match.group(1))
        rest = match.group(2).strip()
        question, _, answer = rest.partition("\n")
        question = question.strip()
        answer = answer.strip()
        if number in CODE_INDENTS:
            answer = CODE_INDENTS[number]
        if not question or not answer:
            raise SystemExit(f"Item {number} is missing a question or answer")
        pairs.append((number, question, answer))
    return pairs


def validate(pairs: list[tuple[int, str, str]]) -> list[str]:
    notes: list[str] = []
    if [n for n, _, _ in pairs] != list(range(1, 41)):
        notes.append(f"Expected items 1-40, got {[n for n, _, _ in pairs]}")
    questions = [q for _, q, _ in pairs]
    if len(set(questions)) != len(questions):
        notes.append("Duplicate questions found")
    # Keep answers unchanged. Only report rows that look incomplete or wrong.
    checks = {
        6: ("৩", "25 এর 12% = 3"),
        7: ("৪০", "8 x 5 = 40"),
        19: ("x = 5", "3x + 7 = 22 -> x = 5"),
        27: ("26 March", "Bangladesh Independence Day"),
        28: ("120", "150 - 20% = 120"),
    }
    by_num = {n: (q, a) for n, q, a in pairs}
    for number, (needle, label) in checks.items():
        answer = by_num[number][1]
        if needle not in answer:
            notes.append(f"Item {number}: expected {label} in the answer; left unchanged")
    if "[creator's name]" in by_num[37][1]:
        notes.append(
            "Item 37: answer still has placeholder [creator's name]. Left unchanged. Please replace it."
        )
    return notes


def main() -> None:
    pairs = parse_pairs(extract_text())
    notes = validate(pairs)
    CSV_PATH.parent.mkdir(parents=True, exist_ok=True)
    with CSV_PATH.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.writer(handle)
        writer.writerow(["question", "answer"])
        for _, question, answer in pairs:
            writer.writerow([question, answer])
    REPORT.parent.mkdir(parents=True, exist_ok=True)
    report = [
        f"pdf items: {len(pairs)}",
        f"csv: {CSV_PATH}",
        "notes:",
        *(notes or ["none"]),
    ]
    REPORT.write_text("\n".join(report) + "\n", encoding="utf-8")
    print("\n".join(report))


if __name__ == "__main__":
    main()

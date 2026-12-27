"""Measure Bengali corpus coverage from local files only.

Writes data/bengali_corpus_assessment.json. Does not download data and does
not call a model.
"""

from __future__ import annotations

import csv
import json
import re
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TRAIN = ROOT / "data" / "train.jsonl"
VAL = ROOT / "data" / "validation.jsonl"
CSV_PATH = ROOT / "data" / "my_examples.csv"
INVENTORY = ROOT / "data" / "dataset_inventory.json"
OUT = ROOT / "data" / "bengali_corpus_assessment.json"

BENGALI_SCRIPT = re.compile(r"[\u0980-\u09FF]")
LATIN = re.compile(r"[A-Za-z]")
BENGALI_DIGIT = re.compile(r"[\u09E6-\u09EF]")
ASCII_DIGIT = re.compile(r"[0-9]")
BENGALI_TOKEN = re.compile(r"[\u0980-\u09FF]+")
REGION_KEYS = ("dialect", "region", "locale", "variety")

FORMAL_MARKERS = ("আপনি", "আপনার", "আপনাকে", "আপনাদের")
INFORMAL_TUMI = ("তুমি", "তোমার", "তোমাকে", "তোমাদের")
INFORMAL_TUI = ("তুই", "তোর", "তোকে", "তোরা")
SPELLING_PAIRS = (
    ("হয়েছে", "হয়েছে"),
    ("কি", "কী"),
    ("করেছে", "করছে"),
    ("বাংলা", "বাঙলা"),
)

SOURCE_DOMAIN = {
    "bquad": "reading_qa",
    "banglaquad": "reading_qa",
    "tydiqa": "reading_qa",
    "oasst2": "chat",
    "aya": "instruction",
    "user": "owner_examples",
    "dolly": "instruction_en",
    "gsm8k": "math_en",
    "mbpp": "code_en",
}


def row_text(row: dict) -> str:
    parts: list[str] = []
    for message in row.get("messages") or []:
        if message.get("role") == "system":
            continue
        parts.append(str(message.get("content") or ""))
    return "\n".join(parts)


def script_class(text: str) -> str:
    has_bn = bool(BENGALI_SCRIPT.search(text))
    has_latin = bool(LATIN.search(text))
    if has_bn and has_latin:
        return "mixed_script"
    if has_bn:
        return "bengali_script"
    if has_latin:
        return "latin_script"
    return "other_script"


def count_markers(text: str, markers: tuple[str, ...]) -> bool:
    return any(marker in text for marker in markers)


def load_jsonl(path: Path) -> list[dict]:
    rows: list[dict] = []
    with path.open(encoding="utf-8") as handle:
        for line in handle:
            if line.strip():
                rows.append(json.loads(line))
    return rows


def measure_split(rows: list[dict]) -> dict:
    lang_counts: Counter[str] = Counter()
    source_counts: Counter[str] = Counter()
    bn_source_counts: Counter[str] = Counter()
    script_counts: Counter[str] = Counter()
    bn_script_counts: Counter[str] = Counter()
    domain_counts: Counter[str] = Counter()
    region_labeled = 0
    formal = 0
    informal_tumi = 0
    informal_tui = 0
    bengali_digits = 0
    ascii_digits_in_bn = 0
    spelling = {
        f"{left}|{right}": {"left_rows": 0, "right_rows": 0, "left_tokens": 0, "right_tokens": 0}
        for left, right in SPELLING_PAIRS
    }

    for row in rows:
        lang = str(row.get("lang") or "<missing>")
        source = str(row.get("source") or "<missing>")
        text = row_text(row)
        klass = script_class(text)
        lang_counts[lang] += 1
        source_counts[source] += 1
        script_counts[klass] += 1
        if any(key in row for key in REGION_KEYS):
            region_labeled += 1
        if lang == "bn":
            bn_source_counts[source] += 1
            bn_script_counts[klass] += 1
            domain_counts[SOURCE_DOMAIN.get(source, "other")] += 1
            if count_markers(text, FORMAL_MARKERS):
                formal += 1
            if count_markers(text, INFORMAL_TUMI):
                informal_tumi += 1
            if count_markers(text, INFORMAL_TUI):
                informal_tui += 1
            if BENGALI_DIGIT.search(text):
                bengali_digits += 1
            if ASCII_DIGIT.search(text):
                ascii_digits_in_bn += 1
            tokens = BENGALI_TOKEN.findall(text)
            token_counts = Counter(tokens)
            for left, right in SPELLING_PAIRS:
                key = f"{left}|{right}"
                if token_counts[left]:
                    spelling[key]["left_rows"] += 1
                    spelling[key]["left_tokens"] += token_counts[left]
                if token_counts[right]:
                    spelling[key]["right_rows"] += 1
                    spelling[key]["right_tokens"] += token_counts[right]

    bn_rows = lang_counts.get("bn", 0)
    return {
        "rows": len(rows),
        "lang_counts": dict(sorted(lang_counts.items())),
        "source_counts": dict(sorted(source_counts.items())),
        "bn_rows": bn_rows,
        "bn_source_counts": dict(sorted(bn_source_counts.items())),
        "script_counts": dict(sorted(script_counts.items())),
        "bn_script_counts": dict(sorted(bn_script_counts.items())),
        "bn_domain_counts": dict(sorted(domain_counts.items())),
        "region_labeled_rows": region_labeled,
        "bn_formal_marker_rows": formal,
        "bn_informal_tumi_rows": informal_tumi,
        "bn_informal_tui_rows": informal_tui,
        "bn_bengali_digit_rows": bengali_digits,
        "bn_ascii_digit_rows": ascii_digits_in_bn,
        "bn_spelling_pair_row_counts": spelling,
        "bn_code_switch_rows": bn_script_counts.get("mixed_script", 0),
        "bn_latin_only_rows": bn_script_counts.get("latin_script", 0),
        "bn_bengali_script_only_rows": bn_script_counts.get("bengali_script", 0),
    }


def measure_csv(path: Path) -> dict:
    with path.open(encoding="utf-8", newline="") as handle:
        rows = list(csv.DictReader(handle))
    script_counts: Counter[str] = Counter()
    formal = 0
    informal_tumi = 0
    informal_tui = 0
    banglish = 0
    bengali_script_rows = 0
    english_latin = 0
    followup_like = 0
    followup_markers = (
        "আরেকটু",
        "আরো",
        "Aro",
        "Tarpor",
        "Can you make that shorter?",
        "What about the second one?",
        "It's not working.",
    )
    for row in rows:
        text = f"{row.get('question') or ''}\n{row.get('answer') or ''}"
        klass = script_class(text)
        script_counts[klass] += 1
        if klass in {"bengali_script", "mixed_script"}:
            bengali_script_rows += 1
        if klass == "latin_script":
            english_latin += 1
            banglish += 1
        if count_markers(text, FORMAL_MARKERS):
            formal += 1
        if count_markers(text, INFORMAL_TUMI):
            informal_tumi += 1
        if count_markers(text, INFORMAL_TUI):
            informal_tui += 1
        if any(marker in text for marker in followup_markers):
            followup_like += 1
    return {
        "rows": len(rows),
        "script_counts": dict(sorted(script_counts.items())),
        "bengali_script_rows": bengali_script_rows,
        "latin_script_rows": english_latin,
        "latin_script_rows_note": (
            "Latin-script CSV rows include English and Banglish. "
            "This count does not separate those two classes."
        ),
        "formal_marker_rows": formal,
        "informal_tumi_rows": informal_tumi,
        "informal_tui_rows": informal_tui,
        "followup_marker_rows": followup_like,
        "region_labeled_rows": 0,
    }


def main() -> None:
    if not TRAIN.exists() or not VAL.exists():
        raise SystemExit("Missing data/train.jsonl or data/validation.jsonl")
    inventory = json.loads(INVENTORY.read_text(encoding="utf-8"))
    used_bn = inventory["domain_coverage"]["bengali"]["used_source_ids"]
    excluded = [
        source["id"]
        for source in inventory["sources"]
        if source["status"] == "excluded"
    ]
    train = measure_split(load_jsonl(TRAIN))
    validation = measure_split(load_jsonl(VAL))
    csv_stats = measure_csv(CSV_PATH)
    report = {
        "project": "RIKE-AI",
        "step": 30,
        "measured_at_date": "2026-12-28",
        "method": (
            "Local file scan of train, validation, user CSV, and inventory. "
            "System prompts are ignored. No model is called."
        ),
        "axes": {
            "standard_bengali": {
                "status": "measured",
                "train_bn_rows": train["bn_rows"],
                "validation_bn_rows": validation["bn_rows"],
                "train_bn_bengali_script_only_rows": train["bn_bengali_script_only_rows"],
                "note": "bn label plus Bengali-script user CSV rows. Not a quality grade.",
            },
            "regional_variation": {
                "status": "unmeasured",
                "train_region_labeled_rows": train["region_labeled_rows"],
                "validation_region_labeled_rows": validation["region_labeled_rows"],
                "csv_region_labeled_rows": csv_stats["region_labeled_rows"],
                "note": (
                    "No dialect or region field is present. "
                    "Regional coverage is not claimed."
                ),
            },
            "spelling_variation": {
                "status": "partial_surface_count",
                "train_pair_row_counts": train["bn_spelling_pair_row_counts"],
                "validation_pair_row_counts": validation["bn_spelling_pair_row_counts"],
                "note": (
                    "Counts whole Bengali tokens for recorded spelling pairs. "
                    "This is not a full spelling inventory."
                ),
            },
            "transliteration": {
                "status": "measured_proxy",
                "train_bn_latin_only_rows": train["bn_latin_only_rows"],
                "validation_bn_latin_only_rows": validation["bn_latin_only_rows"],
                "csv_latin_script_rows": csv_stats["latin_script_rows"],
                "note": (
                    "bn rows with Latin script and no Bengali script, plus "
                    "Latin-script user CSV rows. CSV Latin rows mix English and Banglish."
                ),
            },
            "code_switching": {
                "status": "measured",
                "train_bn_mixed_script_rows": train["bn_code_switch_rows"],
                "validation_bn_mixed_script_rows": validation["bn_code_switch_rows"],
                "csv_mixed_script_rows": csv_stats["script_counts"].get("mixed_script", 0),
                "note": "Rows with both Bengali script and Latin letters.",
            },
            "registers": {
                "status": "partial_marker_count",
                "train_formal_marker_rows": train["bn_formal_marker_rows"],
                "train_informal_tumi_rows": train["bn_informal_tumi_rows"],
                "train_informal_tui_rows": train["bn_informal_tui_rows"],
                "validation_formal_marker_rows": validation["bn_formal_marker_rows"],
                "validation_informal_tumi_rows": validation["bn_informal_tumi_rows"],
                "validation_informal_tui_rows": validation["bn_informal_tui_rows"],
                "csv_formal_marker_rows": csv_stats["formal_marker_rows"],
                "csv_informal_tumi_rows": csv_stats["informal_tumi_rows"],
                "csv_informal_tui_rows": csv_stats["informal_tui_rows"],
                "note": (
                    "Counts rows with recorded pronouns. "
                    "This is not a full formal/informal register label."
                ),
            },
            "domain_diversity": {
                "status": "measured_by_source",
                "train_bn_domain_counts": train["bn_domain_counts"],
                "validation_bn_domain_counts": validation["bn_domain_counts"],
                "note": (
                    "Domains come from source labels. "
                    "No separate topic taxonomy is present on train rows."
                ),
            },
        },
        "train": train,
        "validation": validation,
        "user_csv": csv_stats,
        "inventory_used_bengali_source_ids": used_bn,
        "inventory_excluded_source_ids": excluded,
        "bengali_digit_coverage": {
            "train_bn_bengali_digit_rows": train["bn_bengali_digit_rows"],
            "train_bn_ascii_digit_rows": train["bn_ascii_digit_rows"],
        },
        "gaps": [
            "Regional variation is unmeasured because no dialect or region label exists.",
            "Bengali chat is small: train OASST2 bn rows are "
            + str(train["bn_source_counts"].get("oasst2", 0))
            + ".",
            "bn-labeled train rows with Latin script and no Bengali script: "
            + str(train["bn_latin_only_rows"])
            + ".",
            "User CSV Latin-script rows mix English and Banglish; the split is not fully labeled.",
            "User train rows use lang und, so they are not inside the bn row count.",
            "Reading QA dominates bn train rows.",
            "No bn math or bn code source is in the train file.",
            "Register coverage is a pronoun-marker count, not a full register label.",
            "Spelling coverage is four token pairs, not a full spelling inventory.",
        ],
        "improvement_plan": {
            "allowed": [
                "Collect more owner-written rows in data/my_examples.csv for Banglish, typos, follow-ups, and registers.",
                "Add a new Bengali source only after inventory fields and a clear license are recorded.",
                "Keep excluded and unclear-rights sources out of training.",
                "Do not write replacement answers with a model.",
            ],
            "forbidden_source_ids": excluded,
            "forbidden_methods": [
                "model-written answers",
                "machine-translated answers",
                "unclear-rights sources",
                "non-commercial sources",
            ],
        },
    }
    OUT.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"wrote {OUT.relative_to(ROOT)}")
    print(f"train rows {train['rows']} bn {train['bn_rows']}")
    print(f"validation rows {validation['rows']} bn {validation['bn_rows']}")
    print(f"csv rows {csv_stats['rows']}")
    print(f"train bn sources {train['bn_source_counts']}")
    print(f"train bn scripts {train['bn_script_counts']}")
    print(f"region labeled train {train['region_labeled_rows']}")
    print(f"csv scripts {csv_stats['script_counts']}")


if __name__ == "__main__":
    main()

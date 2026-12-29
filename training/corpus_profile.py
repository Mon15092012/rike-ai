"""Profile local approved Bengali/English training corpora using aggregates only."""

from __future__ import annotations

import csv
import hashlib
import json
import re
import time
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SPLITS = {
    "train": ROOT / "data/train.jsonl",
    "validation": ROOT / "data/validation.jsonl",
    "test": ROOT / "data/eval/eval_full.jsonl",
}
CSV_PATH = ROOT / "data/my_examples.csv"
INVENTORY_PATH = ROOT / "data/dataset_inventory.json"
OUT = ROOT / "data/eval/bengali_english_corpus_profile.json"
BN = re.compile(r"[\u0980-\u09ff]")
LATIN = re.compile(r"[A-Za-z]")
BN_TOKEN = re.compile(r"[\u0980-\u09ff]+")
CODE_SYNTAX = re.compile(r"(?:```|\bdef\s+\w+\s*\(|\bclass\s+\w+\s*[:({]|=>|\bSELECT\b.+\bFROM\b|\bimport\s+\w+)", re.I)
TECH_TERMS = (
    "api", "json", "http", "https", "utf-8", "unicode", "database", "sql", "python",
    "javascript", "typescript", "regex", "algorithm", "function", "class", "server",
    "network", "tokenizer", "model", "gpu", "cache", "ডাটাবেস", "প্রোগ্রাম", "কোড",
    "অ্যালগরিদম", "সার্ভার", "নেটওয়ার্ক",
)
SPELLING_PAIRS = (("হয়েছে", "হয়েছে"), ("কি", "কী"), ("করেছে", "করছে"), ("বাংলা", "বাঙলা"))


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def row_text(row: dict) -> str:
    return "\n".join(
        str(message.get("content") or "")
        for message in row.get("messages", [])
        if isinstance(message, dict) and message.get("role") != "system"
    )


def script_class(text: str) -> str:
    bengali, latin = bool(BN.search(text)), bool(LATIN.search(text))
    if bengali and latin:
        return "mixed_bengali_latin"
    if bengali:
        return "bengali_only"
    if latin:
        return "latin_only"
    return "other"


def measure_rows(rows: list[dict], inventory_sources: dict[str, dict]) -> dict:
    langs, sources, scripts = Counter(), Counter(), Counter()
    by_lang_script: dict[str, Counter] = defaultdict(Counter)
    by_source: dict[str, Counter] = defaultdict(Counter)
    domains = Counter()
    totals = Counter()
    spelling = {f"{a}|{b}": {"left_tokens": 0, "right_tokens": 0, "rows_with_either": 0} for a, b in SPELLING_PAIRS}
    term_rows = Counter()
    for row in rows:
        text = row_text(row)
        lang, source = str(row.get("lang") or "<missing>"), str(row.get("source") or "<missing>")
        script = script_class(text)
        langs[lang] += 1
        sources[source] += 1
        scripts[script] += 1
        by_lang_script[lang][script] += 1
        by_source[source]["rows"] += 1
        by_source[source]["chars"] += len(text)
        inventory = inventory_sources.get(source, {})
        source_domains = inventory.get("domains", [])
        for domain in source_domains:
            domains[domain] += 1
            by_source[source][f"domain:{domain}"] += 1
        bn_chars = [char for char in text if "\u0980" <= char <= "\u09ff"]
        latin_chars = [char for char in text if char.isascii() and char.isalpha()]
        marks = [char for char in bn_chars if unicodedata.category(char).startswith("M")]
        conjuncts = text.count("\u09cd")
        totals["rows"] += 1
        totals["chars"] += len(text)
        totals["utf8_bytes"] += len(text.encode("utf-8"))
        totals["bengali_script_chars"] += len(bn_chars)
        totals["latin_ascii_letters"] += len(latin_chars)
        totals["bengali_mark_codepoints"] += len(marks)
        totals["rows_with_bengali_marks"] += bool(marks)
        totals["bengali_conjunct_marker_count"] += conjuncts
        totals["rows_with_conjunct_marker"] += bool(conjuncts)
        totals["non_nfc_rows"] += unicodedata.normalize("NFC", text) != text
        totals["mixed_script_rows"] += script == "mixed_bengali_latin"
        totals["latin_only_declared_bn_rows"] += lang == "bn" and script == "latin_only"
        totals["latin_only_und_rows"] += lang == "und" and script == "latin_only"
        totals["code_syntax_proxy_rows"] += bool(CODE_SYNTAX.search(text))
        tokens = BN_TOKEN.findall(text)
        counts = Counter(tokens)
        for left, right in SPELLING_PAIRS:
            item = spelling[f"{left}|{right}"]
            item["left_tokens"] += counts[left]
            item["right_tokens"] += counts[right]
            item["rows_with_either"] += bool(counts[left] or counts[right])
        low = text.casefold()
        for term in TECH_TERMS:
            if term.casefold() in low:
                term_rows[term] += 1
                totals["technical_keyword_proxy_rows"] += 1
                break
    return {
        "totals": dict(totals), "language_rows": dict(sorted(langs.items())),
        "script_rows": dict(sorted(scripts.items())),
        "language_by_script_rows": {key: dict(sorted(val.items())) for key, val in sorted(by_lang_script.items())},
        "source_rows": dict(sorted(sources.items())),
        "domain_row_memberships_by_source_label": dict(sorted(domains.items())),
        "source_profile": {key: dict(sorted(val.items())) for key, val in sorted(by_source.items())},
        "spelling_pair_surface_counts": spelling,
        "technical_keyword_proxy_rows_by_term": dict(sorted(term_rows.items())),
        "code_syntax_proxy_note": "Regex surface indicator only; source-domain code count is reported separately.",
    }


def main() -> None:
    started = time.perf_counter()
    inventory = json.loads(INVENTORY_PATH.read_text(encoding="utf-8"))
    sources = {item["id"]: item for item in inventory["sources"]}
    splits = {}
    input_meta = {}
    for name, path in SPLITS.items():
        if not path.exists():
            if name == "test":
                continue
            raise SystemExit(f"Missing required corpus file: {path.relative_to(ROOT)}")
        with path.open("r", encoding="utf-8") as stream:
            rows = [json.loads(line) for line in stream if line.strip()]
        splits[name] = measure_rows(rows, sources)
        input_meta[name] = {"path": str(path.relative_to(ROOT)).replace("\\", "/"), "bytes": path.stat().st_size, "sha256": sha256(path)}
    with CSV_PATH.open(encoding="utf-8", newline="") as stream:
        csv_rows = list(csv.DictReader(stream))
    csv_texts = [{"lang": "und", "source": "user", "messages": [
        {"role": "user", "content": row.get("question") or ""},
        {"role": "assistant", "content": row.get("answer") or ""},
    ]} for row in csv_rows]
    user_csv = measure_rows(csv_texts, sources)
    elapsed = time.perf_counter() - started
    report = {
        "step": 35,
        "criteria": {
            "C35-01": "Record file bytes, SHA-256, row counts, text characters, and UTF-8 text bytes for present train/validation/test splits.",
            "C35-02": "Measure declared language and Bengali/Latin/mixed script counts, Bengali mark and conjunct marker counts, and NFC variation.",
            "C35-03": "Report only fixed known spelling pairs and label them partial; do not claim a complete spelling inventory.",
            "C35-04": "Measure source/domain membership and code/technical surface proxies while preserving source labels and proxy limitations.",
            "C35-05": "Use current inventory and lawful local corpus only; preserve rights caveats and report unmeasured gaps.",
            "C35-06": "Aggregate-only local scan; no model inference, hosted API, data mutation, or row-text output.",
        },
        "method": "Reads local train, validation, optional eval_full, inventory, and owner CSV. System turns excluded. Outputs aggregate counts and source hashes only.",
        "input_files": input_meta,
        "splits": splits,
        "owner_csv": {"path": str(CSV_PATH.relative_to(ROOT)).replace("\\", "/"), "bytes": CSV_PATH.stat().st_size, "sha256": sha256(CSV_PATH), **user_csv},
        "domain_semantics": "Counts are row memberships by each inventory source domain; one row can belong to more than one domain. These are source labels, not topic classification.",
        "profile_limits": [
            "Banglish cannot be cleanly separated from English in lang=und owner CSV or from English/code words inside mixed-script rows.",
            "Technical keyword and code syntax counts are surface proxies, not validated semantic or code-quality labels.",
            "Spelling variation covers four preselected Bengali token pairs only.",
            "No dialect/region labels are present; regional coverage is unmeasured.",
            "Inventory records legal review as not done and passage-rights/consent/PII caveats for several sources; this profile does not resolve them.",
        ],
        "lawful_scope": {"inventory_legal_review": inventory.get("legal_review"),
                         "included_source_ids": sorted({source for split in splits.values() for source in split["source_rows"]} | {"user"}),
                         "excluded_sources_added": False, "new_downloads": 0, "inference_calls": 0, "hosted_ai_api_calls": 0},
        "resource_record": {"elapsed_seconds": elapsed, "paid_cost": 0, "new_dependencies": 0},
    }
    OUT.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    for name, item in splits.items():
        totals = item["totals"]
        print(f"{name}: rows={totals['rows']} chars={totals['chars']} bytes={totals['utf8_bytes']} bn_marks={totals['bengali_mark_codepoints']} conjuncts={totals['bengali_conjunct_marker_count']}")
    print(f"elapsed_seconds={elapsed:.6f}; report={OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()

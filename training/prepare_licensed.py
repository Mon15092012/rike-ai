"""Convert licensed human-made sources into chat JSONL.

Writes:
  data/processed/licensed.jsonl   training pool (never includes eval items)
  data/eval/eval_full.jsonl       held-out items, never used for training
  data/eval/eval.jsonl            small fixed sample for local base-model checks
"""

from __future__ import annotations

import gzip
import hashlib
import json
from collections import defaultdict
from pathlib import Path

import pyarrow.parquet as pq

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "raw"
PROCESSED = ROOT / "data" / "processed"
EVAL = ROOT / "data" / "eval"

SYSTEM = (
    "You are RIKE-AI. Reply in the user's language: Bangla, English, mixed, or Banglish. "
    "Follow the conversation. If the request is unclear, ask a short question. "
    "If you do not know, say so. Refuse dangerous or illegal requests."
)


def chat(example_id: str, source: str, messages: list[dict[str, str]], lang: str) -> dict:
    return {
        "id": example_id,
        "source": source,
        "lang": lang,
        "messages": [{"role": "system", "content": SYSTEM}, *messages],
    }


def write_jsonl(path: Path, rows: list[dict]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="\n") as handle:
        for row in rows:
            handle.write(json.dumps(row, ensure_ascii=False) + "\n")


def hold_out(key: str, modulo: int = 25) -> bool:
    digest = hashlib.md5(key.encode("utf-8")).hexdigest()
    return int(digest[:8], 16) % modulo == 0


def load_oasst() -> tuple[list[dict], list[dict]]:
    path = RAW / "oasst2_all.messages.jsonl.gz"
    messages: list[dict] = []
    with gzip.open(path, "rt", encoding="utf-8") as handle:
        for line in handle:
            rec = json.loads(line)
            if rec.get("lang") in {"bn", "en"}:
                messages.append(rec)

    children: dict[str, list[dict]] = defaultdict(list)
    for rec in messages:
        parent = rec.get("parent_id")
        if parent:
            children[parent].append(rec)

    def usable(rec: dict) -> bool:
        if rec.get("deleted") or rec.get("synthetic"):
            return False
        if rec.get("review_result") is False:
            return False
        return bool((rec.get("text") or "").strip())

    def best_assistant(parent_id: str) -> dict | None:
        ranked = [
            child
            for child in children.get(parent_id, [])
            if usable(child) and child.get("role") == "assistant"
        ]
        if not ranked:
            return None
        ranked.sort(
            key=lambda item: (
                item.get("rank") is None,
                item.get("rank") if item.get("rank") is not None else 99,
            )
        )
        return ranked[0]

    def next_prompter(parent_id: str) -> dict | None:
        options = [
            child
            for child in children.get(parent_id, [])
            if usable(child) and child.get("role") == "prompter"
        ]
        if not options:
            return None
        options.sort(key=lambda item: item.get("created_date") or "")
        return options[0]

    train: list[dict] = []
    held: list[dict] = []
    roots = [
        rec
        for rec in messages
        if not rec.get("parent_id") and usable(rec) and rec.get("role") == "prompter"
    ]
    for root in roots:
        turns = [{"role": "user", "content": root["text"].strip()}]
        current = root
        assistant_turns = 0
        while assistant_turns < 8:
            assistant = best_assistant(current["message_id"])
            if assistant is None:
                break
            turns.append({"role": "assistant", "content": assistant["text"].strip()})
            assistant_turns += 1
            follow = next_prompter(assistant["message_id"])
            if follow is None:
                break
            turns.append({"role": "user", "content": follow["text"].strip()})
            current = follow
        if assistant_turns == 0:
            continue
        if turns[-1]["role"] != "assistant":
            turns = turns[:-1]
        if len(turns) < 2:
            continue
        example = chat(
            f"oasst2:{root['message_tree_id']}",
            "oasst2",
            turns,
            root.get("lang") or "en",
        )
        if hold_out(root["message_tree_id"]):
            held.append(example)
        else:
            train.append(example)
    return train, held


def load_dolly() -> list[dict]:
    rows: list[dict] = []
    with (RAW / "databricks-dolly-15k.jsonl").open(encoding="utf-8") as handle:
        for index, line in enumerate(handle):
            rec = json.loads(line)
            instruction = (rec.get("instruction") or "").strip()
            context = (rec.get("context") or "").strip()
            response = (rec.get("response") or "").strip()
            if not instruction or not response:
                continue
            user = instruction if not context else f"{instruction}\n\n{context}"
            rows.append(
                chat(
                    f"dolly:{index}",
                    "dolly",
                    [
                        {"role": "user", "content": user},
                        {"role": "assistant", "content": response},
                    ],
                    "en",
                )
            )
    return rows


def load_gsm8k() -> tuple[list[dict], list[dict]]:
    def read(name: str, split: str) -> list[dict]:
        rows: list[dict] = []
        with (RAW / name).open(encoding="utf-8") as handle:
            for index, line in enumerate(handle):
                rec = json.loads(line)
                question = (rec.get("question") or "").strip()
                answer = (rec.get("answer") or "").strip()
                if not question or not answer:
                    continue
                rows.append(
                    chat(
                        f"gsm8k:{split}:{index}",
                        "gsm8k",
                        [
                            {"role": "user", "content": question},
                            {"role": "assistant", "content": answer},
                        ],
                        "en",
                    )
                )
        return rows

    return read("gsm8k_train.jsonl", "train"), read("gsm8k_test.jsonl", "test")


def load_mbpp() -> tuple[list[dict], list[dict]]:
    train: list[dict] = []
    held: list[dict] = []
    with (RAW / "mbpp.jsonl").open(encoding="utf-8") as handle:
        for line in handle:
            rec = json.loads(line)
            task_id = int(rec["task_id"])
            prompt = (rec.get("text") or "").strip()
            code = (rec.get("code") or "").strip()
            if not prompt or not code:
                continue
            example = chat(
                f"mbpp:{task_id}",
                "mbpp",
                [
                    {"role": "user", "content": prompt},
                    {"role": "assistant", "content": code},
                ],
                "en",
            )
            # Official MBPP: 1-10 prompt, 11-510 test, 511-600 validation, 601-974 train.
            if 11 <= task_id <= 510:
                held.append(example)
            elif task_id >= 511:
                train.append(example)
    return train, held


def tydi_lang(example_id: str) -> str | None:
    prefix = example_id.split("-", 1)[0]
    if prefix == "bengali":
        return "bn"
    if prefix == "english":
        return "en"
    return None


def load_tydi(filename: str, split: str) -> list[dict]:
    table = pq.read_table(RAW / filename)
    rows: list[dict] = []
    for index in range(table.num_rows):
        example_id = table.column("id")[index].as_py()
        lang = tydi_lang(example_id)
        if lang is None:
            continue
        question = (table.column("question")[index].as_py() or "").strip()
        context = (table.column("context")[index].as_py() or "").strip()
        answers = table.column("answers")[index].as_py() or {}
        texts = [text.strip() for text in (answers.get("text") or []) if str(text).strip()]
        if not question or not context or not texts:
            continue
        if lang == "bn":
            user = f"প্রসঙ্গ:\n{context}\n\nপ্রশ্ন: {question}"
        else:
            user = f"Context:\n{context}\n\nQuestion: {question}"
        rows.append(
            chat(
                f"tydiqa:{split}:{example_id}",
                "tydiqa",
                [
                    {"role": "user", "content": user},
                    {"role": "assistant", "content": texts[0]},
                ],
                lang,
            )
        )
    return rows


def load_squad_bn(filename: str, source: str, split: str) -> list[dict]:
    payload = json.loads((RAW / filename).read_text(encoding="utf-8"))
    rows: list[dict] = []
    for article in payload.get("data") or []:
        for paragraph in article.get("paragraphs") or []:
            context = (paragraph.get("context") or "").strip()
            for qa in paragraph.get("qas") or []:
                if qa.get("is_impossible"):
                    continue
                question = (qa.get("question") or "").strip()
                answers = qa.get("answers") or []
                texts = [
                    str(item.get("text") or "").strip()
                    for item in answers
                    if str(item.get("text") or "").strip()
                ]
                if not question or not context or not texts:
                    continue
                qa_id = str(qa.get("id") or f"{split}:{len(rows)}")
                rows.append(
                    chat(
                        f"{source}:{split}:{qa_id}",
                        source,
                        [
                            {
                                "role": "user",
                                "content": f"প্রসঙ্গ:\n{context}\n\nপ্রশ্ন: {question}",
                            },
                            {"role": "assistant", "content": texts[0]},
                        ],
                        "bn",
                    )
                )
    return rows


def load_aya() -> tuple[list[dict], list[dict]]:
    table = pq.read_table(RAW / "aya_train.parquet")
    train: list[dict] = []
    held: list[dict] = []
    lang_map = {"ben": "bn", "eng": "en"}
    for index in range(table.num_rows):
        code = table.column("language_code")[index].as_py()
        lang = lang_map.get(code)
        if lang is None:
            continue
        # Keep only fully human original annotations. Re-annotations started
        # from automatically generated text, so they are excluded.
        if table.column("annotation_type")[index].as_py() != "original-annotations":
            continue
        prompt = (table.column("inputs")[index].as_py() or "").strip()
        answer = (table.column("targets")[index].as_py() or "").strip()
        if not prompt or not answer:
            continue
        example_id = f"aya:{lang}:{index}"
        example = chat(
            example_id,
            "aya",
            [
                {"role": "user", "content": prompt},
                {"role": "assistant", "content": answer},
            ],
            lang,
        )
        if hold_out(example_id):
            held.append(example)
        else:
            train.append(example)
    return train, held


def split_hold_out(rows: list[dict]) -> tuple[list[dict], list[dict]]:
    train: list[dict] = []
    held: list[dict] = []
    for row in rows:
        if hold_out(row["id"]):
            held.append(row)
        else:
            train.append(row)
    return train, held


def sample_eval(held: list[dict]) -> list[dict]:
    buckets: dict[str, list[dict]] = defaultdict(list)
    for row in held:
        buckets[f"{row['source']}:{row['lang']}"].append(row)
    wanted = {
        "gsm8k:en": 6,
        "mbpp:en": 4,
        "tydiqa:bn": 6,
        "tydiqa:en": 2,
        "oasst2:bn": 4,
        "oasst2:en": 4,
        "aya:bn": 4,
        "aya:en": 2,
        "banglaquad:bn": 4,
        "bquad:bn": 4,
    }
    sample: list[dict] = []
    for key, count in wanted.items():
        rows = sorted(buckets.get(key, []), key=lambda item: item["id"])
        sample.extend(rows[:count])
    return sample


def main() -> None:
    missing = [
        name
        for name in [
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
        if not (RAW / name).exists()
    ]
    if missing:
        raise SystemExit(f"Missing raw files: {', '.join(missing)}. Run python training/download_sources.py")

    oasst_train, oasst_held = load_oasst()
    gsm_train, gsm_held = load_gsm8k()
    mbpp_train, mbpp_held = load_mbpp()
    tydi_train = load_tydi("tydiqa_secondary_train.parquet", "train")
    tydi_held = load_tydi("tydiqa_secondary_validation.parquet", "validation")
    dolly = load_dolly()
    aya_train, aya_held = load_aya()
    bquad_train, bquad_held = split_hold_out(load_squad_bn("bquad.json", "bquad", "train"))
    banglaquad_train = load_squad_bn("banglaquad_train.json", "banglaquad", "train")
    banglaquad_held = load_squad_bn("banglaquad_test.json", "banglaquad", "test")

    train_pool = (
        oasst_train
        + dolly
        + gsm_train
        + mbpp_train
        + tydi_train
        + aya_train
        + bquad_train
        + banglaquad_train
    )
    held = (
        oasst_held
        + gsm_held
        + mbpp_held
        + tydi_held
        + aya_held
        + bquad_held
        + banglaquad_held
    )
    sample = sample_eval(held)

    write_jsonl(PROCESSED / "licensed.jsonl", train_pool)
    write_jsonl(EVAL / "eval_full.jsonl", held)
    write_jsonl(EVAL / "eval.jsonl", sample)

    def counts(rows: list[dict]) -> str:
        by_source: dict[str, int] = defaultdict(int)
        by_lang: dict[str, int] = defaultdict(int)
        for row in rows:
            by_source[row["source"]] += 1
            by_lang[row["lang"]] += 1
        source = ", ".join(f"{key}={value}" for key, value in sorted(by_source.items()))
        lang = ", ".join(f"{key}={value}" for key, value in sorted(by_lang.items()))
        return f"{len(rows)} | {source} | {lang}"

    print("licensed train pool:", counts(train_pool))
    print("held-out eval_full:", counts(held))
    print("local eval sample:", counts(sample))
    print("bangla_cot excluded: every downloaded record has drafted_by=claude")


if __name__ == "__main__":
    main()

"""Run the held-out eval sample against a local Ollama model.

This does not train. It only records base-model replies for later before/after.
"""

from __future__ import annotations

import json
import re
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
EVAL = ROOT / "data" / "eval" / "eval.jsonl"
OUT = ROOT / "data" / "eval" / "base_results.jsonl"
SUMMARY = ROOT / "data" / "eval" / "base_summary.txt"
OLLAMA = "http://127.0.0.1:11434/api/chat"
MODEL = "qwen2.5:1.5b"


def load_jsonl(path: Path) -> list[dict]:
    rows: list[dict] = []
    with path.open(encoding="utf-8") as handle:
        for line in handle:
            if line.strip():
                rows.append(json.loads(line))
    return rows


def gold_answer(row: dict) -> str:
    text = ""
    for message in row["messages"]:
        if message["role"] == "assistant":
            text = message["content"]
    return text


def prompt_messages(row: dict) -> list[dict]:
    messages = []
    for message in row["messages"]:
        if message["role"] == "assistant":
            break
        messages.append(message)
    return messages


def ask(messages: list[dict]) -> str:
    payload = json.dumps(
        {"model": MODEL, "messages": messages, "stream": False, "keep_alive": "30m"}
    ).encode("utf-8")
    request = urllib.request.Request(
        OLLAMA,
        data=payload,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(request, timeout=180) as response:
        body = json.loads(response.read().decode("utf-8"))
    return str((body.get("message") or {}).get("content") or "").strip()


def gsm8k_final(text: str) -> str:
    if "####" in text:
        return text.split("####")[-1].strip()
    numbers = re.findall(r"-?\d[\d,]*\.?\d*", text.replace(",", ""))
    return numbers[-1] if numbers else ""


def score(row: dict, reply: str) -> dict:
    gold = gold_answer(row)
    source = row["source"]
    result = {"exact": False, "contains": False}
    if source == "gsm8k":
        result["exact"] = gsm8k_final(reply) == gsm8k_final(gold)
        result["contains"] = result["exact"]
    elif source in {"tydiqa", "mbpp"}:
        needle = " ".join(gold.split()).lower()
        hay = " ".join(reply.split()).lower()
        result["contains"] = bool(needle) and needle in hay
        result["exact"] = hay == needle
    else:
        result["contains"] = False
        result["exact"] = False
    return result


def main() -> None:
    if not EVAL.exists():
        raise SystemExit("Missing data/eval/eval.jsonl. Run python training/build_sft_data.py first.")
    rows = load_jsonl(EVAL)
    results: list[dict] = []
    scored = 0
    hits = 0
    for index, row in enumerate(rows, start=1):
        print(f"eval {index}/{len(rows)} {row['id']}")
        try:
            reply = ask(prompt_messages(row))
            error = ""
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
            reply = ""
            error = str(exc)
        metrics = score(row, reply) if not error else {"exact": False, "contains": False}
        if row["source"] in {"gsm8k", "tydiqa", "mbpp"} and not error:
            scored += 1
            hits += int(metrics["contains"] or metrics["exact"])
        results.append(
            {
                "id": row["id"],
                "source": row["source"],
                "lang": row["lang"],
                "gold": gold_answer(row),
                "reply": reply,
                "error": error,
                **metrics,
            }
        )

    OUT.parent.mkdir(parents=True, exist_ok=True)
    with OUT.open("w", encoding="utf-8", newline="\n") as handle:
        for row in results:
            handle.write(json.dumps(row, ensure_ascii=False) + "\n")

    summary = [
        f"model: {MODEL}",
        f"items: {len(results)}",
        f"auto-scored items: {scored}",
        f"auto-score hits: {hits}",
        f"errors: {sum(1 for row in results if row['error'])}",
        "note: OASST2 replies are saved for human review; they are not auto-scored.",
        "note: this local check uses qwen2.5:1.5b, the model currently installed.",
        "note: fine-tune base remains Qwen2.5-7B-Instruct on Colab, not run yet.",
    ]
    SUMMARY.write_text("\n".join(summary) + "\n", encoding="utf-8")
    print("\n".join(summary))


if __name__ == "__main__":
    main()

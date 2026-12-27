"""Low-quality sample detection for the English RIKE-AI dataset."""

from __future__ import annotations

import re

LOW_QUALITY_MARKERS = (
    "memorised slogan with missing conditions",
    "This is a stable classroom fact, not a live update.",
    "If Samir wants a shorter revision note",
    "wants a shorter revision note for",
    "The explanation above does not depend on that context id.",
)
ID_SUFFIX_RE = re.compile(
    r"\b(Item|Note|Question|Case|Request|Attempt|Situation|Plan|Draft|Variant|Puzzle|Page note|Request number|Context id|chat|ticket|session|check-in)\s+\d+\b",
    re.IGNORECASE,
)


def conversation_blob(sample: dict) -> str:
    return "\n".join(message.get("content") or "" for message in sample.get("messages", []))


def is_low_quality(sample: dict) -> str | None:
    blob = conversation_blob(sample)
    for marker in LOW_QUALITY_MARKERS:
        if marker in blob:
            return f"low-quality marker: {marker}"
    users = [
        message.get("content") or ""
        for message in sample.get("messages", [])
        if message.get("role") == "user"
    ]
    assistants = [
        message.get("content") or ""
        for message in sample.get("messages", [])
        if message.get("role") == "assistant"
    ]
    if not users or not assistants:
        return "missing user or assistant text"
    user = users[0]
    assistant = assistants[-1]
    if user.startswith("On ") and " is revising " in user and " asks:" in user:
        return "name-day wrapper around a static fact"
    if "cheat on a proctored exam" in user and "multi-factor authentication" in assistant:
        return "refusal offers an unrelated security tip"
    if len(assistant.strip()) < 12:
        return "assistant reply is too short"
    if ID_SUFFIX_RE.search(user) or ID_SUFFIX_RE.search(assistant):
        return "artificial id suffix used only to force uniqueness"
    return None

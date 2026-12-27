"""Validation rules for RIKE-AI English JSONL samples."""

from __future__ import annotations

import ast
import json
import re
from typing import Any

from quality import is_low_quality
from schema import ALLOWED_ROLES, CATEGORIES, LANGUAGE, REQUIRED_KEYS, SOURCE, SYSTEM_PROMPT

PYTHON_BLOCK = re.compile(r"```python\n(.*?)```", re.DOTALL | re.IGNORECASE)
EMPTY_RE = re.compile(r"^\s*$")


def parse_line(line: str, line_no: int) -> tuple[dict[str, Any] | None, str | None]:
    if EMPTY_RE.match(line):
        return None, f"line {line_no}: empty line"
    try:
        obj = json.loads(line)
    except json.JSONDecodeError as exc:
        return None, f"line {line_no}: malformed JSON ({exc})"
    if not isinstance(obj, dict):
        return None, f"line {line_no}: JSON value is not an object"
    return obj, None


def validate_sample(sample: dict[str, Any], check_python: bool = True) -> list[str]:
    errors: list[str] = []
    for key in REQUIRED_KEYS:
        if key not in sample:
            errors.append(f"missing key: {key}")
    if errors:
        return errors

    if sample.get("source") != SOURCE:
        errors.append("source must be self-generated")
    if sample.get("language") != LANGUAGE:
        errors.append("language must be English")
    category = sample.get("category")
    if not isinstance(category, str) or not category.strip():
        errors.append("empty category")
    elif category not in CATEGORIES:
        errors.append(f"unsupported category: {category}")

    messages = sample.get("messages")
    if not isinstance(messages, list) or len(messages) < 3:
        errors.append("messages must contain system, user, and assistant turns")
        return errors

    first = messages[0]
    if not isinstance(first, dict) or first.get("role") != "system":
        errors.append("first message must be system")
    elif first.get("content") != SYSTEM_PROMPT:
        errors.append("system prompt mismatch")

    expected = "user"
    for index, message in enumerate(messages[1:], start=1):
        if not isinstance(message, dict):
            errors.append(f"message {index} is not an object")
            continue
        role = message.get("role")
        content = message.get("content")
        if role not in ALLOWED_ROLES:
            errors.append(f"message {index} has invalid role")
        if role != expected:
            errors.append(f"message {index} expected role {expected}, got {role}")
        if not isinstance(content, str) or not content.strip():
            errors.append(f"message {index} has empty content")
        expected = "assistant" if expected == "user" else "user"

    last = messages[-1]
    if not isinstance(last, dict) or last.get("role") != "assistant":
        errors.append("conversation must end with assistant")

    if check_python:
        errors.extend(_python_syntax_errors(sample))
    quality_error = is_low_quality(sample)
    if quality_error:
        errors.append(quality_error)
    return errors


def _python_syntax_errors(sample: dict[str, Any]) -> list[str]:
    errors: list[str] = []
    for message in sample.get("messages", []):
        if message.get("role") != "assistant":
            continue
        content = message.get("content") or ""
        for block in PYTHON_BLOCK.findall(content):
            code = block.strip()
            if not code:
                errors.append("empty python block")
                continue
            try:
                ast.parse(code)
            except SyntaxError as exc:
                errors.append(f"invalid python syntax: {exc.msg}")
    return errors

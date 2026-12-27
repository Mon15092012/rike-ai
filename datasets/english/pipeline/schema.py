"""Shared schema helpers for the RIKE-AI English dataset."""

from __future__ import annotations

from typing import Any

SYSTEM_PROMPT = "You are RIKE-AI, an AI assistant, not a human."
SOURCE = "self-generated"
LANGUAGE = "English"

REQUIRED_KEYS = ("messages", "source", "language", "category")
ALLOWED_ROLES = {"system", "user", "assistant"}

CATEGORIES = (
    "General conversation",
    "General knowledge",
    "Science",
    "Mathematics",
    "Physics",
    "Chemistry",
    "Biology",
    "Computer science",
    "Programming",
    "Software engineering",
    "Web development",
    "Backend development",
    "Frontend development",
    "Databases and SQL",
    "Artificial intelligence",
    "Machine learning",
    "Cybersecurity and defensive security",
    "History and geography",
    "Education",
    "Writing and communication",
    "Translation",
    "Business and finance education",
    "Everyday problem solving",
    "Logical reasoning",
    "Code explanation",
    "Code generation",
    "Code debugging",
    "Error analysis",
    "Multi-step instructions",
    "Multi-turn conversations",
    "Responsible refusal",
    "Uncertainty handling",
)


def make_sample(turns: list[dict[str, str]], category: str) -> dict[str, Any]:
    messages = [{"role": "system", "content": SYSTEM_PROMPT}]
    messages.extend(turns)
    return {
        "messages": messages,
        "source": SOURCE,
        "language": LANGUAGE,
        "category": category,
    }


def turn(role: str, content: str) -> dict[str, str]:
    return {"role": role, "content": content}

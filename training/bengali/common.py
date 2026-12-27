"""Shared helpers for the RIKE-AI Bengali dataset generator."""

from __future__ import annotations

from fractions import Fraction

SYSTEM = "You are RIKE-AI, an AI assistant, not a human."

_DIGITS = str.maketrans("0123456789", "০১২৩৪৫৬৭৮৯")
_EN_DIGITS = str.maketrans("০১২৩৪৫৬৭৮৯", "0123456789")


def bn(text) -> str:
    """Return text with ASCII digits converted to Bengali digits."""
    return str(text).translate(_DIGITS)


def en(text) -> str:
    return str(text).translate(_EN_DIGITS)


def n(value) -> str:
    """Format a number (int, float, Fraction) and convert digits to Bengali."""
    if isinstance(value, Fraction):
        if value.denominator == 1:
            value = int(value)
        else:
            value = float(value)
    if isinstance(value, float):
        if abs(value - round(value)) < 1e-9:
            value = int(round(value))
        else:
            value = round(value, 3)
            text = f"{value:.3f}".rstrip("0").rstrip(".")
            return bn(text)
    return bn(value)


def pick(rng, seq):
    return seq[rng.randrange(len(seq))]


def pick_many(rng, seq, k: int) -> list:
    items = list(seq)
    out = []
    for _ in range(min(k, len(items))):
        idx = rng.randrange(len(items))
        out.append(items.pop(idx))
    return out


def shuffled(rng, seq) -> list:
    items = list(seq)
    for i in range(len(items) - 1, 0, -1):
        j = rng.randrange(i + 1)
        items[i], items[j] = items[j], items[i]
    return items

"""Exact and near-duplicate detection for English JSONL samples."""

from __future__ import annotations

import hashlib
import re
from typing import Iterable

TOKEN_RE = re.compile(r"[A-Za-z0-9_]+")


def normalize_text(text: str) -> str:
    return " ".join(text.lower().split())


def conversation_text(sample: dict) -> str:
    parts = []
    for message in sample["messages"]:
        if message["role"] == "system":
            continue
        parts.append(f"{message['role']}:{message['content']}")
    return "\n".join(parts)


def user_text(sample: dict) -> str:
    parts = [
        message["content"]
        for message in sample["messages"]
        if message["role"] == "user"
    ]
    return "\n".join(parts)


def exact_hash(text: str) -> str:
    return hashlib.sha256(normalize_text(text).encode("utf-8")).hexdigest()


def tokenize(text: str) -> list[str]:
    return TOKEN_RE.findall(text.lower())


def simhash64(text: str) -> int:
    tokens = tokenize(text)
    if not tokens:
        return 0
    vector = [0] * 64
    for token in tokens:
        digest = hashlib.md5(token.encode("utf-8")).digest()
        value = int.from_bytes(digest[:8], "big")
        for bit in range(64):
            vector[bit] += 1 if (value >> bit) & 1 else -1
    fingerprint = 0
    for bit in range(64):
        if vector[bit] > 0:
            fingerprint |= 1 << bit
    return fingerprint


def hamming64(left: int, right: int) -> int:
    return (left ^ right).bit_count()


class DedupIndex:
    """In-memory exact, user-text, and SimHash near-duplicate index."""

    def __init__(self, near_hamming: int = 3) -> None:
        self.near_hamming = near_hamming
        self.exact: set[str] = set()
        self.users: set[str] = set()
        self.bands: list[dict[int, list[int]]] = [{}, {}, {}, {}]
        self.fingerprints: list[int] = []

    def add_existing(self, sample: dict) -> None:
        text = conversation_text(sample)
        user = normalize_text(user_text(sample))
        digest = exact_hash(text)
        fingerprint = simhash64(text)
        self.exact.add(digest)
        self.users.add(user)
        self._index_fingerprint(fingerprint)

    def is_duplicate(self, sample: dict) -> str | None:
        text = conversation_text(sample)
        user = normalize_text(user_text(sample))
        digest = exact_hash(text)
        if digest in self.exact:
            return "exact"
        if user in self.users:
            return "exact_user"
        fingerprint = simhash64(text)
        if self._near_fingerprint(fingerprint):
            return "near"
        return None

    def remember(self, sample: dict) -> None:
        text = conversation_text(sample)
        self.exact.add(exact_hash(text))
        self.users.add(normalize_text(user_text(sample)))
        self._index_fingerprint(simhash64(text))

    def _index_fingerprint(self, fingerprint: int) -> None:
        index = len(self.fingerprints)
        self.fingerprints.append(fingerprint)
        for band in range(4):
            key = (fingerprint >> (band * 16)) & 0xFFFF
            self.bands[band].setdefault(key, []).append(index)

    def _near_fingerprint(self, fingerprint: int) -> bool:
        seen: set[int] = set()
        for band in range(4):
            key = (fingerprint >> (band * 16)) & 0xFFFF
            for index in self.bands[band].get(key, ()):
                if index in seen:
                    continue
                seen.add(index)
                if hamming64(fingerprint, self.fingerprints[index]) <= self.near_hamming:
                    return True
        return False

    def load_samples(self, samples: Iterable[dict]) -> int:
        count = 0
        for sample in samples:
            self.add_existing(sample)
            count += 1
        return count

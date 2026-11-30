"""
Privacy Hygiene Scrubber (Regex + Named Entity Recognition).

Scans raw AI chat transcripts for secrets, credentials, and personal identifiers
before persistence or LLM analysis, replacing matches with typed [REDACTED_*] tokens.
"""

from __future__ import annotations

import logging
import re
from dataclasses import dataclass, field
from typing import Dict, Iterable, List, Optional, Pattern, Set, Tuple

logger = logging.getLogger("interaction_ledger.scrubber")


@dataclass(frozen=True)
class RedactionRule:
    name: str
    category: str
    token: str
    pattern: Pattern[str]


@dataclass
class ScrubResult:
    text: str
    redactions_by_category: Dict[str, int] = field(default_factory=dict)
    total_redactions: int = 0
    rules_triggered: List[str] = field(default_factory=list)


DEFAULT_NER_ALLOWLIST: Set[str] = {
    "Python",
    "TypeScript",
    "JavaScript",
    "React",
    "Node",
    "PostgreSQL",
    "Postgres",
    "SQLite",
    "DuckDB",
    "FAISS",
    "ChromaDB",
    "ChatGPT",
    "OpenAI",
    "Claude",
    "Anthropic",
    "Gemini",
    "Google",
    "Docker",
    "Kubernetes",
    "Linux",
    "Windows",
    "PowerShell",
    "JSON",
    "CSV",
    "UTC",
    "ISO",
    "API",
    "REST",
    "GraphQL",
}


class PrivacyScrubber:
    """Two-stage privacy scrubber combining deterministic regex and NER PII detection."""

    def __init__(
        self,
        enable_ner: bool = True,
        spacy_model: str = "en_core_web_sm",
        allowlist: Optional[Iterable[str]] = None,
        extra_rules: Optional[List[RedactionRule]] = None,
    ) -> None:
        self.enable_ner = enable_ner
        self.allowlist: Set[str] = set(DEFAULT_NER_ALLOWLIST)
        if allowlist:
            self.allowlist.update(allowlist)

        self.rules: List[RedactionRule] = [
            RedactionRule(
                name="pem_private_key",
                category="api_key",
                token="[REDACTED_PRIVATE_KEY]",
                pattern=re.compile(
                    r"-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]+?-----END [A-Z0-9 ]*PRIVATE KEY-----",
                    re.MULTILINE,
                ),
            ),
            RedactionRule(
                name="anthropic_key",
                category="api_key",
                token="[REDACTED_API_KEY]",
                pattern=re.compile(r"\bsk-ant-[A-Za-z0-9\-_]{16,}\b"),
            ),
            RedactionRule(
                name="openai_key",
                category="api_key",
                token="[REDACTED_API_KEY]",
                pattern=re.compile(r"\bsk-(?:proj-|svcacct-)?[A-Za-z0-9\-_]{20,}\b"),
            ),
            RedactionRule(
                name="google_api_key",
                category="api_key",
                token="[REDACTED_API_KEY]",
                pattern=re.compile(r"\bAIza[0-9A-Za-z\-_]{28,}\b"),
            ),
            RedactionRule(
                name="aws_access_key",
                category="api_key",
                token="[REDACTED_AWS_KEY]",
                pattern=re.compile(r"\b(?:AKIA|ASIA)[0-9A-Z]{16}\b"),
            ),
            RedactionRule(
                name="github_token",
                category="api_key",
                token="[REDACTED_GITHUB_TOKEN]",
                pattern=re.compile(r"\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{24,}\b"),
            ),
            RedactionRule(
                name="stripe_key",
                category="api_key",
                token="[REDACTED_STRIPE_KEY]",
                pattern=re.compile(r"\b(?:sk|rk)_(?:live|test)_[0-9A-Za-z]{16,}\b"),
            ),
            RedactionRule(
                name="jwt_token",
                category="token",
                token="[REDACTED_JWT]",
                pattern=re.compile(r"\beyJ[A-Za-z0-9\-_]{10,}\.eyJ[A-Za-z0-9\-_]{10,}\.[A-Za-z0-9\-_]{10,}\b"),
            ),
            RedactionRule(
                name="bearer_token",
                category="token",
                token="Bearer [REDACTED_TOKEN]",
                pattern=re.compile(r"\bBearer\s+[A-Za-z0-9\-_\.=]{16,}\b", re.IGNORECASE),
            ),
            RedactionRule(
                name="db_connection_password",
                category="password",
                token=r"\1[REDACTED_PASSWORD]@",
                pattern=re.compile(r"([a-zA-Z0-9+]+://[^:\s/]+:)([^@\s]+)(@)"),
            ),
            RedactionRule(
                name="password_assignment",
                category="password",
                token=r"\1[REDACTED_PASSWORD]",
                pattern=re.compile(
                    r"((?:password|passwd|pwd|secret|api_secret|client_secret|db_pass)\s*[:=]\s*['\"]?)([^\s'\",;]{4,})(['\"]?)",
                    re.IGNORECASE,
                ),
            ),
            RedactionRule(
                name="email_address",
                category="email",
                token="[REDACTED_EMAIL]",
                pattern=re.compile(r"\b[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}\b"),
            ),
            RedactionRule(
                name="ssn_pattern",
                category="pii_ner",
                token="[REDACTED_SSN]",
                pattern=re.compile(r"\b\d{3}-\d{2}-\d{4}\b"),
            ),
            RedactionRule(
                name="ipv4_private_or_public",
                category="network",
                token="[REDACTED_IP]",
                pattern=re.compile(r"\b(?!(?:127\.0\.0\.1|0\.0\.0\.0)\b)(?:\d{1,3}\.){3}\d{1,3}\b"),
            ),
        ]

        if extra_rules:
            self.rules.extend(extra_rules)

        self._nlp = None
        if self.enable_ner:
            self._nlp = self._load_spacy_model(spacy_model)

        # Lightweight contextual person/entity fallback when spaCy is unavailable
        self._contextual_name_re = re.compile(
            r"\b(?:my name is|contact|signed by|reported by|author:|user:)\s+([A-Z][a-z]{1,20}\s+[A-Z][a-z]{1,20})\b"
        )

    @staticmethod
    def _load_spacy_model(model_name: str):
        try:
            import spacy  # type: ignore

            return spacy.load(model_name)
        except Exception:
            logger.info("spaCy model '%s' unavailable; using heuristic NER fallback.", model_name)
            return None

    def scrub(self, text: str) -> ScrubResult:
        if not text:
            return ScrubResult(text="")

        working = text
        counts: Dict[str, int] = {}
        triggered: List[str] = []

        # Stage 1: Deterministic regex secret & credential patterns
        for rule in self.rules:
            if rule.name == "db_connection_password":
                working, n = rule.pattern.subn(r"\1[REDACTED_PASSWORD]\3", working)
            elif rule.name == "password_assignment":
                working, n = rule.pattern.subn(r"\1[REDACTED_PASSWORD]\3", working)
            else:
                working, n = rule.pattern.subn(rule.token, working)
            if n > 0:
                counts[rule.category] = counts.get(rule.category, 0) + n
                triggered.append(rule.name)

        # Stage 2: NER PII scrubbing (spaCy when installed, contextual fallback otherwise)
        if self.enable_ner:
            working, ner_count = self._apply_ner(working)
            if ner_count > 0:
                counts["pii_ner"] = counts.get("pii_ner", 0) + ner_count
                triggered.append("ner_person_org")

        total = sum(counts.values())
        return ScrubResult(
            text=working,
            redactions_by_category=counts,
            total_redactions=total,
            rules_triggered=triggered,
        )

    def _apply_ner(self, text: str) -> Tuple[str, int]:
        if self._nlp is not None:
            doc = self._nlp(text)
            spans = [
                (ent.start_char, ent.end_char, ent.label_)
                for ent in doc.ents
                if ent.label_ in {"PERSON", "ORG", "GPE"}
                and ent.text.strip() not in self.allowlist
                and "[REDACTED" not in ent.text
            ]
            if not spans:
                return text, 0

            # Replace from right to left so character offsets remain valid
            out = text
            replaced = 0
            for start, end, label in sorted(spans, key=lambda s: s[0], reverse=True):
                token = "[REDACTED_PERSON]" if label == "PERSON" else f"[REDACTED_{label}]"
                out = out[:start] + token + out[end:]
                replaced += 1
            return out, replaced

        # Heuristic fallback when spaCy isn't installed
        replaced = 0

        def _replace_match(m: re.Match[str]) -> str:
            nonlocal replaced
            candidate = m.group(1)
            if any(part in self.allowlist for part in candidate.split()):
                return m.group(0)
            replaced += 1
            prefix = m.group(0)[: m.start(1) - m.start(0)]
            return f"{prefix}[REDACTED_PERSON]"

        out = self._contextual_name_re.sub(_replace_match, text)
        return out, replaced

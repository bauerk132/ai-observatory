"""
Phase 1: Multi-Platform Ingestion, Canonical JSON v1.0 & Atomic Deduplication.

Supports:
  - ChatGPT (conversations.json mapping tree walk from current_node -> root)
  - Claude (official conversations / projects JSON export)
  - Gemini (Google Takeout My Activity JSON & HTML)
  - Fallback (plain Markdown role headers or generic JSON dumps)
"""

from __future__ import annotations

import hashlib
import json
import logging
import os
import re
import tempfile
from abc import ABC, abstractmethod
from dataclasses import asdict, dataclass, field
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path
from typing import Any, Dict, List, Literal, Optional, Sequence, Tuple, Type

from scrubber import PrivacyScrubber

logger = logging.getLogger("interaction_ledger.ingestors")

SCHEMA_VERSION = "1.0"
PlatformType = Literal["chatgpt", "claude", "gemini", "fallback"]
RoleType = Literal["user", "assistant"]


def normalize_timestamp(raw: Any, fallback_iso: Optional[str] = None) -> str:
    """Normalize seconds, milliseconds, or ISO strings into UTC ISO-8601 ('...Z')."""
    if raw is None or raw == "":
        return fallback_iso or datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    if isinstance(raw, (int, float)):
        epoch = float(raw)
        # Safeguard: values > 1e11 are treated as milliseconds
        if epoch > 1e11:
            epoch /= 1000.0
        dt = datetime.fromtimestamp(epoch, tz=timezone.utc)
        return dt.strftime("%Y-%m-%dT%H:%M:%SZ")

    if isinstance(raw, str):
        cleaned = raw.strip()
        if cleaned.isdigit():
            return normalize_timestamp(int(cleaned), fallback_iso)
        if cleaned.endswith("Z"):
            cleaned = cleaned[:-1] + "+00:00"
        try:
            dt = datetime.fromisoformat(cleaned)
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=timezone.utc)
            else:
                dt = dt.astimezone(timezone.utc)
            return dt.strftime("%Y-%m-%dT%H:%M:%SZ")
        except ValueError:
            pass

    return fallback_iso or datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def count_code_blocks(text: str) -> int:
    return len(re.findall(r"```", text)) // 2


def count_words(text: str) -> int:
    return len(re.findall(r"\S+", text))


@dataclass
class CanonicalMessage:
    turn_index: int
    message_id: str
    role: RoleType
    timestamp: str
    content: str
    code_block_count: int
    word_count: int


@dataclass
class CanonicalConversation:
    dedup_key: str
    conversation_id: str
    content_hash: str
    platform: PlatformType
    model: str
    title: str
    created_at: str
    updated_at: str
    turn_count: int
    total_user_chars: int
    total_assistant_chars: int
    messages: List[CanonicalMessage]
    project_name: Optional[str] = None
    primary_topic: str = "general"
    redaction_summary: Dict[str, int] = field(default_factory=dict)

    @staticmethod
    def compute_content_hash(messages: Sequence[CanonicalMessage]) -> str:
        canonical_pairs = [
            {"role": m.role, "content": m.content.strip()} for m in messages
        ]
        encoded = json.dumps(canonical_pairs, ensure_ascii=False, sort_keys=True).encode("utf-8")
        return hashlib.sha256(encoded).hexdigest()

    @classmethod
    def build(
        cls,
        *,
        conversation_id: str,
        platform: PlatformType,
        model: str,
        title: str,
        created_at: str,
        updated_at: str,
        messages: List[CanonicalMessage],
        redaction_summary: Optional[Dict[str, int]] = None,
        project_name: Optional[str] = None,
    ) -> "CanonicalConversation":
        content_hash = cls.compute_content_hash(messages)
        dedup_key = f"{platform}:{conversation_id}:{content_hash[:12]}"
        total_user_chars = sum(len(m.content) for m in messages if m.role == "user")
        total_assistant_chars = sum(len(m.content) for m in messages if m.role == "assistant")
        return cls(
            dedup_key=dedup_key,
            conversation_id=conversation_id,
            content_hash=content_hash,
            platform=platform,
            model=model or "unknown",
            title=title or "Untitled Conversation",
            project_name=project_name,
            created_at=created_at,
            updated_at=updated_at,
            turn_count=len(messages),
            total_user_chars=total_user_chars,
            total_assistant_chars=total_assistant_chars,
            redaction_summary=redaction_summary or {},
            messages=messages,
        )


@dataclass
class CanonicalArchive:
    schema_version: str
    generated_at: str
    archive_stats: Dict[str, Any]
    conversations: List[CanonicalConversation]

    def to_dict(self) -> Dict[str, Any]:
        return {
            "schema_version": self.schema_version,
            "generated_at": self.generated_at,
            "archive_stats": self.archive_stats,
            "conversations": [asdict(c) for c in self.conversations],
        }


class BaseIngestor(ABC):
    platform: PlatformType

    @abstractmethod
    def can_handle(self, raw_text: str, filename: str = "") -> bool:
        raise NotImplementedError

    @abstractmethod
    def parse(
        self, raw_text: str, scrubber: Optional[PrivacyScrubber] = None
    ) -> Tuple[List[CanonicalConversation], List[Dict[str, str]]]:
        """Return (valid_conversations, quarantined_errors)."""
        raise NotImplementedError


class ChatGPTIngestor(BaseIngestor):
    """Ingests OpenAI ChatGPT conversations.json by walking current_node -> root."""

    platform: PlatformType = "chatgpt"

    def can_handle(self, raw_text: str, filename: str = "") -> bool:
        try:
            data = json.loads(raw_text)
        except json.JSONDecodeError:
            return False
        items = data if isinstance(data, list) else [data]
        return bool(items and isinstance(items[0], dict) and "mapping" in items[0])

    def parse(
        self, raw_text: str, scrubber: Optional[PrivacyScrubber] = None
    ) -> Tuple[List[CanonicalConversation], List[Dict[str, str]]]:
        scrubber = scrubber or PrivacyScrubber()
        data = json.loads(raw_text)
        items = data if isinstance(data, list) else [data]
        conversations: List[CanonicalConversation] = []
        quarantined: List[Dict[str, str]] = []

        for idx, item in enumerate(items):
            try:
                conv_id = str(item.get("id") or item.get("conversation_id") or f"chatgpt_{idx}")
                mapping: Dict[str, Any] = item.get("mapping") or {}
                current_node: Optional[str] = item.get("current_node")

                # Walk parent links from current_node to root (with cycle guard)
                ordered_nodes: List[Dict[str, Any]] = []
                visited = set()
                cursor = current_node
                while cursor and cursor in mapping and cursor not in visited:
                    visited.add(cursor)
                    node = mapping[cursor]
                    ordered_nodes.append(node)
                    cursor = node.get("parent")
                ordered_nodes.reverse()

                conv_created = normalize_timestamp(item.get("create_time"))
                conv_updated = normalize_timestamp(item.get("update_time"), conv_created)
                detected_model = str(item.get("default_model_slug") or "gpt-4o")

                messages: List[CanonicalMessage] = []
                redaction_totals: Dict[str, int] = {}

                for node in ordered_nodes:
                    msg = node.get("message")
                    if not msg:
                        continue
                    author = (msg.get("author") or {}).get("role")
                    if author not in ("user", "assistant"):
                        continue
                    if (msg.get("metadata") or {}).get("is_visually_hidden_from_conversation"):
                        continue

                    parts = (msg.get("content") or {}).get("parts") or []
                    text_parts = [
                        p if isinstance(p, str) else p.get("text", "")
                        for p in parts
                        if isinstance(p, (str, dict))
                    ]
                    raw_content = "\n".join(tp for tp in text_parts if tp).strip()
                    if not raw_content:
                        continue

                    scrub_res = scrubber.scrub(raw_content)
                    for k, v in scrub_res.redactions_by_category.items():
                        redaction_totals[k] = redaction_totals.get(k, 0) + v

                    model_slug = (msg.get("metadata") or {}).get("model_slug")
                    if model_slug and detected_model == "gpt-4o":
                        detected_model = str(model_slug)

                    turn_ts = normalize_timestamp(msg.get("create_time"), conv_created)
                    messages.append(
                        CanonicalMessage(
                            turn_index=len(messages),
                            message_id=str(msg.get("id") or f"{conv_id}_t{len(messages)}"),
                            role="user" if author == "user" else "assistant",
                            timestamp=turn_ts,
                            content=scrub_res.text,
                            code_block_count=count_code_blocks(scrub_res.text),
                            word_count=count_words(scrub_res.text),
                        )
                    )

                if not messages:
                    continue

                conversations.append(
                    CanonicalConversation.build(
                        conversation_id=conv_id,
                        platform="chatgpt",
                        model=detected_model,
                        title=str(item.get("title") or "Untitled ChatGPT Session"),
                        created_at=conv_created,
                        updated_at=conv_updated,
                        messages=messages,
                        redaction_summary=redaction_totals,
                    )
                )
            except Exception as exc:
                quarantined.append({"index": str(idx), "platform": "chatgpt", "error": str(exc)})
                logger.warning("Quarantined ChatGPT conversation index=%s: %s", idx, exc)

        return conversations, quarantined


class ClaudeIngestor(BaseIngestor):
    """Ingests Anthropic Claude conversation & project JSON exports."""

    platform: PlatformType = "claude"

    def can_handle(self, raw_text: str, filename: str = "") -> bool:
        try:
            data = json.loads(raw_text)
        except json.JSONDecodeError:
            return False
        items = data if isinstance(data, list) else data.get("conversations", [data])
        return bool(items and isinstance(items[0], dict) and "chat_messages" in items[0])

    def parse(
        self, raw_text: str, scrubber: Optional[PrivacyScrubber] = None
    ) -> Tuple[List[CanonicalConversation], List[Dict[str, str]]]:
        scrubber = scrubber or PrivacyScrubber()
        data = json.loads(raw_text)
        items = data if isinstance(data, list) else data.get("conversations", [data])
        conversations: List[CanonicalConversation] = []
        quarantined: List[Dict[str, str]] = []

        for idx, item in enumerate(items):
            try:
                conv_id = str(item.get("uuid") or item.get("id") or f"claude_{idx}")
                conv_created = normalize_timestamp(item.get("created_at"))
                conv_updated = normalize_timestamp(item.get("updated_at"), conv_created)
                raw_msgs = item.get("chat_messages") or []

                messages: List[CanonicalMessage] = []
                redaction_totals: Dict[str, int] = {}

                for m_idx, msg in enumerate(raw_msgs):
                    sender = str(msg.get("sender") or "").lower()
                    if sender not in ("human", "user", "assistant"):
                        continue
                    role: RoleType = "user" if sender in ("human", "user") else "assistant"

                    content_str = msg.get("text") or ""
                    if not content_str and isinstance(msg.get("content"), list):
                        content_str = "\n".join(
                            blk.get("text", "")
                            for blk in msg["content"]
                            if isinstance(blk, dict) and blk.get("type") == "text"
                        )
                    content_str = content_str.strip()
                    if not content_str:
                        continue

                    scrub_res = scrubber.scrub(content_str)
                    for k, v in scrub_res.redactions_by_category.items():
                        redaction_totals[k] = redaction_totals.get(k, 0) + v

                    turn_ts = normalize_timestamp(msg.get("created_at"), conv_created)
                    messages.append(
                        CanonicalMessage(
                            turn_index=len(messages),
                            message_id=str(msg.get("uuid") or f"{conv_id}_t{m_idx}"),
                            role=role,
                            timestamp=turn_ts,
                            content=scrub_res.text,
                            code_block_count=count_code_blocks(scrub_res.text),
                            word_count=count_words(scrub_res.text),
                        )
                    )

                if not messages:
                    continue

                conversations.append(
                    CanonicalConversation.build(
                        conversation_id=conv_id,
                        platform="claude",
                        model=str(item.get("model") or "claude-3.5-sonnet"),
                        title=str(item.get("name") or "Untitled Claude Session"),
                        project_name=item.get("project_name"),
                        created_at=conv_created,
                        updated_at=conv_updated,
                        messages=messages,
                        redaction_summary=redaction_totals,
                    )
                )
            except Exception as exc:
                quarantined.append({"index": str(idx), "platform": "claude", "error": str(exc)})
                logger.warning("Quarantined Claude conversation index=%s: %s", idx, exc)

        return conversations, quarantined


class _TakeoutHTMLParser(HTMLParser):
    """Zero-dependency parser for Google Takeout Gemini Apps MyActivity.html."""

    def __init__(self) -> None:
        super().__init__()
        self.cells: List[str] = []
        self._capture = False
        self._buf: List[str] = []

    def handle_starttag(self, tag: str, attrs: List[Tuple[str, Optional[str]]]) -> None:
        attr_map = dict(attrs)
        cls_val = attr_map.get("class") or ""
        if tag == "div" and "content-cell" in cls_val:
            self._capture = True
            self._buf = []

    def handle_endtag(self, tag: str) -> None:
        if tag == "div" and self._capture:
            text = " ".join("".join(self._buf).split())
            if text:
                self.cells.append(text)
            self._capture = False

    def handle_data(self, data: str) -> None:
        if self._capture:
            self._buf.append(data)


class GeminiIngestor(BaseIngestor):
    """Ingests Google Takeout Gemini Apps JSON or HTML activity exports."""

    platform: PlatformType = "gemini"

    def can_handle(self, raw_text: str, filename: str = "") -> bool:
        if "gemini" in filename.lower() and filename.lower().endswith((".html", ".json")):
            return True
        stripped = raw_text.lstrip()
        if stripped.startswith("<") and ("Gemini Apps" in raw_text or "Prompted" in raw_text):
            return True
        try:
            data = json.loads(raw_text)
            items = data if isinstance(data, list) else []
            return bool(items and isinstance(items[0], dict) and ("Prompted" in str(items[0].get("title", "")) or "Gemini" in str(items[0].get("header", ""))))
        except json.JSONDecodeError:
            return False

    def parse(
        self, raw_text: str, scrubber: Optional[PrivacyScrubber] = None
    ) -> Tuple[List[CanonicalConversation], List[Dict[str, str]]]:
        scrubber = scrubber or PrivacyScrubber()
        conversations: List[CanonicalConversation] = []
        quarantined: List[Dict[str, str]] = []

        stripped = raw_text.lstrip()
        if stripped.startswith("<"):
            parser = _TakeoutHTMLParser()
            parser.feed(raw_text)
            for idx, cell_text in enumerate(parser.cells):
                if "Prompted" not in cell_text:
                    continue
                try:
                    prompt_part = cell_text.split("Prompted", 1)[1].strip()
                    ts = normalize_timestamp(None)
                    scrub_res = scrubber.scrub(prompt_part)
                    conv_id = "gemini_html_" + hashlib.sha256(prompt_part.encode("utf-8")).hexdigest()[:12]
                    msg = CanonicalMessage(
                        turn_index=0,
                        message_id=f"{conv_id}_t0",
                        role="user",
                        timestamp=ts,
                        content=scrub_res.text,
                        code_block_count=count_code_blocks(scrub_res.text),
                        word_count=count_words(scrub_res.text),
                    )
                    conversations.append(
                        CanonicalConversation.build(
                            conversation_id=conv_id,
                            platform="gemini",
                            model="gemini-takeout",
                            title=scrub_res.text[:64],
                            created_at=ts,
                            updated_at=ts,
                            messages=[msg],
                            redaction_summary=scrub_res.redactions_by_category,
                        )
                    )
                except Exception as exc:
                    quarantined.append({"index": str(idx), "platform": "gemini_html", "error": str(exc)})
            return conversations, quarantined

        # JSON Takeout format
        data = json.loads(raw_text)
        items = data if isinstance(data, list) else [data]
        for idx, item in enumerate(items):
            try:
                title_raw = str(item.get("title") or "")
                prompt_text = re.sub(r"^Prompted\s+", "", title_raw).strip()
                response_text = str(item.get("response") or item.get("subtitles", [{}])[0].get("name", "") if isinstance(item.get("subtitles"), list) and item.get("subtitles") else "").strip()
                ts = normalize_timestamp(item.get("time"))
                conv_id = "gemini_" + hashlib.sha256(f"{ts}:{prompt_text}".encode("utf-8")).hexdigest()[:12]

                msgs: List[CanonicalMessage] = []
                redaction_totals: Dict[str, int] = {}

                if prompt_text:
                    s_user = scrubber.scrub(prompt_text)
                    for k, v in s_user.redactions_by_category.items():
                        redaction_totals[k] = redaction_totals.get(k, 0) + v
                    msgs.append(
                        CanonicalMessage(
                            turn_index=0,
                            message_id=f"{conv_id}_t0",
                            role="user",
                            timestamp=ts,
                            content=s_user.text,
                            code_block_count=count_code_blocks(s_user.text),
                            word_count=count_words(s_user.text),
                        )
                    )
                if response_text:
                    s_asst = scrubber.scrub(response_text)
                    for k, v in s_asst.redactions_by_category.items():
                        redaction_totals[k] = redaction_totals.get(k, 0) + v
                    msgs.append(
                        CanonicalMessage(
                            turn_index=len(msgs),
                            message_id=f"{conv_id}_t{len(msgs)}",
                            role="assistant",
                            timestamp=ts,
                            content=s_asst.text,
                            code_block_count=count_code_blocks(s_asst.text),
                            word_count=count_words(s_asst.text),
                        )
                    )
                if msgs:
                    conversations.append(
                        CanonicalConversation.build(
                            conversation_id=conv_id,
                            platform="gemini",
                            model=str(item.get("model") or "gemini-apps"),
                            title=msgs[0].content[:64],
                            created_at=ts,
                            updated_at=ts,
                            messages=msgs,
                            redaction_summary=redaction_totals,
                        )
                    )
            except Exception as exc:
                quarantined.append({"index": str(idx), "platform": "gemini_json", "error": str(exc)})
        return conversations, quarantined


class FallbackIngestor(BaseIngestor):
    """Fallback ingestor for plain Markdown transcripts or generic JSON message arrays."""

    platform: PlatformType = "fallback"

    def can_handle(self, raw_text: str, filename: str = "") -> bool:
        return bool(raw_text.strip())

    def parse(
        self, raw_text: str, scrubber: Optional[PrivacyScrubber] = None
    ) -> Tuple[List[CanonicalConversation], List[Dict[str, str]]]:
        scrubber = scrubber or PrivacyScrubber()
        ts = normalize_timestamp(None)
        messages: List[CanonicalMessage] = []
        redaction_totals: Dict[str, int] = {}

        # Split Markdown headings like ### User / ### Assistant or **User:**
        pattern = re.compile(r"(?:^|\n)(?:#{1,4}\s*|\*\*)(User|Human|Assistant|Model)(?:\*\*)?:?\s*\n?", re.IGNORECASE)
        splits = pattern.split(raw_text.strip())
        if len(splits) >= 3:
            it = iter(splits[1:])
            for raw_role, body in zip(it, it):
                role: RoleType = "user" if raw_role.lower() in ("user", "human") else "assistant"
                cleaned = body.strip()
                if not cleaned:
                    continue
                scrub_res = scrubber.scrub(cleaned)
                for k, v in scrub_res.redactions_by_category.items():
                    redaction_totals[k] = redaction_totals.get(k, 0) + v
                messages.append(
                    CanonicalMessage(
                        turn_index=len(messages),
                        message_id=f"fb_t{len(messages)}",
                        role=role,
                        timestamp=ts,
                        content=scrub_res.text,
                        code_block_count=count_code_blocks(scrub_res.text),
                        word_count=count_words(scrub_res.text),
                    )
                )
        else:
            scrub_res = scrubber.scrub(raw_text.strip())
            redaction_totals = scrub_res.redactions_by_category
            messages.append(
                CanonicalMessage(
                    turn_index=0,
                    message_id="fb_t0",
                    role="user",
                    timestamp=ts,
                    content=scrub_res.text,
                    code_block_count=count_code_blocks(scrub_res.text),
                    word_count=count_words(scrub_res.text),
                )
            )

        conv_id = "fallback_" + hashlib.sha256(raw_text.encode("utf-8")).hexdigest()[:12]
        conv = CanonicalConversation.build(
            conversation_id=conv_id,
            platform="fallback",
            model="markdown-dump",
            title=messages[0].content[:64] if messages else "Markdown Transcript",
            created_at=ts,
            updated_at=ts,
            messages=messages,
            redaction_summary=redaction_totals,
        )
        return [conv], []


class IngestorRegistry:
    """Extensible registry routing exports to matching platform ingestors."""

    def __init__(self) -> None:
        self._ingestors: List[BaseIngestor] = [
            ChatGPTIngestor(),
            ClaudeIngestor(),
            GeminiIngestor(),
            FallbackIngestor(),
        ]

    def register(self, ingestor: BaseIngestor, prepend: bool = True) -> None:
        if prepend:
            self._ingestors.insert(0, ingestor)
        else:
            self._ingestors.append(ingestor)

    def ingest_text(
        self, raw_text: str, filename: str = "", scrubber: Optional[PrivacyScrubber] = None
    ) -> Tuple[List[CanonicalConversation], List[Dict[str, str]]]:
        for ingestor in self._ingestors:
            if ingestor.can_handle(raw_text, filename):
                return ingestor.parse(raw_text, scrubber=scrubber)
        return [], [{"platform": "unknown", "error": "No matching ingestor found"}]


@dataclass
class MergeReport:
    added: int = 0
    updated: int = 0
    skipped: int = 0
    quarantined: int = 0


class AtomicArchiveStore:
    """Deduplicates by (platform, conversation_id) + SHA-256 content_hash with atomic writes."""

    def __init__(self, archive_path: Path) -> None:
        self.archive_path = Path(archive_path)

    def load(self) -> Dict[str, Any]:
        if not self.archive_path.exists():
            return {
                "schema_version": SCHEMA_VERSION,
                "generated_at": normalize_timestamp(None),
                "archive_stats": {"conversation_count": 0, "turn_count": 0, "platforms": [], "redactions_applied": 0},
                "conversations": [],
            }
        with self.archive_path.open("r", encoding="utf-8") as fh:
            return json.load(fh)

    def merge_and_save(
        self,
        incoming: Sequence[CanonicalConversation],
        quarantined_count: int = 0,
    ) -> MergeReport:
        existing_data = self.load()
        index: Dict[Tuple[str, str], Dict[str, Any]] = {
            (c["platform"], c["conversation_id"]): c
            for c in existing_data.get("conversations", [])
        }

        report = MergeReport(quarantined=quarantined_count)
        for conv in incoming:
            key = (conv.platform, conv.conversation_id)
            conv_dict = asdict(conv)
            if key not in index:
                index[key] = conv_dict
                report.added += 1
            elif index[key].get("content_hash") != conv.content_hash:
                index[key] = conv_dict
                report.updated += 1
            else:
                report.skipped += 1

        merged_list = sorted(index.values(), key=lambda c: c["created_at"])
        platforms = sorted({c["platform"] for c in merged_list})
        turn_count = sum(c["turn_count"] for c in merged_list)
        redactions = sum(sum(c.get("redaction_summary", {}).values()) for c in merged_list)

        payload = {
            "schema_version": SCHEMA_VERSION,
            "generated_at": normalize_timestamp(None),
            "archive_stats": {
                "conversation_count": len(merged_list),
                "turn_count": turn_count,
                "platforms": platforms,
                "redactions_applied": redactions,
            },
            "conversations": merged_list,
        }

        self._atomic_write_json(payload)
        return report

    def _atomic_write_json(self, payload: Dict[str, Any]) -> None:
        self.archive_path.parent.mkdir(parents=True, exist_ok=True)
        fd, tmp_name = tempfile.mkstemp(
            prefix=f".{self.archive_path.name}.",
            suffix=".tmp",
            dir=str(self.archive_path.parent),
        )
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as tmp_file:
                json.dump(payload, tmp_file, ensure_ascii=False, indent=2)
                tmp_file.flush()
                os.fsync(tmp_file.fileno())
            os.replace(tmp_name, self.archive_path)
        except Exception:
            if os.path.exists(tmp_name):
                os.remove(tmp_name)
            raise

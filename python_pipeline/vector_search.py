"""
Local Vector Search for Canonical AI Conversation Archive.

Generates turn-level embeddings and stores them in a local ChromaDB or FAISS index
for offline semantic retrieval across platforms, topics, and date ranges.
"""

from __future__ import annotations

import json
import sqlite3
from abc import ABC, abstractmethod
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, List, Optional

import numpy as np


@dataclass
class TurnDocument:
    doc_id: str
    conversation_id: str
    content_hash: str
    turn_index: int
    role: str
    platform: str
    model: str
    primary_topic: str
    month: str
    timestamp: str
    title: str
    text: str


@dataclass
class SearchHit:
    doc_id: str
    conversation_id: str
    turn_index: int
    score: float
    platform: str
    title: str
    timestamp: str
    snippet: str


class VectorBackend(ABC):
    @abstractmethod
    def upsert(self, docs: List[TurnDocument], vectors: np.ndarray) -> int:
        raise NotImplementedError

    @abstractmethod
    def search(
        self, query_vec: np.ndarray, top_k: int = 10, filters: Optional[Dict[str, str]] = None
    ) -> List[SearchHit]:
        raise NotImplementedError


class ChromaVectorBackend(VectorBackend):
    """Persistent local ChromaDB vector store with native metadata filtering."""

    def __init__(self, persist_dir: Path, collection_name: str = "conversation_turns") -> None:
        import chromadb  # type: ignore

        persist_dir.mkdir(parents=True, exist_ok=True)
        self.client = chromadb.PersistentClient(path=str(persist_dir))
        self.collection = self.client.get_or_create_collection(
            name=collection_name,
            metadata={"hnsw:space": "cosine"},
        )

    def upsert(self, docs: List[TurnDocument], vectors: np.ndarray) -> int:
        if not docs:
            return 0
        self.collection.upsert(
            ids=[d.doc_id for d in docs],
            embeddings=vectors.tolist(),
            documents=[d.text for d in docs],
            metadatas=[
                {
                    "conversation_id": d.conversation_id,
                    "content_hash": d.content_hash,
                    "turn_index": d.turn_index,
                    "role": d.role,
                    "platform": d.platform,
                    "model": d.model,
                    "primary_topic": d.primary_topic,
                    "month": d.month,
                    "timestamp": d.timestamp,
                    "title": d.title,
                }
                for d in docs
            ],
        )
        return len(docs)

    def search(
        self, query_vec: np.ndarray, top_k: int = 10, filters: Optional[Dict[str, str]] = None
    ) -> List[SearchHit]:
        where = {k: v for k, v in (filters or {}).items() if v}
        res = self.collection.query(
            query_embeddings=[query_vec.tolist()],
            n_results=top_k,
            where=where if where else None,
        )
        hits: List[SearchHit] = []
        ids = res.get("ids", [[]])[0]
        docs = res.get("documents", [[]])[0]
        metas = res.get("metadatas", [[]])[0]
        dists = res.get("distances", [[]])[0]
        for doc_id, text, meta, dist in zip(ids, docs, metas, dists):
            hits.append(
                SearchHit(
                    doc_id=doc_id,
                    conversation_id=meta["conversation_id"],
                    turn_index=int(meta["turn_index"]),
                    score=round(1.0 - float(dist), 4),
                    platform=meta["platform"],
                    title=meta["title"],
                    timestamp=meta["timestamp"],
                    snippet=text[:280],
                )
            )
        return hits


class FAISSVectorBackend(VectorBackend):
    """High-speed FAISS IndexFlatIP (cosine on L2-normalized vectors) + SQLite metadata sidecar."""

    def __init__(self, index_dir: Path, dimension: int = 384) -> None:
        import faiss  # type: ignore

        self.faiss = faiss
        self.index_dir = Path(index_dir)
        self.index_dir.mkdir(parents=True, exist_ok=True)
        self.index_path = self.index_dir / "turns.faiss"
        self.db_path = self.index_dir / "metadata.sqlite3"
        self.dimension = dimension

        if self.index_path.exists():
            self.index = faiss.read_index(str(self.index_path))
        else:
            self.index = faiss.IndexFlatIP(dimension)

        self.conn = sqlite3.connect(str(self.db_path))
        self.conn.execute(
            """
            CREATE TABLE IF NOT EXISTS turn_docs (
                faiss_id INTEGER PRIMARY KEY,
                doc_id TEXT UNIQUE,
                conversation_id TEXT,
                content_hash TEXT,
                turn_index INTEGER,
                role TEXT,
                platform TEXT,
                model TEXT,
                primary_topic TEXT,
                month TEXT,
                timestamp TEXT,
                title TEXT,
                text TEXT
            )
            """
        )
        self.conn.commit()

    def upsert(self, docs: List[TurnDocument], vectors: np.ndarray) -> int:
        if not docs:
            return 0
        # Skip already-indexed identical (doc_id, content_hash)
        cur = self.conn.cursor()
        new_docs: List[TurnDocument] = []
        new_vecs: List[np.ndarray] = []
        for doc, vec in zip(docs, vectors):
            row = cur.execute(
                "SELECT content_hash FROM turn_docs WHERE doc_id = ?", (doc.doc_id,)
            ).fetchone()
            if row and row[0] == doc.content_hash:
                continue
            new_docs.append(doc)
            new_vecs.append(vec)

        if not new_docs:
            return 0

        arr = np.vstack(new_vecs).astype("float32")
        self.faiss.normalize_L2(arr)
        start_id = self.index.ntotal
        self.index.add(arr)

        for offset, doc in enumerate(new_docs):
            cur.execute(
                """
                INSERT OR REPLACE INTO turn_docs
                (faiss_id, doc_id, conversation_id, content_hash, turn_index, role, platform, model, primary_topic, month, timestamp, title, text)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    start_id + offset,
                    doc.doc_id,
                    doc.conversation_id,
                    doc.content_hash,
                    doc.turn_index,
                    doc.role,
                    doc.platform,
                    doc.model,
                    doc.primary_topic,
                    doc.month,
                    doc.timestamp,
                    doc.title,
                    doc.text,
                ),
            )
        self.conn.commit()
        self.faiss.write_index(self.index, str(self.index_path))
        return len(new_docs)

    def search(
        self, query_vec: np.ndarray, top_k: int = 10, filters: Optional[Dict[str, str]] = None
    ) -> List[SearchHit]:
        if self.index.ntotal == 0:
            return []
        q = query_vec.astype("float32").reshape(1, -1)
        self.faiss.normalize_L2(q)
        overfetch = min(self.index.ntotal, top_k * 5)
        scores, indices = self.index.search(q, overfetch)
        hits: List[SearchHit] = []
        for score, fid in zip(scores[0], indices[0]):
            if fid < 0:
                continue
            row = self.conn.execute(
                "SELECT doc_id, conversation_id, turn_index, platform, primary_topic, month, timestamp, title, text FROM turn_docs WHERE faiss_id = ?",
                (int(fid),),
            ).fetchone()
            if not row:
                continue
            if filters:
                if filters.get("platform") and row[3] != filters["platform"]:
                    continue
                if filters.get("primary_topic") and row[4] != filters["primary_topic"]:
                    continue
                if filters.get("month") and row[5] != filters["month"]:
                    continue
            hits.append(
                SearchHit(
                    doc_id=row[0],
                    conversation_id=row[1],
                    turn_index=int(row[2]),
                    score=round(float(score), 4),
                    platform=row[3],
                    title=row[7],
                    timestamp=row[6],
                    snippet=row[8][:280],
                )
            )
            if len(hits) >= top_k:
                break
        return hits


class LocalVectorIndex:
    """Orchestrates incremental embedding and semantic search over Canonical JSON v1.0."""

    def __init__(self, backend: VectorBackend, model_name: str = "BAAI/bge-small-en-v1.5") -> None:
        from sentence_transformers import SentenceTransformer  # type: ignore

        self.backend = backend
        self.encoder = SentenceTransformer(model_name)

    def index_archive(self, archive_path: Path, batch_size: int = 64) -> int:
        with Path(archive_path).open("r", encoding="utf-8") as fh:
            data = json.load(fh)

        docs: List[TurnDocument] = []
        for conv in data.get("conversations", []):
            month = conv["created_at"][:7]
            for msg in conv.get("messages", []):
                context_text = f"[{conv['platform']} | {conv.get('primary_topic', 'general')} | {conv['title']}] {msg['role']}: {msg['content']}"
                docs.append(
                    TurnDocument(
                        doc_id=f"{conv['platform']}:{conv['conversation_id']}:{msg['turn_index']}",
                        conversation_id=conv["conversation_id"],
                        content_hash=conv["content_hash"],
                        turn_index=int(msg["turn_index"]),
                        role=msg["role"],
                        platform=conv["platform"],
                        model=conv.get("model", "unknown"),
                        primary_topic=conv.get("primary_topic", "general"),
                        month=month,
                        timestamp=msg["timestamp"],
                        title=conv["title"],
                        text=context_text,
                    )
                )

        if not docs:
            return 0

        vectors = self.encoder.encode(
            [d.text for d in docs],
            batch_size=batch_size,
            normalize_embeddings=True,
            show_progress_bar=False,
        )
        return self.backend.upsert(docs, np.asarray(vectors, dtype="float32"))

    def semantic_search(
        self, query: str, top_k: int = 10, filters: Optional[Dict[str, str]] = None
    ) -> List[SearchHit]:
        q_vec = self.encoder.encode([query], normalize_embeddings=True, show_progress_bar=False)[0]
        return self.backend.search(np.asarray(q_vec, dtype="float32"), top_k=top_k, filters=filters)

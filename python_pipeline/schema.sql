-- Scalable High-Concurrency Relational + Vector Schema (PostgreSQL 16 + pgvector)
-- Designed for seamless scale-out from local Canonical JSON / SQLite stores.

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE conversations (
    id UUID NOT NULL DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL,
    platform TEXT NOT NULL CHECK (platform IN ('chatgpt', 'claude', 'gemini', 'fallback')),
    external_conversation_id TEXT NOT NULL,
    content_hash CHAR(64) NOT NULL,
    model TEXT NOT NULL,
    title TEXT NOT NULL,
    project_name TEXT,
    primary_topic TEXT NOT NULL DEFAULT 'general',
    created_at TIMESTAMPTZ NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL,
    turn_count INT NOT NULL DEFAULT 0,
    total_user_chars INT NOT NULL DEFAULT 0,
    total_assistant_chars INT NOT NULL DEFAULT 0,
    redaction_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
    metrics JSONB NOT NULL DEFAULT '{}'::jsonb,
    PRIMARY KEY (id, created_at),
    UNIQUE (user_id, platform, external_conversation_id, created_at)
) PARTITION BY RANGE (created_at);

-- Example monthly partition (automate with pg_partman in production)
CREATE TABLE conversations_2026_11 PARTITION OF conversations
    FOR VALUES FROM ('2026-11-01 00:00:00Z') TO ('2026-12-01 00:00:00Z');

CREATE INDEX idx_conversations_brin_created ON conversations USING BRIN (created_at);
CREATE INDEX idx_conversations_user_platform ON conversations (user_id, platform, created_at DESC);
CREATE INDEX idx_conversations_topic ON conversations (user_id, primary_topic, created_at DESC);

CREATE TABLE messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID NOT NULL,
    conversation_created_at TIMESTAMPTZ NOT NULL,
    turn_index INT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
    created_at TIMESTAMPTZ NOT NULL,
    content_scrubbed TEXT NOT NULL,
    code_block_count INT NOT NULL DEFAULT 0,
    word_count INT NOT NULL DEFAULT 0,
    tsv TSVECTOR GENERATED ALWAYS AS (to_tsvector('english', content_scrubbed)) STORED,
    FOREIGN KEY (conversation_id, conversation_created_at)
        REFERENCES conversations (id, created_at) ON DELETE CASCADE,
    UNIQUE (conversation_id, turn_index)
);

CREATE INDEX idx_messages_tsv ON messages USING GIN (tsv);

CREATE TABLE turn_embeddings (
    message_id UUID PRIMARY KEY REFERENCES messages (id) ON DELETE CASCADE,
    user_id UUID NOT NULL,
    embedding VECTOR(768) NOT NULL,
    model_version TEXT NOT NULL DEFAULT 'gemini-embedding-2',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_turn_embeddings_hnsw
    ON turn_embeddings USING hnsw (embedding vector_cosine_ops)
    WITH (m = 16, ef_construction = 64);

CREATE TABLE evolution_reports (
    report_id TEXT PRIMARY KEY,
    user_id UUID NOT NULL,
    window_start DATE NOT NULL,
    window_end DATE NOT NULL,
    model_used TEXT NOT NULL,
    report_json JSONB NOT NULL,
    markdown_body TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_evolution_reports_user_time ON evolution_reports (user_id, created_at DESC);

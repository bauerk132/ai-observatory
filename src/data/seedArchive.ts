import type {
  CanonicalConversation,
  CanonicalMessage,
  EvolutionReport,
  IngestionBatchLog,
  PlatformType,
  ReasoningLevel,
  SubagentRunRecord,
  TokenUsageBreakdown,
  ToolCallRecord,
  TopicCategory,
} from '../types/archive';

interface SeedBlueprint {
  id: string;
  platform: PlatformType;
  model: string;
  title: string;
  topic: TopicCategory;
  createdAt: string;
  redactedApiKeys?: number;
  redactedEmails?: number;
  reasoningLevel?: ReasoningLevel;
  tokenUsage?: TokenUsageBreakdown;
  toolCalls?: ToolCallRecord[];
  subagentRuns?: SubagentRunRecord[];
  turns: Array<{ role: 'user' | 'assistant'; content: string; offsetMin: number }>;
}

const SEED_BLUEPRINTS: SeedBlueprint[] = [
  // ── Agentic Opus, Sonnet, Haiku & Gemini sessions with tools, subagents, & reasoning levels ──
  {
    id: 'seed_opus_01',
    platform: 'claude',
    model: 'claude-4-opus',
    title: 'Distributed Lock Audit & Consensus Proof',
    topic: 'architecture',
    createdAt: '2026-10-18T15:10:00Z',
    reasoningLevel: 'xhigh',
    tokenUsage: {
      input_tokens: 18400,
      output_tokens: 6200,
      reasoning_tokens: 14800,
      subagent_tokens: 11200,
      is_estimated: false,
    },
    subagentRuns: [
      { agent_role: 'code_auditor', invocations: 2, tokens_used: 6800 },
      { agent_role: 'test_verifier', invocations: 1, tokens_used: 4400 },
    ],
    toolCalls: [
      { tool_name: 'read_file', calls: 11, tokens_used: 4950, success_count: 11 },
      { tool_name: 'grep_search', calls: 7, tokens_used: 2100, success_count: 7 },
      { tool_name: 'git_diff', calls: 4, tokens_used: 1480, success_count: 4 },
      { tool_name: 'bash_exec', calls: 5, tokens_used: 2300, success_count: 4 },
      { tool_name: 'test_runner', calls: 3, tokens_used: 1950, success_count: 3 },
    ],
    turns: [
      {
        role: 'user',
        content: 'Audit our Redis Redlock lease renewal worker for split-brain race conditions under GC pauses.\n\nConstraints:\n- Prove fencing-token monotonicity\n- Identify all unsafe lock TTL assumptions',
        offsetMin: 0,
      },
      {
        role: 'assistant',
        content: 'Completed full lease path audit across 11 files. Found an unsafe clock-drift assumption during fencing token handoff; patched with monotonic epoch checks and verified via stress tests.',
        offsetMin: 4,
      },
    ],
  },
  {
    id: 'seed_opus_02',
    platform: 'claude',
    model: 'claude-3-opus',
    title: 'Zero-Downtime Schema Migration Plan',
    topic: 'architecture',
    createdAt: '2026-11-11T19:20:00Z',
    reasoningLevel: 'high',
    tokenUsage: {
      input_tokens: 12600,
      output_tokens: 4800,
      reasoning_tokens: 8900,
      subagent_tokens: 6400,
      is_estimated: false,
    },
    subagentRuns: [
      { agent_role: 'sql_planner', invocations: 2, tokens_used: 6400 },
    ],
    toolCalls: [
      { tool_name: 'read_file', calls: 8, tokens_used: 3400, success_count: 8 },
      { tool_name: 'sql_query', calls: 6, tokens_used: 2640, success_count: 6 },
      { tool_name: 'schema_lint', calls: 4, tokens_used: 1120, success_count: 4 },
      { tool_name: 'write_file', calls: 3, tokens_used: 1650, success_count: 3 },
      { tool_name: 'python_repl', calls: 2, tokens_used: 920, success_count: 2 },
    ],
    turns: [
      {
        role: 'user',
        content: 'Generate a reversible 4-step backfill and partition swap migration with lock-timeout guards.',
        offsetMin: 0,
      },
      {
        role: 'assistant',
        content: 'Validated existing partition constraints via `sql_query` and wrote the 4-stage `ATTACH PARTITION CONCURRENTLY` migration script.',
        offsetMin: 3,
      },
    ],
  },
  {
    id: 'seed_haiku_01',
    platform: 'claude',
    model: 'claude-3.5-haiku',
    title: 'Batch Log Format & CSV Header Check',
    topic: 'personal_ops',
    createdAt: '2026-09-12T08:15:00Z',
    reasoningLevel: 'none',
    tokenUsage: {
      input_tokens: 1900,
      output_tokens: 720,
      reasoning_tokens: 0,
      subagent_tokens: 0,
      is_estimated: false,
    },
    toolCalls: [
      { tool_name: 'read_file', calls: 4, tokens_used: 960, success_count: 4 },
      { tool_name: 'grep_search', calls: 5, tokens_used: 850, success_count: 5 },
      { tool_name: 'bash_exec', calls: 2, tokens_used: 420, success_count: 2 },
    ],
    turns: [
      { role: 'user', content: 'Verify all exported CSV files match the 27-column interaction header order.', offsetMin: 0 },
      { role: 'assistant', content: 'All 6 monthly CSV exports match the 27-column schema cleanly.', offsetMin: 1 },
    ],
  },
  {
    id: 'seed_haiku_02',
    platform: 'claude',
    model: 'claude-3.5-haiku',
    title: 'Quick Dependency Version & Lint Sweep',
    topic: 'coding',
    createdAt: '2026-11-05T11:10:00Z',
    reasoningLevel: 'low',
    tokenUsage: {
      input_tokens: 2800,
      output_tokens: 1100,
      reasoning_tokens: 420,
      subagent_tokens: 900,
      is_estimated: false,
    },
    subagentRuns: [
      { agent_role: 'lint_worker', invocations: 1, tokens_used: 900 },
    ],
    toolCalls: [
      { tool_name: 'bash_exec', calls: 4, tokens_used: 1120, success_count: 4 },
      { tool_name: 'read_file', calls: 3, tokens_used: 780, success_count: 3 },
      { tool_name: 'write_file', calls: 2, tokens_used: 640, success_count: 2 },
      { tool_name: 'git_diff', calls: 2, tokens_used: 480, success_count: 2 },
      { tool_name: 'test_runner', calls: 2, tokens_used: 620, success_count: 2 },
    ],
    turns: [
      { role: 'user', content: 'Run tsc and update the lockfile check.', offsetMin: 0 },
      { role: 'assistant', content: 'Typecheck passed with 0 errors and all tests green.', offsetMin: 1 },
    ],
  },
  {
    id: 'seed_sonnet_agent_01',
    platform: 'claude',
    model: 'claude-3.7-sonnet',
    title: 'Refactor Ingestor Registry & Quarantine Pipeline',
    topic: 'coding',
    createdAt: '2026-11-16T13:45:00Z',
    reasoningLevel: 'high',
    tokenUsage: {
      input_tokens: 14200,
      output_tokens: 5100,
      reasoning_tokens: 6800,
      subagent_tokens: 5300,
      is_estimated: false,
    },
    subagentRuns: [
      { agent_role: 'fixture_tester', invocations: 2, tokens_used: 5300 },
    ],
    toolCalls: [
      { tool_name: 'read_file', calls: 9, tokens_used: 3420, success_count: 9 },
      { tool_name: 'write_file', calls: 6, tokens_used: 2880, success_count: 6 },
      { tool_name: 'grep_search', calls: 8, tokens_used: 1920, success_count: 8 },
      { tool_name: 'test_runner', calls: 5, tokens_used: 2150, success_count: 4 },
      { tool_name: 'python_repl', calls: 4, tokens_used: 1440, success_count: 4 },
      { tool_name: 'git_diff', calls: 3, tokens_used: 960, success_count: 3 },
    ],
    turns: [
      {
        role: 'user',
        content: 'Refactor `IngestorRegistry` to isolate malformed nodes in a quarantine queue without aborting valid batches.',
        offsetMin: 0,
      },
      {
        role: 'assistant',
        content: 'Updated `ChatGPTIngestor` and `ClaudeIngestor` to return `(valid_conversations, quarantined_errors)` and verified with malformed fixture tests.',
        offsetMin: 2,
      },
    ],
  },
  {
    id: 'seed_gemini_agent_01',
    platform: 'gemini',
    model: 'gemini-4-neon',
    title: 'Semantic Vector Retrieval & Embedding Benchmark',
    topic: 'research',
    createdAt: '2026-11-21T16:30:00Z',
    reasoningLevel: 'xhigh',
    tokenUsage: {
      input_tokens: 15900,
      output_tokens: 5400,
      reasoning_tokens: 11600,
      subagent_tokens: 7200,
      is_estimated: false,
    },
    subagentRuns: [
      { agent_role: 'eval_runner', invocations: 2, tokens_used: 7200 },
    ],
    toolCalls: [
      { tool_name: 'vector_query', calls: 9, tokens_used: 3150, success_count: 9 },
      { tool_name: 'web_search', calls: 6, tokens_used: 2760, success_count: 6 },
      { tool_name: 'python_repl', calls: 5, tokens_used: 2100, success_count: 5 },
      { tool_name: 'browser_fetch', calls: 4, tokens_used: 1840, success_count: 3 },
      { tool_name: 'read_file', calls: 4, tokens_used: 1320, success_count: 4 },
      { tool_name: 'sql_query', calls: 3, tokens_used: 1140, success_count: 3 },
    ],
    turns: [
      {
        role: 'user',
        content: 'Benchmark cosine recall@10 between `gemini-embedding-2` and `bge-small-en-v1.5` across 2,000 conversation turns.',
        offsetMin: 0,
      },
      {
        role: 'assistant',
        content: 'Ran recall@10 benchmark via `vector_query` and `python_repl`; turn-level context headers improved architectural hit precision by 18%.',
        offsetMin: 3,
      },
    ],
  },
  {
    id: 'seed_gemini_agent_02',
    platform: 'gemini',
    model: 'gemini-4-hydrogen',
    title: 'Longitudinal Prompt Drift Aggregator',
    topic: 'coding',
    createdAt: '2026-11-25T10:15:00Z',
    reasoningLevel: 'medium',
    tokenUsage: {
      input_tokens: 7400,
      output_tokens: 2900,
      reasoning_tokens: 2100,
      subagent_tokens: 1800,
      is_estimated: false,
    },
    subagentRuns: [
      { agent_role: 'schema_checker', invocations: 1, tokens_used: 1800 },
    ],
    toolCalls: [
      { tool_name: 'read_file', calls: 5, tokens_used: 1650, success_count: 5 },
      { tool_name: 'write_file', calls: 3, tokens_used: 1380, success_count: 3 },
      { tool_name: 'schema_lint', calls: 4, tokens_used: 960, success_count: 4 },
      { tool_name: 'vector_query', calls: 3, tokens_used: 1050, success_count: 3 },
      { tool_name: 'web_search', calls: 2, tokens_used: 880, success_count: 2 },
      { tool_name: 'bash_exec', calls: 3, tokens_used: 940, success_count: 3 },
      { tool_name: 'grep_search', calls: 4, tokens_used: 980, success_count: 4 },
      { tool_name: 'test_runner', calls: 2, tokens_used: 840, success_count: 2 },
      { tool_name: 'git_diff', calls: 2, tokens_used: 620, success_count: 2 },
    ],
    turns: [
      {
        role: 'user',
        content: 'Wire the stratified sampler to pull balanced monthly turn slices for Evolution Reports.',
        offsetMin: 0,
      },
      {
        role: 'assistant',
        content: 'Implemented monthly stratified sampling and validated the output payload against `evolutionReportResponseSchema`.',
        offsetMin: 2,
      },
    ],
  },
  {
    id: 'seed_opus_03',
    platform: 'claude',
    model: 'claude-4-opus',
    title: 'Multi-Tenant Vector Isolation & Security Review',
    topic: 'debugging',
    createdAt: '2026-11-26T14:00:00Z',
    reasoningLevel: 'xhigh',
    tokenUsage: {
      input_tokens: 14100,
      output_tokens: 4900,
      reasoning_tokens: 10200,
      subagent_tokens: 5800,
      is_estimated: false,
    },
    subagentRuns: [
      { agent_role: 'security_prober', invocations: 2, tokens_used: 5800 },
    ],
    toolCalls: [
      { tool_name: 'vector_query', calls: 4, tokens_used: 1520, success_count: 4 },
      { tool_name: 'web_search', calls: 3, tokens_used: 1350, success_count: 3 },
      { tool_name: 'browser_fetch', calls: 2, tokens_used: 980, success_count: 2 },
      { tool_name: 'read_file', calls: 5, tokens_used: 2100, success_count: 5 },
    ],
    turns: [
      { role: 'user', content: 'Verify HNSW metadata filter predicates cannot leak cross-tenant turn vectors.', offsetMin: 0 },
      { role: 'assistant', content: 'Verified strict `user_id` predicate enforcement before vector similarity ranking.', offsetMin: 3 },
    ],
  },
  {
    id: 'seed_sonnet_agent_02',
    platform: 'claude',
    model: 'claude-3.5-sonnet',
    title: 'SQLite FTS5 & Migration Harness',
    topic: 'architecture',
    createdAt: '2026-11-22T12:00:00Z',
    reasoningLevel: 'medium',
    tokenUsage: {
      input_tokens: 8900,
      output_tokens: 3400,
      reasoning_tokens: 2400,
      subagent_tokens: 2700,
      is_estimated: false,
    },
    subagentRuns: [
      { agent_role: 'migration_runner', invocations: 1, tokens_used: 2700 },
    ],
    toolCalls: [
      { tool_name: 'sql_query', calls: 6, tokens_used: 2100, success_count: 6 },
      { tool_name: 'schema_lint', calls: 4, tokens_used: 920, success_count: 4 },
      { tool_name: 'bash_exec', calls: 4, tokens_used: 1280, success_count: 4 },
      { tool_name: 'vector_query', calls: 3, tokens_used: 1110, success_count: 3 },
      { tool_name: 'web_search', calls: 2, tokens_used: 860, success_count: 2 },
    ],
    turns: [
      { role: 'user', content: 'Add FTS5 virtual table triggers for offline SQLite keyword indexing.', offsetMin: 0 },
      { role: 'assistant', content: 'Added `AFTER INSERT/UPDATE/DELETE` FTS5 sync triggers and verified query latency under 8ms.', offsetMin: 2 },
    ],
  },
  {
    id: 'seed_haiku_03',
    platform: 'claude',
    model: 'claude-3.5-haiku',
    title: 'API Docs & Schema Fixture Validation',
    topic: 'writing',
    createdAt: '2026-11-24T09:10:00Z',
    reasoningLevel: 'low',
    tokenUsage: {
      input_tokens: 3100,
      output_tokens: 1250,
      reasoning_tokens: 480,
      subagent_tokens: 600,
      is_estimated: false,
    },
    subagentRuns: [
      { agent_role: 'doc_checker', invocations: 1, tokens_used: 600 },
    ],
    toolCalls: [
      { tool_name: 'schema_lint', calls: 4, tokens_used: 760, success_count: 4 },
      { tool_name: 'sql_query', calls: 2, tokens_used: 580, success_count: 2 },
      { tool_name: 'web_search', calls: 3, tokens_used: 930, success_count: 3 },
      { tool_name: 'browser_fetch', calls: 2, tokens_used: 640, success_count: 2 },
      { tool_name: 'python_repl', calls: 2, tokens_used: 540, success_count: 2 },
      { tool_name: 'vector_query', calls: 2, tokens_used: 520, success_count: 2 },
    ],
    turns: [
      { role: 'user', content: 'Check all JSON schema snippets in docs against `src/types/archive.ts`.', offsetMin: 0 },
      { role: 'assistant', content: 'Synchronized field names across documentation and schema fixtures.', offsetMin: 1 },
    ],
  },
  // ── 2026-06: Early short, vague prompts with higher correction loops ──
  {
    id: 'seed_06_01',
    platform: 'chatgpt',
    model: 'gpt-4o',
    title: 'Python CSV parser script',
    topic: 'coding',
    createdAt: '2026-06-04T09:15:00Z',
    turns: [
      { role: 'user', content: 'Write a python script to read a csv and filter rows.', offsetMin: 0 },
      { role: 'assistant', content: '```python\nimport csv\nwith open("data.csv") as f:\n    rows = [r for r in csv.DictReader(f) if r["status"] == "active"]\n```', offsetMin: 1 },
      { role: 'user', content: 'No, actually it crashes on Windows utf-8 bom files. Fix that.', offsetMin: 3 },
      { role: 'assistant', content: 'Pass `encoding="utf-8-sig"` and `newline=""` to `open()`.', offsetMin: 4 },
    ],
  },
  {
    id: 'seed_06_02',
    platform: 'chatgpt',
    model: 'gpt-4o',
    title: 'Regex for email extraction',
    topic: 'coding',
    createdAt: '2026-06-09T14:30:00Z',
    redactedEmails: 1,
    turns: [
      { role: 'user', content: 'Give me a regex to match emails like [REDACTED_EMAIL].', offsetMin: 0 },
      { role: 'assistant', content: 'Use `r"\\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}\\b"`.', offsetMin: 1 },
    ],
  },
  {
    id: 'seed_06_03',
    platform: 'gemini',
    model: 'gemini-2.5-flash',
    title: 'Summarize SQLite WAL mode',
    topic: 'research',
    createdAt: '2026-06-14T20:10:00Z',
    turns: [
      { role: 'user', content: 'Explain SQLite WAL mode simply?', offsetMin: 0 },
      { role: 'assistant', content: 'Write-Ahead Logging appends changes to a separate `-wal` file so readers do not block writers.', offsetMin: 1 },
    ],
  },
  {
    id: 'seed_06_04',
    platform: 'chatgpt',
    model: 'gpt-4o',
    title: 'Docker container not starting',
    topic: 'debugging',
    createdAt: '2026-06-21T11:45:00Z',
    turns: [
      { role: 'user', content: 'My node app exits immediately in docker why?', offsetMin: 0 },
      { role: 'assistant', content: 'Check if CMD runs in background or if a required env var is missing.', offsetMin: 1 },
      { role: 'user', content: 'Wait, it says EADDRINUSE on port 3000 instead.', offsetMin: 4 },
      { role: 'assistant', content: 'Another process or container is already bound to 3000; map `-p 3001:3000` or stop the conflicting process.', offsetMin: 5 },
    ],
  },
  {
    id: 'seed_06_05',
    platform: 'claude',
    model: 'claude-3.5-sonnet',
    title: 'Weekly status email draft',
    topic: 'writing',
    createdAt: '2026-06-26T16:05:00Z',
    turns: [
      { role: 'user', content: 'Draft a short project update email saying API ingestion is done.', offsetMin: 0 },
      { role: 'assistant', content: 'Subject: Weekly Update — API Ingestion Complete\n\nTeam, we finished the ingestion endpoint and verified payload validation.', offsetMin: 1 },
      { role: 'user', content: 'Actually make it more concise and remove bullet points.', offsetMin: 3 },
      { role: 'assistant', content: 'Subject: Update: API Ingestion Done\n\nWe shipped the ingestion endpoint this week; staging verification begins Monday.', offsetMin: 4 },
    ],
  },

  // ── 2026-07: Growing multi-turn debugging & coding ──
  {
    id: 'seed_07_01',
    platform: 'claude',
    model: 'claude-3.5-sonnet',
    title: 'Asyncio rate limiter in Python',
    topic: 'coding',
    createdAt: '2026-07-03T10:20:00Z',
    turns: [
      {
        role: 'user',
        content: 'Implement an asyncio token-bucket rate limiter in Python.\n\nRequirements:\n- Max 5 requests per second\n- Thread-safe / async lock\n- Type hints',
        offsetMin: 0,
      },
      {
        role: 'assistant',
        content: '```python\nimport asyncio, time\nclass TokenBucket:\n    def __init__(self, rate: float = 5.0):\n        self.rate = rate\n        self.tokens = rate\n        self.updated = time.monotonic()\n        self.lock = asyncio.Lock()\n```',
        offsetMin: 1,
      },
      { role: 'user', content: 'Can we add exponential backoff jitter when HTTP 429 occurs?', offsetMin: 3 },
      { role: 'assistant', content: 'Yes, wrap the request call in `delay = base * (2 ** attempt) + random.uniform(0, 0.25)`.', offsetMin: 4 },
    ],
  },
  {
    id: 'seed_07_02',
    platform: 'chatgpt',
    model: 'gpt-4o',
    title: 'Fix CORS preflight on Express',
    topic: 'debugging',
    createdAt: '2026-07-11T15:40:00Z',
    turns: [
      { role: 'user', content: 'Express returns 404 on OPTIONS preflight when Authorization header is sent. How do I fix?', offsetMin: 0 },
      { role: 'assistant', content: 'Ensure `app.options("*", cors())` runs before auth middleware so preflight requests are not rejected.', offsetMin: 1 },
    ],
  },
  {
    id: 'seed_07_03',
    platform: 'gemini',
    model: 'gemini-2.5-pro',
    title: 'Compare FAISS vs Qdrant vs ChromaDB',
    topic: 'research',
    createdAt: '2026-07-18T18:05:00Z',
    turns: [
      {
        role: 'user',
        content: 'Compare FAISS, ChromaDB, and Qdrant for a local-first Python archive of 50,000 conversation turns on Windows.\n- Memory footprint\n- Metadata filtering\n- Persistence complexity',
        offsetMin: 0,
      },
      {
        role: 'assistant',
        content: 'FAISS gives lowest latency and smallest footprint (~75MB for 384-dim float32) but needs a SQLite sidecar for metadata filters. ChromaDB provides built-in SQLite + HNSW persistence with native `where` filtering.',
        offsetMin: 2,
      },
    ],
  },
  {
    id: 'seed_07_04',
    platform: 'chatgpt',
    model: 'gpt-4o',
    title: 'React useMemo infinite re-render',
    topic: 'debugging',
    createdAt: '2026-07-23T13:15:00Z',
    turns: [
      { role: 'user', content: 'My chart component keeps flickering when I pass a filtered array.', offsetMin: 0 },
      { role: 'assistant', content: 'Memoize the filtered array with `useMemo` keyed on raw data and filter state.', offsetMin: 1 },
      { role: 'user', content: 'Wait, the parent creates a new options object literal on every render too.', offsetMin: 3 },
      { role: 'assistant', content: 'Move static chart config outside the component or stabilize with `useMemo`.', offsetMin: 4 },
    ],
  },
  {
    id: 'seed_07_05',
    platform: 'fallback',
    model: 'markdown-transcript',
    title: 'Personal ops task automation checklist',
    topic: 'personal_ops',
    createdAt: '2026-07-29T08:50:00Z',
    turns: [
      { role: 'user', content: 'Outline a weekly PowerShell backup script for my local JSON archives.', offsetMin: 0 },
      { role: 'assistant', content: 'Use `Compress-Archive` with ISO date stamps and prune backups older than 30 days via `Where-Object`.', offsetMin: 1 },
    ],
  },

  // ── 2026-08: Shift toward structured prompting & architecture ──
  {
    id: 'seed_08_01',
    platform: 'claude',
    model: 'claude-3.5-sonnet',
    title: 'Canonical JSON schema versioning',
    topic: 'architecture',
    createdAt: '2026-08-05T10:00:00Z',
    turns: [
      {
        role: 'user',
        content: 'Design a versioned Canonical JSON schema (`schema_version: "1.0"`) for multi-platform AI chat exports.\n\nConstraints:\n1. Deterministic deduplication key using platform + id + SHA-256 content hash\n2. Normalized UTC ISO-8601 timestamps\n3. Per-turn code block and word counts',
        offsetMin: 0,
      },
      {
        role: 'assistant',
        content: '```json\n{\n  "schema_version": "1.0",\n  "conversations": [{\n    "dedup_key": "chatgpt:id:hash12",\n    "content_hash": "...",\n    "messages": []\n  }]\n}\n```',
        offsetMin: 1,
      },
      {
        role: 'user',
        content: 'How should we handle numeric epochs that mix seconds and milliseconds in ChatGPT vs custom dumps?',
        offsetMin: 4,
      },
      {
        role: 'assistant',
        content: 'Apply a threshold check: values `> 1e11` divide by `1000.0` before `datetime.fromtimestamp(..., tz=timezone.utc)`.',
        offsetMin: 5,
      },
    ],
  },
  {
    id: 'seed_08_02',
    platform: 'chatgpt',
    model: 'gpt-4o',
    title: 'ChatGPT mapping tree parent walk',
    topic: 'coding',
    createdAt: '2026-08-12T17:20:00Z',
    turns: [
      {
        role: 'user',
        content: 'Write a Python function to reconstruct the active ChatGPT branch from `conversations.json`.\n\nRules:\n- Start at `current_node` and walk `parent` links\n- Guard against cycles\n- Filter out system/empty/visually hidden nodes',
        offsetMin: 0,
      },
      {
        role: 'assistant',
        content: '```python\nvisited = set()\npath = []\ncur = item.get("current_node")\nwhile cur and cur in mapping and cur not in visited:\n    visited.add(cur)\n    path.append(mapping[cur])\n    cur = mapping[cur].get("parent")\npath.reverse()\n```',
        offsetMin: 1,
      },
    ],
  },
  {
    id: 'seed_08_03',
    platform: 'gemini',
    model: 'gemini-2.5-pro',
    title: 'PII scrubbing regex + NER design',
    topic: 'architecture',
    createdAt: '2026-08-19T14:15:00Z',
    redactedApiKeys: 1,
    turns: [
      {
        role: 'user',
        content: 'Design a two-stage PII scrubber for chat logs before LLM analysis. Example key: [REDACTED_API_KEY].\n\n1. Stage 1: Deterministic regex for API keys, JWTs, PEM blocks, passwords, emails\n2. Stage 2: spaCy NER for PERSON/ORG with a technical allowlist',
        offsetMin: 0,
      },
      {
        role: 'assistant',
        content: 'Execute regexes before NER so structured tokens are replaced with `[REDACTED_API_KEY]` first, then apply right-to-left span replacement in spaCy so character indices never shift.',
        offsetMin: 2,
      },
    ],
  },
  {
    id: 'seed_08_04',
    platform: 'claude',
    model: 'claude-3.5-sonnet',
    title: 'Technical architecture RFC memo',
    topic: 'writing',
    createdAt: '2026-08-25T09:30:00Z',
    turns: [
      {
        role: 'user',
        content: 'Edit this architecture memo for clarity and executive scannability. Keep trade-offs explicit in a 3-column table.',
        offsetMin: 0,
      },
      {
        role: 'assistant',
        content: 'Here is the tightened RFC structured around Context, Decision Matrix, and Migration Risk.',
        offsetMin: 1,
      },
    ],
  },
  {
    id: 'seed_08_05',
    platform: 'chatgpt',
    model: 'gpt-4o',
    title: 'Atomic file replacement on Windows',
    topic: 'coding',
    createdAt: '2026-08-29T19:00:00Z',
    turns: [
      {
        role: 'user',
        content: 'How do I guarantee crash-safe JSON archive overwrites on Windows NTFS using Python stdlib?',
        offsetMin: 0,
      },
      {
        role: 'assistant',
        content: 'Create a temporary file in the same directory (`tempfile.mkstemp(dir=target.parent)`), call `flush()` and `os.fsync()`, close it, and swap via `os.replace(tmp, target)`.',
        offsetMin: 1,
      },
    ],
  },

  // ── 2026-09: Deeper architecture & vector search ──
  {
    id: 'seed_09_01',
    platform: 'claude',
    model: 'claude-3.7-sonnet',
    title: 'PostgreSQL monthly range partitioning + pgvector HNSW',
    topic: 'architecture',
    createdAt: '2026-09-04T11:10:00Z',
    turns: [
      {
        role: 'user',
        content: 'Design a high-concurrency PostgreSQL 16 + pgvector schema for millions of conversation turns.\n\nRequirements:\n- Monthly RANGE partitioning on `created_at`\n- GIN-indexed `TSVECTOR` for keyword search\n- HNSW cosine index on 768-dim turn embeddings\n- Idempotent upserts via `content_hash`',
        offsetMin: 0,
      },
      {
        role: 'assistant',
        content: '```sql\nCREATE TABLE conversations (...) PARTITION BY RANGE (created_at);\nCREATE INDEX idx_turn_embeddings_hnsw ON turn_embeddings USING hnsw (embedding vector_cosine_ops);\n```',
        offsetMin: 2,
      },
      {
        role: 'user',
        content: 'What HNSW `m` and `ef_construction` values balance recall and write throughput for 500k turns?',
        offsetMin: 5,
      },
      {
        role: 'assistant',
        content: '`m = 16` and `ef_construction = 64` provide >96% recall@10 with reasonable index build RAM.',
        offsetMin: 6,
      },
    ],
  },
  {
    id: 'seed_09_02',
    platform: 'gemini',
    model: 'gemini-2.5-pro',
    title: 'Takeout HTML parser with stdlib HTMLParser',
    topic: 'coding',
    createdAt: '2026-09-10T16:40:00Z',
    turns: [
      {
        role: 'user',
        content: 'Write a zero-dependency Python `HTMLParser` subclass to extract Gemini prompt cells from Google Takeout `MyActivity.html`.',
        offsetMin: 0,
      },
      {
        role: 'assistant',
        content: '```python\nfrom html.parser import HTMLParser\nclass TakeoutParser(HTMLParser):\n    def handle_starttag(self, tag, attrs): ...\n```',
        offsetMin: 1,
      },
    ],
  },
  {
    id: 'seed_09_03',
    platform: 'chatgpt',
    model: 'gpt-4o',
    title: 'Prompting evolution metric definitions',
    topic: 'research',
    createdAt: '2026-09-16T13:25:00Z',
    turns: [
      {
        role: 'user',
        content: 'What quantitative metrics best distinguish mature constraint-driven prompting from ad-hoc chat?\n\nEvaluate:\n1. Prompt-to-response char ratio\n2. Structural formatting rate (lists, headers, XML)\n3. Follow-up correction rate',
        offsetMin: 0,
      },
      {
        role: 'assistant',
        content: 'Tracking structural formatting alongside a falling follow-up correction rate reliably captures upfront specification rigor.',
        offsetMin: 2,
      },
    ],
  },
  {
    id: 'seed_09_04',
    platform: 'claude',
    model: 'claude-3.7-sonnet',
    title: 'IndexedDB transaction deadlock fix',
    topic: 'debugging',
    createdAt: '2026-09-22T21:10:00Z',
    turns: [
      {
        role: 'user',
        content: 'Why does IndexedDB throw `TransactionInactiveError` when I await `crypto.subtle.digest` inside a readwrite transaction?',
        offsetMin: 0,
      },
      {
        role: 'assistant',
        content: 'IndexedDB auto-commits transactions whenever the microtask queue drains across async non-IDB awaits. Compute SHA-256 hashes before opening `db.transaction()`.',
        offsetMin: 1,
      },
    ],
  },
  {
    id: 'seed_09_05',
    platform: 'gemini',
    model: 'gemini-2.5-pro',
    title: 'Quarterly engineering reflection notes',
    topic: 'writing',
    createdAt: '2026-09-28T10:05:00Z',
    turns: [
      {
        role: 'user',
        content: 'Synthesize my Q3 architecture decisions into 4 concise engineering takeaways with measurable outcomes.',
        offsetMin: 0,
      },
      {
        role: 'assistant',
        content: '1. Local-first canonical schemas eliminated re-export drift. 2. Turn-level vector indexing improved architectural recall.',
        offsetMin: 1,
      },
    ],
  },

  // ── 2026-10: High-rigor architectural & pipeline synthesis ──
  {
    id: 'seed_10_01',
    platform: 'claude',
    model: 'claude-3.7-sonnet',
    title: 'FAISS IndexFlatIP + SQLite metadata sidecar',
    topic: 'architecture',
    createdAt: '2026-10-03T14:20:00Z',
    turns: [
      {
        role: 'user',
        content: 'Design a Windows-safe `FAISSVectorBackend` class.\n\nConstraints:\n- L2-normalize vectors before `IndexFlatIP` insertion for cosine similarity\n- Persist metadata in SQLite keyed by `faiss_id`\n- Support incremental skip when `(doc_id, content_hash)` already exists\n- Filter results by `platform`, `primary_topic`, and `month`',
        offsetMin: 0,
      },
      {
        role: 'assistant',
        content: 'Overfetch `top_k * 5` candidates from `index.search()`, join against SQLite metadata filters, and return the top `k` hits.',
        offsetMin: 2,
      },
    ],
  },
  {
    id: 'seed_10_02',
    platform: 'gemini',
    model: 'gemini-4-hydrogen',
    title: 'Stratified sampling for LLM longitudinal reports',
    topic: 'architecture',
    createdAt: '2026-10-09T11:30:00Z',
    turns: [
      {
        role: 'user',
        content: 'How should we sample 400+ conversations into a single LLM context window for longitudinal analysis without recency bias?\n\nOutput:\n- Sampling algorithm\n- Token budget allocation',
        offsetMin: 0,
      },
      {
        role: 'assistant',
        content: 'Allocate 30% context to deterministic CSV summary aggregates across all months, and 70% to stratified turn samples balanced across platforms, topics, and high-correction vs. zero-correction sessions.',
        offsetMin: 1,
      },
    ],
  },
  {
    id: 'seed_10_03',
    platform: 'chatgpt',
    model: 'gpt-4o',
    title: 'RFC-4180 CSV escaping edge cases',
    topic: 'coding',
    createdAt: '2026-10-15T09:50:00Z',
    turns: [
      {
        role: 'user',
        content: 'Audit our CSV serializer for multiline markdown prompts containing quotes and commas.',
        offsetMin: 0,
      },
      {
        role: 'assistant',
        content: 'Wrap any field matching `/[",\\r\\n]/` in double quotes and escape internal `"` as `""` per RFC-4180.',
        offsetMin: 1,
      },
    ],
  },
  {
    id: 'seed_10_04',
    platform: 'claude',
    model: 'claude-3.7-sonnet',
    title: 'Exponential backoff retry wrapper for Gemini API',
    topic: 'coding',
    createdAt: '2026-10-21T16:15:00Z',
    redactedApiKeys: 1,
    turns: [
      {
        role: 'user',
        content: 'Write a TypeScript `withRetry` utility for Express `/api/analyze`.\n\nAcceptance Criteria:\n- Max 3 retries on 429 or 5xx\n- Jittered exponential backoff\n- Never log `GEMINI_API_KEY` like [REDACTED_API_KEY]',
        offsetMin: 0,
      },
      {
        role: 'assistant',
        content: '```ts\nexport async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> { ... }\n```',
        offsetMin: 1,
      },
    ],
  },
  {
    id: 'seed_10_05',
    platform: 'gemini',
    model: 'gemini-4-hydrogen',
    title: 'Personal knowledge workflow audit',
    topic: 'personal_ops',
    createdAt: '2026-10-27T18:45:00Z',
    turns: [
      {
        role: 'user',
        content: 'Compare weekly vs monthly cadence for archiving AI chat exports and running longitudinal self-audits.',
        offsetMin: 0,
      },
      {
        role: 'assistant',
        content: 'Ingest weekly to keep semantic search fresh, and generate Evolution Reports monthly so period-over-period topic shifts are statistically meaningful.',
        offsetMin: 1,
      },
    ],
  },

  // ── 2026-11: Current period (high constraint density, architectural mastery) ──
  {
    id: 'seed_11_01',
    platform: 'gemini',
    model: 'gemini-4-neon',
    title: 'Pluggable IngestorRegistry contract design',
    topic: 'architecture',
    createdAt: '2026-11-02T10:15:00Z',
    turns: [
      {
        role: 'user',
        content: 'Specify an extensible Python `BaseIngestor` + `IngestorRegistry` architecture so new AI platforms (Perplexity, Cursor) plug in without editing core pipeline code.\n\nConstraints:\n- Abstract `can_handle(raw_text, filename)` and `parse(...)`\n- Per-conversation quarantine isolation\n- Strict `CanonicalConversation` dataclass contract',
        offsetMin: 0,
      },
      {
        role: 'assistant',
        content: 'Register concrete ingestors in priority order before `FallbackIngestor`, returning `(valid_conversations, quarantined_errors)` from `parse()`.',
        offsetMin: 1,
      },
    ],
  },
  {
    id: 'seed_11_02',
    platform: 'claude',
    model: 'claude-3.7-sonnet',
    title: 'TypeScript structured output schema for Evolution Reports',
    topic: 'architecture',
    createdAt: '2026-11-08T14:45:00Z',
    turns: [
      {
        role: 'user',
        content: 'Define a `@google/genai` `responseSchema` using `Type` for `EvolutionReport` JSON.\n\nRequirements:\n- Include `period_over_period_diff` numeric fields\n- Include `topic_domain_shifts` array\n- Include `markdown_body` string for dual JSON + Markdown export',
        offsetMin: 0,
      },
      {
        role: 'assistant',
        content: '```ts\nconst evolutionReportSchema = {\n  type: Type.OBJECT,\n  properties: {\n    executive_summary: { type: Type.STRING },\n    topic_domain_shifts: { type: Type.ARRAY, items: { ... } }\n  }\n};\n```',
        offsetMin: 2,
      },
    ],
  },
  {
    id: 'seed_11_03',
    platform: 'chatgpt',
    model: 'gpt-4o',
    title: 'Windows PowerShell pipeline verification script',
    topic: 'coding',
    createdAt: '2026-11-14T12:20:00Z',
    turns: [
      {
        role: 'user',
        content: 'Create a single-command PowerShell smoke test that runs `scrubber.py`, `ingestors.py`, and validates output JSON `schema_version == "1.0"`.',
        offsetMin: 0,
      },
      {
        role: 'assistant',
        content: '```powershell\npython -c "from ingestors import IngestorRegistry; ..."\n```',
        offsetMin: 1,
      },
    ],
  },
  {
    id: 'seed_11_04',
    platform: 'gemini',
    model: 'gemini-4-hydrogen',
    title: '7x24 UTC heatmap accessibility & color ramp',
    topic: 'research',
    createdAt: '2026-11-19T17:05:00Z',
    turns: [
      {
        role: 'user',
        content: 'Recommend a perceptually uniform 5-step slate-to-cobalt color scale for a 7x24 usage rhythm heatmap on a `#FFFFFF` surface with WCAG AA contrast on tooltips.',
        offsetMin: 0,
      },
      {
        role: 'assistant',
        content: 'Use `#F1F5F9` (0), `#DBEAFE` (low), `#93C5FD` (medium), `#3B82F6` (high), and `#1E40AF` (peak) paired with explicit numeric counts in hover/focus tooltips.',
        offsetMin: 1,
      },
    ],
  },
  {
    id: 'seed_11_05',
    platform: 'claude',
    model: 'claude-3.7-sonnet',
    title: 'ChromaDB vs FAISS incremental re-index guard',
    topic: 'debugging',
    createdAt: '2026-11-23T09:40:00Z',
    turns: [
      {
        role: 'user',
        content: 'When re-running `index_archive()` after an atomic merge, how do we avoid re-embedding unchanged conversations while updating edited threads?',
        offsetMin: 0,
      },
      {
        role: 'assistant',
        content: 'Store `content_hash` alongside `doc_id`. Skip turns where `stored_hash == conv.content_hash`, and only re-embed conversations whose `content_hash` changed.',
        offsetMin: 1,
      },
    ],
  },
  {
    id: 'seed_11_06',
    platform: 'gemini',
    model: 'gemini-4-neon',
    title: 'Data systems architecture blueprint review',
    topic: 'architecture',
    createdAt: '2026-11-28T15:30:00Z',
    turns: [
      {
        role: 'user',
        content: 'Review our 4-phase local-first AI conversation analyzer for scope discipline and schema lock.\n\nCheck:\n1. Zero ambiguous field names\n2. Clean separation between Python CLI modules and web workbench\n3. Strict pre-LLM scrubbing',
        offsetMin: 0,
      },
      {
        role: 'assistant',
        content: 'All four contracts align cleanly: Canonical JSON v1.0 feeds both the CSV metric extractor and the incremental vector index, while scrubbed stratified slices power the period-over-period Evolution Report.',
        offsetMin: 2,
      },
    ],
  },
];

function simpleDeterministicHash(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return (
    (h1 >>> 0).toString(16).padStart(8, '0') +
    (h2 >>> 0).toString(16).padStart(8, '0')
  ).repeat(4);
}

export function buildSeedConversations(): CanonicalConversation[] {
  return SEED_BLUEPRINTS.map((bp) => {
    const baseMs = new Date(bp.createdAt).getTime();
    const messages: CanonicalMessage[] = bp.turns.map((t, idx) => {
      const ts = new Date(baseMs + t.offsetMin * 60_000)
        .toISOString()
        .replace(/\.\d{3}Z$/, 'Z');
      const codeCount = Math.floor((t.content.match(/```/g) || []).length / 2);
      const wordCount = t.content.trim().split(/\s+/).length;
      return {
        turn_index: idx,
        message_id: `${bp.id}_t${idx}`,
        role: t.role,
        timestamp: ts,
        content: t.content,
        code_block_count: codeCount,
        word_count: wordCount,
      };
    });

    const contentHash = simpleDeterministicHash(
      JSON.stringify(messages.map((m) => ({ role: m.role, content: m.content })))
    );
    const totalUserChars = messages
      .filter((m) => m.role === 'user')
      .reduce((acc, m) => acc + m.content.length, 0);
    const totalAssistantChars = messages
      .filter((m) => m.role === 'assistant')
      .reduce((acc, m) => acc + m.content.length, 0);

    return {
      dedup_key: `${bp.platform}:${bp.id}:${contentHash.slice(0, 12)}`,
      conversation_id: bp.id,
      content_hash: contentHash,
      platform: bp.platform,
      model: bp.model,
      title: bp.title,
      project_name: bp.platform === 'claude' ? 'Systems Engineering' : null,
      created_at: bp.createdAt,
      updated_at: messages[messages.length - 1]?.timestamp ?? bp.createdAt,
      turn_count: messages.length,
      total_user_chars: totalUserChars,
      total_assistant_chars: totalAssistantChars,
      primary_topic: bp.topic,
      redaction_summary: {
        api_key: bp.redactedApiKeys ?? 0,
        email: bp.redactedEmails ?? 0,
        password: 0,
        token: 0,
        network: 0,
        pii_ner: 0,
      },
      messages,
      ...(bp.reasoningLevel ? { reasoning_level: bp.reasoningLevel } : {}),
      ...(bp.tokenUsage ? { token_usage: bp.tokenUsage } : {}),
      ...(bp.toolCalls ? { tool_calls: bp.toolCalls } : {}),
      ...(bp.subagentRuns ? { subagent_runs: bp.subagentRuns } : {}),
    };
  });
}

export const SEED_REPORTS: EvolutionReport[] = [
  {
    report_id: 'rep_2026-09_vs_2026-08',
    report_schema_version: '1.0',
    generated_at: '2026-09-30T22:00:00Z',
    model_used: 'gemini-4-hydrogen',
    window: {
      current_start: '2026-09-01',
      current_end: '2026-09-30',
      baseline_start: '2026-08-01',
      baseline_end: '2026-08-31',
    },
    quantitative_snapshot: {
      conversation_count: 5,
      avg_prompt_words: 28.4,
      avg_turn_depth: 2.4,
      structured_prompt_pct: 40.0,
      correction_rate_pct: 0.0,
    },
    period_over_period_diff: {
      conversation_count_delta_pct: 0.0,
      avg_prompt_words_delta_pct: -12.3,
      structured_prompt_delta_pts: -20.0,
      correction_rate_delta_pts: 0.0,
      summary:
        'Shifted from implementation scripts toward database partitioning and local-first async architecture queries.',
    },
    executive_summary:
      'September interactions concentrated on persistence reliability (PostgreSQL HNSW indexing, IndexedDB transaction lifecycles) with zero corrective backtracking.',
    topic_domain_shifts: [
      {
        domain: 'architecture',
        trend: 'rising',
        share_pct: 20,
        delta_pts: -20,
        evidence: 'Deepened focus on pgvector HNSW tuning and monthly range partitions.',
      },
      {
        domain: 'debugging',
        trend: 'rising',
        share_pct: 20,
        delta_pts: 20,
        evidence: 'Investigated async microtask boundaries inside IndexedDB transactions.',
      },
    ],
    prompting_maturity: {
      current_stage: 'Structured Specification Builder',
      strengths: ['Explicit non-functional constraints', 'Clear separation of schema and runtime questions'],
      growth_opportunities: ['Include concrete benchmark targets in first-turn architecture prompts'],
    },
    interaction_patterns: {
      delegation_style: 'Scoped component design with follow-up parameter tuning.',
      iteration_loops: 'Single-pass clarifications rather than error corrections.',
      platform_preferences: 'Claude for systems architecture, Gemini for research/Takeout parsing, ChatGPT for metric evaluation.',
      recurring_friction_points: ['Async transaction lifetime edge cases across browser APIs'],
    },
    recommendations: [
      'Standardize acceptance-criteria blocks across all architecture threads.',
      'Index turn embeddings weekly so prior schema decisions surface automatically.',
    ],
    markdown_body:
      '# Evolution Report: September 2026 vs August 2026\n\n## Executive Summary\nInteractions centered on storage internals, pgvector indexing, and browser transaction guarantees.\n\n## Prompting Maturity\nZero follow-up corrections occurred across September threads, reflecting tighter initial constraints.',
  },
  {
    report_id: 'rep_2026-10_vs_2026-09',
    report_schema_version: '1.0',
    generated_at: '2026-10-31T21:30:00Z',
    model_used: 'gemini-4-hydrogen',
    window: {
      current_start: '2026-10-01',
      current_end: '2026-10-31',
      baseline_start: '2026-09-01',
      baseline_end: '2026-09-30',
    },
    quantitative_snapshot: {
      conversation_count: 5,
      avg_prompt_words: 31.6,
      avg_turn_depth: 2.0,
      structured_prompt_pct: 60.0,
      correction_rate_pct: 0.0,
    },
    period_over_period_diff: {
      conversation_count_delta_pct: 0.0,
      avg_prompt_words_delta_pct: 11.3,
      structured_prompt_delta_pts: 20.0,
      correction_rate_delta_pts: 0.0,
      summary:
        'Structured-prompt adoption rose +20 pts as constraint checklists became standard in engineering queries.',
    },
    executive_summary:
      'October consolidated the local vector search and longitudinal reporting architecture. Prompts consistently opened with bulleted constraints and acceptance criteria.',
    topic_domain_shifts: [
      {
        domain: 'architecture',
        trend: 'rising',
        share_pct: 40,
        delta_pts: 20,
        evidence: 'FAISS IndexFlatIP + SQLite metadata sidecar and stratified LLM sampling design.',
      },
      {
        domain: 'coding',
        trend: 'stable',
        share_pct: 40,
        delta_pts: 20,
        evidence: 'RFC-4180 CSV escaping and exponential backoff retry wrappers.',
      },
    ],
    prompting_maturity: {
      current_stage: 'Constraint-Driven System Designer',
      strengths: [
        '60% of conversations open with numbered constraints or acceptance criteria',
        'Zero-correction single-shot execution on utility code',
      ],
      growth_opportunities: [
        'Attach minimal synthetic input fixtures when requesting parser edge-case audits',
      ],
    },
    interaction_patterns: {
      delegation_style: 'Contract-first delegation specifying exact inputs, invariants, and failure modes.',
      iteration_loops: 'Short 2-turn precision sessions replacing lengthy trial-and-error debugging.',
      platform_preferences: 'Balanced multi-model routing across Claude, Gemini, and ChatGPT.',
      recurring_friction_points: ['Balancing Windows path safety with cross-platform CLI ergonomics'],
    },
    recommendations: [
      'Run the November Evolution Report once new exports are ingested to track Q4 architecture consolidation.',
    ],
    markdown_body:
      '# Evolution Report: October 2026 vs September 2026\n\n## Executive Summary\nStructured prompts reached 60%, driving concise 2-turn engineering sessions with zero corrective rework.\n\n## Key Shifts\n- **Architecture (+20 pts)**: Focused on FAISS + SQLite persistence and stratified sampling.\n- **Prompting Rigor (+11.3% words)**: Bulleted constraints replaced open-ended questions.',
  },
];

export const SEED_LOGS: IngestionBatchLog[] = [
  {
    batch_id: 'seed_init_batch',
    timestamp: '2026-11-28T16:00:00Z',
    filename: 'multi_platform_seed_archive_v1.json',
    detected_platform: 'mixed',
    added: 26,
    updated: 0,
    skipped: 0,
    quarantined: 0,
    redactions: 3,
  },
];

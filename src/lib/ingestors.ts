import type {
  CanonicalArchive,
  CanonicalConversation,
  CanonicalMessage,
  MergeReport,
  PlatformType,
  QuarantinedRecord,
  RoleType,
  TopicCategory,
} from '../types/archive';
import {
  emptyRedactionSummary,
  mergeRedactionSummaries,
  scrubText,
  sumRedactions,
  type ScrubberOptions,
} from './scrubber';

export function normalizeTimestamp(raw: unknown, fallbackIso?: string): string {
  if (raw === null || raw === undefined || raw === '') {
    return fallbackIso ?? new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  }
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const ms = raw > 1e11 ? raw : raw * 1000;
    const d = new Date(ms);
    if (!Number.isNaN(d.getTime())) {
      return d.toISOString().replace(/\.\d{3}Z$/, 'Z');
    }
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (/^\d+(\.\d+)?$/.test(trimmed)) {
      return normalizeTimestamp(Number(trimmed), fallbackIso);
    }
    const parsed = new Date(trimmed);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString().replace(/\.\d{3}Z$/, 'Z');
    }
  }
  return fallbackIso ?? new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
}

export function countCodeBlocks(text: string): number {
  const matches = text.match(/```/g);
  return matches ? Math.floor(matches.length / 2) : 0;
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

export function classifyTopic(title: string, messages: CanonicalMessage[]): TopicCategory {
  const corpus = `${title} ${messages.slice(0, 4).map((m) => m.content).join(' ')}`.toLowerCase();
  if (/(traceback|stack trace|error|bug|exception|crash|fix|failing|500|404|timeout)/.test(corpus)) {
    return 'debugging';
  }
  if (/(schema|architecture|partition|scalab|microservice|system design|diagram|pipeline|vector|index|latency)/.test(corpus)) {
    return 'architecture';
  }
  if (/(function|typescript|python|sql|react|component|regex|script|query|dockerfile|refactor)/.test(corpus)) {
    return 'coding';
  }
  if (/(draft|essay|blog|memo|email|rewrite|tone|summary|outline|copy|documentation)/.test(corpus)) {
    return 'writing';
  }
  if (/(compare|trade-off|literature|paper|benchmark|survey|explain|how does|what is)/.test(corpus)) {
    return 'research';
  }
  return 'personal_ops';
}

export async function computeSha256Hex(payload: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const bytes = new TextEncoder().encode(payload);
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Deterministic fallback FNV-1a 64-bit hex for non-secure contexts
  let h1 = 0x811c9dc5;
  let h2 = 0x811c9dc5;
  for (let i = 0; i < payload.length; i += 1) {
    const c = payload.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c ^ (i & 0xff);
    h2 = Math.imul(h2, 0x01000193);
  }
  return (
    (h1 >>> 0).toString(16).padStart(8, '0') +
    (h2 >>> 0).toString(16).padStart(8, '0')
  ).repeat(4);
}

async function buildCanonicalConversation(params: {
  conversation_id: string;
  platform: PlatformType;
  model: string;
  title: string;
  project_name?: string | null;
  created_at: string;
  updated_at: string;
  messages: CanonicalMessage[];
  redaction_summary: ReturnType<typeof emptyRedactionSummary>;
  reasoning_level?: CanonicalConversation['reasoning_level'];
  token_usage?: CanonicalConversation['token_usage'];
  tool_calls?: CanonicalConversation['tool_calls'];
  subagent_runs?: CanonicalConversation['subagent_runs'];
}): Promise<CanonicalConversation> {
  const canonicalPairs = params.messages.map((m) => ({
    role: m.role,
    content: m.content.trim(),
  }));
  const contentHash = await computeSha256Hex(JSON.stringify(canonicalPairs));
  const dedupKey = `${params.platform}:${params.conversation_id}:${contentHash.slice(0, 12)}`;
  const totalUserChars = params.messages
    .filter((m) => m.role === 'user')
    .reduce((acc, m) => acc + m.content.length, 0);
  const totalAssistantChars = params.messages
    .filter((m) => m.role === 'assistant')
    .reduce((acc, m) => acc + m.content.length, 0);

  return {
    dedup_key: dedupKey,
    conversation_id: params.conversation_id,
    content_hash: contentHash,
    platform: params.platform,
    model: params.model || 'unknown',
    title: params.title || 'Untitled Conversation',
    project_name: params.project_name ?? null,
    created_at: params.created_at,
    updated_at: params.updated_at,
    turn_count: params.messages.length,
    total_user_chars: totalUserChars,
    total_assistant_chars: totalAssistantChars,
    primary_topic: classifyTopic(params.title, params.messages),
    redaction_summary: params.redaction_summary,
    messages: params.messages,
    ...(params.reasoning_level ? { reasoning_level: params.reasoning_level } : {}),
    ...(params.token_usage ? { token_usage: params.token_usage } : {}),
    ...(params.tool_calls && params.tool_calls.length > 0
      ? { tool_calls: params.tool_calls }
      : {}),
    ...(params.subagent_runs && params.subagent_runs.length > 0
      ? { subagent_runs: params.subagent_runs }
      : {}),
  };
}

export interface IngestResult {
  detectedPlatform: PlatformType | 'canonical';
  conversations: CanonicalConversation[];
  quarantined: QuarantinedRecord[];
}

export async function ingestRawExport(
  rawText: string,
  filename = '',
  scrubberOptions: ScrubberOptions = { enableRegexSecrets: true, enablePiiAndNer: true }
): Promise<IngestResult> {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { detectedPlatform: 'fallback', conversations: [], quarantined: [] };
  }

  // 1. Check if already Canonical Archive JSON v1.0
  try {
    const parsed = JSON.parse(trimmed);
    if (
      parsed &&
      typeof parsed === 'object' &&
      !Array.isArray(parsed) &&
      parsed.schema_version === '1.0' &&
      Array.isArray(parsed.conversations)
    ) {
      return {
        detectedPlatform: 'canonical',
        conversations: parsed.conversations as CanonicalConversation[],
        quarantined: [],
      };
    }

    // 2. ChatGPT conversations.json (contains mapping object)
    const items = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed.conversations)
        ? parsed.conversations
        : [parsed];

    if (items.length > 0 && items[0] && typeof items[0] === 'object' && 'mapping' in items[0]) {
      return parseChatGPT(items, scrubberOptions);
    }

    // 3. Claude conversations.json (contains chat_messages array)
    if (items.length > 0 && items[0] && typeof items[0] === 'object' && 'chat_messages' in items[0]) {
      return parseClaude(items, scrubberOptions);
    }

    // 4. Gemini Google Takeout JSON
    if (
      items.length > 0 &&
      items[0] &&
      typeof items[0] === 'object' &&
      (String(items[0].title ?? '').startsWith('Prompted') ||
        String(items[0].header ?? '').toLowerCase().includes('gemini'))
    ) {
      return parseGeminiJson(items, scrubberOptions);
    }

    // 5. Generic JSON array of {role, content}
    if (items.length > 0 && items[0] && ('messages' in items[0] || 'role' in items[0])) {
      const normalized = 'messages' in items[0] ? items : [{ title: filename || 'JSON Chat', messages: items }];
      return parseGenericJson(normalized, scrubberOptions);
    }
  } catch {
    // Non-JSON: check HTML (Gemini Takeout) or Markdown fallback
  }

  if (trimmed.startsWith('<') && (trimmed.includes('Gemini') || trimmed.includes('Prompted'))) {
    return parseGeminiHtml(trimmed, scrubberOptions);
  }

  return parseMarkdownFallback(trimmed, filename, scrubberOptions);
}

async function parseChatGPT(
  items: Record<string, any>[],
  scrubberOptions: ScrubberOptions
): Promise<IngestResult> {
  const conversations: CanonicalConversation[] = [];
  const quarantined: QuarantinedRecord[] = [];

  for (let idx = 0; idx < items.length; idx += 1) {
    const item = items[idx];
    try {
      const convId = String(item.id || item.conversation_id || `chatgpt_${idx}`);
      const mapping: Record<string, any> = item.mapping || {};
      let cursor: string | null = item.current_node ?? null;

      // Fallback if current_node missing: pick leaf node with max create_time
      if (!cursor) {
        const keys = Object.keys(mapping);
        cursor = keys[keys.length - 1] ?? null;
      }

      const orderedNodes: Record<string, any>[] = [];
      const visited = new Set<string>();
      while (cursor && mapping[cursor] && !visited.has(cursor)) {
        visited.add(cursor);
        const node: Record<string, any> = mapping[cursor];
        orderedNodes.push(node);
        cursor = node.parent ?? null;
      }
      orderedNodes.reverse();

      const convCreated = normalizeTimestamp(item.create_time);
      const convUpdated = normalizeTimestamp(item.update_time, convCreated);
      let model = String(item.default_model_slug || 'gpt-4o');
      const messages: CanonicalMessage[] = [];
      let redactions = emptyRedactionSummary();
      const toolCounts = new Map<string, { calls: number; tokens: number }>();
      let hasThinking = false;

      for (const node of orderedNodes) {
        const msg = node.message;
        if (!msg) continue;
        const authorRole = msg.author?.role;
        if (authorRole === 'tool' || (msg.recipient && msg.recipient !== 'all')) {
          const toolName = String(msg.author?.name || msg.recipient || 'tool_call');
          const cur = toolCounts.get(toolName) ?? { calls: 0, tokens: 0 };
          cur.calls += 1;
          cur.tokens += Math.max(80, Math.round(JSON.stringify(msg.content ?? '').length / 4));
          toolCounts.set(toolName, cur);
        }
        if (msg.content?.content_type === 'thoughts' || msg.metadata?.reasoning_status) {
          hasThinking = true;
        }
        if (authorRole !== 'user' && authorRole !== 'assistant') continue;
        if (msg.metadata?.is_visually_hidden_from_conversation) continue;

        const parts = Array.isArray(msg.content?.parts) ? msg.content.parts : [];
        const rawText = parts
          .map((p: unknown) => (typeof p === 'string' ? p : (p as { text?: string })?.text ?? ''))
          .filter(Boolean)
          .join('\n')
          .trim();

        if (!rawText) continue;

        const scrubbed = scrubText(rawText, scrubberOptions);
        redactions = mergeRedactionSummaries(redactions, scrubbed.summary);

        if (msg.metadata?.model_slug && model === 'gpt-4o') {
          model = String(msg.metadata.model_slug);
        }

        messages.push({
          turn_index: messages.length,
          message_id: String(msg.id || `${convId}_t${messages.length}`),
          role: authorRole,
          timestamp: normalizeTimestamp(msg.create_time, convCreated),
          content: scrubbed.text,
          code_block_count: countCodeBlocks(scrubbed.text),
          word_count: countWords(scrubbed.text),
        });
      }

      if (messages.length === 0) continue;

      const toolCalls = Array.from(toolCounts.entries()).map(([tool_name, v]) => ({
        tool_name,
        calls: v.calls,
        tokens_used: v.tokens,
        success_count: v.calls,
      }));

      conversations.push(
        await buildCanonicalConversation({
          conversation_id: convId,
          platform: 'chatgpt',
          model,
          title: String(item.title || 'Untitled ChatGPT Session'),
          created_at: convCreated,
          updated_at: convUpdated,
          messages,
          redaction_summary: redactions,
          ...(hasThinking ? { reasoning_level: 'high' as const } : {}),
          ...(toolCalls.length > 0 ? { tool_calls: toolCalls } : {}),
        })
      );
    } catch (err) {
      quarantined.push({
        index: String(idx),
        platform: 'chatgpt',
        error: err instanceof Error ? err.message : 'Malformed ChatGPT node',
      });
    }
  }

  return { detectedPlatform: 'chatgpt', conversations, quarantined };
}

async function parseClaude(
  items: Record<string, any>[],
  scrubberOptions: ScrubberOptions
): Promise<IngestResult> {
  const conversations: CanonicalConversation[] = [];
  const quarantined: QuarantinedRecord[] = [];

  for (let idx = 0; idx < items.length; idx += 1) {
    const item = items[idx];
    try {
      const convId = String(item.uuid || item.id || `claude_${idx}`);
      const convCreated = normalizeTimestamp(item.created_at);
      const convUpdated = normalizeTimestamp(item.updated_at, convCreated);
      const rawMsgs = Array.isArray(item.chat_messages) ? item.chat_messages : [];
      const messages: CanonicalMessage[] = [];
      let redactions = emptyRedactionSummary();
      const toolCounts = new Map<string, { calls: number; tokens: number }>();
      let hasThinking = false;

      for (let mIdx = 0; mIdx < rawMsgs.length; mIdx += 1) {
        const msg = rawMsgs[mIdx];
        const sender = String(msg.sender || '').toLowerCase();
        if (sender !== 'human' && sender !== 'user' && sender !== 'assistant') continue;
        const role: RoleType = sender === 'human' || sender === 'user' ? 'user' : 'assistant';

        if (Array.isArray(msg.content)) {
          for (const blk of msg.content) {
            if (blk?.type === 'thinking') hasThinking = true;
            if (blk?.type === 'tool_use' && blk.name) {
              const tName = String(blk.name);
              const cur = toolCounts.get(tName) ?? { calls: 0, tokens: 0 };
              cur.calls += 1;
              cur.tokens += Math.max(90, Math.round(JSON.stringify(blk.input ?? {}).length / 4));
              toolCounts.set(tName, cur);
            }
          }
        }

        let rawContent = typeof msg.text === 'string' ? msg.text : '';
        if (!rawContent && Array.isArray(msg.content)) {
          rawContent = msg.content
            .filter((b: any) => b?.type === 'text' && typeof b.text === 'string')
            .map((b: any) => b.text)
            .join('\n');
        }
        rawContent = rawContent.trim();
        if (!rawContent) continue;

        const scrubbed = scrubText(rawContent, scrubberOptions);
        redactions = mergeRedactionSummaries(redactions, scrubbed.summary);

        messages.push({
          turn_index: messages.length,
          message_id: String(msg.uuid || `${convId}_t${mIdx}`),
          role,
          timestamp: normalizeTimestamp(msg.created_at, convCreated),
          content: scrubbed.text,
          code_block_count: countCodeBlocks(scrubbed.text),
          word_count: countWords(scrubbed.text),
        });
      }

      if (messages.length === 0) continue;

      const toolCalls = Array.from(toolCounts.entries()).map(([tool_name, v]) => ({
        tool_name,
        calls: v.calls,
        tokens_used: v.tokens,
        success_count: v.calls,
      }));

      conversations.push(
        await buildCanonicalConversation({
          conversation_id: convId,
          platform: 'claude',
          model: String(item.model || 'claude-3.5-sonnet'),
          title: String(item.name || 'Untitled Claude Session'),
          project_name: item.project_name ?? null,
          created_at: convCreated,
          updated_at: convUpdated,
          messages,
          redaction_summary: redactions,
          ...(hasThinking ? { reasoning_level: 'high' as const } : {}),
          ...(toolCalls.length > 0 ? { tool_calls: toolCalls } : {}),
        })
      );
    } catch (err) {
      quarantined.push({
        index: String(idx),
        platform: 'claude',
        error: err instanceof Error ? err.message : 'Malformed Claude export item',
      });
    }
  }

  return { detectedPlatform: 'claude', conversations, quarantined };
}

async function parseGeminiJson(
  items: Record<string, any>[],
  scrubberOptions: ScrubberOptions
): Promise<IngestResult> {
  const conversations: CanonicalConversation[] = [];
  const quarantined: QuarantinedRecord[] = [];

  for (let idx = 0; idx < items.length; idx += 1) {
    const item = items[idx];
    try {
      const promptRaw = String(item.title || '').replace(/^Prompted\s+/i, '').trim();
      const responseRaw = String(item.response || '').trim();
      const ts = normalizeTimestamp(item.time);
      const idHash = await computeSha256Hex(`${ts}:${promptRaw}`);
      const convId = `gemini_${idHash.slice(0, 12)}`;
      const messages: CanonicalMessage[] = [];
      let redactions = emptyRedactionSummary();

      if (promptRaw) {
        const scrubbed = scrubText(promptRaw, scrubberOptions);
        redactions = mergeRedactionSummaries(redactions, scrubbed.summary);
        messages.push({
          turn_index: 0,
          message_id: `${convId}_t0`,
          role: 'user',
          timestamp: ts,
          content: scrubbed.text,
          code_block_count: countCodeBlocks(scrubbed.text),
          word_count: countWords(scrubbed.text),
        });
      }
      if (responseRaw) {
        const scrubbed = scrubText(responseRaw, scrubberOptions);
        redactions = mergeRedactionSummaries(redactions, scrubbed.summary);
        messages.push({
          turn_index: messages.length,
          message_id: `${convId}_t${messages.length}`,
          role: 'assistant',
          timestamp: ts,
          content: scrubbed.text,
          code_block_count: countCodeBlocks(scrubbed.text),
          word_count: countWords(scrubbed.text),
        });
      }
      if (messages.length === 0) continue;

      conversations.push(
        await buildCanonicalConversation({
          conversation_id: convId,
          platform: 'gemini',
          model: String(item.model || 'gemini-2.5-pro'),
          title: messages[0].content.slice(0, 68),
          created_at: ts,
          updated_at: ts,
          messages,
          redaction_summary: redactions,
        })
      );
    } catch (err) {
      quarantined.push({
        index: String(idx),
        platform: 'gemini',
        error: err instanceof Error ? err.message : 'Malformed Gemini JSON item',
      });
    }
  }

  return { detectedPlatform: 'gemini', conversations, quarantined };
}

async function parseGeminiHtml(
  html: string,
  scrubberOptions: ScrubberOptions
): Promise<IngestResult> {
  const conversations: CanonicalConversation[] = [];
  const quarantined: QuarantinedRecord[] = [];
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const cells = Array.from(doc.querySelectorAll('.content-cell, .outer-cell'));

  for (let idx = 0; idx < cells.length; idx += 1) {
    try {
      const text = (cells[idx].textContent || '').replace(/\s+/g, ' ').trim();
      if (!text.includes('Prompted')) continue;
      const afterPrompted = text.split(/Prompted\s+/i)[1] || '';
      const dateMatch = afterPrompted.match(/([A-Z][a-z]{2}\s+\d{1,2},\s+\d{4}(?:,\s+\d{1,2}:\d{2}(?::\d{2})?\s*(?:AM|PM)?)?)/);
      const ts = dateMatch ? normalizeTimestamp(dateMatch[1]) : normalizeTimestamp(null);
      const promptClean = dateMatch ? afterPrompted.slice(0, dateMatch.index).trim() : afterPrompted.trim();
      if (!promptClean) continue;

      const scrubbed = scrubText(promptClean, scrubberOptions);
      const hash = await computeSha256Hex(`${ts}:${scrubbed.text}`);
      const convId = `gemini_html_${hash.slice(0, 12)}`;

      conversations.push(
        await buildCanonicalConversation({
          conversation_id: convId,
          platform: 'gemini',
          model: 'gemini-takeout',
          title: scrubbed.text.slice(0, 68),
          created_at: ts,
          updated_at: ts,
          messages: [
            {
              turn_index: 0,
              message_id: `${convId}_t0`,
              role: 'user',
              timestamp: ts,
              content: scrubbed.text,
              code_block_count: countCodeBlocks(scrubbed.text),
              word_count: countWords(scrubbed.text),
            },
          ],
          redaction_summary: scrubbed.summary,
        })
      );
    } catch (err) {
      quarantined.push({
        index: String(idx),
        platform: 'gemini',
        error: err instanceof Error ? err.message : 'Malformed Gemini HTML cell',
      });
    }
  }

  return { detectedPlatform: 'gemini', conversations, quarantined };
}

async function parseGenericJson(
  items: Record<string, any>[],
  scrubberOptions: ScrubberOptions
): Promise<IngestResult> {
  const conversations: CanonicalConversation[] = [];
  const quarantined: QuarantinedRecord[] = [];

  for (let idx = 0; idx < items.length; idx += 1) {
    const item = items[idx];
    try {
      const rawMsgs = Array.isArray(item.messages) ? item.messages : [];
      const ts = normalizeTimestamp(item.created_at ?? item.timestamp);
      const messages: CanonicalMessage[] = [];
      let redactions = emptyRedactionSummary();

      for (let mIdx = 0; mIdx < rawMsgs.length; mIdx += 1) {
        const m = rawMsgs[mIdx];
        const role: RoleType = String(m.role || '').toLowerCase() === 'assistant' ? 'assistant' : 'user';
        const content = String(m.content || '').trim();
        if (!content) continue;
        const scrubbed = scrubText(content, scrubberOptions);
        redactions = mergeRedactionSummaries(redactions, scrubbed.summary);
        messages.push({
          turn_index: messages.length,
          message_id: `gen_${idx}_t${messages.length}`,
          role,
          timestamp: normalizeTimestamp(m.timestamp, ts),
          content: scrubbed.text,
          code_block_count: countCodeBlocks(scrubbed.text),
          word_count: countWords(scrubbed.text),
        });
      }

      if (messages.length === 0) continue;
      const hash = await computeSha256Hex(JSON.stringify(messages.map((m) => m.content)));
      conversations.push(
        await buildCanonicalConversation({
          conversation_id: String(item.id || `dump_${hash.slice(0, 12)}`),
          platform: 'fallback',
          model: String(item.model || 'json-dump'),
          title: String(item.title || messages[0].content.slice(0, 64)),
          created_at: ts,
          updated_at: ts,
          messages,
          redaction_summary: redactions,
        })
      );
    } catch (err) {
      quarantined.push({
        index: String(idx),
        platform: 'fallback',
        error: err instanceof Error ? err.message : 'Malformed JSON dump',
      });
    }
  }
  return { detectedPlatform: 'fallback', conversations, quarantined };
}

async function parseMarkdownFallback(
  rawText: string,
  filename: string,
  scrubberOptions: ScrubberOptions
): Promise<IngestResult> {
  const ts = normalizeTimestamp(null);
  const splitRegex = /(?:^|\n)(?:#{1,4}\s*|\*\*)(User|Human|Assistant|Model)(?:\*\*)?:?\s*\n?/gi;
  const parts = rawText.split(splitRegex);
  const messages: CanonicalMessage[] = [];
  let redactions = emptyRedactionSummary();

  if (parts.length >= 3) {
    for (let i = 1; i < parts.length - 1; i += 2) {
      const rawRole = parts[i].toLowerCase();
      const body = (parts[i + 1] || '').trim();
      if (!body) continue;
      const role: RoleType = rawRole === 'user' || rawRole === 'human' ? 'user' : 'assistant';
      const scrubbed = scrubText(body, scrubberOptions);
      redactions = mergeRedactionSummaries(redactions, scrubbed.summary);
      messages.push({
        turn_index: messages.length,
        message_id: `md_t${messages.length}`,
        role,
        timestamp: ts,
        content: scrubbed.text,
        code_block_count: countCodeBlocks(scrubbed.text),
        word_count: countWords(scrubbed.text),
      });
    }
  } else {
    const scrubbed = scrubText(rawText, scrubberOptions);
    redactions = scrubbed.summary;
    messages.push({
      turn_index: 0,
      message_id: 'md_t0',
      role: 'user',
      timestamp: ts,
      content: scrubbed.text,
      code_block_count: countCodeBlocks(scrubbed.text),
      word_count: countWords(scrubbed.text),
    });
  }

  const hash = await computeSha256Hex(rawText);
  const convId = `fallback_${hash.slice(0, 12)}`;
  const conv = await buildCanonicalConversation({
    conversation_id: convId,
    platform: 'fallback',
    model: 'markdown-transcript',
    title: filename ? filename.replace(/\.[^.]+$/, '') : messages[0]?.content.slice(0, 64) || 'Markdown Transcript',
    created_at: ts,
    updated_at: ts,
    messages,
    redaction_summary: redactions,
  });

  return { detectedPlatform: 'fallback', conversations: [conv], quarantined: [] };
}

export function mergeConversationsAtomically(
  existing: CanonicalConversation[],
  incoming: CanonicalConversation[],
  quarantined: QuarantinedRecord[] = []
): { merged: CanonicalConversation[]; report: MergeReport } {
  const index = new Map<string, CanonicalConversation>();
  for (const c of existing) {
    index.set(`${c.platform}:${c.conversation_id}`, c);
  }

  let added = 0;
  let updated = 0;
  let skipped = 0;
  let redactions = 0;

  for (const conv of incoming) {
    const key = `${conv.platform}:${conv.conversation_id}`;
    redactions += sumRedactions(conv.redaction_summary);
    const current = index.get(key);
    if (!current) {
      index.set(key, conv);
      added += 1;
    } else if (current.content_hash !== conv.content_hash) {
      index.set(key, conv);
      updated += 1;
    } else {
      skipped += 1;
    }
  }

  const merged = Array.from(index.values()).sort((a, b) =>
    a.created_at.localeCompare(b.created_at)
  );

  return {
    merged,
    report: {
      added,
      updated,
      skipped,
      quarantined: quarantined.length,
      redactions,
      quarantined_details: quarantined,
    },
  };
}

export function buildCanonicalArchivePayload(
  conversations: CanonicalConversation[]
): CanonicalArchive {
  const platforms = Array.from(new Set(conversations.map((c) => c.platform)));
  const turnCount = conversations.reduce((acc, c) => acc + c.turn_count, 0);
  const redactions = conversations.reduce(
    (acc, c) => acc + sumRedactions(c.redaction_summary),
    0
  );
  return {
    schema_version: '1.0',
    generated_at: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    archive_stats: {
      conversation_count: conversations.length,
      turn_count: turnCount,
      platforms,
      redactions_applied: redactions,
    },
    conversations,
  };
}

export const SAMPLE_EXPORTS: Record<string, { filename: string; label: string; content: string }> = {
  chatgpt: {
    filename: 'chatgpt_conversations_sample.json',
    label: 'ChatGPT mapping tree (with active branch + synthetic API key)',
    content: JSON.stringify(
      [
        {
          id: 'conv_chatgpt_demo_01',
          title: 'Zero-Downtime Postgres Partition Migration',
          create_time: 1764259200,
          update_time: 1764260100,
          default_model_slug: 'gpt-4o',
          current_node: 'node_4',
          mapping: {
            root: { id: 'root', parent: null, children: ['node_1'], message: null },
            node_1: {
              id: 'node_1',
              parent: 'root',
              children: ['node_2', 'node_abandoned'],
              message: {
                id: 'msg_1',
                author: { role: 'user' },
                create_time: 1764259205,
                content: {
                  parts: [
                    'We need to partition our events table by month. Connect string is postgresql://admin:Sup3rSecret99@db.internal:5432/prod and contact Elena Rostova at elena.rostova@acme.io.\n\nConstraints:\n- Zero table locks\n- Rollback trigger',
                  ],
                },
              },
            },
            node_abandoned: {
              id: 'node_abandoned',
              parent: 'node_1',
              children: [],
              message: {
                id: 'msg_abandoned',
                author: { role: 'assistant' },
                create_time: 1764259220,
                content: { parts: ['Abandoned branch response that should NOT appear in active thread.'] },
              },
            },
            node_2: {
              id: 'node_2',
              parent: 'node_1',
              children: ['node_3'],
              message: {
                id: 'msg_2',
                author: { role: 'assistant' },
                create_time: 1764259240,
                content: {
                  parts: [
                    'Use dual-write triggers + `ATTACH PARTITION` after backfill:\n```sql\nCREATE TABLE events_new (LIKE events INCLUDING ALL) PARTITION BY RANGE (created_at);\n```',
                  ],
                },
              },
            },
            node_3: {
              id: 'node_3',
              parent: 'node_2',
              children: ['node_4'],
              message: {
                id: 'msg_3',
                author: { role: 'user' },
                create_time: 1764259500,
                content: { parts: ['What if backfill stalls under high write QPS? Include batch throttle parameters.'] },
              },
            },
            node_4: {
              id: 'node_4',
              parent: 'node_3',
              children: [],
              message: {
                id: 'msg_4',
                author: { role: 'assistant' },
                create_time: 1764259580,
                content: {
                  parts: [
                    'Cap each transaction at 5,000 rows with `pg_sleep(0.05)` between chunks and monitor `pg_stat_activity` lock wait counts.',
                  ],
                },
              },
            },
          },
        },
      ],
      null,
      2
    ),
  },
  claude: {
    filename: 'claude_conversations_sample.json',
    label: 'Claude project export (with Bearer token & structured prompt)',
    content: JSON.stringify(
      [
        {
          uuid: 'claude_demo_01',
          name: 'TypeScript AST Validator for Prompt Contracts',
          project_name: 'Compiler Tooling',
          model: 'claude-3.5-sonnet',
          created_at: '2026-11-24T14:10:00Z',
          updated_at: '2026-11-24T14:26:00Z',
          chat_messages: [
            {
              uuid: 'c_m1',
              sender: 'human',
              created_at: '2026-11-24T14:10:00Z',
              text: 'Build a strict TypeScript schema validator for our webhook payload. Ignore token sk-ant-api03-DemoSecretKey1234567890abcd in old logs.\n\n1. Validate ISO-8601 UTC\n2. Reject unknown enum values',
            },
            {
              uuid: 'c_m2',
              sender: 'assistant',
              created_at: '2026-11-24T14:10:45Z',
              text: 'Here is a zero-dependency validator using type guards:\n```ts\nexport function isUtcIso(val: string): boolean {\n  return /^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}Z$/.test(val);\n}\n```',
            },
          ],
        },
      ],
      null,
      2
    ),
  },
  gemini: {
    filename: 'MyActivity_Gemini_Apps.html',
    label: 'Google Takeout Gemini Apps HTML activity export',
    content: `<!doctype html><html><body>
      <div class="outer-cell"><div class="content-cell">Prompted Summarize trade-offs between FAISS IndexFlatIP and ChromaDB HNSW for 50k local turn embeddings. Include Windows memory footprint notes. Nov 26, 2026, 9:15 AM</div></div>
    </body></html>`,
  },
  markdown: {
    filename: 'debugging_session.md',
    label: 'Markdown transcript dump (with AWS key redaction)',
    content: `### User
Our S3 uploader threw AccessDenied even with AKIAIOSFODNN7EXAMPLE configured. Why does multipart upload fail?

### Assistant
Check bucket policy permissions for \`s3:AbortMultipartUpload\` and verify region alignment between the STS client and target bucket.`,
  },
};

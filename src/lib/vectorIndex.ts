import type {
  CanonicalConversation,
  PlatformType,
  SemanticSearchHit,
  TopicCategory,
  TurnVectorRecord,
} from '../types/archive';

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}

export interface SearchFilters {
  platform?: PlatformType | 'all';
  topic?: TopicCategory | 'all';
  month?: string;
}

export function rankVectorHits(
  queryEmbedding: number[],
  vectors: TurnVectorRecord[],
  topK = 12,
  filters?: SearchFilters
): SemanticSearchHit[] {
  const filtered = vectors.filter((v) => {
    if (filters?.platform && filters.platform !== 'all' && v.platform !== filters.platform) {
      return false;
    }
    if (filters?.topic && filters.topic !== 'all' && v.primary_topic !== filters.topic) {
      return false;
    }
    if (filters?.month && filters.month !== 'all' && v.month !== filters.month) {
      return false;
    }
    return true;
  });

  return filtered
    .map((v) => ({
      doc_id: v.doc_id,
      conversation_id: v.conversation_id,
      turn_index: v.turn_index,
      score: Number(cosineSimilarity(queryEmbedding, v.embedding).toFixed(4)),
      mode: 'vector' as const,
      platform: v.platform,
      title: v.title,
      timestamp: v.timestamp,
      snippet: v.snippet,
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}

export function lexicalFallbackSearch(
  query: string,
  conversations: CanonicalConversation[],
  topK = 12,
  filters?: SearchFilters
): SemanticSearchHit[] {
  const terms = query
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.replace(/[^\w-]/g, ''))
    .filter((t) => t.length >= 2);

  if (terms.length === 0) return [];

  const hits: SemanticSearchHit[] = [];
  for (const conv of conversations) {
    if (filters?.platform && filters.platform !== 'all' && conv.platform !== filters.platform) {
      continue;
    }
    if (filters?.topic && filters.topic !== 'all' && conv.primary_topic !== filters.topic) {
      continue;
    }
    if (filters?.month && filters.month !== 'all' && !conv.created_at.startsWith(filters.month)) {
      continue;
    }

    for (const msg of conv.messages) {
      const hay = `${conv.title} ${conv.primary_topic} ${msg.content}`.toLowerCase();
      let matched = 0;
      let tf = 0;
      for (const term of terms) {
        if (hay.includes(term)) {
          matched += 1;
          tf += hay.split(term).length - 1;
        }
      }
      if (matched === 0) continue;

      const score = Math.min(0.99, (matched / terms.length) * 0.7 + Math.min(tf, 6) * 0.05);
      hits.push({
        doc_id: `${conv.platform}:${conv.conversation_id}:${msg.turn_index}`,
        conversation_id: conv.conversation_id,
        turn_index: msg.turn_index,
        score: Number(score.toFixed(4)),
        mode: 'lexical',
        platform: conv.platform,
        title: conv.title,
        timestamp: msg.timestamp,
        snippet: msg.content.slice(0, 280),
      });
    }
  }

  return hits.sort((a, b) => b.score - a.score).slice(0, topK);
}

export function buildTurnEmbedDocuments(
  conversations: CanonicalConversation[],
  existingVectors: TurnVectorRecord[]
): Array<{
  doc_id: string;
  conversation_id: string;
  content_hash: string;
  turn_index: number;
  role: 'user' | 'assistant';
  platform: PlatformType;
  model: string;
  primary_topic: TopicCategory;
  month: string;
  timestamp: string;
  title: string;
  snippet: string;
  embedText: string;
}> {
  const existingMap = new Map<string, string>();
  for (const v of existingVectors) {
    existingMap.set(v.doc_id, v.content_hash);
  }

  const pending = [];
  for (const conv of conversations) {
    const month = conv.created_at.slice(0, 7);
    for (const msg of conv.messages) {
      const docId = `${conv.platform}:${conv.conversation_id}:${msg.turn_index}`;
      if (existingMap.get(docId) === conv.content_hash) {
        continue;
      }
      pending.push({
        doc_id: docId,
        conversation_id: conv.conversation_id,
        content_hash: conv.content_hash,
        turn_index: msg.turn_index,
        role: msg.role,
        platform: conv.platform,
        model: conv.model,
        primary_topic: conv.primary_topic,
        month,
        timestamp: msg.timestamp,
        title: conv.title,
        snippet: msg.content.slice(0, 320),
        embedText: `[${conv.platform} | ${conv.primary_topic} | ${conv.title}] ${msg.role}: ${msg.content.slice(0, 1400)}`,
      });
    }
  }
  return pending;
}

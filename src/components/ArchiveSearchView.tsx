import { useMemo, useState } from 'react';
import { Search, Download, Sparkles, X, Loader2 } from 'lucide-react';
import type {
  CanonicalConversation,
  InteractionMetricsRow,
  PlatformType,
  TopicCategory,
  TurnMetricsRow,
  TurnVectorRecord,
} from '../types/archive';
import {
  buildTurnEmbedDocuments,
  lexicalFallbackSearch,
  rankVectorHits,
} from '../lib/vectorIndex';
import {
  downloadTextFile,
  INTERACTIONS_CSV_HEADERS,
  serializeToCsv,
  TURNS_CSV_HEADERS,
} from '../lib/metrics';
import { buildCanonicalArchivePayload } from '../lib/ingestors';

interface ArchiveSearchViewProps {
  conversations: CanonicalConversation[];
  interactions: InteractionMetricsRow[];
  turns: TurnMetricsRow[];
  vectors: TurnVectorRecord[];
  onSaveVectors: (vectors: TurnVectorRecord[]) => void;
}

export default function ArchiveSearchView({
  conversations,
  interactions,
  turns,
  vectors,
  onSaveVectors,
}: ArchiveSearchViewProps) {
  const [searchMode, setSearchMode] = useState<'filter' | 'semantic'>('filter');
  const [query, setQuery] = useState('');
  const [platform, setPlatform] = useState<PlatformType | 'all'>('all');
  const [topic, setTopic] = useState<TopicCategory | 'all'>('all');
  const [codeOnly, setCodeOnly] = useState(false);

  const [selectedConvId, setSelectedConvId] = useState<string | null>(null);
  const [isIndexing, setIsIndexing] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [semanticHits, setSemanticHits] = useState<
    ReturnType<typeof lexicalFallbackSearch>
  >([]);
  const [vectorError, setVectorError] = useState<string | null>(null);

  const totalTurnCount = useMemo(
    () => conversations.reduce((acc, c) => acc + c.turn_count, 0),
    [conversations]
  );

  const pendingEmbedCount = useMemo(
    () => buildTurnEmbedDocuments(conversations, vectors).length,
    [conversations, vectors]
  );

  const filteredConversations = useMemo(() => {
    const q = query.trim().toLowerCase();
    return conversations
      .filter((c) => {
        if (platform !== 'all' && c.platform !== platform) return false;
        if (topic !== 'all' && c.primary_topic !== topic) return false;
        if (codeOnly && !c.messages.some((m) => m.code_block_count > 0)) return false;
        if (q && searchMode === 'filter') {
          const hay = `${c.title} ${c.model} ${c.messages.map((m) => m.content).join(' ')}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .slice()
      .reverse();
  }, [conversations, platform, topic, codeOnly, query, searchMode]);

  const selectedConversation = useMemo(
    () => conversations.find((c) => c.conversation_id === selectedConvId) ?? null,
    [conversations, selectedConvId]
  );

  async function handleIndexVectors() {
    setVectorError(null);
    const pending = buildTurnEmbedDocuments(conversations, vectors);
    if (pending.length === 0) return;

    setIsIndexing(true);
    try {
      const nextVectors = [...vectors];
      const existingMap = new Map(nextVectors.map((v) => [v.doc_id, v]));

      // Batch into chunks of 40 turns per request
      for (let i = 0; i < pending.length; i += 40) {
        const chunk = pending.slice(i, i + 40);
        const resp = await fetch('/api/embed', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ texts: chunk.map((d) => d.embedText) }),
        });
        const data = await resp.json();
        if (!resp.ok) {
          throw new Error(data.error || 'Embedding request failed');
        }
        const embeddings: number[][] = data.embeddings || [];
        chunk.forEach((doc, idx) => {
          const vec = embeddings[idx];
          if (Array.isArray(vec) && vec.length > 0) {
            existingMap.set(doc.doc_id, {
              doc_id: doc.doc_id,
              conversation_id: doc.conversation_id,
              content_hash: doc.content_hash,
              turn_index: doc.turn_index,
              role: doc.role,
              platform: doc.platform,
              model: doc.model,
              primary_topic: doc.primary_topic,
              month: doc.month,
              timestamp: doc.timestamp,
              title: doc.title,
              snippet: doc.snippet,
              embedding: vec,
            });
          }
        });
      }

      onSaveVectors(Array.from(existingMap.values()));
    } catch (err) {
      setVectorError(
        err instanceof Error ? err.message : 'Unable to build turn vector index.'
      );
    } finally {
      setIsIndexing(false);
    }
  }

  async function runSemanticSearch() {
    const trimmed = query.trim();
    if (!trimmed) {
      setSemanticHits([]);
      return;
    }

    setVectorError(null);
    if (vectors.length === 0) {
      // Immediate lexical-semantic fallback when embeddings aren't built yet
      setSemanticHits(
        lexicalFallbackSearch(trimmed, conversations, 15, { platform, topic })
      );
      return;
    }

    setIsSearching(true);
    try {
      const resp = await fetch('/api/embed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ texts: [trimmed] }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Query embedding failed');
      }
      const qVec = data.embeddings?.[0];
      if (Array.isArray(qVec) && qVec.length > 0) {
        setSemanticHits(
          rankVectorHits(qVec, vectors, 15, { platform, topic })
        );
      } else {
        setSemanticHits(
          lexicalFallbackSearch(trimmed, conversations, 15, { platform, topic })
        );
      }
    } catch (err) {
      // Graceful fallback to lexical scoring while surfacing notice
      setVectorError(
        err instanceof Error
          ? `${err.message} — showing lexical fallback matches.`
          : 'Vector search unavailable — showing lexical fallback matches.'
      );
      setSemanticHits(
        lexicalFallbackSearch(trimmed, conversations, 15, { platform, topic })
      );
    } finally {
      setIsSearching(false);
    }
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-5">
        <div>
          <h1 className="text-[24px] leading-tight font-semibold text-slate-950 tracking-[-0.02em]">
            Canonical Archive & Semantic Turn Search
          </h1>
          <p className="text-[14px] text-slate-600 mt-1">
            {conversations.length} conversations · {totalTurnCount} turns ·{' '}
            <span className="font-mono tabular-nums font-medium text-slate-800">{vectors.length}</span> turns vector-indexed
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => {
              const payload = buildCanonicalArchivePayload(conversations);
              downloadTextFile(
                'canonical_archive_v1.json',
                JSON.stringify(payload, null, 2),
                'application/json'
              );
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-gradient-to-b from-white to-slate-50 border border-slate-300/80 rounded-lg shadow-[0_1px_2px_rgba(15,23,42,0.04)] hover:border-slate-400 transition-all duration-150 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 text-slate-600" />
            Canonical JSON
          </button>
          <button
            onClick={() => {
              const csv = serializeToCsv(interactions, INTERACTIONS_CSV_HEADERS);
              downloadTextFile('interactions_metrics.csv', csv, 'text/csv;charset=utf-8');
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-gradient-to-b from-white to-slate-50 border border-slate-300/80 rounded-lg shadow-[0_1px_2px_rgba(15,23,42,0.04)] hover:border-slate-400 transition-all duration-150 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 text-slate-600" />
            interactions_metrics.csv
          </button>
          <button
            onClick={() => {
              const csv = serializeToCsv(turns, TURNS_CSV_HEADERS);
              downloadTextFile('turns_metrics.csv', csv, 'text/csv;charset=utf-8');
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-gradient-to-b from-white to-slate-50 border border-slate-300/80 rounded-lg shadow-[0_1px_2px_rgba(15,23,42,0.04)] hover:border-slate-400 transition-all duration-150 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 text-slate-600" />
            turns_metrics.csv
          </button>
        </div>
      </div>

      {/* Search & Mode Bar */}
      <div className="enterprise-card p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-200/80 border border-slate-300/70 rounded-lg">
            <button
              onClick={() => setSearchMode('filter')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-all duration-150 whitespace-nowrap ${
                searchMode === 'filter'
                  ? 'bg-white text-slate-950 shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                  : 'text-slate-700 hover:text-slate-950'
              }`}
            >
              Archive Filter
            </button>
            <button
              onClick={() => setSearchMode('semantic')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-all duration-150 whitespace-nowrap ${
                searchMode === 'semantic'
                  ? 'bg-white text-slate-950 shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                  : 'text-slate-700 hover:text-slate-950'
              }`}
            >
              Semantic Turn Search
            </button>
          </div>

          <button
            onClick={handleIndexVectors}
            disabled={isIndexing || pendingEmbedCount === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-gradient-to-b from-blue-600 to-blue-700 rounded-lg hover:from-blue-700 hover:to-blue-800 disabled:opacity-50 transition-all duration-150 whitespace-nowrap"
          >
            {isIndexing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            {pendingEmbedCount === 0
              ? 'All Turns Vector-Indexed'
              : `Index ${pendingEmbedCount} Pending Turns`}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[240px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && searchMode === 'semantic') {
                  runSemanticSearch();
                }
              }}
              placeholder={
                searchMode === 'semantic'
                  ? 'Ask a conceptual query (e.g., "how to prevent IndexedDB transaction timeouts") and press Enter...'
                  : 'Filter by title, model, or transcript keywords...'
              }
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-md bg-slate-50 focus:bg-white focus:outline-none focus:border-blue-700"
            />
          </div>

          {searchMode === 'semantic' && (
            <button
              onClick={runSemanticSearch}
              disabled={isSearching}
              className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              {isSearching ? 'Searching...' : 'Run Vector Search'}
            </button>
          )}

          <select
            value={platform}
            onChange={(e) => setPlatform(e.target.value as PlatformType | 'all')}
            className="px-3 py-2 text-xs border border-slate-200 rounded-md bg-white text-slate-700"
          >
            <option value="all">All Platforms</option>
            <option value="chatgpt">ChatGPT</option>
            <option value="claude">Claude</option>
            <option value="gemini">Gemini</option>
            <option value="fallback">Markdown / Fallback</option>
          </select>

          <select
            value={topic}
            onChange={(e) => setTopic(e.target.value as TopicCategory | 'all')}
            className="px-3 py-2 text-xs border border-slate-200 rounded-md bg-white text-slate-700"
          >
            <option value="all">All Topics</option>
            <option value="architecture">Architecture</option>
            <option value="coding">Coding</option>
            <option value="debugging">Debugging</option>
            <option value="research">Research</option>
            <option value="writing">Writing</option>
            <option value="personal_ops">Personal Ops</option>
          </select>

          {searchMode === 'filter' && (
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={codeOnly}
                onChange={(e) => setCodeOnly(e.target.checked)}
                className="accent-blue-700"
              />
              Has code blocks
            </label>
          )}
        </div>

        {vectorError && (
          <div className="p-3 text-xs bg-amber-50 border border-amber-200 text-amber-900 rounded-md">
            {vectorError}
          </div>
        )}
      </div>

      {/* Results View */}
      {searchMode === 'semantic' ? (
        <div
          key="mode-semantic"
          className="enterprise-card divide-y divide-slate-100 animate-tab-enter"
        >
          {isSearching ? (
            <div className="p-6 space-y-4">
              {[0, 1, 2].map((idx) => (
                <div key={idx} className="p-4 border border-slate-200/70 rounded-lg space-y-2.5 skeleton-pulse">
                  <div className="h-4 w-56 bg-slate-200 rounded" />
                  <div className="h-3 w-80 bg-slate-100 rounded" />
                  <div className="h-3 w-full bg-slate-100 rounded" />
                </div>
              ))}
            </div>
          ) : semanticHits.length === 0 ? (
            <div className="p-12 text-center text-sm text-slate-600">
              Enter a semantic query above and click <strong>Run Vector Search</strong> to
              retrieve matching turns by meaning.
            </div>
          ) : (
            semanticHits.map((hit) => (
              <button
                key={hit.doc_id}
                onClick={() => setSelectedConvId(hit.conversation_id)}
                className="w-full text-left p-6 hover:bg-slate-50/80 transition-colors flex items-start justify-between gap-4"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold text-slate-950 truncate">
                    {hit.title}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 mt-1">
                    <span className="capitalize">{hit.platform}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">Turn #{hit.turn_index}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{hit.timestamp.slice(0, 10)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{hit.mode === 'vector' ? 'Gemini Embedding Cosine' : 'Lexical Fallback'}</span>
                  </div>
                  <p className="text-xs text-slate-700 mt-2 line-clamp-2 leading-relaxed">
                    {hit.snippet}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-xs font-mono tabular-nums font-semibold text-blue-700">
                    {hit.score.toFixed(3)}
                  </div>
                  <div className="text-[11px] text-slate-500">similarity</div>
                </div>
              </button>
            ))
          )}
        </div>
      ) : (
        <div
          key="mode-filter"
          className="enterprise-card overflow-hidden animate-tab-enter"
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="enterprise-th">
                <tr>
                  <th className="py-3 px-5 font-semibold">Conversation Title</th>
                  <th className="py-3 px-4 font-semibold">Platform / Model</th>
                  <th className="py-3 px-4 font-semibold">Topic</th>
                  <th className="py-3 px-4 font-semibold">Date (UTC)</th>
                  <th className="py-3 px-4 font-semibold text-right">Turns</th>
                  <th className="py-3 px-5 font-semibold text-right">User Chars</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredConversations.map((conv) => (
                  <tr
                    key={conv.dedup_key}
                    onClick={() => setSelectedConvId(conv.conversation_id)}
                    className="hover:bg-slate-50/90 cursor-pointer transition-colors"
                  >
                    <td className="py-3.5 px-5 font-medium text-slate-950 max-w-md truncate">
                      {conv.title}
                    </td>
                    <td className="py-3.5 px-4 text-slate-700">
                      <span className="capitalize">{conv.platform}</span>
                      <span className="text-slate-400 mx-1">·</span>
                      <span className="font-mono text-[11px]">{conv.model}</span>
                    </td>
                    <td className="py-3.5 px-4 text-slate-700 capitalize">
                      {conv.primary_topic.replace('_', ' ')}
                    </td>
                    <td className="py-3.5 px-4 font-mono tabular-nums text-slate-700">
                      {conv.created_at.slice(0, 10)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-800">
                      {conv.turn_count}
                    </td>
                    <td className="py-3.5 px-5 text-right font-mono tabular-nums text-slate-800">
                      {conv.total_user_chars}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {filteredConversations.length === 0 && (
            <div className="p-10 text-center text-sm text-slate-600">
              No archived conversations match your active filters.
            </div>
          )}
        </div>
      )}

      {/* Slide-over Thread Inspector */}
      {selectedConversation && (
        <div className="fixed inset-0 z-50 bg-slate-950/35 backdrop-blur-[1px] flex justify-end">
          <div className="w-full max-w-2xl bg-white h-full border-l border-slate-200 flex flex-col animate-drawer-enter shadow-2xl">
            <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4">
              <div className="min-w-0">
                <h3 className="text-base font-semibold text-slate-900 truncate">
                  {selectedConversation.title}
                </h3>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-1">
                  <span className="capitalize">{selectedConversation.platform}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">{selectedConversation.model}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {selectedConversation.created_at}
                  </span>
                </div>
                <div className="text-[11px] font-mono text-slate-400 mt-1 truncate">
                  dedup_key: {selectedConversation.dedup_key}
                </div>
              </div>
              <button
                onClick={() => setSelectedConvId(null)}
                aria-label="Close inspector"
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-4">
              {selectedConversation.messages.map((msg) => (
                <div
                  key={msg.message_id}
                  className={`p-4 rounded-lg border ${
                    msg.role === 'user'
                      ? 'bg-slate-50 border-slate-200'
                      : 'bg-white border-slate-200'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
                    <span className="font-semibold text-slate-800 uppercase tracking-wide">
                      {msg.role}
                    </span>
                    <span className="font-mono tabular-nums">
                      Turn {msg.turn_index} · {msg.word_count} words ·{' '}
                      {msg.code_block_count} code blocks
                    </span>
                  </div>
                  <div className="text-sm text-slate-800 whitespace-pre-wrap leading-relaxed font-sans">
                    {msg.content}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

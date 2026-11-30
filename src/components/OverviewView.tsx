import { useMemo, useState } from 'react';
import type {
  CanonicalConversation,
  InteractionMetricsRow,
  PlatformType,
  TopicCategory,
} from '../types/archive';
import { buildMonthlyStats, buildUsageHeatmap } from '../lib/metrics';
import { calculateSentimentAnalysis } from '../lib/analysis';

interface OverviewViewProps {
  conversations: CanonicalConversation[];
  interactions: InteractionMetricsRow[];
  onNavigateIngest: () => void;
}

const PLATFORM_COLORS: Record<PlatformType, { label: string; color: string }> = {
  chatgpt: { label: 'ChatGPT', color: '#334155' },
  claude: { label: 'Claude', color: '#0F766E' },
  gemini: { label: 'Gemini', color: '#1D4ED8' },
  fallback: { label: 'Markdown / Other', color: '#94A3B8' },
};

const TOPIC_META: Record<TopicCategory, { label: string; color: string }> = {
  architecture: { label: 'Architecture', color: '#1D4ED8' },
  coding: { label: 'Coding', color: '#0F766E' },
  debugging: { label: 'Debugging', color: '#D97706' },
  research: { label: 'Research', color: '#475569' },
  writing: { label: 'Writing', color: '#64748B' },
  personal_ops: { label: 'Personal Ops', color: '#94A3B8' },
};

const DAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const MODEL_PALETTE = [
  '#1D4ED8',
  '#0F766E',
  '#334155',
  '#3B82F6',
  '#14B8A6',
  '#D97706',
  '#64748B',
  '#94A3B8',
];

export default function OverviewView({
  conversations,
  interactions,
  onNavigateIngest,
}: OverviewViewProps) {
  const [platformFilter, setPlatformFilter] = useState<PlatformType | 'all'>('all');
  const [hoveredMonth, setHoveredMonth] = useState<string | null>(null);
  const [hoveredSentimentIdx, setHoveredSentimentIdx] = useState<number | null>(null);
  const [hoveredModel, setHoveredModel] = useState<string | null>(null);
  const [movingWindow, setMovingWindow] = useState<number>(5);
  const [hoveredCell, setHoveredCell] = useState<{
    day: number;
    hour: number;
    count: number;
  } | null>(null);

  const filtered = useMemo(() => {
    if (platformFilter === 'all') return interactions;
    return interactions.filter((r) => r.platform === platformFilter);
  }, [interactions, platformFilter]);

  const monthlyStats = useMemo(() => buildMonthlyStats(filtered), [filtered]);
  const heatmapGrid = useMemo(() => buildUsageHeatmap(filtered), [filtered]);
  const sentimentAnalysis = useMemo(
    () => calculateSentimentAnalysis(conversations, platformFilter, movingWindow),
    [conversations, platformFilter, movingWindow]
  );

  const modelDistribution = useMemo(() => {
    const counts = new Map<string, { count: number; turns: number }>();
    for (const r of interactions) {
      const key = r.model || 'unknown';
      const entry = counts.get(key) ?? { count: 0, turns: 0 };
      entry.count += 1;
      entry.turns += r.turn_count;
      counts.set(key, entry);
    }

    const sorted = Array.from(counts.entries())
      .map(([model, stats]) => ({ model, ...stats }))
      .sort((a, b) => b.count - a.count);

    const top = sorted.slice(0, 7);
    if (sorted.length > 7) {
      const rest = sorted.slice(7).reduce(
        (acc, item) => ({
          count: acc.count + item.count,
          turns: acc.turns + item.turns,
        }),
        { count: 0, turns: 0 }
      );
      top.push({ model: 'Other Models', ...rest });
    }

    const total = interactions.length || 1;
    let cumulativeAngle = -Math.PI / 2;
    return top.map((item, idx) => {
      const fraction = item.count / total;
      const angle = fraction * Math.PI * 2;
      const startAngle = cumulativeAngle;
      const endAngle = cumulativeAngle + angle;
      cumulativeAngle = endAngle;
      return {
        ...item,
        pct: Number((fraction * 100).toFixed(1)),
        color: MODEL_PALETTE[idx % MODEL_PALETTE.length],
        startAngle,
        endAngle,
      };
    });
  }, [interactions]);

  const kpis = useMemo(() => {
    const count = filtered.length;
    const turns = filtered.reduce((acc, r) => acc + r.turn_count, 0);
    const avgWords =
      count > 0
        ? filtered.reduce((acc, r) => acc + r.avg_user_prompt_words, 0) / count
        : 0;
    const structuredPct =
      count > 0
        ? (filtered.reduce((acc, r) => acc + r.has_structured_formatting, 0) / count) * 100
        : 0;

    const latest = monthlyStats[monthlyStats.length - 1];
    const prev = monthlyStats[monthlyStats.length - 2];
    const wordsDelta =
      latest && prev && prev.avgPromptWords > 0
        ? ((latest.avgPromptWords - prev.avgPromptWords) / prev.avgPromptWords) * 100
        : null;
    const structDelta =
      latest && prev ? latest.structuredPct - prev.structuredPct : null;

    return {
      count,
      turns,
      avgWords: avgWords.toFixed(1),
      structuredPct: structuredPct.toFixed(1),
      wordsDelta,
      structDelta,
    };
  }, [filtered, monthlyStats]);

  if (interactions.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-12 text-center max-w-2xl mx-auto mt-8">
        <h2 className="text-lg font-semibold text-slate-900">No Conversations Archived Yet</h2>
        <p className="text-sm text-slate-600 mt-2 leading-relaxed">
          Import a ChatGPT, Claude, Gemini Takeout, or Markdown chat export to populate your
          longitudinal interaction metrics and visualizations.
        </p>
        <button
          onClick={onNavigateIngest}
          className="mt-6 px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors"
        >
          Import First Export
        </button>
      </div>
    );
  }

  const maxMonthlyCount = Math.max(
    1,
    ...monthlyStats.map((m) => m.totalConversations)
  );
  const maxPromptWords = Math.max(
    40,
    ...monthlyStats.map((m) => m.avgPromptWords)
  );
  const maxHeatmapCount = Math.max(
    1,
    ...heatmapGrid.flatMap((row) => row)
  );

  const activeMonthStat =
    monthlyStats.find((m) => m.month === hoveredMonth) ??
    monthlyStats[monthlyStats.length - 1];

  return (
    <div className="space-y-6">
      {/* Filter Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
            Longitudinal Interaction Overview
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Quantitative evolution across {monthlyStats.length} active months
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg">
          {(['all', 'chatgpt', 'claude', 'gemini', 'fallback'] as const).map((plat) => (
            <button
              key={plat}
              onClick={() => setPlatformFilter(plat)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                platformFilter === plat
                  ? 'bg-white text-slate-900 shadow-xs border border-slate-200/60'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {plat === 'all' ? 'All Platforms' : PLATFORM_COLORS[plat].label}
            </button>
          ))}
        </div>
      </div>

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">Conversations</div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
              {kpis.count}
            </span>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              {monthlyStats.length} mo span
            </span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">Total Turns</div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
              {kpis.turns}
            </span>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              {(kpis.turns / Math.max(1, kpis.count)).toFixed(1)} avg depth
            </span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">Avg Prompt Length</div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
              {kpis.avgWords} <span className="text-xs font-sans font-normal text-slate-500">words</span>
            </span>
            {kpis.wordsDelta !== null && (
              <span
                className={`text-xs font-mono tabular-nums ${
                  kpis.wordsDelta >= 0 ? 'text-teal-700' : 'text-amber-700'
                }`}
              >
                {kpis.wordsDelta >= 0 ? '+' : ''}
                {kpis.wordsDelta.toFixed(1)}% MoM
              </span>
            )}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">Structured Prompts</div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
              {kpis.structuredPct}%
            </span>
            {kpis.structDelta !== null && (
              <span
                className={`text-xs font-mono tabular-nums ${
                  kpis.structDelta >= 0 ? 'text-teal-700' : 'text-amber-700'
                }`}
              >
                {kpis.structDelta >= 0 ? '+' : ''}
                {kpis.structDelta.toFixed(1)} pts MoM
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Primary Visualization Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 1. Activity & Volume Over Time */}
        <section className="bg-white border border-slate-200 rounded-lg p-6">
          <div className="flex items-start justify-between gap-4 mb-5">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Activity & Volume by Platform
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Monthly conversation count stacked by source platform
              </p>
            </div>
            {activeMonthStat && (
              <div className="text-right text-xs text-slate-600 font-mono tabular-nums">
                {activeMonthStat.month} · {activeMonthStat.totalConversations} chats ·{' '}
                {activeMonthStat.totalTurns} turns
              </div>
            )}
          </div>

          <div className="h-52 flex items-end gap-3 pt-4 pb-2 border-b border-slate-200">
            {monthlyStats.map((m) => {
              const barHeightPct = (m.totalConversations / maxMonthlyCount) * 100;
              const segments: Array<{ key: PlatformType; count: number }> = [
                { key: 'chatgpt', count: m.byPlatform.chatgpt },
                { key: 'claude', count: m.byPlatform.claude },
                { key: 'gemini', count: m.byPlatform.gemini },
                { key: 'fallback', count: m.byPlatform.fallback },
              ];
              return (
                <div
                  key={m.month}
                  onMouseEnter={() => setHoveredMonth(m.month)}
                  className="flex-1 flex flex-col items-center h-full justify-end group cursor-pointer"
                >
                  <span className="text-[11px] font-mono tabular-nums text-slate-500 mb-1">
                    {m.totalConversations}
                  </span>
                  <div
                    className="w-full max-w-12 flex flex-col-reverse rounded-t-sm overflow-hidden transition-opacity group-hover:opacity-90"
                    style={{ height: `${Math.max(8, barHeightPct * 0.82)}%` }}
                  >
                    {segments.map((seg) => {
                      if (seg.count === 0) return null;
                      const segPct = (seg.count / m.totalConversations) * 100;
                      return (
                        <div
                          key={seg.key}
                          title={`${PLATFORM_COLORS[seg.key].label}: ${seg.count}`}
                          style={{
                            height: `${segPct}%`,
                            backgroundColor: PLATFORM_COLORS[seg.key].color,
                          }}
                        />
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex justify-between gap-3 pt-2">
            {monthlyStats.map((m) => (
              <div
                key={m.month}
                className="flex-1 text-center text-[11px] font-mono tabular-nums text-slate-500"
              >
                {m.month.slice(2)}
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-4 mt-4 pt-3 border-t border-slate-100 text-xs text-slate-600">
            {(Object.keys(PLATFORM_COLORS) as PlatformType[]).map((k) => (
              <div key={k} className="flex items-center gap-1.5">
                <span
                  className="w-2.5 h-2.5 rounded-xs inline-block"
                  style={{ backgroundColor: PLATFORM_COLORS[k].color }}
                />
                <span>{PLATFORM_COLORS[k].label}</span>
              </div>
            ))}
          </div>
        </section>

        {/* 2. Prompting Evolution */}
        <section className="bg-white border border-slate-200 rounded-lg p-6">
          <div className="flex items-start justify-between gap-4 mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Prompting Maturity Evolution
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Structured-prompt rate (%) vs. follow-up correction rate (%) and prompt words
              </p>
            </div>
          </div>

          {monthlyStats.length > 0 ? (
            <div className="w-full">
              <svg viewBox="0 0 520 190" className="w-full h-52 overflow-visible">
                {/* Horizontal gridlines */}
                {[0, 25, 50, 75, 100].map((pct) => {
                  const y = 160 - (pct / 100) * 140;
                  return (
                    <g key={pct}>
                      <line
                        x1="34"
                        y1={y}
                        x2="504"
                        y2={y}
                        stroke="#E2E8F0"
                        strokeDasharray="2 3"
                      />
                      <text
                        x="26"
                        y={y + 4}
                        textAnchor="end"
                        className="fill-slate-400 text-[10px] font-mono"
                      >
                        {pct}%
                      </text>
                    </g>
                  );
                })}

                {(() => {
                  const n = monthlyStats.length;
                  const xAt = (idx: number) =>
                    n === 1 ? 269 : 46 + (idx / (n - 1)) * 446;

                  const structPoints = monthlyStats
                    .map((m, i) => `${xAt(i)},${160 - (m.structuredPct / 100) * 140}`)
                    .join(' ');
                  const corrPoints = monthlyStats
                    .map((m, i) => `${xAt(i)},${160 - (Math.min(100, m.correctionRatePct) / 100) * 140}`)
                    .join(' ');
                  const wordsPoints = monthlyStats
                    .map(
                      (m, i) =>
                        `${xAt(i)},${160 - (Math.min(100, (m.avgPromptWords / maxPromptWords) * 100) / 100) * 140}`
                    )
                    .join(' ');

                  return (
                    <>
                      <polyline
                        fill="none"
                        stroke="#1D4ED8"
                        strokeWidth="2.2"
                        points={structPoints}
                      />
                      <polyline
                        fill="none"
                        stroke="#D97706"
                        strokeWidth="2"
                        strokeDasharray="4 3"
                        points={corrPoints}
                      />
                      <polyline
                        fill="none"
                        stroke="#0F766E"
                        strokeWidth="2"
                        points={wordsPoints}
                      />
                      {monthlyStats.map((m, i) => {
                        const x = xAt(i);
                        const yS = 160 - (m.structuredPct / 100) * 140;
                        const yC = 160 - (Math.min(100, m.correctionRatePct) / 100) * 140;
                        return (
                          <g key={m.month}>
                            <circle cx={x} cy={yS} r="3.5" fill="#1D4ED8" />
                            <circle cx={x} cy={yC} r="3.5" fill="#D97706" />
                            <text
                              x={x}
                              y="180"
                              textAnchor="middle"
                              className="fill-slate-500 text-[10px] font-mono"
                            >
                              {m.month.slice(2)}
                            </text>
                          </g>
                        );
                      })}
                    </>
                  );
                })()}
              </svg>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-5 mt-3 pt-3 border-t border-slate-100 text-xs text-slate-600">
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-0.5 bg-blue-700 inline-block" />
              <span>Structured Prompt %</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-0.5 bg-teal-700 inline-block" />
              <span>Avg Prompt Words (scaled)</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-0.5 bg-amber-600 inline-block" />
              <span>Follow-up Correction Rate %</span>
            </div>
          </div>
        </section>
      </div>

      {/* Secondary Visualization Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 3. Topic & Intent Drift */}
        <section className="bg-white border border-slate-200 rounded-lg p-6">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-slate-900">
              Topic & Intent Drift Across Months
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Proportional category mix per month showing domain specialization
            </p>
          </div>

          <div className="space-y-3">
            {monthlyStats.map((m) => {
              const topics = Object.keys(TOPIC_META) as TopicCategory[];
              return (
                <div key={m.month} className="flex items-center gap-3">
                  <span className="w-16 text-xs font-mono tabular-nums text-slate-600 shrink-0">
                    {m.month}
                  </span>
                  <div className="flex-1 h-6 bg-slate-100 rounded-sm overflow-hidden flex">
                    {topics.map((topic) => {
                      const count = m.byTopic[topic];
                      if (!count) return null;
                      const pct = (count / m.totalConversations) * 100;
                      return (
                        <div
                          key={topic}
                          title={`${TOPIC_META[topic].label}: ${count} (${pct.toFixed(0)}%)`}
                          style={{
                            width: `${pct}%`,
                            backgroundColor: TOPIC_META[topic].color,
                          }}
                          className="h-full transition-all border-r border-white/40 last:border-r-0"
                        />
                      );
                    })}
                  </div>
                  <span className="w-12 text-right text-xs font-mono tabular-nums text-slate-500 shrink-0">
                    {m.totalConversations}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-4 mt-5 pt-3 border-t border-slate-100 text-xs text-slate-600">
            {(Object.keys(TOPIC_META) as TopicCategory[]).map((t) => (
              <div key={t} className="flex items-center gap-1.5">
                <span
                  className="w-2.5 h-2.5 rounded-xs inline-block"
                  style={{ backgroundColor: TOPIC_META[t].color }}
                />
                <span>{TOPIC_META[t].label}</span>
              </div>
            ))}
          </div>
        </section>

        {/* 4. Usage Rhythm Heatmap */}
        <section className="bg-white border border-slate-200 rounded-lg p-6">
          <div className="flex items-start justify-between gap-4 mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Usage Rhythm (Day × Hour UTC)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Session start concentration across the 168-hour week
              </p>
            </div>
            <div className="text-xs font-mono tabular-nums text-slate-600 min-h-4">
              {hoveredCell
                ? `${DAY_LABELS[hoveredCell.day]} ${String(hoveredCell.hour).padStart(2, '0')}:00 UTC · ${hoveredCell.count} chats`
                : 'Hover any cell'}
            </div>
          </div>

          <div className="overflow-x-auto">
            <div className="min-w-[460px] space-y-1">
              {heatmapGrid.map((row, dayIdx) => (
                <div key={DAY_LABELS[dayIdx]} className="flex items-center gap-1">
                  <span className="w-8 text-[11px] font-mono text-slate-500 shrink-0">
                    {DAY_LABELS[dayIdx]}
                  </span>
                  <div className="flex-1 grid grid-cols-24 gap-1">
                    {row.map((count, hourIdx) => {
                      const ratio = count / maxHeatmapCount;
                      let bg = '#F1F5F9';
                      if (count > 0 && ratio <= 0.25) bg = '#DBEAFE';
                      else if (ratio > 0.25 && ratio <= 0.5) bg = '#93C5FD';
                      else if (ratio > 0.5 && ratio <= 0.75) bg = '#3B82F6';
                      else if (ratio > 0.75) bg = '#1E40AF';

                      return (
                        <button
                          key={hourIdx}
                          type="button"
                          onMouseEnter={() =>
                            setHoveredCell({ day: dayIdx, hour: hourIdx, count })
                          }
                          aria-label={`${DAY_LABELS[dayIdx]} ${hourIdx}:00 UTC: ${count} conversations`}
                          style={{ backgroundColor: bg }}
                          className="h-5 rounded-[2px] border border-slate-200/50 focus-visible:outline-2 focus-visible:outline-blue-700"
                        />
                      );
                    })}
                  </div>
                </div>
              ))}
              <div className="flex items-center gap-1 pt-1">
                <span className="w-8 shrink-0" />
                <div className="flex-1 flex justify-between text-[10px] font-mono text-slate-400">
                  <span>00h</span>
                  <span>06h</span>
                  <span>12h</span>
                  <span>18h</span>
                  <span>23h</span>
                </div>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-1.5 mt-4 pt-3 border-t border-slate-100 text-[11px] text-slate-500">
            <span>Less</span>
            {['#F1F5F9', '#DBEAFE', '#93C5FD', '#3B82F6', '#1E40AF'].map((hex) => (
              <span
                key={hex}
                className="w-3 h-3 rounded-[2px] border border-slate-200/60"
                style={{ backgroundColor: hex }}
              />
            ))}
            <span>More</span>
          </div>
        </section>
      </div>

      {/* 5. Conversational Sentiment & Moving Average Trend */}
      <section className="bg-white border border-slate-200 rounded-lg p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 mb-5">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Conversational Sentiment Moving Average
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Polarity lexicon score (-1.0 to +1.0) per conversation with {movingWindow}-chat rolling moving average
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-md">
              {[3, 5, 7].map((w) => (
                <button
                  key={w}
                  onClick={() => setMovingWindow(w)}
                  className={`px-2.5 py-1 text-xs font-mono rounded-sm transition-colors ${
                    movingWindow === w
                      ? 'bg-white text-slate-900 shadow-xs font-medium'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {w}-pt MA
                </button>
              ))}
            </div>

            {(() => {
              const pt =
                hoveredSentimentIdx !== null
                  ? sentimentAnalysis.series[hoveredSentimentIdx]
                  : sentimentAnalysis.series[sentimentAnalysis.series.length - 1];
              if (!pt) return null;
              return (
                <div className="text-xs font-mono tabular-nums text-slate-600 text-right">
                  {pt.created_at.slice(0, 10)} · Raw {pt.score >= 0 ? '+' : ''}
                  {pt.score.toFixed(2)} · MA {pt.movingAverage >= 0 ? '+' : ''}
                  {pt.movingAverage.toFixed(2)}
                </div>
              );
            })()}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-8">
            <svg viewBox="0 0 640 200" className="w-full h-56 overflow-visible">
              {/* Polarity gridlines from -1.0 to +1.0 */}
              {[-1.0, -0.5, 0, 0.5, 1.0].map((val) => {
                const y = 90 - val * 70;
                return (
                  <g key={val}>
                    <line
                      x1="40"
                      y1={y}
                      x2="624"
                      y2={y}
                      stroke={val === 0 ? '#CBD5E1' : '#E2E8F0'}
                      strokeDasharray={val === 0 ? undefined : '2 3'}
                    />
                    <text
                      x="32"
                      y={y + 4}
                      textAnchor="end"
                      className="fill-slate-400 text-[10px] font-mono"
                    >
                      {val > 0 ? `+${val.toFixed(1)}` : val.toFixed(1)}
                    </text>
                  </g>
                );
              })}

              {sentimentAnalysis.series.length > 0 &&
                (() => {
                  const pts = sentimentAnalysis.series;
                  const n = pts.length;
                  const xAt = (idx: number) =>
                    n === 1 ? 332 : 52 + (idx / (n - 1)) * 560;
                  const yAt = (score: number) => 90 - score * 70;

                  const rawPoints = pts
                    .map((p, i) => `${xAt(i)},${yAt(p.score)}`)
                    .join(' ');
                  const maPoints = pts
                    .map((p, i) => `${xAt(i)},${yAt(p.movingAverage)}`)
                    .join(' ');

                  const labelIndices = Array.from(
                    new Set([
                      0,
                      Math.floor((n - 1) / 2),
                      n - 1,
                    ])
                  );

                  return (
                    <>
                      {/* Individual raw polarity trajectory (muted dashed) */}
                      <polyline
                        fill="none"
                        stroke="#94A3B8"
                        strokeWidth="1.4"
                        strokeDasharray="3 3"
                        points={rawPoints}
                      />
                      {/* Rolling moving average trajectory (primary cobalt) */}
                      <polyline
                        fill="none"
                        stroke="#1D4ED8"
                        strokeWidth="2.5"
                        points={maPoints}
                      />

                      {pts.map((p, i) => {
                        const x = xAt(i);
                        const yRaw = yAt(p.score);
                        const yMa = yAt(p.movingAverage);
                        const dotColor =
                          p.label === 'positive'
                            ? '#0F766E'
                            : p.label === 'negative'
                              ? '#DC2626'
                              : '#64748B';
                        return (
                          <g
                            key={p.conversation_id}
                            onMouseEnter={() => setHoveredSentimentIdx(i)}
                            className="cursor-pointer"
                          >
                            <circle cx={x} cy={yRaw} r="2.8" fill={dotColor} opacity="0.7" />
                            <circle cx={x} cy={yMa} r="3.4" fill="#1D4ED8" />
                            <title>{`${p.title} (${p.created_at.slice(0, 10)})\nRaw: ${p.score} | ${movingWindow}-pt MA: ${p.movingAverage}`}</title>
                          </g>
                        );
                      })}

                      {labelIndices.map((idx) => (
                        <text
                          key={idx}
                          x={xAt(idx)}
                          y="186"
                          textAnchor="middle"
                          className="fill-slate-500 text-[10px] font-mono"
                        >
                          {pts[idx].created_at.slice(0, 10)}
                        </text>
                      ))}
                    </>
                  );
                })()}
            </svg>
          </div>

          {/* Right Summary Distribution */}
          <div className="lg:col-span-4 space-y-3 border-t lg:border-t-0 lg:border-l border-slate-200 pt-4 lg:pt-0 lg:pl-6">
            <div className="text-xs font-medium text-slate-600">
              Archive Sentiment Balance
            </div>
            <div className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-700 font-medium">Positive (&ge; +0.12)</span>
                <span className="font-mono tabular-nums text-teal-700 font-semibold">
                  {sentimentAnalysis.totals.positive} chats (
                  {filtered.length > 0
                    ? ((sentimentAnalysis.totals.positive / filtered.length) * 100).toFixed(0)
                    : 0}
                  %)
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-700 font-medium">Neutral</span>
                <span className="font-mono tabular-nums text-slate-600 font-semibold">
                  {sentimentAnalysis.totals.neutral} chats (
                  {filtered.length > 0
                    ? ((sentimentAnalysis.totals.neutral / filtered.length) * 100).toFixed(0)
                    : 0}
                  %)
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-700 font-medium">Negative (&le; -0.12)</span>
                <span className="font-mono tabular-nums text-red-700 font-semibold">
                  {sentimentAnalysis.totals.negative} chats (
                  {filtered.length > 0
                    ? ((sentimentAnalysis.totals.negative / filtered.length) * 100).toFixed(0)
                    : 0}
                  %)
                </span>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 space-y-1.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Mean Polarity Score</span>
                <span className="font-mono tabular-nums font-semibold text-slate-900">
                  {sentimentAnalysis.totals.avgScore >= 0 ? '+' : ''}
                  {sentimentAnalysis.totals.avgScore.toFixed(3)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Latest {movingWindow}-pt Moving Avg</span>
                <span className="font-mono tabular-nums font-semibold text-blue-700">
                  {sentimentAnalysis.totals.latestMovingAvg >= 0 ? '+' : ''}
                  {sentimentAnalysis.totals.latestMovingAvg.toFixed(3)}
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-5 mt-4 pt-3 border-t border-slate-100 text-xs text-slate-600">
          <div className="flex items-center gap-1.5">
            <span className="w-3.5 h-0.5 bg-blue-700 inline-block" />
            <span>{movingWindow}-Conversation Moving Average</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-3.5 h-0.5 bg-slate-400 inline-block" />
            <span>Raw Conversation Polarity</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-teal-700 inline-block" />
            <span>Positive</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-red-600 inline-block" />
            <span>Negative</span>
          </div>
        </div>
      </section>

      {/* 6. AI Model Distribution (Pie Chart across Entire Archive) */}
      <section className="bg-white border border-slate-200 rounded-lg p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 mb-5">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              AI Model Distribution Across Archive
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Share of {interactions.length} archived conversations by underlying model identifier
            </p>
          </div>
          {(() => {
            const activeSlice =
              modelDistribution.find((m) => m.model === hoveredModel) ??
              modelDistribution[0];
            if (!activeSlice) return null;
            return (
              <div className="text-xs font-mono tabular-nums text-slate-600">
                {activeSlice.model} · {activeSlice.count} chats ({activeSlice.pct}%) ·{' '}
                {activeSlice.turns} turns
              </div>
            );
          })()}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-4 flex justify-center">
            <svg viewBox="0 0 220 220" className="w-52 h-52">
              {modelDistribution.length === 1 ? (
                <circle
                  cx="110"
                  cy="110"
                  r="94"
                  fill={modelDistribution[0].color}
                  onMouseEnter={() => setHoveredModel(modelDistribution[0].model)}
                  className="cursor-pointer"
                />
              ) : (
                modelDistribution.map((slice) => {
                  const r = 94;
                  const cx = 110;
                  const cy = 110;
                  const x1 = cx + r * Math.cos(slice.startAngle);
                  const y1 = cy + r * Math.sin(slice.startAngle);
                  const x2 = cx + r * Math.cos(slice.endAngle);
                  const y2 = cy + r * Math.sin(slice.endAngle);
                  const largeArc = slice.endAngle - slice.startAngle > Math.PI ? 1 : 0;
                  const d = [
                    `M ${cx} ${cy}`,
                    `L ${x1} ${y1}`,
                    `A ${r} ${r} 0 ${largeArc} 1 ${x2} ${y2}`,
                    'Z',
                  ].join(' ');
                  const isDimmed = hoveredModel !== null && hoveredModel !== slice.model;

                  return (
                    <path
                      key={slice.model}
                      d={d}
                      fill={slice.color}
                      stroke="#FFFFFF"
                      strokeWidth="1.5"
                      opacity={isDimmed ? 0.45 : 1}
                      onMouseEnter={() => setHoveredModel(slice.model)}
                      onMouseLeave={() => setHoveredModel(null)}
                      className="cursor-pointer transition-opacity duration-150"
                    >
                      <title>{`${slice.model}: ${slice.count} conversations (${slice.pct}%)`}</title>
                    </path>
                  );
                })
              )}
            </svg>
          </div>

          <div className="lg:col-span-8">
            <div className="border border-slate-200 rounded-md overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-2 px-3 font-medium">Model</th>
                    <th className="py-2 px-3 font-medium text-right">Conversations</th>
                    <th className="py-2 px-3 font-medium text-right">Turns</th>
                    <th className="py-2 px-3 font-medium text-right">Archive Share</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {modelDistribution.map((item) => {
                    const active = hoveredModel === item.model;
                    return (
                      <tr
                        key={item.model}
                        onMouseEnter={() => setHoveredModel(item.model)}
                        onMouseLeave={() => setHoveredModel(null)}
                        className={`cursor-pointer transition-colors ${
                          active ? 'bg-slate-50' : 'hover:bg-slate-50/70'
                        }`}
                      >
                        <td className="py-2 px-3 font-mono text-slate-900 flex items-center gap-2">
                          <span
                            className="w-2.5 h-2.5 rounded-xs shrink-0 inline-block"
                            style={{ backgroundColor: item.color }}
                          />
                          <span className="truncate">{item.model}</span>
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700">
                          {item.count}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-600">
                          {item.turns}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums font-medium text-slate-900">
                          {item.pct.toFixed(1)}%
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

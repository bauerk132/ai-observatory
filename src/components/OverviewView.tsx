import { useMemo, useState } from 'react';
import type {
  CanonicalConversation,
  InteractionMetricsRow,
  PlatformType,
  TopicCategory,
} from '../types/archive';
import { buildMonthlyStats, buildUsageHeatmap } from '../lib/metrics';
import {
  buildComplexityScatterAnalysis,
  calculateSentimentAnalysis,
  type ComplexityScatterPoint,
} from '../lib/analysis';

interface OverviewViewProps {
  conversations: CanonicalConversation[];
  interactions: InteractionMetricsRow[];
  dataRevision?: number;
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

function MiniSparkline({
  values,
  stroke = '#1D4ED8',
}: {
  values: number[];
  stroke?: string;
}) {
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const w = 72;
  const h = 24;
  const pts = values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * w;
      const y = h - 3 - ((v - min) / span) * (h - 6);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-[72px] h-6 shrink-0 overflow-visible" aria-hidden="true">
      <polyline
        fill="none"
        stroke={stroke}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={pts}
      />
    </svg>
  );
}

export default function OverviewView({
  conversations,
  interactions,
  dataRevision = 0,
  onNavigateIngest,
}: OverviewViewProps) {
  const [platformFilter, setPlatformFilter] = useState<PlatformType | 'all'>('all');
  const [hoveredMonth, setHoveredMonth] = useState<string | null>(null);
  const [hoveredSentimentIdx, setHoveredSentimentIdx] = useState<number | null>(null);
  const [hoveredModel, setHoveredModel] = useState<string | null>(null);
  const [hoveredScatterModel, setHoveredScatterModel] = useState<string | null>(null);
  const [hoveredScatterPoint, setHoveredScatterPoint] =
    useState<ComplexityScatterPoint | null>(null);
  const [responseMetric, setResponseMetric] = useState<'total' | 'avgTurn'>('total');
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
  const complexityScatter = useMemo(
    () => buildComplexityScatterAnalysis(filtered),
    [filtered]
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
      <div className="enterprise-card p-12 text-center max-w-2xl mx-auto mt-8">
        <h2 className="text-lg font-semibold text-slate-900">No Conversations Archived Yet</h2>
        <p className="text-sm text-slate-600 mt-2 leading-relaxed">
          Import a ChatGPT, Claude, Gemini Takeout, or Markdown chat export to populate your
          longitudinal interaction metrics and visualizations.
        </p>
        <button
          onClick={onNavigateIngest}
          className="mt-6 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors"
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

  const activeDonutSlice = hoveredModel
    ? modelDistribution.find((m) => m.model === hoveredModel) ?? null
    : null;

  return (
    <div className="space-y-8">
      {/* Executive Workspace Header & Segmented Platform Filter */}
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <h1 className="text-[24px] leading-tight font-semibold text-slate-950 tracking-[-0.02em]">
            Longitudinal Interaction Overview
          </h1>
          <p className="text-[14px] text-slate-600 mt-1">
            Archive telemetry across {monthlyStats.length} active months · Updated from local repository
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/80 border border-slate-300/70 rounded-lg">
          {(['all', 'chatgpt', 'claude', 'gemini', 'fallback'] as const).map((plat) => (
            <button
              key={plat}
              onClick={() => setPlatformFilter(plat)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-all duration-150 whitespace-nowrap shrink-0 ${
                platformFilter === plat
                  ? 'bg-white text-slate-950 shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                  : 'text-slate-700 hover:text-slate-950'
              }`}
            >
              {plat === 'all' ? 'All Platforms' : PLATFORM_COLORS[plat].label}
            </button>
          ))}
        </div>
      </div>

      {/* 4-Column Executive KPI Strip with Real Sparklines */}
      <div
        key={`kpis-${platformFilter}-${dataRevision}`}
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 animate-data-refresh"
      >
        <div className="enterprise-kpi">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-600">Archived Conversations</span>
            <span className="text-[11px] font-mono tabular-nums text-slate-500">
              {monthlyStats.length} mo
            </span>
          </div>
          <div className="mt-3.5 flex items-end justify-between gap-3">
            <div>
              <div className="text-[28px] leading-none font-semibold text-slate-950 font-mono tabular-nums">
                {kpis.count}
              </div>
              <div className="mt-2.5 text-[11px] text-slate-600 font-mono tabular-nums">
                {activeMonthStat ? `${activeMonthStat.totalConversations} in ${activeMonthStat.month}` : 'Active archive'}
              </div>
            </div>
            <MiniSparkline
              values={monthlyStats.map((m) => m.totalConversations)}
              stroke="#1D4ED8"
            />
          </div>
        </div>

        <div className="enterprise-kpi">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-600">Total Interaction Turns</span>
            <span className="text-[11px] font-mono tabular-nums text-slate-500">
              {(kpis.turns / Math.max(1, kpis.count)).toFixed(1)} avg/chat
            </span>
          </div>
          <div className="mt-3.5 flex items-end justify-between gap-3">
            <div>
              <div className="text-[28px] leading-none font-semibold text-slate-950 font-mono tabular-nums">
                {kpis.turns}
              </div>
              <div className="mt-2.5 text-[11px] text-slate-600 font-mono tabular-nums">
                Mean complexity {complexityScatter.avgComplexityOverall}/100
              </div>
            </div>
            <MiniSparkline
              values={monthlyStats.map((m) => m.totalTurns)}
              stroke="#0F766E"
            />
          </div>
        </div>

        <div className="enterprise-kpi">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-600">Avg Prompt Length</span>
            {kpis.wordsDelta !== null && (
              <span
                className={`text-[11px] font-mono tabular-nums font-semibold ${
                  kpis.wordsDelta >= 0 ? 'text-teal-800' : 'text-amber-800'
                }`}
              >
                {kpis.wordsDelta >= 0 ? '+' : ''}
                {kpis.wordsDelta.toFixed(1)}% MoM
              </span>
            )}
          </div>
          <div className="mt-3.5 flex items-end justify-between gap-3">
            <div>
              <div className="text-[28px] leading-none font-semibold text-slate-950 font-mono tabular-nums">
                {kpis.avgWords}
                <span className="text-xs font-sans font-medium text-slate-600 ml-1">words</span>
              </div>
              <div className="mt-2.5 text-[11px] text-slate-600 font-mono tabular-nums">
                {complexityScatter.avgResponseWordsOverall} avg resp words
              </div>
            </div>
            <MiniSparkline
              values={monthlyStats.map((m) => m.avgPromptWords)}
              stroke="#334155"
            />
          </div>
        </div>

        <div className="enterprise-kpi">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-600">Structured Prompt Rate</span>
            {kpis.structDelta !== null && (
              <span
                className={`text-[11px] font-mono tabular-nums font-semibold ${
                  kpis.structDelta >= 0 ? 'text-teal-800' : 'text-amber-800'
                }`}
              >
                {kpis.structDelta >= 0 ? '+' : ''}
                {kpis.structDelta.toFixed(1)} pts MoM
              </span>
            )}
          </div>
          <div className="mt-3.5 flex items-end justify-between gap-3">
            <div>
              <div className="text-[28px] leading-none font-semibold text-slate-950 font-mono tabular-nums">
                {kpis.structuredPct}%
              </div>
              <div className="mt-2.5 text-[11px] text-slate-600 font-mono tabular-nums">
                Sentiment MA {sentimentAnalysis.totals.latestMovingAvg >= 0 ? '+' : ''}
                {sentimentAnalysis.totals.latestMovingAvg.toFixed(2)}
              </div>
            </div>
            <MiniSparkline
              values={monthlyStats.map((m) => m.structuredPct)}
              stroke="#1D4ED8"
            />
          </div>
        </div>
      </div>

      {/* Primary Visualization Row */}
      <div
        key={`charts-primary-${platformFilter}-${dataRevision}`}
        className="grid grid-cols-1 lg:grid-cols-2 gap-7 animate-data-refresh"
      >
        {/* 1. Activity & Volume Over Time */}
        <section className="enterprise-card p-7">
          <div className="flex items-start justify-between gap-4 pb-5 border-b border-slate-200/70">
            <div>
              <h2 className="text-[15px] font-semibold text-slate-950">
                Activity & Volume by Platform
              </h2>
              <p className="text-xs text-slate-600 mt-1">
                Monthly conversation count stacked by source platform
              </p>
            </div>
            {activeMonthStat && (
              <div className="text-right text-xs text-slate-800 font-mono tabular-nums enterprise-subpanel px-3 py-1.5">
                {activeMonthStat.month} · {activeMonthStat.totalConversations} chats ·{' '}
                {activeMonthStat.totalTurns} turns
              </div>
            )}
          </div>

          <div className="relative h-52 flex items-end gap-2.5 pt-6 pb-2 border-b border-slate-200 mt-2">
            {/* Subtle horizontal scale rules */}
            <div className="absolute inset-x-0 top-6 bottom-2 pointer-events-none flex flex-col justify-between">
              {[maxMonthlyCount, Math.round(maxMonthlyCount / 2), 0].map((tick, idx) => (
                <div key={idx} className="w-full border-t border-dashed border-slate-200/80 relative">
                  <span className="absolute -top-2.5 left-0 text-[10px] font-mono text-slate-500 bg-white px-1">
                    {tick}
                  </span>
                </div>
              ))}
            </div>

            {monthlyStats.map((m) => {
              const barHeightPct = (m.totalConversations / maxMonthlyCount) * 100;
              const segments: Array<{ key: PlatformType; count: number }> = [
                { key: 'chatgpt', count: m.byPlatform.chatgpt },
                { key: 'claude', count: m.byPlatform.claude },
                { key: 'gemini', count: m.byPlatform.gemini },
                { key: 'fallback', count: m.byPlatform.fallback },
              ];
              const isSelected = hoveredMonth === m.month;
              return (
                <div
                  key={m.month}
                  onMouseEnter={() => setHoveredMonth(m.month)}
                  onMouseLeave={() => setHoveredMonth(null)}
                  className={`relative z-10 flex-1 flex flex-col items-center h-full justify-end rounded-md px-1 transition-colors cursor-pointer ${
                    isSelected ? 'bg-slate-100/80' : 'hover:bg-slate-100/50'
                  }`}
                >
                  <span className="text-[11px] font-mono tabular-nums font-medium text-slate-700 mb-1">
                    {m.totalConversations}
                  </span>
                  <div
                    className="w-full max-w-11 flex flex-col-reverse rounded-t-[3px] overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.08)]"
                    style={{ height: `${Math.max(8, barHeightPct * 0.8)}%` }}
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

          <div className="flex justify-between gap-2.5 pt-2.5">
            {monthlyStats.map((m) => (
              <div
                key={m.month}
                className="flex-1 text-center text-[11px] font-mono tabular-nums text-slate-600"
              >
                {m.month.slice(2)}
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-5 mt-5 pt-4 border-t border-slate-200/70 text-xs text-slate-700">
            {(Object.keys(PLATFORM_COLORS) as PlatformType[]).map((k) => (
              <div key={k} className="flex items-center gap-1.5">
                <span
                  className="w-2.5 h-2.5 rounded-[2px] inline-block"
                  style={{ backgroundColor: PLATFORM_COLORS[k].color }}
                />
                <span>{PLATFORM_COLORS[k].label}</span>
              </div>
            ))}
          </div>
        </section>

        {/* 2. Prompting Evolution */}
        <section className="enterprise-card p-7">
          <div className="flex items-start justify-between gap-4 pb-5 border-b border-slate-200/70">
            <div>
              <h2 className="text-[15px] font-semibold text-slate-950">
                Prompting Maturity Evolution
              </h2>
              <p className="text-xs text-slate-600 mt-1">
                Structured-prompt rate (%) vs. follow-up correction rate (%) and prompt words
              </p>
            </div>
            {activeMonthStat && (
              <div className="text-right text-xs font-mono tabular-nums text-slate-700">
                {activeMonthStat.structuredPct}% struct · {activeMonthStat.correctionRatePct}% corr
              </div>
            )}
          </div>

          {monthlyStats.length > 0 ? (
            <div className="w-full mt-3">
              <svg viewBox="0 0 520 190" className="w-full h-52 overflow-visible">
                <defs>
                  <linearGradient id="structAreaFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#1D4ED8" stopOpacity="0.14" />
                    <stop offset="100%" stopColor="#1D4ED8" stopOpacity="0.0" />
                  </linearGradient>
                </defs>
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
                        stroke={pct === 0 ? '#CBD5E1' : '#E2E8F0'}
                        strokeDasharray={pct === 0 ? undefined : '2 3'}
                      />
                      <text
                        x="26"
                        y={y + 4}
                        textAnchor="end"
                        className="fill-slate-500 text-[10px] font-mono"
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

                  const structCoords = monthlyStats.map((m, i) => ({
                    x: xAt(i),
                    y: 160 - (m.structuredPct / 100) * 140,
                  }));
                  const structPoints = structCoords.map((p) => `${p.x},${p.y}`).join(' ');
                  const structArea =
                    structCoords.length > 1
                      ? `${structCoords[0].x},160 ${structPoints} ${structCoords[structCoords.length - 1].x},160`
                      : '';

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
                      {structArea && <polygon fill="url(#structAreaFill)" points={structArea} />}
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
                          <g
                            key={m.month}
                            onMouseEnter={() => setHoveredMonth(m.month)}
                            className="cursor-pointer"
                          >
                            <circle cx={x} cy={yS} r="3.5" fill="#1D4ED8" stroke="#FFFFFF" strokeWidth="1.2" />
                            <circle cx={x} cy={yC} r="3.5" fill="#D97706" stroke="#FFFFFF" strokeWidth="1.2" />
                            <text
                              x={x}
                              y="180"
                              textAnchor="middle"
                              className="fill-slate-600 text-[10px] font-mono"
                            >
                              {m.month.slice(2)}
                            </text>
                            <title>{`${m.month}\nStructured: ${m.structuredPct}%\nAvg Words: ${m.avgPromptWords}\nCorrection Rate: ${m.correctionRatePct}%`}</title>
                          </g>
                        );
                      })}
                    </>
                  );
                })()}
              </svg>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-5 mt-4 pt-4 border-t border-slate-200/70 text-xs text-slate-700">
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
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-7">
        {/* 3. Topic & Intent Drift */}
        <section className="enterprise-card p-7">
          <div className="pb-5 border-b border-slate-200/70 mb-5">
            <h2 className="text-[15px] font-semibold text-slate-950">
              Topic & Intent Drift Across Months
            </h2>
            <p className="text-xs text-slate-600 mt-1">
              Proportional category mix per month showing domain specialization
            </p>
          </div>

          <div className="space-y-3.5">
            {monthlyStats.map((m) => {
              const topics = Object.keys(TOPIC_META) as TopicCategory[];
              return (
                <div key={m.month} className="flex items-center gap-3">
                  <span className="w-16 text-xs font-mono tabular-nums text-slate-700 shrink-0">
                    {m.month}
                  </span>
                  <div className="flex-1 h-6 bg-slate-100 rounded-md overflow-hidden flex shadow-[inset_0_1px_1px_rgba(15,23,42,0.04)]">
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
                  <span className="w-12 text-right text-xs font-mono tabular-nums text-slate-600 shrink-0">
                    {m.totalConversations}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-4 mt-5 pt-4 border-t border-slate-200/70 text-xs text-slate-700">
            {(Object.keys(TOPIC_META) as TopicCategory[]).map((t) => (
              <div key={t} className="flex items-center gap-1.5">
                <span
                  className="w-2.5 h-2.5 rounded-[2px] inline-block"
                  style={{ backgroundColor: TOPIC_META[t].color }}
                />
                <span>{TOPIC_META[t].label}</span>
              </div>
            ))}
          </div>
        </section>

        {/* 4. Usage Rhythm Heatmap */}
        <section className="enterprise-card p-7">
          <div className="flex items-start justify-between gap-4 pb-5 border-b border-slate-200/70 mb-5">
            <div>
              <h2 className="text-[15px] font-semibold text-slate-950">
                Usage Rhythm (Day × Hour UTC)
              </h2>
              <p className="text-xs text-slate-600 mt-1">
                Session start concentration across the 168-hour week
              </p>
            </div>
            <div className="text-xs font-mono tabular-nums text-slate-700 enterprise-subpanel px-3 py-1.5 min-h-7">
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
                          className="h-5 rounded-[3px] border border-slate-200/50 transition-transform duration-100 hover:scale-110 focus-visible:outline-2 focus-visible:outline-blue-700"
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
      <section className="enterprise-card p-7">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-slate-200/70 mb-6">
          <div>
            <h2 className="text-[15px] font-semibold text-slate-950">
              Conversational Sentiment Moving Average
            </h2>
            <p className="text-xs text-slate-600 mt-1">
              Polarity lexicon score (-1.0 to +1.0) per conversation with {movingWindow}-chat rolling moving average
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-200/70 border border-slate-300/70 rounded-lg">
              {[3, 5, 7].map((w) => (
                <button
                  key={w}
                  onClick={() => setMovingWindow(w)}
                  className={`px-3 py-1 text-xs font-mono rounded-md transition-all duration-150 ${
                    movingWindow === w
                      ? 'bg-white text-slate-950 shadow-xs font-semibold'
                      : 'text-slate-700 hover:text-slate-950'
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
                <div className="text-xs font-mono tabular-nums text-slate-800 enterprise-subpanel px-3 py-1.5">
                  {pt.created_at.slice(0, 10)} · Raw {pt.score >= 0 ? '+' : ''}
                  {pt.score.toFixed(2)} · MA {pt.movingAverage >= 0 ? '+' : ''}
                  {pt.movingAverage.toFixed(2)}
                </div>
              );
            })()}
          </div>
        </div>

        <div
          key={`sent-${movingWindow}-${platformFilter}-${dataRevision}`}
          className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-center animate-data-refresh"
        >
          <div className="lg:col-span-8">
            <svg viewBox="0 0 640 200" className="w-full h-56 overflow-visible">
              <defs>
                <linearGradient id="sentimentMaFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#1D4ED8" stopOpacity="0.16" />
                  <stop offset="100%" stopColor="#1D4ED8" stopOpacity="0.0" />
                </linearGradient>
              </defs>

              {/* Positive & negative subtle bands */}
              <rect x="40" y="20" width="584" height="70" fill="#0F766E" fillOpacity="0.025" />
              <rect x="40" y="90" width="584" height="70" fill="#DC2626" fillOpacity="0.02" />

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
                      stroke={val === 0 ? '#94A3B8' : '#E2E8F0'}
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
                  const maArea =
                    n > 1
                      ? `${xAt(0)},90 ${maPoints} ${xAt(n - 1)},90`
                      : '';

                  const labelIndices = Array.from(
                    new Set([0, Math.floor((n - 1) / 2), n - 1])
                  );

                  return (
                    <>
                      {maArea && <polygon fill="url(#sentimentMaFill)" points={maArea} />}
                      <polyline
                        fill="none"
                        stroke="#94A3B8"
                        strokeWidth="1.35"
                        strokeDasharray="3 3"
                        points={rawPoints}
                      />
                      <polyline
                        fill="none"
                        stroke="#1D4ED8"
                        strokeWidth="2.4"
                        points={maPoints}
                      />

                      {hoveredSentimentIdx !== null && (
                        <line
                          x1={xAt(hoveredSentimentIdx)}
                          y1="20"
                          x2={xAt(hoveredSentimentIdx)}
                          y2="160"
                          stroke="#94A3B8"
                          strokeDasharray="2 2"
                        />
                      )}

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
                        const isHovered = hoveredSentimentIdx === i;
                        return (
                          <g
                            key={p.conversation_id}
                            onMouseEnter={() => setHoveredSentimentIdx(i)}
                            onMouseLeave={() => setHoveredSentimentIdx(null)}
                            className="cursor-pointer"
                          >
                            <circle cx={x} cy={yRaw} r={isHovered ? 4 : 2.6} fill={dotColor} opacity="0.75" />
                            <circle cx={x} cy={yMa} r={isHovered ? 4.8 : 3.2} fill="#1D4ED8" stroke="#FFFFFF" strokeWidth="1" />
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

          {/* Right Summary Distribution with Clean Proportion Bars */}
          <div className="lg:col-span-4 space-y-4 border-t lg:border-t-0 lg:border-l border-slate-200/80 pt-4 lg:pt-0 lg:pl-6">
            <div className="text-xs font-semibold text-slate-700">
              Archive Sentiment Balance
            </div>
            <div className="space-y-3 text-xs">
              {[
                {
                  label: 'Positive (>= +0.12)',
                  count: sentimentAnalysis.totals.positive,
                  barColor: 'bg-teal-700',
                  textColor: 'text-teal-700',
                },
                {
                  label: 'Neutral',
                  count: sentimentAnalysis.totals.neutral,
                  barColor: 'bg-slate-400',
                  textColor: 'text-slate-600',
                },
                {
                  label: 'Negative (<= -0.12)',
                  count: sentimentAnalysis.totals.negative,
                  barColor: 'bg-red-600',
                  textColor: 'text-red-700',
                },
              ].map((item) => {
                const pct =
                  filtered.length > 0 ? (item.count / filtered.length) * 100 : 0;
                return (
                  <div key={item.label} className="space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-700 font-medium">{item.label}</span>
                      <span className={`font-mono tabular-nums font-semibold ${item.textColor}`}>
                        {item.count} ({pct.toFixed(0)}%)
                      </span>
                    </div>
                    <div className="h-1.5 bg-slate-100 rounded-xs overflow-hidden">
                      <div
                        className={`h-full ${item.barColor}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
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
            <span className="w-2.5 h-2.5 rounded-[2px] bg-teal-700 inline-block" />
            <span>Positive</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-[2px] bg-red-600 inline-block" />
            <span>Negative</span>
          </div>
        </div>
      </section>

      {/* 6. AI Model Distribution (Executive Donut Ring + Breakdown Table) */}
      <section className="enterprise-card p-7">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-slate-200/70 mb-6">
          <div>
            <h2 className="text-[15px] font-semibold text-slate-950">
              AI Model Distribution Across Archive
            </h2>
            <p className="text-xs text-slate-600 mt-1">
              Share of {interactions.length} archived conversations by underlying model identifier
            </p>
          </div>
          {(() => {
            const activeSlice = activeDonutSlice ?? modelDistribution[0];
            if (!activeSlice) return null;
            return (
              <div className="text-xs font-mono tabular-nums text-slate-800 enterprise-subpanel px-3 py-1.5">
                {activeSlice.model} · {activeSlice.count} chats ({activeSlice.pct}%) ·{' '}
                {activeSlice.turns} turns
              </div>
            );
          })()}
        </div>

        <div
          key={`donut-${dataRevision}`}
          className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-center animate-data-refresh"
        >
          <div className="lg:col-span-4 flex justify-center">
            <svg viewBox="0 0 220 220" className="w-52 h-52">
              {modelDistribution.length === 1 ? (
                <circle
                  cx="110"
                  cy="110"
                  r="76"
                  fill="none"
                  stroke={modelDistribution[0].color}
                  strokeWidth="34"
                  onMouseEnter={() => setHoveredModel(modelDistribution[0].model)}
                  className="cursor-pointer"
                />
              ) : (
                modelDistribution.map((slice) => {
                  const rOuter = 94;
                  const rInner = 56;
                  const cx = 110;
                  const cy = 110;
                  const x1o = cx + rOuter * Math.cos(slice.startAngle);
                  const y1o = cy + rOuter * Math.sin(slice.startAngle);
                  const x2o = cx + rOuter * Math.cos(slice.endAngle);
                  const y2o = cy + rOuter * Math.sin(slice.endAngle);
                  const x2i = cx + rInner * Math.cos(slice.endAngle);
                  const y2i = cy + rInner * Math.sin(slice.endAngle);
                  const x1i = cx + rInner * Math.cos(slice.startAngle);
                  const y1i = cy + rInner * Math.sin(slice.startAngle);
                  const largeArc = slice.endAngle - slice.startAngle > Math.PI ? 1 : 0;

                  const d = [
                    `M ${x1o} ${y1o}`,
                    `A ${rOuter} ${rOuter} 0 ${largeArc} 1 ${x2o} ${y2o}`,
                    `L ${x2i} ${y2i}`,
                    `A ${rInner} ${rInner} 0 ${largeArc} 0 ${x1i} ${y1i}`,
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
                      opacity={isDimmed ? 0.42 : 1}
                      onMouseEnter={() => setHoveredModel(slice.model)}
                      onMouseLeave={() => setHoveredModel(null)}
                      className="cursor-pointer transition-opacity duration-150"
                    >
                      <title>{`${slice.model}: ${slice.count} conversations (${slice.pct}%)`}</title>
                    </path>
                  );
                })
              )}
              <text
                x="110"
                y="107"
                textAnchor="middle"
                className="fill-slate-900 text-[20px] font-semibold font-mono tabular-nums"
              >
                {activeDonutSlice ? `${activeDonutSlice.pct}%` : interactions.length}
              </text>
              <text
                x="110"
                y="124"
                textAnchor="middle"
                className="fill-slate-500 text-[10px]"
              >
                {activeDonutSlice ? `${activeDonutSlice.count} chats` : 'Total Chats'}
              </text>
            </svg>
          </div>

          <div className="lg:col-span-8">
            <div className="enterprise-table-wrap">
              <table className="w-full text-left text-xs">
                <thead className="enterprise-th">
                  <tr>
                    <th className="py-2.5 px-3 font-semibold">Model</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Conversations</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Turns</th>
                    <th className="py-2.5 px-3 font-semibold text-right w-36">Archive Share</th>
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
                        <td className="py-2.5 px-3 font-mono text-slate-900 flex items-center gap-2">
                          <span
                            className="w-2.5 h-2.5 rounded-[2px] shrink-0 inline-block"
                            style={{ backgroundColor: item.color }}
                          />
                          <span className="truncate font-medium">{item.model}</span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                          {item.count}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                          {item.turns}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="flex items-center justify-end gap-2">
                            <div className="w-16 h-1.5 bg-slate-100 rounded-xs overflow-hidden hidden sm:block">
                              <div
                                className="h-full"
                                style={{
                                  width: `${item.pct}%`,
                                  backgroundColor: item.color,
                                }}
                              />
                            </div>
                            <span className="font-mono tabular-nums font-semibold text-slate-900 w-11 text-right">
                              {item.pct.toFixed(1)}%
                            </span>
                          </div>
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

      {/* 7. Prompt Complexity vs. Response Length by Model */}
      <section className="enterprise-card p-7">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-slate-200/70 mb-6">
          <div>
            <h2 className="text-[15px] font-semibold text-slate-950">
              Prompt Complexity vs. Response Length by Model
            </h2>
            <p className="text-xs text-slate-600 mt-1">
              Composite prompt complexity (punctuation diversity, code blocks, line breaks) plotted against assistant response words
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-200/70 border border-slate-300/70 rounded-lg">
              <button
                type="button"
                onClick={() => setResponseMetric('total')}
                className={`px-3 py-1 text-xs rounded-md transition-all duration-150 ${
                  responseMetric === 'total'
                    ? 'bg-white text-slate-950 shadow-xs font-semibold'
                    : 'text-slate-700 hover:text-slate-950'
                }`}
              >
                Total Words
              </button>
              <button
                type="button"
                onClick={() => setResponseMetric('avgTurn')}
                className={`px-3 py-1 text-xs rounded-md transition-all duration-150 ${
                  responseMetric === 'avgTurn'
                    ? 'bg-white text-slate-950 shadow-xs font-semibold'
                    : 'text-slate-700 hover:text-slate-950'
                }`}
              >
                Avg Words / Turn
              </button>
            </div>

            <div className="text-xs font-mono tabular-nums text-slate-800 enterprise-subpanel px-3 py-1.5 min-w-44 text-right">
              {hoveredScatterPoint ? (
                <span>
                  {hoveredScatterPoint.model} · C {hoveredScatterPoint.promptComplexity.toFixed(1)} ·{' '}
                  {responseMetric === 'total'
                    ? hoveredScatterPoint.totalResponseWords
                    : Math.round(hoveredScatterPoint.avgResponseWords)}{' '}
                  words
                </span>
              ) : (
                <span>
                  Pearson r ={' '}
                  {responseMetric === 'total'
                    ? complexityScatter.correlationTotalWords.toFixed(2)
                    : complexityScatter.correlationAvgTurnWords.toFixed(2)}
                </span>
              )}
            </div>
          </div>
        </div>

        <div
          key={`scatter-${responseMetric}-${platformFilter}-${dataRevision}`}
          className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start animate-data-refresh"
        >
          {/* Scatter Plot Canvas */}
          <div className="lg:col-span-7">
            {(() => {
              const pts = complexityScatter.points;
              const modelColorMap = new Map(
                complexityScatter.models.map((m) => [m.model, m.color])
              );
              const yVals = pts.map((p) =>
                responseMetric === 'total' ? p.totalResponseWords : p.avgResponseWords
              );
              const rawMaxY = Math.max(50, ...yVals);
              const step = rawMaxY <= 200 ? 50 : rawMaxY <= 600 ? 100 : 250;
              const maxY = Math.ceil(rawMaxY / step) * step;

              const leftPad = 52;
              const rightPad = 20;
              const topPad = 16;
              const bottomPad = 34;
              const width = 620;
              const height = 260;
              const plotW = width - leftPad - rightPad;
              const plotH = height - topPad - bottomPad;

              const xAt = (complexity: number) =>
                leftPad + (Math.max(0, Math.min(100, complexity)) / 100) * plotW;
              const yAt = (words: number) =>
                topPad + plotH - (Math.max(0, Math.min(maxY, words)) / maxY) * plotH;

              const yTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(maxY * f));
              const xTicks = [0, 25, 50, 75, 100];

              const hoveredYVal = hoveredScatterPoint
                ? responseMetric === 'total'
                  ? hoveredScatterPoint.totalResponseWords
                  : hoveredScatterPoint.avgResponseWords
                : null;

              return (
                <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-64 overflow-visible">
                  {/* Horizontal Y gridlines */}
                  {yTicks.map((val) => {
                    const y = yAt(val);
                    return (
                      <g key={val}>
                        <line
                          x1={leftPad}
                          y1={y}
                          x2={width - rightPad}
                          y2={y}
                          stroke={val === 0 ? '#CBD5E1' : '#E2E8F0'}
                          strokeDasharray={val === 0 ? undefined : '2 3'}
                        />
                        <text
                          x={leftPad - 8}
                          y={y + 3.5}
                          textAnchor="end"
                          className="fill-slate-400 text-[10px] font-mono"
                        >
                          {val}
                        </text>
                      </g>
                    );
                  })}

                  {/* Vertical X gridlines */}
                  {xTicks.map((val) => {
                    const x = xAt(val);
                    return (
                      <g key={val}>
                        <line
                          x1={x}
                          y1={topPad}
                          x2={x}
                          y2={topPad + plotH}
                          stroke={val === 0 ? '#CBD5E1' : '#F1F5F9'}
                          strokeDasharray={val === 0 ? undefined : '2 3'}
                        />
                        <text
                          x={x}
                          y={topPad + plotH + 14}
                          textAnchor="middle"
                          className="fill-slate-500 text-[10px] font-mono"
                        >
                          {val}
                        </text>
                      </g>
                    );
                  })}

                  {/* Axis labels */}
                  <text
                    x={leftPad + plotW / 2}
                    y={height - 2}
                    textAnchor="middle"
                    className="fill-slate-500 text-[10px]"
                  >
                    Prompt Complexity Score (0–100)
                  </text>
                  <text
                    x={12}
                    y={topPad + plotH / 2}
                    textAnchor="middle"
                    transform={`rotate(-90 12 ${topPad + plotH / 2})`}
                    className="fill-slate-500 text-[10px]"
                  >
                    {responseMetric === 'total' ? 'Response Words (Total)' : 'Response Words / Turn'}
                  </text>

                  {/* Mean quadrant line */}
                  <line
                    x1={xAt(complexityScatter.avgComplexityOverall)}
                    y1={topPad}
                    x2={xAt(complexityScatter.avgComplexityOverall)}
                    y2={topPad + plotH}
                    stroke="#94A3B8"
                    strokeWidth="1"
                    strokeDasharray="4 4"
                    opacity="0.45"
                  />

                  {/* Hovered point precision crosshairs */}
                  {hoveredScatterPoint && hoveredYVal !== null && (
                    <g pointerEvents="none">
                      <line
                        x1={leftPad}
                        y1={yAt(hoveredYVal)}
                        x2={width - rightPad}
                        y2={yAt(hoveredYVal)}
                        stroke="#64748B"
                        strokeWidth="1"
                        strokeDasharray="2 3"
                        opacity="0.55"
                      />
                      <line
                        x1={xAt(hoveredScatterPoint.promptComplexity)}
                        y1={topPad}
                        x2={xAt(hoveredScatterPoint.promptComplexity)}
                        y2={topPad + plotH}
                        stroke="#64748B"
                        strokeWidth="1"
                        strokeDasharray="2 3"
                        opacity="0.55"
                      />
                    </g>
                  )}

                  {/* Individual conversation points */}
                  {pts.map((p) => {
                    const yVal =
                      responseMetric === 'total' ? p.totalResponseWords : p.avgResponseWords;
                    const cx = xAt(p.promptComplexity);
                    const cy = yAt(yVal);
                    const color = modelColorMap.get(p.model) ?? '#64748B';
                    const isActiveModel =
                      hoveredScatterModel === null || hoveredScatterModel === p.model;
                    const isHoveredPoint =
                      hoveredScatterPoint?.conversation_id === p.conversation_id;

                    return (
                      <circle
                        key={p.conversation_id}
                        cx={cx}
                        cy={cy}
                        r={isHoveredPoint ? 6.5 : 4.5}
                        fill={color}
                        fillOpacity={isActiveModel ? 0.82 : 0.14}
                        stroke={isHoveredPoint ? '#0F172A' : '#FFFFFF'}
                        strokeWidth={isHoveredPoint ? 1.8 : 1.1}
                        onMouseEnter={() => {
                          setHoveredScatterPoint(p);
                          setHoveredScatterModel(p.model);
                        }}
                        onMouseLeave={() => {
                          setHoveredScatterPoint(null);
                          setHoveredScatterModel(null);
                        }}
                        className="cursor-pointer transition-all duration-150"
                      >
                        <title>{`${p.title}\nModel: ${p.model}\nComplexity: ${p.promptComplexity} (${p.punctuationDiversity} punct types, ${p.codeBlocks} code blocks, ${p.lineBreaks} line breaks)\nResponse: ${Math.round(yVal)} words`}</title>
                      </circle>
                    );
                  })}

                  {/* Model Centroid Rings */}
                  {complexityScatter.models.map((m) => {
                    const cx = xAt(m.avgComplexity);
                    const cy = yAt(
                      responseMetric === 'total'
                        ? m.avgTotalResponseWords
                        : m.avgTurnResponseWords
                    );
                    const isDimmed =
                      hoveredScatterModel !== null && hoveredScatterModel !== m.model;
                    return (
                      <g
                        key={`centroid-${m.model}`}
                        opacity={isDimmed ? 0.2 : 0.95}
                        onMouseEnter={() => setHoveredScatterModel(m.model)}
                        onMouseLeave={() => setHoveredScatterModel(null)}
                        className="cursor-pointer transition-opacity"
                      >
                        <circle
                          cx={cx}
                          cy={cy}
                          r="8.5"
                          fill="none"
                          stroke={m.color}
                          strokeWidth="1.8"
                          strokeDasharray="2 2"
                        />
                        <title>{`${m.model} Average (${m.conversations} chats)\nAvg Complexity: ${m.avgComplexity}\nAvg Response: ${
                          responseMetric === 'total'
                            ? m.avgTotalResponseWords
                            : m.avgTurnResponseWords
                        } words`}</title>
                      </g>
                    );
                  })}
                </svg>
              );
            })()}

            {/* Hovered point breakdown bar */}
            <div className="mt-3 px-3.5 py-2.5 enterprise-subpanel text-xs flex flex-wrap items-center justify-between gap-2 min-h-10">
              {hoveredScatterPoint ? (
                <>
                  <span className="font-medium text-slate-950 truncate max-w-64">
                    {hoveredScatterPoint.title}
                  </span>
                  <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums text-[11px] text-slate-700">
                    <span>{hoveredScatterPoint.punctuationDiversity} punct types</span>
                    <span>{hoveredScatterPoint.codeBlocks} code blocks</span>
                    <span>{hoveredScatterPoint.lineBreaks} line breaks</span>
                    <span className="font-semibold text-slate-950">
                      Score {hoveredScatterPoint.promptComplexity}
                    </span>
                  </div>
                </>
              ) : (
                <>
                  <span className="text-slate-600">
                    Dots represent conversations; dashed rings mark per-model averages
                  </span>
                  <span className="font-mono tabular-nums text-[11px] text-slate-700">
                    Mean complexity: {complexityScatter.avgComplexityOverall} · {ptsCountLabel(filtered.length)}
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Model Comparison Table */}
          <div className="lg:col-span-5">
            <div className="enterprise-table-wrap">
              <table className="w-full text-left text-xs">
                <thead className="enterprise-th">
                  <tr>
                    <th className="py-2.5 px-2.5 font-semibold">Model</th>
                    <th className="py-2.5 px-2 font-semibold text-right">Punct / Code / Ln</th>
                    <th className="py-2.5 px-2 font-semibold text-right">Complexity</th>
                    <th className="py-2.5 px-2.5 font-semibold text-right">Resp Words</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {complexityScatter.models.map((m) => {
                    const active = hoveredScatterModel === m.model;
                    const respWords =
                      responseMetric === 'total'
                        ? m.avgTotalResponseWords
                        : m.avgTurnResponseWords;
                    return (
                      <tr
                        key={m.model}
                        onMouseEnter={() => setHoveredScatterModel(m.model)}
                        onMouseLeave={() => setHoveredScatterModel(null)}
                        className={`cursor-pointer transition-colors ${
                          active ? 'bg-slate-50' : 'hover:bg-slate-50/70'
                        }`}
                      >
                        <td className="py-2.5 px-2.5 font-mono text-slate-900">
                          <div className="flex items-center gap-1.5">
                            <span
                              className="w-2.5 h-2.5 rounded-[2px] shrink-0 inline-block"
                              style={{ backgroundColor: m.color }}
                            />
                            <span className="truncate max-w-28 font-medium" title={m.model}>
                              {m.model}
                            </span>
                            <span className="text-[10px] text-slate-400 tabular-nums">
                              ({m.conversations})
                            </span>
                          </div>
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[11px] text-slate-600">
                          {m.avgPunctuationDiversity.toFixed(0)} / {m.avgCodeBlocks.toFixed(1)} /{' '}
                          {m.avgLineBreaks.toFixed(0)}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums font-semibold text-blue-700">
                          {m.avgComplexity.toFixed(1)}
                        </td>
                        <td className="py-2.5 px-2.5 text-right font-mono tabular-nums font-semibold text-slate-900">
                          {respWords}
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

function ptsCountLabel(count: number): string {
  return count === 1 ? '1 conversation' : `${count} conversations`;
}

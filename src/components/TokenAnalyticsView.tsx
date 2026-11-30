import { useMemo, useState } from 'react';
import type {
  CanonicalConversation,
  ModelFamily,
  ReasoningLevel,
} from '../types/archive';
import {
  analyzeTokenAndToolUsage,
  REASONING_LEVELS,
} from '../lib/tokenAnalysis';

interface TokenAnalyticsViewProps {
  conversations: CanonicalConversation[];
}

type ToolScope = 'overall' | 'opus' | 'sonnet' | 'haiku' | 'gemini';

const REASONING_COLORS: Record<ReasoningLevel, { label: string; color: string }> = {
  none: { label: 'None', color: '#94A3B8' },
  low: { label: 'Low', color: '#3B82F6' },
  medium: { label: 'Medium', color: '#0F766E' },
  high: { label: 'High', color: '#1D4ED8' },
  xhigh: { label: 'XHigh', color: '#1E293B' },
};

const FAMILY_LABELS: Record<ModelFamily, string> = {
  opus: 'Claude Opus',
  sonnet: 'Claude Sonnet',
  haiku: 'Claude Haiku',
  gemini: 'Gemini',
  other: 'GPT / Other',
};

function formatCompact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}

export default function TokenAnalyticsView({
  conversations,
}: TokenAnalyticsViewProps) {
  const [toolScope, setToolScope] = useState<ToolScope>('overall');
  const [familyFilter, setFamilyFilter] = useState<ModelFamily | 'all'>('all');

  const analysis = useMemo(
    () => analyzeTokenAndToolUsage(conversations),
    [conversations]
  );

  const activeTopTools = useMemo(() => {
    if (toolScope === 'overall') return analysis.topToolsOverall;
    return analysis.topToolsByFamily[toolScope];
  }, [analysis, toolScope]);

  const filteredModels = useMemo(() => {
    if (familyFilter === 'all') return analysis.byModel;
    return analysis.byModel.filter((m) => m.family === familyFilter);
  }, [analysis.byModel, familyFilter]);

  if (conversations.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-12 text-center max-w-2xl mx-auto mt-8">
        <h2 className="text-lg font-semibold text-slate-900">
          No Token or Tool Telemetry Available
        </h2>
        <p className="text-sm text-slate-600 mt-2">
          Import conversations or load the 6-month sample archive in Ingest & Scrub to analyze
          token consumption, subagent usage, tool calling metrics, and reasoning levels.
        </p>
      </div>
    );
  }

  const maxTaskTokens = Math.max(1, ...analysis.byTask.map((t) => t.totalTokens));
  const maxToolCalls = Math.max(1, ...activeTopTools.map((t) => t.calls));
  const maxReasoningAvgTokens = Math.max(
    1,
    ...analysis.byReasoningLevel.map((r) => r.avgTokensPerConversation)
  );
  const maxReasoningToolTok = Math.max(
    1,
    ...analysis.byReasoningLevel.map((r) => r.avgTokensPerToolCall)
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
          Token Usage, Tool Calling & Reasoning Depth Analysis
        </h1>
        <p className="text-sm text-slate-600 mt-0.5">
          Breakdown by task, model family (Opus, Sonnet, Haiku, Gemini), subagent delegation, tool calls, and reasoning effort
        </p>
      </div>

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">Total Archive Tokens</div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
              {formatCompact(analysis.summary.totalTokens)}
            </span>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              {formatCompact(analysis.summary.avgTokensPerConversation)} / chat
            </span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">Reasoning Token Share</div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
              {analysis.summary.reasoningSharePct}%
            </span>
            <span className="text-xs text-blue-700 font-mono tabular-nums">
              {formatCompact(analysis.summary.reasoningTokens)} tokens
            </span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">Subagent Token Usage</div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
              {formatCompact(analysis.summary.subagentTokens)}
            </span>
            <span className="text-xs text-amber-700 font-mono tabular-nums">
              {analysis.summary.subagentSharePct}% · {analysis.summary.subagentRuns} runs
            </span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">Tokens / Tool Call</div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
              {analysis.summary.avgTokensPerToolCall}
            </span>
            <span className="text-xs text-teal-700 font-mono tabular-nums">
              {analysis.summary.totalToolCalls} calls · {analysis.summary.toolSuccessRatePct}% ok
            </span>
          </div>
        </div>
      </div>

      {/* 1. Token Usage by Task */}
      <section className="bg-white border border-slate-200 rounded-lg p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 mb-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Token Usage & Tool Metrics by Task
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Stacked composition of Input, Output, Reasoning, and Subagent tokens per task category
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-slate-500 inline-block" />
              Input
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-teal-700 inline-block" />
              Output
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-blue-700 inline-block" />
              Reasoning
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-amber-600 inline-block" />
              Subagent
            </span>
          </div>
        </div>

        {/* Stacked Task Composition Bars */}
        <div className="space-y-3 mb-6">
          {analysis.byTask.map((t) => {
            const barWidthPct = (t.totalTokens / maxTaskTokens) * 100;
            const total = Math.max(1, t.totalTokens);
            return (
              <div key={t.task} className="flex items-center gap-3">
                <span className="w-28 text-xs font-medium text-slate-700 capitalize shrink-0">
                  {t.task.replace('_', ' ')}
                </span>
                <div className="flex-1 h-5 bg-slate-100 rounded-sm overflow-hidden">
                  <div
                    className="h-full flex"
                    style={{ width: `${Math.max(4, barWidthPct)}%` }}
                  >
                    <div
                      title={`Input: ${t.inputTokens.toLocaleString()}`}
                      style={{ width: `${(t.inputTokens / total) * 100}%` }}
                      className="bg-slate-500 h-full"
                    />
                    <div
                      title={`Output: ${t.outputTokens.toLocaleString()}`}
                      style={{ width: `${(t.outputTokens / total) * 100}%` }}
                      className="bg-teal-700 h-full"
                    />
                    <div
                      title={`Reasoning: ${t.reasoningTokens.toLocaleString()}`}
                      style={{ width: `${(t.reasoningTokens / total) * 100}%` }}
                      className="bg-blue-700 h-full"
                    />
                    <div
                      title={`Subagent: ${t.subagentTokens.toLocaleString()}`}
                      style={{ width: `${(t.subagentTokens / total) * 100}%` }}
                      className="bg-amber-600 h-full"
                    />
                  </div>
                </div>
                <span className="w-20 text-right text-xs font-mono tabular-nums text-slate-700 shrink-0">
                  {formatCompact(t.totalTokens)}
                </span>
              </div>
            );
          })}
        </div>

        <div className="overflow-x-auto border border-slate-200 rounded-md">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-2.5 px-3 font-medium">Task</th>
                <th className="py-2.5 px-3 font-medium text-right">Chats</th>
                <th className="py-2.5 px-3 font-medium text-right">Total Tokens</th>
                <th className="py-2.5 px-3 font-medium text-right">Avg / Chat</th>
                <th className="py-2.5 px-3 font-medium text-right">Reasoning</th>
                <th className="py-2.5 px-3 font-medium text-right">Subagent</th>
                <th className="py-2.5 px-3 font-medium text-right">Tool Calls</th>
                <th className="py-2.5 px-3 font-medium text-right">Tok / Tool</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {analysis.byTask.map((t) => (
                <tr key={t.task} className="hover:bg-slate-50/70">
                  <td className="py-2.5 px-3 font-medium text-slate-900 capitalize">
                    {t.task.replace('_', ' ')}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                    {t.conversations}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium text-slate-900">
                    {t.totalTokens.toLocaleString()}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                    {t.avgTokensPerConversation.toLocaleString()}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-blue-700">
                    {t.reasoningTokens.toLocaleString()}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-amber-700">
                    {t.subagentTokens.toLocaleString()}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                    {t.toolCalls}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-teal-700">
                    {t.avgTokensPerToolCall || '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 2. Tokens per Model, Subagent Usage & Tool Calling Metrics */}
      <section className="bg-white border border-slate-200 rounded-lg p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Tokens per Model, Subagent & Tool Calling Metrics
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Per-model and per-conversation efficiency across Opus, Sonnet, Haiku, Gemini, and GPT models
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-md">
            {(['all', 'opus', 'sonnet', 'haiku', 'gemini', 'other'] as const).map((fam) => (
              <button
                key={fam}
                onClick={() => setFamilyFilter(fam)}
                className={`px-2.5 py-1 text-xs font-medium rounded-sm transition-colors whitespace-nowrap ${
                  familyFilter === fam
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {fam === 'all' ? 'All Models' : FAMILY_LABELS[fam]}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto border border-slate-200 rounded-md">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-2.5 px-3 font-medium">Model</th>
                <th className="py-2.5 px-3 font-medium">Family</th>
                <th className="py-2.5 px-3 font-medium text-right">Chats</th>
                <th className="py-2.5 px-3 font-medium text-right">Total Tokens</th>
                <th className="py-2.5 px-3 font-medium text-right">Avg / Chat</th>
                <th className="py-2.5 px-3 font-medium text-right">Subagent Tok</th>
                <th className="py-2.5 px-3 font-medium text-right">Tool Calls</th>
                <th className="py-2.5 px-3 font-medium text-right">Tools / Chat</th>
                <th className="py-2.5 px-3 font-medium text-right">Tok / Tool</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredModels.map((m) => (
                <tr key={m.model} className="hover:bg-slate-50/70">
                  <td className="py-2.5 px-3 font-mono font-medium text-slate-900">
                    {m.model}
                  </td>
                  <td className="py-2.5 px-3 text-slate-600">
                    {FAMILY_LABELS[m.family]}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                    {m.conversations}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium text-slate-900">
                    {m.totalTokens.toLocaleString()}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                    {m.avgTokensPerConversation.toLocaleString()}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-amber-700">
                    {m.subagentTokens.toLocaleString()}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                    {m.toolCalls}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                    {m.avgToolsPerConversation}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-teal-700">
                    {m.avgTokensPerToolCall || '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 3. Top 10 Tools Used — Overall & by Opus / Sonnet / Haiku / Gemini */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Top 10 Tools Used — Overall & Model Family Breakdown
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Compare tool frequency, tokens per call, and reasoning-level distribution across Overall, Opus, Sonnet, Haiku, and Gemini
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-md">
            {(
              [
                { id: 'overall', label: 'Overall' },
                { id: 'opus', label: 'Opus' },
                { id: 'sonnet', label: 'Sonnet' },
                { id: 'haiku', label: 'Haiku' },
                { id: 'gemini', label: 'Gemini' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                onClick={() => setToolScope(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-sm transition-colors whitespace-nowrap ${
                  toolScope === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Side-by-side Top 3 Quick Matrix for Opus -> Sonnet -> Haiku -> Gemini */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {(['opus', 'sonnet', 'haiku', 'gemini'] as const).map((fam) => {
            const list = analysis.topToolsByFamily[fam].slice(0, 3);
            return (
              <button
                key={fam}
                onClick={() => setToolScope(fam)}
                className={`text-left p-3.5 rounded-md border transition-colors ${
                  toolScope === fam
                    ? 'border-blue-600 bg-blue-50/40'
                    : 'border-slate-200 bg-slate-50/60 hover:bg-slate-50'
                }`}
              >
                <div className="text-xs font-semibold text-slate-900">
                  {FAMILY_LABELS[fam]} Top Tools
                </div>
                <div className="mt-2 space-y-1 text-xs">
                  {list.length === 0 ? (
                    <div className="text-slate-400">No tool calls recorded</div>
                  ) : (
                    list.map((tool, i) => (
                      <div
                        key={tool.toolName}
                        className="flex items-center justify-between font-mono tabular-nums"
                      >
                        <span className="text-slate-700 truncate">
                          {i + 1}. {tool.toolName}
                        </span>
                        <span className="text-slate-500 shrink-0 ml-2">
                          {tool.calls} ({tool.avgTokensPerCall}t)
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </button>
            );
          })}
        </div>

        {/* Full Top 10 Tools Chart & Table for Active Scope */}
        {activeTopTools.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500 border border-slate-200 rounded-md">
            No tool calls logged for the selected model family yet.
          </div>
        ) : (
          <div className="overflow-x-auto border border-slate-200 rounded-md">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-2.5 px-3 font-medium">#</th>
                  <th className="py-2.5 px-3 font-medium">Tool Name</th>
                  <th className="py-2.5 px-3 font-medium w-48">Relative Volume</th>
                  <th className="py-2.5 px-3 font-medium text-right">Calls</th>
                  <th className="py-2.5 px-3 font-medium text-right">Share</th>
                  <th className="py-2.5 px-3 font-medium text-right">Tok / Call</th>
                  <th className="py-2.5 px-3 font-medium text-right">Success</th>
                  <th className="py-2.5 px-3 font-medium">Reasoning Split (N / L / M / H / XH)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {activeTopTools.map((tool, idx) => (
                  <tr key={tool.toolName} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-3 font-mono tabular-nums text-slate-400">
                      {idx + 1}
                    </td>
                    <td className="py-2.5 px-3 font-mono font-medium text-slate-900">
                      {tool.toolName}
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="w-full h-2.5 bg-slate-100 rounded-xs overflow-hidden">
                        <div
                          className="h-full bg-blue-700"
                          style={{ width: `${(tool.calls / maxToolCalls) * 100}%` }}
                        />
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium text-slate-900">
                      {tool.calls}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                      {tool.sharePct}%
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-teal-700">
                      {tool.avgTokensPerCall}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                      {tool.successRatePct}%
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-slate-600">
                      {tool.byReasoning.none} / {tool.byReasoning.low} /{' '}
                      {tool.byReasoning.medium} / {tool.byReasoning.high} /{' '}
                      {tool.byReasoning.xhigh}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 4. Reasoning Level Comparisons, Analysis & Graphs */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Graph A: Reasoning Level Mix by Model Family */}
        <section className="bg-white border border-slate-200 rounded-lg p-6">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-slate-900">
              Reasoning Level Mix by Model Family
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Share of conversations executed at None, Low, Medium, High, and XHigh reasoning effort
            </p>
          </div>

          <div className="space-y-3.5">
            {analysis.byModelFamily.map((row) => {
              const total = Math.max(1, row.conversations);
              return (
                <div key={row.family} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-800">
                      {FAMILY_LABELS[row.family]}
                    </span>
                    <span className="font-mono tabular-nums text-slate-500">
                      {row.conversations} chats · {formatCompact(row.avgTokensPerConversation)} avg tok
                    </span>
                  </div>
                  <div className="h-6 bg-slate-100 rounded-sm overflow-hidden flex">
                    {REASONING_LEVELS.map((lvl) => {
                      const count = row.levels[lvl];
                      if (!count) return null;
                      const pct = (count / total) * 100;
                      return (
                        <div
                          key={lvl}
                          title={`${REASONING_COLORS[lvl].label}: ${count} (${pct.toFixed(0)}%)`}
                          style={{
                            width: `${pct}%`,
                            backgroundColor: REASONING_COLORS[lvl].color,
                          }}
                          className="h-full border-r border-white/40 last:border-r-0"
                        />
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-4 mt-5 pt-3 border-t border-slate-100 text-xs text-slate-600">
            {REASONING_LEVELS.map((lvl) => (
              <div key={lvl} className="flex items-center gap-1.5">
                <span
                  className="w-2.5 h-2.5 rounded-xs inline-block"
                  style={{ backgroundColor: REASONING_COLORS[lvl].color }}
                />
                <span>{REASONING_COLORS[lvl].label}</span>
              </div>
            ))}
          </div>
        </section>

        {/* Graph B: Avg Tokens per Conversation & Tool Call by Reasoning Level */}
        <section className="bg-white border border-slate-200 rounded-lg p-6">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-slate-900">
              Token Cost & Tool Intensity by Reasoning Level
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Comparing average tokens per conversation vs. tokens per tool call across reasoning tiers
            </p>
          </div>

          <div className="h-44 flex items-end gap-4 pt-4 pb-2 border-b border-slate-200">
            {analysis.byReasoningLevel.map((r) => {
              const chatH = (r.avgTokensPerConversation / maxReasoningAvgTokens) * 100;
              const toolH = (r.avgTokensPerToolCall / maxReasoningToolTok) * 100;
              return (
                <div
                  key={r.level}
                  className="flex-1 h-full flex flex-col items-center justify-end"
                >
                  <span className="text-[10px] font-mono tabular-nums text-slate-500 mb-1">
                    {formatCompact(r.avgTokensPerConversation)}
                  </span>
                  <div className="w-full max-w-16 h-[78%] flex items-end justify-center gap-1.5">
                    <div
                      title={`Avg Tokens / Chat: ${r.avgTokensPerConversation.toLocaleString()}`}
                      style={{ height: `${Math.max(4, chatH)}%` }}
                      className="w-5 bg-blue-700 rounded-t-xs"
                    />
                    <div
                      title={`Avg Tokens / Tool Call: ${r.avgTokensPerToolCall.toLocaleString()}`}
                      style={{ height: `${Math.max(4, toolH)}%` }}
                      className="w-5 bg-teal-700 rounded-t-xs"
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex justify-between gap-4 pt-2 mb-4">
            {analysis.byReasoningLevel.map((r) => (
              <div
                key={r.level}
                className="flex-1 text-center text-[11px] font-mono text-slate-600 uppercase"
              >
                {r.level}
              </div>
            ))}
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-md">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-2 px-2.5 font-medium">Level</th>
                  <th className="py-2 px-2.5 font-medium text-right">Chats</th>
                  <th className="py-2 px-2.5 font-medium text-right">Avg / Chat</th>
                  <th className="py-2 px-2.5 font-medium text-right">Tools / Chat</th>
                  <th className="py-2 px-2.5 font-medium text-right">Tok / Tool</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {analysis.byReasoningLevel.map((r) => (
                  <tr key={r.level}>
                    <td className="py-2 px-2.5 font-mono uppercase font-medium text-slate-900">
                      {r.level}
                    </td>
                    <td className="py-2 px-2.5 text-right font-mono tabular-nums text-slate-600">
                      {r.conversations}
                    </td>
                    <td className="py-2 px-2.5 text-right font-mono tabular-nums text-blue-700">
                      {r.avgTokensPerConversation.toLocaleString()}
                    </td>
                    <td className="py-2 px-2.5 text-right font-mono tabular-nums text-slate-700">
                      {r.avgToolsPerConversation}
                    </td>
                    <td className="py-2 px-2.5 text-right font-mono tabular-nums text-teal-700">
                      {r.avgTokensPerToolCall || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}

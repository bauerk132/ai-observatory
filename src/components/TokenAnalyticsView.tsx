import { useMemo, useState } from 'react';
import type {
  CanonicalConversation,
  ModelFamily,
  ReasoningLevel,
} from '../types/archive';
import {
  analyzeTokenAndToolUsage,
  REASONING_LEVELS,
  TOOL_CATEGORIES,
  type ToolCategory,
} from '../lib/tokenAnalysis';

interface TokenAnalyticsViewProps {
  conversations: CanonicalConversation[];
  dataRevision?: number;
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

const TOOL_CATEGORY_META: Record<ToolCategory, { label: string; color: string }> = {
  file_io: { label: 'File I/O', color: '#1D4ED8' },
  execution: { label: 'Execution & Tests', color: '#D97706' },
  search: { label: 'Search & Retrieval', color: '#0F766E' },
  web: { label: 'Web & Docs', color: '#3B82F6' },
  data: { label: 'Data & Schema', color: '#334155' },
  vcs: { label: 'Version Control', color: '#14B8A6' },
  other: { label: 'Other', color: '#94A3B8' },
};

const FAMILY_BAR_COLORS: Record<'opus' | 'sonnet' | 'haiku' | 'gemini', { label: string; color: string }> = {
  opus: { label: 'Opus', color: '#1E293B' },
  sonnet: { label: 'Sonnet', color: '#0F766E' },
  haiku: { label: 'Haiku', color: '#14B8A6' },
  gemini: { label: 'Gemini', color: '#1D4ED8' },
};

function formatCompact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}

export default function TokenAnalyticsView({
  conversations,
  dataRevision = 0,
}: TokenAnalyticsViewProps) {
  const [toolScope, setToolScope] = useState<ToolScope>('overall');
  const [familyFilter, setFamilyFilter] = useState<ModelFamily | 'all'>('all');
  const [selectedToolName, setSelectedToolName] = useState<string | null>(null);

  const analysis = useMemo(
    () => analyzeTokenAndToolUsage(conversations),
    [conversations]
  );

  const activeTopTools = useMemo(() => {
    if (toolScope === 'overall') return analysis.topToolsOverall;
    return analysis.topToolsByFamily[toolScope];
  }, [analysis, toolScope]);

  const inspectedTool = useMemo(() => {
    if (activeTopTools.length === 0) return null;
    const match = selectedToolName
      ? analysis.allToolsRanked.find((t) => t.toolName === selectedToolName)
      : null;
    return match ?? activeTopTools[0];
  }, [activeTopTools, analysis.allToolsRanked, selectedToolName]);

  const failedTools = useMemo(
    () =>
      analysis.allToolsRanked
        .filter((t) => t.failedCalls > 0)
        .sort((a, b) => b.failedCalls - a.failedCalls || b.estimatedWastedTokens - a.estimatedWastedTokens),
    [analysis.allToolsRanked]
  );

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
    <div className="space-y-8">
      <div>
        <h1 className="text-[24px] leading-tight font-semibold text-slate-950 tracking-[-0.02em]">
          Token Usage, Tool Calling & Reasoning Depth Analysis
        </h1>
        <p className="text-[14px] text-slate-600 mt-1">
          Breakdown by task, model family (Opus, Sonnet, Haiku, Gemini), subagent delegation, tool calls, and reasoning effort
        </p>
      </div>

      {/* 4-Column Executive KPI Strip */}
      <div
        key={`tok-kpi-${dataRevision}`}
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 animate-data-refresh"
      >
        <div className="enterprise-kpi">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-600">Total Archive Tokens</span>
            <span className="text-[11px] font-mono tabular-nums text-slate-500">
              {analysis.summary.conversations} chats
            </span>
          </div>
          <div className="mt-3.5 text-[28px] leading-none font-semibold text-slate-950 font-mono tabular-nums">
            {formatCompact(analysis.summary.totalTokens)}
          </div>
          <div className="mt-2.5 text-[11px] text-slate-600 font-mono tabular-nums">
            {formatCompact(analysis.summary.avgTokensPerConversation)} avg / conversation
          </div>
        </div>

        <div className="enterprise-kpi">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-600">Reasoning Token Share</span>
            <span className="text-[11px] font-mono tabular-nums text-blue-700 font-semibold">
              {formatCompact(analysis.summary.reasoningTokens)}
            </span>
          </div>
          <div className="mt-3.5 text-[28px] leading-none font-semibold text-slate-950 font-mono tabular-nums">
            {analysis.summary.reasoningSharePct}%
          </div>
          <div className="mt-3 h-1.5 w-full bg-slate-200/80 rounded-xs overflow-hidden">
            <div
              className="h-full bg-blue-700"
              style={{ width: `${Math.min(100, analysis.summary.reasoningSharePct)}%` }}
            />
          </div>
        </div>

        <div className="enterprise-kpi">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-600">Subagent Delegation</span>
            <span className="text-[11px] font-mono tabular-nums text-amber-800 font-semibold">
              {analysis.summary.subagentSharePct}% share
            </span>
          </div>
          <div className="mt-3.5 text-[28px] leading-none font-semibold text-slate-950 font-mono tabular-nums">
            {formatCompact(analysis.summary.subagentTokens)}
          </div>
          <div className="mt-2.5 text-[11px] text-slate-600 font-mono tabular-nums">
            {analysis.summary.subagentRuns} runs across {analysis.subagentRoles.length} roles
          </div>
        </div>

        <div className="enterprise-kpi">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-600">Tokens / Tool Call</span>
            <span className="text-[11px] font-mono tabular-nums text-teal-800 font-semibold">
              {analysis.summary.toolSuccessRatePct}% ok
            </span>
          </div>
          <div className="mt-3.5 text-[28px] leading-none font-semibold text-slate-950 font-mono tabular-nums">
            {analysis.summary.avgTokensPerToolCall}
          </div>
          <div className="mt-2.5 text-[11px] text-slate-600 font-mono tabular-nums">
            {analysis.summary.totalToolCalls} calls · {analysis.toolAdoption.toolAdoptionPct}% chat adoption
          </div>
        </div>
      </div>

      {/* 1. Token Usage by Task */}
      <section className="enterprise-card p-7">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-slate-200/70 mb-6">
          <div>
            <h2 className="text-[15px] font-semibold text-slate-950">
              Token Usage & Tool Metrics by Task
            </h2>
            <p className="text-xs text-slate-600 mt-1">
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

        <div className="overflow-x-auto enterprise-table-wrap">
          <table className="w-full text-left text-xs">
            <thead className="enterprise-th">
              <tr>
                <th className="py-2.5 px-3 font-semibold">Task</th>
                <th className="py-2.5 px-3 font-semibold text-right">Chats</th>
                <th className="py-2.5 px-3 font-semibold text-right">Total Tokens</th>
                <th className="py-2.5 px-3 font-semibold text-right">Avg / Chat</th>
                <th className="py-2.5 px-3 font-semibold text-right">Reasoning</th>
                <th className="py-2.5 px-3 font-semibold text-right">Subagent</th>
                <th className="py-2.5 px-3 font-semibold text-right">Tool Calls</th>
                <th className="py-2.5 px-3 font-semibold text-right">Tok / Tool</th>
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
      <section className="enterprise-card p-7">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-200/70 mb-6">
          <div>
            <h2 className="text-[15px] font-semibold text-slate-950">
              Tokens per Model, Subagent & Tool Calling Metrics
            </h2>
            <p className="text-xs text-slate-600 mt-1">
              Per-model and per-conversation efficiency across Opus, Sonnet, Haiku, Gemini, and GPT models
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/80 border border-slate-300/70 rounded-lg">
            {(['all', 'opus', 'sonnet', 'haiku', 'gemini', 'other'] as const).map((fam) => (
              <button
                key={fam}
                onClick={() => setFamilyFilter(fam)}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-all duration-150 whitespace-nowrap ${
                  familyFilter === fam
                    ? 'bg-white text-slate-950 shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                    : 'text-slate-700 hover:text-slate-950'
                }`}
              >
                {fam === 'all' ? 'All Models' : FAMILY_LABELS[fam]}
              </button>
            ))}
          </div>
        </div>

        <div
          key={`fam-table-${familyFilter}-${dataRevision}`}
          className="overflow-x-auto enterprise-table-wrap animate-data-refresh"
        >
          <table className="w-full text-left text-xs">
            <thead className="enterprise-th">
              <tr>
                <th className="py-2.5 px-3 font-semibold">Model</th>
                <th className="py-2.5 px-3 font-semibold">Family</th>
                <th className="py-2.5 px-3 font-semibold text-right">Chats</th>
                <th className="py-2.5 px-3 font-semibold text-right">Total Tokens</th>
                <th className="py-2.5 px-3 font-semibold text-right">Avg / Chat</th>
                <th className="py-2.5 px-3 font-semibold text-right">Subagent Tok</th>
                <th className="py-2.5 px-3 font-semibold text-right">Tool Calls</th>
                <th className="py-2.5 px-3 font-semibold text-right">Tools / Chat</th>
                <th className="py-2.5 px-3 font-semibold text-right">Tok / Tool</th>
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
      <section className="enterprise-card p-7 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-200/70">
          <div>
            <h2 className="text-[15px] font-semibold text-slate-950">
              Top 10 Tools Used — Overall & Model Family Breakdown
            </h2>
            <p className="text-xs text-slate-600 mt-1">
              Compare tool frequency, tokens per call, and reasoning-level distribution across Overall, Opus, Sonnet, Haiku, and Gemini
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/80 border border-slate-300/70 rounded-lg">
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
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-all duration-150 whitespace-nowrap ${
                  toolScope === tab.id
                    ? 'bg-white text-slate-950 shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                    : 'text-slate-700 hover:text-slate-950'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Side-by-side Top 3 Quick Matrix for Opus -> Sonnet -> Haiku -> Gemini */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {(['opus', 'sonnet', 'haiku', 'gemini'] as const).map((fam) => {
            const list = analysis.topToolsByFamily[fam].slice(0, 3);
            return (
              <button
                key={fam}
                onClick={() => setToolScope(fam)}
                className={`text-left p-4 rounded-lg border transition-all duration-150 ${
                  toolScope === fam
                    ? 'border-blue-600 bg-gradient-to-b from-blue-50/70 to-blue-50/30 shadow-xs'
                    : 'border-slate-200/90 bg-gradient-to-b from-slate-50/80 to-slate-100/40 hover:border-slate-300'
                }`}
              >
                <div className="text-xs font-semibold text-slate-950">
                  {FAMILY_LABELS[fam]} Top Tools
                </div>
                <div className="mt-2.5 space-y-1.5 text-xs">
                  {list.length === 0 ? (
                    <div className="text-slate-500">No tool calls recorded</div>
                  ) : (
                    list.map((tool, i) => (
                      <div
                        key={tool.toolName}
                        className="flex items-center justify-between font-mono tabular-nums"
                      >
                        <span className="text-slate-800 truncate">
                          {i + 1}. {tool.toolName}
                        </span>
                        <span className="text-slate-600 shrink-0 ml-2">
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
          <div className="p-8 text-center text-xs text-slate-600 border border-slate-200 rounded-md">
            No tool calls logged for the selected model family yet.
          </div>
        ) : (
          <div
            key={`tool-scope-${toolScope}-${dataRevision}`}
            className="overflow-x-auto enterprise-table-wrap animate-data-refresh"
          >
            <table className="w-full text-left text-xs">
              <thead className="enterprise-th">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">#</th>
                  <th className="py-2.5 px-3 font-semibold">Tool Name</th>
                  <th className="py-2.5 px-3 font-semibold w-48">Relative Volume</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Calls</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Share</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Tok / Call</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Success</th>
                  <th className="py-2.5 px-3 font-semibold">Reasoning Split (N / L / M / H / XH)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {activeTopTools.map((tool, idx) => {
                  const isSelected = inspectedTool?.toolName === tool.toolName;
                  return (
                    <tr
                      key={tool.toolName}
                      onClick={() => setSelectedToolName(tool.toolName)}
                      className={`cursor-pointer transition-colors ${
                        isSelected ? 'bg-blue-50/50' : 'hover:bg-slate-50/70'
                      }`}
                    >
                      <td className="py-2.5 px-3 font-mono tabular-nums text-slate-400">
                        {idx + 1}
                      </td>
                      <td className="py-2.5 px-3 font-mono font-medium text-slate-900">
                        <div>{tool.toolName}</div>
                        <div className="text-[10px] font-sans font-normal text-slate-500">
                          {TOOL_CATEGORY_META[tool.category].label}
                        </div>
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
                      <td
                        className={`py-2.5 px-3 text-right font-mono tabular-nums ${
                          tool.failedCalls > 0 ? 'text-amber-700 font-medium' : 'text-slate-700'
                        }`}
                      >
                        {tool.successRatePct}%
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-slate-600">
                        {tool.byReasoning.none} / {tool.byReasoning.low} /{' '}
                        {tool.byReasoning.medium} / {tool.byReasoning.high} /{' '}
                        {tool.byReasoning.xhigh}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Selected Tool Deep-Dive Inspector */}
        {inspectedTool && (
          <div
            key={`inspector-${inspectedTool.toolName}`}
            className="p-5 enterprise-subpanel grid grid-cols-1 lg:grid-cols-12 gap-5 items-center animate-data-refresh"
          >
            <div className="lg:col-span-4 space-y-1">
              <div className="text-[11px] font-semibold text-slate-600">
                Selected Tool Inspector · {TOOL_CATEGORY_META[inspectedTool.category].label}
              </div>
              <div className="text-sm font-mono font-semibold text-slate-950">
                {inspectedTool.toolName}
              </div>
              <div className="text-xs font-mono tabular-nums text-slate-700">
                {inspectedTool.calls} calls · {inspectedTool.totalTokens.toLocaleString()} total tok ·{' '}
                {inspectedTool.failedCalls > 0
                  ? `${inspectedTool.failedCalls} failed (~${inspectedTool.estimatedWastedTokens.toLocaleString()} wasted tok)`
                  : '0 failed calls'}
              </div>
            </div>

            <div className="lg:col-span-4 space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-600">
                Archive Calls by Model Family
              </div>
              <div className="grid grid-cols-4 gap-2.5 text-xs font-mono tabular-nums">
                {(['opus', 'sonnet', 'haiku', 'gemini'] as const).map((fam) => (
                  <div
                    key={fam}
                    className="bg-white border border-slate-200 rounded-md px-2.5 py-2 text-center shadow-2xs"
                  >
                    <div className="text-[10px] font-sans font-medium text-slate-600 uppercase">{fam}</div>
                    <div className="font-semibold text-slate-950 mt-0.5">
                      {inspectedTool.byFamily[fam]}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-4 space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-600">
                Primary Task Contexts
              </div>
              <div className="flex flex-wrap gap-2 text-xs font-mono tabular-nums">
                {inspectedTool.topTasks.map((tt) => (
                  <span
                    key={tt.task}
                    className="bg-white border border-slate-200 rounded-md px-2.5 py-1 text-slate-800 capitalize shadow-2xs"
                  >
                    {tt.task.replace('_', ' ')}: {tt.calls}
                  </span>
                ))}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* 4. Expanded Tool Usage Analysis: Categories, Reliability & Adoption */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-7">
        {/* Card A: Tool Category Breakdown by Model Family */}
        <section className="enterprise-card p-7">
          <div className="flex flex-wrap items-start justify-between gap-3 pb-5 border-b border-slate-200/70 mb-5">
            <div>
              <h2 className="text-[15px] font-semibold text-slate-950">
                Tool Category Mix Across Model Families
              </h2>
              <p className="text-xs text-slate-600 mt-1">
                How Opus, Sonnet, Haiku, and Gemini distribute calls across functional tool archetypes
              </p>
            </div>
          </div>

          {analysis.toolCategories.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500 border border-slate-200 rounded-md">
              No categorized tool events recorded yet.
            </div>
          ) : (
            <>
              <div className="space-y-3 mb-5">
                {analysis.toolCategories.map((cat) => {
                  const maxCatCalls = Math.max(1, analysis.toolCategories[0]?.calls ?? 1);
                  const totalKnownFamCalls =
                    cat.byFamily.opus +
                    cat.byFamily.sonnet +
                    cat.byFamily.haiku +
                    cat.byFamily.gemini;
                  const denom = Math.max(1, totalKnownFamCalls);
                  const barPct = (cat.calls / maxCatCalls) * 100;

                  return (
                    <div key={cat.category} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-800">
                          {TOOL_CATEGORY_META[cat.category].label}{' '}
                          <span className="text-slate-400 font-normal">
                            ({cat.uniqueTools} tools)
                          </span>
                        </span>
                        <span className="font-mono tabular-nums text-slate-600">
                          {cat.calls} calls ({cat.sharePct}%) · {cat.avgTokensPerCall} tok/call
                        </span>
                      </div>
                      <div className="h-4 bg-slate-100 rounded-xs overflow-hidden">
                        <div
                          className="h-full flex"
                          style={{ width: `${Math.max(4, barPct)}%` }}
                        >
                          {(['opus', 'sonnet', 'haiku', 'gemini'] as const).map((fam) => {
                            const cnt = cat.byFamily[fam];
                            if (!cnt) return null;
                            return (
                              <div
                                key={fam}
                                title={`${FAMILY_BAR_COLORS[fam].label}: ${cnt} calls`}
                                style={{
                                  width: `${(cnt / denom) * 100}%`,
                                  backgroundColor: FAMILY_BAR_COLORS[fam].color,
                                }}
                                className="h-full border-r border-white/40 last:border-r-0"
                              />
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 text-xs text-slate-600">
                <div className="flex flex-wrap items-center gap-4">
                  {(['opus', 'sonnet', 'haiku', 'gemini'] as const).map((fam) => (
                    <span key={fam} className="inline-flex items-center gap-1.5">
                      <span
                        className="w-2.5 h-2.5 rounded-xs inline-block"
                        style={{ backgroundColor: FAMILY_BAR_COLORS[fam].color }}
                      />
                      {FAMILY_BAR_COLORS[fam].label}
                    </span>
                  ))}
                </div>
                <span className="font-mono tabular-nums text-[11px] text-slate-500">
                  {analysis.toolCategories.length} active categories
                </span>
              </div>
            </>
          )}
        </section>

        {/* Card B: Tool Adoption Impact & Failure Hotspots */}
        <section className="enterprise-card p-7 space-y-6">
          <div className="pb-5 border-b border-slate-200/70">
            <h2 className="text-[15px] font-semibold text-slate-950">
              Tool Adoption & Reliability Diagnostics
            </h2>
            <p className="text-xs text-slate-600 mt-1">
              Comparing tool-assisted vs. direct sessions and tracking failed call token overhead
            </p>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="p-4 enterprise-subpanel">
              <div className="text-[11px] font-semibold text-slate-600">
                Tool-Assisted Sessions ({analysis.toolAdoption.toolAdoptionPct}%)
              </div>
              <div className="mt-1.5 text-lg font-mono tabular-nums font-semibold text-slate-950">
                {analysis.toolAdoption.toolAssistedChats} chats
              </div>
              <div className="mt-1 text-[11px] font-mono tabular-nums text-slate-700">
                {formatCompact(analysis.toolAdoption.avgTokensToolAssisted)} tok/chat ·{' '}
                {analysis.toolAdoption.avgTurnsToolAssisted} turns ·{' '}
                {analysis.toolAdoption.avgUniqueToolsPerToolChat} tools/chat
              </div>
            </div>

            <div className="p-4 enterprise-subpanel">
              <div className="text-[11px] font-semibold text-slate-600">
                Direct (Zero-Tool) Sessions
              </div>
              <div className="mt-1.5 text-lg font-mono tabular-nums font-semibold text-slate-950">
                {analysis.toolAdoption.directChats} chats
              </div>
              <div className="mt-1 text-[11px] font-mono tabular-nums text-slate-700">
                {formatCompact(analysis.toolAdoption.avgTokensDirect)} tok/chat ·{' '}
                {analysis.toolAdoption.avgTurnsDirect} turns
              </div>
            </div>
          </div>

          <div className="enterprise-table-wrap">
            <div className="bg-slate-50 px-3 py-2 border-b border-slate-200 flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-700">Failed Call & Retry Diagnostics</span>
              <span className="font-mono tabular-nums text-amber-700 font-medium">
                {analysis.toolAdoption.totalFailedCalls} failed · ~
                {analysis.toolAdoption.estimatedRetryWasteTokens.toLocaleString()} tok
              </span>
            </div>
            {failedTools.length === 0 ? (
              <div className="p-4 text-xs text-teal-700">
                All {analysis.summary.totalToolCalls} recorded tool calls succeeded (100% reliability).
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="enterprise-th">
                  <tr>
                    <th className="py-2 px-3 font-semibold">Tool</th>
                    <th className="py-2 px-3 font-semibold text-right">Failed / Total</th>
                    <th className="py-2 px-3 font-semibold text-right">Success Rate</th>
                    <th className="py-2 px-3 font-semibold text-right">Est. Waste Tok</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {failedTools.map((ft) => (
                    <tr key={ft.toolName} className="hover:bg-slate-50/70">
                      <td className="py-2 px-3 font-mono font-medium text-slate-900">
                        {ft.toolName}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-amber-700">
                        {ft.failedCalls} / {ft.calls}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700">
                        {ft.successRatePct}%
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700">
                        {ft.estimatedWastedTokens.toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>
      </div>

      {/* 5. Tool Affinity by Task & Subagent Role Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-7">
        {/* Card A: Tool Category Mix by Task */}
        <section className="enterprise-card p-7">
          <div className="pb-5 border-b border-slate-200/70 mb-5">
            <h2 className="text-[15px] font-semibold text-slate-950">
              Tool Category Affinity by Task
            </h2>
            <p className="text-xs text-slate-600 mt-1">
              Proportional tool category distribution and dominant tool per workflow category
            </p>
          </div>

          <div className="space-y-3.5">
            {analysis.toolTaskAffinity.map((row) => (
              <div key={row.task} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-900 capitalize">
                    {row.task.replace('_', ' ')}
                  </span>
                  <span className="font-mono tabular-nums text-slate-700">
                    Top: {row.topTool} · {row.avgCallsPerToolChat} calls/chat ({row.totalCalls} total)
                  </span>
                </div>
                <div className="h-5 bg-slate-100 rounded-xs overflow-hidden flex">
                  {TOOL_CATEGORIES.map((cat) => {
                    const cnt = row.categoryMix[cat];
                    if (!cnt) return null;
                    const pct = (cnt / row.totalCalls) * 100;
                    return (
                      <div
                        key={cat}
                        title={`${TOOL_CATEGORY_META[cat].label}: ${cnt} calls (${pct.toFixed(0)}%)`}
                        style={{
                          width: `${pct}%`,
                          backgroundColor: TOOL_CATEGORY_META[cat].color,
                        }}
                        className="h-full border-r border-white/40 last:border-r-0"
                      />
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3.5 mt-5 pt-4 border-t border-slate-200/70 text-xs text-slate-700">
            {TOOL_CATEGORIES.filter((c) => c !== 'other').map((cat) => (
              <span key={cat} className="inline-flex items-center gap-1.5">
                <span
                  className="w-2.5 h-2.5 rounded-xs inline-block"
                  style={{ backgroundColor: TOOL_CATEGORY_META[cat].color }}
                />
                {TOOL_CATEGORY_META[cat].label}
              </span>
            ))}
          </div>
        </section>

        {/* Card B: Subagent Role Telemetry */}
        <section className="enterprise-card p-7">
          <div className="pb-5 border-b border-slate-200/70 mb-5">
            <h2 className="text-[15px] font-semibold text-slate-950">
              Subagent Role Delegation & Token Usage
            </h2>
            <p className="text-xs text-slate-600 mt-1">
              Tokens and invocation density across specialized subagent workers
            </p>
          </div>

          {analysis.subagentRoles.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500 border border-slate-200 rounded-md">
              No subagent delegation runs recorded in current archive.
            </div>
          ) : (
            <div className="overflow-x-auto enterprise-table-wrap">
              <table className="w-full text-left text-xs">
                <thead className="enterprise-th">
                  <tr>
                    <th className="py-2.5 px-3 font-semibold">Agent Role</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Runs</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Total Tok</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Avg / Run</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Share</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {analysis.subagentRoles.map((sr) => (
                    <tr key={sr.agentRole} className="hover:bg-slate-50/70">
                      <td className="py-2 px-3 font-mono font-medium text-slate-900">
                        {sr.agentRole}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-600">
                        {sr.invocations}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums font-medium text-amber-700">
                        {sr.totalTokens.toLocaleString()}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700">
                        {sr.avgTokensPerRun.toLocaleString()}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-600">
                        {sr.sharePct}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* 6. Reasoning Level Comparisons, Analysis & Graphs */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-7">
        {/* Graph A: Reasoning Level Mix by Model Family */}
        <section className="enterprise-card p-7">
          <div className="pb-5 border-b border-slate-200/70 mb-5">
            <h2 className="text-[15px] font-semibold text-slate-950">
              Reasoning Level Mix by Model Family
            </h2>
            <p className="text-xs text-slate-600 mt-1">
              Share of conversations executed at None, Low, Medium, High, and XHigh reasoning effort
            </p>
          </div>

          <div className="space-y-4">
            {analysis.byModelFamily.map((row) => {
              const total = Math.max(1, row.conversations);
              return (
                <div key={row.family} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-900">
                      {FAMILY_LABELS[row.family]}
                    </span>
                    <span className="font-mono tabular-nums text-slate-600">
                      {row.conversations} chats · {formatCompact(row.avgTokensPerConversation)} avg tok
                    </span>
                  </div>
                  <div className="h-6 bg-slate-100 rounded-md overflow-hidden flex">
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

          <div className="flex flex-wrap items-center gap-4 mt-5 pt-4 border-t border-slate-200/70 text-xs text-slate-700">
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
        <section className="enterprise-card p-7">
          <div className="pb-5 border-b border-slate-200/70 mb-5">
            <h2 className="text-[15px] font-semibold text-slate-950">
              Token Cost & Tool Intensity by Reasoning Level
            </h2>
            <p className="text-xs text-slate-600 mt-1">
              Comparing average tokens per conversation vs. tokens per tool call across reasoning tiers
            </p>
          </div>

          <div className="relative h-44 flex items-end gap-4 pt-4 pb-2 border-b border-slate-200">
            <div className="absolute inset-x-0 top-4 bottom-2 pointer-events-none flex flex-col justify-between">
              {[0, 1, 2].map((i) => (
                <div key={i} className="w-full border-t border-dashed border-slate-100" />
              ))}
            </div>
            {analysis.byReasoningLevel.map((r) => {
              const chatH = (r.avgTokensPerConversation / maxReasoningAvgTokens) * 100;
              const toolH = (r.avgTokensPerToolCall / maxReasoningToolTok) * 100;
              return (
                <div
                  key={r.level}
                  className="relative z-10 flex-1 h-full flex flex-col items-center justify-end"
                >
                  <span className="text-[10px] font-mono tabular-nums text-slate-500 mb-1">
                    {formatCompact(r.avgTokensPerConversation)}
                  </span>
                  <div className="w-full max-w-16 h-[78%] flex items-end justify-center gap-1.5">
                    <div
                      title={`Avg Tokens / Chat: ${r.avgTokensPerConversation.toLocaleString()}`}
                      style={{ height: `${Math.max(4, chatH)}%` }}
                      className="w-5 bg-blue-700 rounded-t-[3px]"
                    />
                    <div
                      title={`Avg Tokens / Tool Call: ${r.avgTokensPerToolCall.toLocaleString()}`}
                      style={{ height: `${Math.max(4, toolH)}%` }}
                      className="w-5 bg-teal-700 rounded-t-[3px]"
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

          <div className="overflow-x-auto enterprise-table-wrap">
            <table className="w-full text-left text-xs">
              <thead className="enterprise-th">
                <tr>
                  <th className="py-2 px-2.5 font-semibold">Level</th>
                  <th className="py-2 px-2.5 font-semibold text-right">Chats</th>
                  <th className="py-2 px-2.5 font-semibold text-right">Avg / Chat</th>
                  <th className="py-2 px-2.5 font-semibold text-right">Tools / Chat</th>
                  <th className="py-2 px-2.5 font-semibold text-right">Tok / Tool</th>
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

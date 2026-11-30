import { useMemo, useState } from 'react';
import { Sparkles, Download, Loader2 } from 'lucide-react';
import type {
  CanonicalConversation,
  EvolutionReport,
  InteractionMetricsRow,
} from '../types/archive';
import { buildMonthlyStats, downloadTextFile } from '../lib/metrics';

interface ReportsViewProps {
  conversations: CanonicalConversation[];
  interactions: InteractionMetricsRow[];
  reports: EvolutionReport[];
  onAddReport: (report: EvolutionReport) => void;
}

export default function ReportsView({
  conversations,
  interactions,
  reports,
  onAddReport,
}: ReportsViewProps) {
  const monthlyStats = useMemo(() => buildMonthlyStats(interactions), [interactions]);
  const availableMonths = monthlyStats.map((m) => m.month);

  const [currentMonth, setCurrentMonth] = useState<string>(
    availableMonths[availableMonths.length - 1] ?? '2026-11'
  );
  const [baselineMonth, setBaselineMonth] = useState<string>(
    availableMonths[Math.max(0, availableMonths.length - 2)] ?? '2026-10'
  );
  const [selectedReportId, setSelectedReportId] = useState<string>(
    reports[reports.length - 1]?.report_id ?? ''
  );
  const [viewTab, setViewTab] = useState<'brief' | 'json'>('brief');
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeReport =
    reports.find((r) => r.report_id === selectedReportId) ??
    reports[reports.length - 1] ??
    null;

  async function handleGenerateReport() {
    setError(null);
    const curRows = interactions.filter((r) => r.month === currentMonth);
    const baseRows = interactions.filter((r) => r.month === baselineMonth);

    if (curRows.length === 0) {
      setError(`No conversations found in target month ${currentMonth}.`);
      return;
    }

    const summarize = (rows: InteractionMetricsRow[]) => {
      const n = rows.length || 1;
      const avgWords = rows.reduce((a, r) => a + r.avg_user_prompt_words, 0) / n;
      const avgDepth = rows.reduce((a, r) => a + r.turn_count, 0) / n;
      const structPct =
        (rows.reduce((a, r) => a + r.has_structured_formatting, 0) / n) * 100;
      const corrPct =
        (rows.reduce((a, r) => a + r.followup_correction_rate, 0) / n) * 100;
      return {
        conversation_count: rows.length,
        avg_prompt_words: Number(avgWords.toFixed(1)),
        avg_turn_depth: Number(avgDepth.toFixed(1)),
        structured_prompt_pct: Number(structPct.toFixed(1)),
        correction_rate_pct: Number(corrPct.toFixed(1)),
      };
    };

    const currentSnapshot = summarize(curRows);
    const baselineSnapshot = summarize(baseRows);
    const deltas = {
      conversation_count_delta_pct:
        baselineSnapshot.conversation_count > 0
          ? Number(
              (
                ((currentSnapshot.conversation_count -
                  baselineSnapshot.conversation_count) /
                  baselineSnapshot.conversation_count) *
                100
              ).toFixed(1)
            )
          : 0,
      avg_prompt_words_delta_pct:
        baselineSnapshot.avg_prompt_words > 0
          ? Number(
              (
                ((currentSnapshot.avg_prompt_words -
                  baselineSnapshot.avg_prompt_words) /
                  baselineSnapshot.avg_prompt_words) *
                100
              ).toFixed(1)
            )
          : 0,
      structured_prompt_delta_pts: Number(
        (
          currentSnapshot.structured_prompt_pct -
          baselineSnapshot.structured_prompt_pct
        ).toFixed(1)
      ),
      correction_rate_delta_pts: Number(
        (
          currentSnapshot.correction_rate_pct -
          baselineSnapshot.correction_rate_pct
        ).toFixed(1)
      ),
    };

    const topicBreakdown: Record<string, number> = {};
    const platformBreakdown: Record<string, number> = {};
    for (const r of curRows) {
      topicBreakdown[r.primary_topic] = (topicBreakdown[r.primary_topic] ?? 0) + 1;
      platformBreakdown[r.platform] = (platformBreakdown[r.platform] ?? 0) + 1;
    }

    // Stratified scrubbed sample across target and baseline months
    const sampledTranscripts = conversations
      .filter(
        (c) =>
          c.created_at.startsWith(currentMonth) ||
          c.created_at.startsWith(baselineMonth)
      )
      .slice(-16)
      .map((c) => ({
        month: c.created_at.slice(0, 7),
        platform: c.platform,
        topic: c.primary_topic,
        title: c.title,
        user_prompts: c.messages
          .filter((m) => m.role === 'user')
          .slice(0, 3)
          .map((m) => m.content.slice(0, 360)),
      }));

    setIsGenerating(true);
    try {
      const resp = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          window: {
            current_start: `${currentMonth}-01`,
            current_end: `${currentMonth}-30`,
            baseline_start: `${baselineMonth}-01`,
            baseline_end: `${baselineMonth}-30`,
          },
          currentSnapshot,
          baselineSnapshot,
          deltas,
          topicBreakdown,
          platformBreakdown,
          sampledTranscripts,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Failed to generate Evolution Report');
      }
      onAddReport(data.report);
      setSelectedReportId(data.report.report_id);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Error generating longitudinal report.'
      );
    } finally {
      setIsGenerating(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
            Longitudinal Evolution Reports
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Period-over-period behavioral synthesis powered by quantitative metrics and scrubbed samples
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={baselineMonth}
            onChange={(e) => setBaselineMonth(e.target.value)}
            aria-label="Baseline month"
            className="px-3 py-2 text-xs font-mono border border-slate-200 rounded-md bg-white text-slate-700"
          >
            {availableMonths.map((m) => (
              <option key={m} value={m}>
                Baseline: {m}
              </option>
            ))}
          </select>
          <select
            value={currentMonth}
            onChange={(e) => setCurrentMonth(e.target.value)}
            aria-label="Current target month"
            className="px-3 py-2 text-xs font-mono border border-slate-200 rounded-md bg-white text-slate-700"
          >
            {availableMonths.map((m) => (
              <option key={m} value={m}>
                Target: {m}
              </option>
            ))}
          </select>
          <button
            onClick={handleGenerateReport}
            disabled={isGenerating || availableMonths.length === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            {isGenerating ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            {isGenerating ? 'Analyzing Window...' : 'Generate Evolution Report'}
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 text-xs bg-red-50 border border-red-200 text-red-800 rounded-md">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Timeline List */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-lg divide-y divide-slate-100 self-start">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-900">
              Saved Report Snapshots
            </span>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {reports.length}
            </span>
          </div>
          {reports
            .slice()
            .reverse()
            .map((rep) => {
              const isSelected = activeReport?.report_id === rep.report_id;
              return (
                <button
                  key={rep.report_id}
                  onClick={() => setSelectedReportId(rep.report_id)}
                  className={`w-full text-left p-4 transition-colors ${
                    isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="text-xs font-mono font-semibold text-slate-900">
                    {rep.window.current_start.slice(0, 7)} vs{' '}
                    {rep.window.baseline_start.slice(0, 7)}
                  </div>
                  <div className="text-xs text-slate-500 mt-1">
                    {rep.prompting_maturity.current_stage}
                  </div>
                  <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-2">
                    {rep.quantitative_snapshot.structured_prompt_pct}% structured ·{' '}
                    {rep.period_over_period_diff.structured_prompt_delta_pts >= 0
                      ? '+'
                      : ''}
                    {rep.period_over_period_diff.structured_prompt_delta_pts} pts
                  </div>
                </button>
              );
            })}
        </div>

        {/* Report Viewer */}
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-lg p-6">
          {!activeReport ? (
            <div className="text-center py-12 text-sm text-slate-500">
              Select or generate an Evolution Report to inspect longitudinal shifts.
            </div>
          ) : (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    {activeReport.window.current_start.slice(0, 7)} vs{' '}
                    {activeReport.window.baseline_start.slice(0, 7)} Evolution Brief
                  </h2>
                  <div className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                    Generated {activeReport.generated_at} · Model {activeReport.model_used}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
                    <button
                      onClick={() => setViewTab('brief')}
                      className={`px-2.5 py-1 text-xs font-medium rounded-sm ${
                        viewTab === 'brief'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600'
                      }`}
                    >
                      Brief
                    </button>
                    <button
                      onClick={() => setViewTab('json')}
                      className={`px-2.5 py-1 text-xs font-medium rounded-sm ${
                        viewTab === 'json'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600'
                      }`}
                    >
                      Report JSON
                    </button>
                  </div>
                  <button
                    onClick={() =>
                      downloadTextFile(
                        `${activeReport.report_id}.md`,
                        activeReport.markdown_body,
                        'text/markdown'
                      )
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50"
                  >
                    <Download className="w-3.5 h-3.5" />
                    .md
                  </button>
                  <button
                    onClick={() =>
                      downloadTextFile(
                        `${activeReport.report_id}.json`,
                        JSON.stringify(activeReport, null, 2),
                        'application/json'
                      )
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50"
                  >
                    <Download className="w-3.5 h-3.5" />
                    .json
                  </button>
                </div>
              </div>

              {viewTab === 'json' ? (
                <pre className="p-4 bg-slate-50 border border-slate-200 rounded-md text-xs font-mono text-slate-800 overflow-x-auto max-h-[540px]">
                  {JSON.stringify(activeReport, null, 2)}
                </pre>
              ) : (
                <div className="space-y-6">
                  {/* Period-over-Period Snapshot */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
                      <div className="text-[11px] text-slate-500">Conversations</div>
                      <div className="text-base font-mono tabular-nums font-semibold text-slate-900 mt-1">
                        {activeReport.quantitative_snapshot.conversation_count}
                      </div>
                    </div>
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
                      <div className="text-[11px] text-slate-500">Avg Prompt Words</div>
                      <div className="text-base font-mono tabular-nums font-semibold text-slate-900 mt-1">
                        {activeReport.quantitative_snapshot.avg_prompt_words}
                      </div>
                    </div>
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
                      <div className="text-[11px] text-slate-500">Structured %</div>
                      <div className="text-base font-mono tabular-nums font-semibold text-slate-900 mt-1">
                        {activeReport.quantitative_snapshot.structured_prompt_pct}%
                      </div>
                    </div>
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
                      <div className="text-[11px] text-slate-500">Correction Rate</div>
                      <div className="text-base font-mono tabular-nums font-semibold text-slate-900 mt-1">
                        {activeReport.quantitative_snapshot.correction_rate_pct}%
                      </div>
                    </div>
                  </div>

                  <div>
                    <h3 className="text-xs font-semibold text-slate-900 uppercase tracking-wide">
                      Executive Summary & Period Diff
                    </h3>
                    <p className="text-sm text-slate-700 mt-2 leading-relaxed">
                      {activeReport.executive_summary}
                    </p>
                    <p className="text-xs text-slate-600 mt-2 italic">
                      {activeReport.period_over_period_diff.summary}
                    </p>
                  </div>

                  <div>
                    <h3 className="text-xs font-semibold text-slate-900 uppercase tracking-wide mb-2">
                      Topic & Domain Shifts
                    </h3>
                    <div className="border border-slate-200 rounded-md divide-y divide-slate-100">
                      {activeReport.topic_domain_shifts.map((shift, idx) => (
                        <div key={idx} className="p-3 flex items-start justify-between gap-4">
                          <div>
                            <div className="text-xs font-semibold text-slate-900 capitalize">
                              {shift.domain} · {shift.trend}
                            </div>
                            <div className="text-xs text-slate-600 mt-0.5">
                              {shift.evidence}
                            </div>
                          </div>
                          <div className="text-xs font-mono tabular-nums text-slate-700 shrink-0">
                            {shift.share_pct}% ({shift.delta_pts >= 0 ? '+' : ''}
                            {shift.delta_pts} pts)
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="p-4 border border-slate-200 rounded-md">
                      <div className="text-xs font-semibold text-slate-900">
                        Prompting Stage: {activeReport.prompting_maturity.current_stage}
                      </div>
                      <ul className="mt-2 space-y-1 text-xs text-slate-700 list-disc pl-4">
                        {activeReport.prompting_maturity.strengths.map((s, i) => (
                          <li key={i}>{s}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="p-4 border border-slate-200 rounded-md">
                      <div className="text-xs font-semibold text-slate-900">
                        Growth Opportunities & Friction
                      </div>
                      <ul className="mt-2 space-y-1 text-xs text-slate-700 list-disc pl-4">
                        {activeReport.prompting_maturity.growth_opportunities.map((g, i) => (
                          <li key={i}>{g}</li>
                        ))}
                        {activeReport.interaction_patterns.recurring_friction_points.map(
                          (f, i) => (
                            <li key={`f_${i}`}>{f}</li>
                          )
                        )}
                      </ul>
                    </div>
                  </div>

                  <div>
                    <h3 className="text-xs font-semibold text-slate-900 uppercase tracking-wide mb-2">
                      Interaction Patterns & Recommendations
                    </h3>
                    <div className="text-xs text-slate-700 space-y-1.5 leading-relaxed">
                      <p>
                        <strong>Delegation:</strong>{' '}
                        {activeReport.interaction_patterns.delegation_style}
                      </p>
                      <p>
                        <strong>Iteration Loops:</strong>{' '}
                        {activeReport.interaction_patterns.iteration_loops}
                      </p>
                      <p>
                        <strong>Platform Routing:</strong>{' '}
                        {activeReport.interaction_patterns.platform_preferences}
                      </p>
                    </div>
                    <ul className="mt-3 space-y-1 text-xs text-slate-700 list-disc pl-4">
                      {activeReport.recommendations.map((rec, idx) => (
                        <li key={idx}>{rec}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

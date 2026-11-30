import type {
  CanonicalConversation,
  ModelFamily,
  ReasoningLevel,
  TokenUsageBreakdown,
  ToolCallRecord,
  TopicCategory,
} from '../types/archive';

export const REASONING_LEVELS: ReasoningLevel[] = [
  'none',
  'low',
  'medium',
  'high',
  'xhigh',
];

export const MODEL_FAMILIES: ModelFamily[] = [
  'opus',
  'sonnet',
  'haiku',
  'gemini',
  'other',
];

export function classifyModelFamily(model: string): ModelFamily {
  const m = (model || '').toLowerCase();
  if (m.includes('opus')) return 'opus';
  if (m.includes('sonnet')) return 'sonnet';
  if (m.includes('haiku')) return 'haiku';
  if (m.includes('gemini')) return 'gemini';
  return 'other';
}

export function inferReasoningLevel(conv: CanonicalConversation): ReasoningLevel {
  if (conv.reasoning_level) return conv.reasoning_level;
  const m = (conv.model || '').toLowerCase();
  if (m.includes('opus') || m.includes('o3') || m.includes('carbon')) return 'xhigh';
  if (m.includes('3.7-sonnet') || m.includes('neon') || m.includes('2.5-pro') || m.includes('o1')) {
    return conv.primary_topic === 'architecture' || conv.turn_count >= 4 ? 'high' : 'medium';
  }
  if (m.includes('haiku') || m.includes('lite') || m.includes('flash')) return 'low';
  if (conv.primary_topic === 'architecture' || conv.primary_topic === 'debugging') {
    return 'medium';
  }
  return 'none';
}

export function resolveConversationTokens(
  conv: CanonicalConversation,
  reasoningLevel: ReasoningLevel
): TokenUsageBreakdown {
  if (conv.token_usage) return conv.token_usage;
  const inputTokens = Math.max(12, Math.round(conv.total_user_chars / 4));
  const outputTokens = Math.max(16, Math.round(conv.total_assistant_chars / 4));
  const reasoningMultiplier: Record<ReasoningLevel, number> = {
    none: 0,
    low: 0.25,
    medium: 0.65,
    high: 1.25,
    xhigh: 2.1,
  };
  const reasoningTokens = Math.round(outputTokens * reasoningMultiplier[reasoningLevel]);
  const subagentTokens = (conv.subagent_runs ?? []).reduce(
    (acc, run) => acc + run.tokens_used,
    0
  );
  return {
    input_tokens: inputTokens,
    output_tokens: outputTokens,
    reasoning_tokens: reasoningTokens,
    subagent_tokens: subagentTokens,
    is_estimated: true,
  };
}

export interface TaskTokenMetric {
  task: TopicCategory;
  conversations: number;
  inputTokens: number;
  outputTokens: number;
  reasoningTokens: number;
  subagentTokens: number;
  totalTokens: number;
  avgTokensPerConversation: number;
  toolCalls: number;
  avgTokensPerToolCall: number;
}

export interface ModelTokenMetric {
  model: string;
  family: ModelFamily;
  conversations: number;
  inputTokens: number;
  outputTokens: number;
  reasoningTokens: number;
  subagentTokens: number;
  totalTokens: number;
  avgTokensPerConversation: number;
  toolCalls: number;
  avgToolsPerConversation: number;
  avgTokensPerToolCall: number;
  reasoningDistribution: Record<ReasoningLevel, number>;
}

export interface ToolRankMetric {
  toolName: string;
  calls: number;
  sharePct: number;
  totalTokens: number;
  avgTokensPerCall: number;
  successRatePct: number;
  byReasoning: Record<ReasoningLevel, number>;
}

export interface ReasoningLevelMetric {
  level: ReasoningLevel;
  conversations: number;
  totalTokens: number;
  avgTokensPerConversation: number;
  avgReasoningTokens: number;
  toolCalls: number;
  avgToolsPerConversation: number;
  avgTokensPerToolCall: number;
  subagentTokens: number;
}

export interface ModelFamilyReasoningRow {
  family: ModelFamily;
  conversations: number;
  totalTokens: number;
  avgTokensPerConversation: number;
  subagentTokens: number;
  toolCalls: number;
  avgTokensPerToolCall: number;
  levels: Record<ReasoningLevel, number>;
}

export interface TokenAndToolAnalysis {
  summary: {
    conversations: number;
    totalTokens: number;
    avgTokensPerConversation: number;
    inputTokens: number;
    outputTokens: number;
    reasoningTokens: number;
    reasoningSharePct: number;
    subagentTokens: number;
    subagentSharePct: number;
    subagentRuns: number;
    totalToolCalls: number;
    totalToolTokens: number;
    avgTokensPerToolCall: number;
    toolSuccessRatePct: number;
  };
  byTask: TaskTokenMetric[];
  byModel: ModelTokenMetric[];
  byModelFamily: ModelFamilyReasoningRow[];
  topToolsOverall: ToolRankMetric[];
  topToolsByFamily: Record<'opus' | 'sonnet' | 'haiku' | 'gemini', ToolRankMetric[]>;
  byReasoningLevel: ReasoningLevelMetric[];
}

function emptyReasoningCounts(): Record<ReasoningLevel, number> {
  return { none: 0, low: 0, medium: 0, high: 0, xhigh: 0 };
}

function aggregateTopTools(
  items: Array<{ call: ToolCallRecord; level: ReasoningLevel }>
): ToolRankMetric[] {
  const map = new Map<
    string,
    {
      calls: number;
      tokens: number;
      successes: number;
      byReasoning: Record<ReasoningLevel, number>;
    }
  >();

  let totalCalls = 0;
  for (const { call, level } of items) {
    totalCalls += call.calls;
    const effectiveLevel = call.reasoning_level ?? level;
    const entry = map.get(call.tool_name) ?? {
      calls: 0,
      tokens: 0,
      successes: 0,
      byReasoning: emptyReasoningCounts(),
    };
    entry.calls += call.calls;
    entry.tokens += call.tokens_used;
    entry.successes += call.success_count;
    entry.byReasoning[effectiveLevel] += call.calls;
    map.set(call.tool_name, entry);
  }

  return Array.from(map.entries())
    .map(([toolName, s]) => ({
      toolName,
      calls: s.calls,
      sharePct: totalCalls > 0 ? Number(((s.calls / totalCalls) * 100).toFixed(1)) : 0,
      totalTokens: s.tokens,
      avgTokensPerCall: s.calls > 0 ? Math.round(s.tokens / s.calls) : 0,
      successRatePct: s.calls > 0 ? Number(((s.successes / s.calls) * 100).toFixed(1)) : 100,
      byReasoning: s.byReasoning,
    }))
    .sort((a, b) => b.calls - a.calls || b.totalTokens - a.totalTokens)
    .slice(0, 10);
}

export function analyzeTokenAndToolUsage(
  conversations: CanonicalConversation[]
): TokenAndToolAnalysis {
  const taskMap = new Map<TopicCategory, TaskTokenMetric>();
  const modelMap = new Map<string, ModelTokenMetric>();
  const familyMap = new Map<ModelFamily, ModelFamilyReasoningRow>();
  const reasoningMap = new Map<ReasoningLevel, ReasoningLevelMetric>();

  for (const fam of MODEL_FAMILIES) {
    familyMap.set(fam, {
      family: fam,
      conversations: 0,
      totalTokens: 0,
      avgTokensPerConversation: 0,
      subagentTokens: 0,
      toolCalls: 0,
      avgTokensPerToolCall: 0,
      levels: emptyReasoningCounts(),
    });
  }

  for (const lvl of REASONING_LEVELS) {
    reasoningMap.set(lvl, {
      level: lvl,
      conversations: 0,
      totalTokens: 0,
      avgTokensPerConversation: 0,
      avgReasoningTokens: 0,
      toolCalls: 0,
      avgToolsPerConversation: 0,
      avgTokensPerToolCall: 0,
      subagentTokens: 0,
    });
  }

  const allToolEvents: Array<{ call: ToolCallRecord; level: ReasoningLevel }> = [];
  const familyToolEvents: Record<
    'opus' | 'sonnet' | 'haiku' | 'gemini',
    Array<{ call: ToolCallRecord; level: ReasoningLevel }>
  > = {
    opus: [],
    sonnet: [],
    haiku: [],
    gemini: [],
  };

  let sumInput = 0;
  let sumOutput = 0;
  let sumReasoning = 0;
  let sumSubagent = 0;
  let sumSubagentRuns = 0;
  let sumToolCalls = 0;
  let sumToolTokens = 0;
  let sumToolSuccess = 0;

  const reasoningToolTokens = new Map<ReasoningLevel, number>();
  const familyToolTokens = new Map<ModelFamily, number>();
  const taskToolTokens = new Map<TopicCategory, number>();
  const modelToolTokens = new Map<string, number>();

  for (const conv of conversations) {
    const level = inferReasoningLevel(conv);
    const family = classifyModelFamily(conv.model);
    const tok = resolveConversationTokens(conv, level);
    const totalConvTokens =
      tok.input_tokens + tok.output_tokens + tok.reasoning_tokens + tok.subagent_tokens;

    const convToolCalls = conv.tool_calls ?? [];
    const convCallCount = convToolCalls.reduce((a, t) => a + t.calls, 0);
    const convToolTok = convToolCalls.reduce((a, t) => a + t.tokens_used, 0);
    const convToolSucc = convToolCalls.reduce((a, t) => a + t.success_count, 0);
    const convSubRuns = (conv.subagent_runs ?? []).reduce((a, s) => a + s.invocations, 0);

    sumInput += tok.input_tokens;
    sumOutput += tok.output_tokens;
    sumReasoning += tok.reasoning_tokens;
    sumSubagent += tok.subagent_tokens;
    sumSubagentRuns += convSubRuns;
    sumToolCalls += convCallCount;
    sumToolTokens += convToolTok;
    sumToolSuccess += convToolSucc;

    for (const tc of convToolCalls) {
      allToolEvents.push({ call: tc, level });
      if (family === 'opus' || family === 'sonnet' || family === 'haiku' || family === 'gemini') {
        familyToolEvents[family].push({ call: tc, level });
      }
    }

    // By Task
    const tEntry = taskMap.get(conv.primary_topic) ?? {
      task: conv.primary_topic,
      conversations: 0,
      inputTokens: 0,
      outputTokens: 0,
      reasoningTokens: 0,
      subagentTokens: 0,
      totalTokens: 0,
      avgTokensPerConversation: 0,
      toolCalls: 0,
      avgTokensPerToolCall: 0,
    };
    tEntry.conversations += 1;
    tEntry.inputTokens += tok.input_tokens;
    tEntry.outputTokens += tok.output_tokens;
    tEntry.reasoningTokens += tok.reasoning_tokens;
    tEntry.subagentTokens += tok.subagent_tokens;
    tEntry.totalTokens += totalConvTokens;
    tEntry.toolCalls += convCallCount;
    taskMap.set(conv.primary_topic, tEntry);
    taskToolTokens.set(
      conv.primary_topic,
      (taskToolTokens.get(conv.primary_topic) ?? 0) + convToolTok
    );

    // By Model
    const mEntry = modelMap.get(conv.model) ?? {
      model: conv.model,
      family,
      conversations: 0,
      inputTokens: 0,
      outputTokens: 0,
      reasoningTokens: 0,
      subagentTokens: 0,
      totalTokens: 0,
      avgTokensPerConversation: 0,
      toolCalls: 0,
      avgToolsPerConversation: 0,
      avgTokensPerToolCall: 0,
      reasoningDistribution: emptyReasoningCounts(),
    };
    mEntry.conversations += 1;
    mEntry.inputTokens += tok.input_tokens;
    mEntry.outputTokens += tok.output_tokens;
    mEntry.reasoningTokens += tok.reasoning_tokens;
    mEntry.subagentTokens += tok.subagent_tokens;
    mEntry.totalTokens += totalConvTokens;
    mEntry.toolCalls += convCallCount;
    mEntry.reasoningDistribution[level] += 1;
    modelMap.set(conv.model, mEntry);
    modelToolTokens.set(conv.model, (modelToolTokens.get(conv.model) ?? 0) + convToolTok);

    // By Family
    const fEntry = familyMap.get(family)!;
    fEntry.conversations += 1;
    fEntry.totalTokens += totalConvTokens;
    fEntry.subagentTokens += tok.subagent_tokens;
    fEntry.toolCalls += convCallCount;
    fEntry.levels[level] += 1;
    familyToolTokens.set(family, (familyToolTokens.get(family) ?? 0) + convToolTok);

    // By Reasoning Level
    const rEntry = reasoningMap.get(level)!;
    rEntry.conversations += 1;
    rEntry.totalTokens += totalConvTokens;
    rEntry.avgReasoningTokens += tok.reasoning_tokens; // temporarily accumulate
    rEntry.toolCalls += convCallCount;
    rEntry.subagentTokens += tok.subagent_tokens;
    reasoningToolTokens.set(level, (reasoningToolTokens.get(level) ?? 0) + convToolTok);
  }

  const byTask = Array.from(taskMap.values())
    .map((t) => ({
      ...t,
      avgTokensPerConversation: Math.round(t.totalTokens / Math.max(1, t.conversations)),
      avgTokensPerToolCall:
        t.toolCalls > 0
          ? Math.round((taskToolTokens.get(t.task) ?? 0) / t.toolCalls)
          : 0,
    }))
    .sort((a, b) => b.totalTokens - a.totalTokens);

  const byModel = Array.from(modelMap.values())
    .map((m) => ({
      ...m,
      avgTokensPerConversation: Math.round(m.totalTokens / Math.max(1, m.conversations)),
      avgToolsPerConversation: Number((m.toolCalls / Math.max(1, m.conversations)).toFixed(1)),
      avgTokensPerToolCall:
        m.toolCalls > 0
          ? Math.round((modelToolTokens.get(m.model) ?? 0) / m.toolCalls)
          : 0,
    }))
    .sort((a, b) => b.totalTokens - a.totalTokens);

  const byModelFamily = Array.from(familyMap.values())
    .filter((f) => f.conversations > 0)
    .map((f) => ({
      ...f,
      avgTokensPerConversation: Math.round(f.totalTokens / Math.max(1, f.conversations)),
      avgTokensPerToolCall:
        f.toolCalls > 0
          ? Math.round((familyToolTokens.get(f.family) ?? 0) / f.toolCalls)
          : 0,
    }));

  const byReasoningLevel = REASONING_LEVELS.map((lvl) => {
    const r = reasoningMap.get(lvl)!;
    const n = Math.max(1, r.conversations);
    const tTok = reasoningToolTokens.get(lvl) ?? 0;
    return {
      ...r,
      avgTokensPerConversation: r.conversations > 0 ? Math.round(r.totalTokens / n) : 0,
      avgReasoningTokens: r.conversations > 0 ? Math.round(r.avgReasoningTokens / n) : 0,
      avgToolsPerConversation:
        r.conversations > 0 ? Number((r.toolCalls / n).toFixed(1)) : 0,
      avgTokensPerToolCall: r.toolCalls > 0 ? Math.round(tTok / r.toolCalls) : 0,
    };
  });

  const totalAllTokens = sumInput + sumOutput + sumReasoning + sumSubagent;

  return {
    summary: {
      conversations: conversations.length,
      totalTokens: totalAllTokens,
      avgTokensPerConversation:
        conversations.length > 0 ? Math.round(totalAllTokens / conversations.length) : 0,
      inputTokens: sumInput,
      outputTokens: sumOutput,
      reasoningTokens: sumReasoning,
      reasoningSharePct:
        totalAllTokens > 0 ? Number(((sumReasoning / totalAllTokens) * 100).toFixed(1)) : 0,
      subagentTokens: sumSubagent,
      subagentSharePct:
        totalAllTokens > 0 ? Number(((sumSubagent / totalAllTokens) * 100).toFixed(1)) : 0,
      subagentRuns: sumSubagentRuns,
      totalToolCalls: sumToolCalls,
      totalToolTokens: sumToolTokens,
      avgTokensPerToolCall:
        sumToolCalls > 0 ? Math.round(sumToolTokens / sumToolCalls) : 0,
      toolSuccessRatePct:
        sumToolCalls > 0 ? Number(((sumToolSuccess / sumToolCalls) * 100).toFixed(1)) : 100,
    },
    byTask,
    byModel,
    byModelFamily,
    topToolsOverall: aggregateTopTools(allToolEvents),
    topToolsByFamily: {
      opus: aggregateTopTools(familyToolEvents.opus),
      sonnet: aggregateTopTools(familyToolEvents.sonnet),
      haiku: aggregateTopTools(familyToolEvents.haiku),
      gemini: aggregateTopTools(familyToolEvents.gemini),
    },
    byReasoningLevel,
  };
}

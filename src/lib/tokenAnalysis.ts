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

export type ToolCategory =
  | 'file_io'
  | 'execution'
  | 'search'
  | 'web'
  | 'data'
  | 'vcs'
  | 'other';

export const TOOL_CATEGORIES: ToolCategory[] = [
  'file_io',
  'execution',
  'search',
  'web',
  'data',
  'vcs',
  'other',
];

export function classifyToolCategory(toolName: string): ToolCategory {
  const n = (toolName || '').toLowerCase();
  if (/^(read_file|write_file|edit_file|patch_file|list_dir|view_file|replace_file)/.test(n) || n.includes('file')) {
    return 'file_io';
  }
  if (/^(bash_exec|test_runner|python_repl|bash|terminal|lint|build|run_command|code_interpreter)/.test(n) || n.includes('test') || n.includes('exec')) {
    return 'execution';
  }
  if (/^(grep_search|vector_query|ripgrep|glob|codebase_search|search_code)/.test(n) || n.includes('grep') || n.includes('vector')) {
    return 'search';
  }
  if (/^(web_search|browser_fetch|fetch_url|http_request|browser)/.test(n) || n.includes('web') || n.includes('fetch')) {
    return 'web';
  }
  if (/^(sql_query|schema_lint|db_migrate|explain_query)/.test(n) || n.includes('sql') || n.includes('schema')) {
    return 'data';
  }
  if (/^(git_diff|git_log|git_status|git_commit)/.test(n) || n.startsWith('git_')) {
    return 'vcs';
  }
  return 'other';
}

export interface ToolRankMetric {
  toolName: string;
  category: ToolCategory;
  calls: number;
  failedCalls: number;
  sharePct: number;
  totalTokens: number;
  avgTokensPerCall: number;
  estimatedWastedTokens: number;
  successRatePct: number;
  byReasoning: Record<ReasoningLevel, number>;
  byFamily: Record<ModelFamily, number>;
  topTasks: Array<{ task: TopicCategory; calls: number }>;
}

export interface ToolCategoryMetric {
  category: ToolCategory;
  uniqueTools: number;
  calls: number;
  sharePct: number;
  totalTokens: number;
  avgTokensPerCall: number;
  failedCalls: number;
  successRatePct: number;
  estimatedWastedTokens: number;
  byFamily: Record<'opus' | 'sonnet' | 'haiku' | 'gemini', number>;
}

export interface ToolAdoptionComparison {
  toolAssistedChats: number;
  directChats: number;
  toolAdoptionPct: number;
  avgTokensToolAssisted: number;
  avgTokensDirect: number;
  avgTurnsToolAssisted: number;
  avgTurnsDirect: number;
  avgUniqueToolsPerToolChat: number;
  totalFailedCalls: number;
  estimatedRetryWasteTokens: number;
}

export interface SubagentRoleMetric {
  agentRole: string;
  conversations: number;
  invocations: number;
  totalTokens: number;
  avgTokensPerRun: number;
  sharePct: number;
  avgToolCallsInSession: number;
}

export interface ToolTaskAffinityRow {
  task: TopicCategory;
  totalCalls: number;
  toolChats: number;
  avgCallsPerToolChat: number;
  topTool: string;
  categoryMix: Record<ToolCategory, number>;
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
  allToolsRanked: ToolRankMetric[];
  topToolsOverall: ToolRankMetric[];
  topToolsByFamily: Record<'opus' | 'sonnet' | 'haiku' | 'gemini', ToolRankMetric[]>;
  toolCategories: ToolCategoryMetric[];
  toolAdoption: ToolAdoptionComparison;
  toolTaskAffinity: ToolTaskAffinityRow[];
  subagentRoles: SubagentRoleMetric[];
  byReasoningLevel: ReasoningLevelMetric[];
}

function emptyReasoningCounts(): Record<ReasoningLevel, number> {
  return { none: 0, low: 0, medium: 0, high: 0, xhigh: 0 };
}

function emptyFamilyCounts(): Record<ModelFamily, number> {
  return { opus: 0, sonnet: 0, haiku: 0, gemini: 0, other: 0 };
}

function emptyCategoryCounts(): Record<ToolCategory, number> {
  return {
    file_io: 0,
    execution: 0,
    search: 0,
    web: 0,
    data: 0,
    vcs: 0,
    other: 0,
  };
}

interface ToolEventContext {
  call: ToolCallRecord;
  level: ReasoningLevel;
  family: ModelFamily;
  task: TopicCategory;
}

function aggregateTools(
  items: ToolEventContext[],
  limit?: number
): ToolRankMetric[] {
  const map = new Map<
    string,
    {
      calls: number;
      tokens: number;
      successes: number;
      byReasoning: Record<ReasoningLevel, number>;
      byFamily: Record<ModelFamily, number>;
      byTask: Map<TopicCategory, number>;
    }
  >();

  let totalCalls = 0;
  for (const { call, level, family, task } of items) {
    totalCalls += call.calls;
    const effectiveLevel = call.reasoning_level ?? level;
    const entry = map.get(call.tool_name) ?? {
      calls: 0,
      tokens: 0,
      successes: 0,
      byReasoning: emptyReasoningCounts(),
      byFamily: emptyFamilyCounts(),
      byTask: new Map<TopicCategory, number>(),
    };
    entry.calls += call.calls;
    entry.tokens += call.tokens_used;
    entry.successes += call.success_count;
    entry.byReasoning[effectiveLevel] += call.calls;
    entry.byFamily[family] += call.calls;
    entry.byTask.set(task, (entry.byTask.get(task) ?? 0) + call.calls);
    map.set(call.tool_name, entry);
  }

  const sorted = Array.from(map.entries())
    .map(([toolName, s]) => {
      const failedCalls = Math.max(0, s.calls - s.successes);
      const avgTokensPerCall = s.calls > 0 ? Math.round(s.tokens / s.calls) : 0;
      const topTasks = Array.from(s.byTask.entries())
        .map(([task, calls]) => ({ task, calls }))
        .sort((a, b) => b.calls - a.calls)
        .slice(0, 4);

      return {
        toolName,
        category: classifyToolCategory(toolName),
        calls: s.calls,
        failedCalls,
        sharePct: totalCalls > 0 ? Number(((s.calls / totalCalls) * 100).toFixed(1)) : 0,
        totalTokens: s.tokens,
        avgTokensPerCall,
        estimatedWastedTokens: failedCalls * avgTokensPerCall,
        successRatePct: s.calls > 0 ? Number(((s.successes / s.calls) * 100).toFixed(1)) : 100,
        byReasoning: s.byReasoning,
        byFamily: s.byFamily,
        topTasks,
      };
    })
    .sort((a, b) => b.calls - a.calls || b.totalTokens - a.totalTokens);

  return limit ? sorted.slice(0, limit) : sorted;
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

  const allToolEvents: ToolEventContext[] = [];
  const familyToolEvents: Record<'opus' | 'sonnet' | 'haiku' | 'gemini', ToolEventContext[]> = {
    opus: [],
    sonnet: [],
    haiku: [],
    gemini: [],
  };

  const taskToolMeta = new Map<
    TopicCategory,
    {
      totalCalls: number;
      toolChats: number;
      toolCounts: Map<string, number>;
      categoryMix: Record<ToolCategory, number>;
    }
  >();

  const subagentRoleMap = new Map<
    string,
    {
      conversations: Set<string>;
      invocations: number;
      tokens: number;
      toolCallsInSessions: number;
    }
  >();

  let sumInput = 0;
  let sumOutput = 0;
  let sumReasoning = 0;
  let sumSubagent = 0;
  let sumSubagentRuns = 0;
  let sumToolCalls = 0;
  let sumToolTokens = 0;
  let sumToolSuccess = 0;

  let toolAssistedChats = 0;
  let directChats = 0;
  let tokensToolAssisted = 0;
  let tokensDirect = 0;
  let turnsToolAssisted = 0;
  let turnsDirect = 0;
  let uniqueToolSumInToolChats = 0;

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

    if (convCallCount > 0) {
      toolAssistedChats += 1;
      tokensToolAssisted += totalConvTokens;
      turnsToolAssisted += conv.turn_count;
      uniqueToolSumInToolChats += new Set(convToolCalls.map((t) => t.tool_name)).size;
    } else {
      directChats += 1;
      tokensDirect += totalConvTokens;
      turnsDirect += conv.turn_count;
    }

    // Task tool affinity accumulation
    const ttEntry = taskToolMeta.get(conv.primary_topic) ?? {
      totalCalls: 0,
      toolChats: 0,
      toolCounts: new Map<string, number>(),
      categoryMix: emptyCategoryCounts(),
    };
    if (convCallCount > 0) {
      ttEntry.toolChats += 1;
    }

    for (const tc of convToolCalls) {
      const ctx: ToolEventContext = {
        call: tc,
        level,
        family,
        task: conv.primary_topic,
      };
      allToolEvents.push(ctx);
      if (family === 'opus' || family === 'sonnet' || family === 'haiku' || family === 'gemini') {
        familyToolEvents[family].push(ctx);
      }

      const cat = classifyToolCategory(tc.tool_name);
      ttEntry.totalCalls += tc.calls;
      ttEntry.categoryMix[cat] += tc.calls;
      ttEntry.toolCounts.set(tc.tool_name, (ttEntry.toolCounts.get(tc.tool_name) ?? 0) + tc.calls);
    }
    taskToolMeta.set(conv.primary_topic, ttEntry);

    // Subagent role aggregation
    for (const run of conv.subagent_runs ?? []) {
      const sEntry = subagentRoleMap.get(run.agent_role) ?? {
        conversations: new Set<string>(),
        invocations: 0,
        tokens: 0,
        toolCallsInSessions: 0,
      };
      if (!sEntry.conversations.has(conv.conversation_id)) {
        sEntry.conversations.add(conv.conversation_id);
        sEntry.toolCallsInSessions += convCallCount;
      }
      sEntry.invocations += run.invocations;
      sEntry.tokens += run.tokens_used;
      subagentRoleMap.set(run.agent_role, sEntry);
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
    rEntry.avgReasoningTokens += tok.reasoning_tokens;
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

  const allToolsRanked = aggregateTools(allToolEvents);

  // Aggregate Tool Categories
  const catMap = new Map<
    ToolCategory,
    {
      tools: Set<string>;
      calls: number;
      tokens: number;
      failedCalls: number;
      wastedTokens: number;
      byFamily: Record<'opus' | 'sonnet' | 'haiku' | 'gemini', number>;
    }
  >();

  for (const cat of TOOL_CATEGORIES) {
    catMap.set(cat, {
      tools: new Set<string>(),
      calls: 0,
      tokens: 0,
      failedCalls: 0,
      wastedTokens: 0,
      byFamily: { opus: 0, sonnet: 0, haiku: 0, gemini: 0 },
    });
  }

  for (const tool of allToolsRanked) {
    const c = catMap.get(tool.category)!;
    c.tools.add(tool.toolName);
    c.calls += tool.calls;
    c.tokens += tool.totalTokens;
    c.failedCalls += tool.failedCalls;
    c.wastedTokens += tool.estimatedWastedTokens;
    c.byFamily.opus += tool.byFamily.opus;
    c.byFamily.sonnet += tool.byFamily.sonnet;
    c.byFamily.haiku += tool.byFamily.haiku;
    c.byFamily.gemini += tool.byFamily.gemini;
  }

  const toolCategories: ToolCategoryMetric[] = Array.from(catMap.entries())
    .map(([category, c]) => ({
      category,
      uniqueTools: c.tools.size,
      calls: c.calls,
      sharePct: sumToolCalls > 0 ? Number(((c.calls / sumToolCalls) * 100).toFixed(1)) : 0,
      totalTokens: c.tokens,
      avgTokensPerCall: c.calls > 0 ? Math.round(c.tokens / c.calls) : 0,
      failedCalls: c.failedCalls,
      successRatePct:
        c.calls > 0 ? Number((((c.calls - c.failedCalls) / c.calls) * 100).toFixed(1)) : 100,
      estimatedWastedTokens: c.wastedTokens,
      byFamily: c.byFamily,
    }))
    .filter((c) => c.calls > 0)
    .sort((a, b) => b.calls - a.calls);

  const totalFailedCalls = allToolsRanked.reduce((acc, t) => acc + t.failedCalls, 0);
  const estimatedRetryWasteTokens = allToolsRanked.reduce(
    (acc, t) => acc + t.estimatedWastedTokens,
    0
  );

  const toolAdoption: ToolAdoptionComparison = {
    toolAssistedChats,
    directChats,
    toolAdoptionPct:
      conversations.length > 0
        ? Number(((toolAssistedChats / conversations.length) * 100).toFixed(1))
        : 0,
    avgTokensToolAssisted:
      toolAssistedChats > 0 ? Math.round(tokensToolAssisted / toolAssistedChats) : 0,
    avgTokensDirect: directChats > 0 ? Math.round(tokensDirect / directChats) : 0,
    avgTurnsToolAssisted:
      toolAssistedChats > 0
        ? Number((turnsToolAssisted / toolAssistedChats).toFixed(1))
        : 0,
    avgTurnsDirect:
      directChats > 0 ? Number((turnsDirect / directChats).toFixed(1)) : 0,
    avgUniqueToolsPerToolChat:
      toolAssistedChats > 0
        ? Number((uniqueToolSumInToolChats / toolAssistedChats).toFixed(1))
        : 0,
    totalFailedCalls,
    estimatedRetryWasteTokens,
  };

  const toolTaskAffinity: ToolTaskAffinityRow[] = Array.from(taskToolMeta.entries())
    .filter(([, meta]) => meta.totalCalls > 0)
    .map(([task, meta]) => {
      const sortedTools = Array.from(meta.toolCounts.entries()).sort((a, b) => b[1] - a[1]);
      return {
        task,
        totalCalls: meta.totalCalls,
        toolChats: meta.toolChats,
        avgCallsPerToolChat:
          meta.toolChats > 0 ? Number((meta.totalCalls / meta.toolChats).toFixed(1)) : 0,
        topTool: sortedTools[0]?.[0] ?? '—',
        categoryMix: meta.categoryMix,
      };
    })
    .sort((a, b) => b.totalCalls - a.totalCalls);

  const subagentRoles: SubagentRoleMetric[] = Array.from(subagentRoleMap.entries())
    .map(([agentRole, s]) => ({
      agentRole,
      conversations: s.conversations.size,
      invocations: s.invocations,
      totalTokens: s.tokens,
      avgTokensPerRun: s.invocations > 0 ? Math.round(s.tokens / s.invocations) : 0,
      sharePct: sumSubagent > 0 ? Number(((s.tokens / sumSubagent) * 100).toFixed(1)) : 0,
      avgToolCallsInSession:
        s.conversations.size > 0
          ? Number((s.toolCallsInSessions / s.conversations.size).toFixed(1))
          : 0,
    }))
    .sort((a, b) => b.totalTokens - a.totalTokens);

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
    allToolsRanked,
    topToolsOverall: allToolsRanked.slice(0, 10),
    topToolsByFamily: {
      opus: aggregateTools(familyToolEvents.opus, 10),
      sonnet: aggregateTools(familyToolEvents.sonnet, 10),
      haiku: aggregateTools(familyToolEvents.haiku, 10),
      gemini: aggregateTools(familyToolEvents.gemini, 10),
    },
    toolCategories,
    toolAdoption,
    toolTaskAffinity,
    subagentRoles,
    byReasoningLevel,
  };
}

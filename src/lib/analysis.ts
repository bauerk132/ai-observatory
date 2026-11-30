import type { CanonicalConversation, PlatformType } from '../types/archive';

export type SentimentLabel = 'positive' | 'neutral' | 'negative';

export interface PolarityScoreResult {
  score: number; // normalized [-1.0, +1.0]
  label: SentimentLabel;
  positiveWeight: number;
  negativeWeight: number;
}

export interface ConversationSentimentPoint {
  conversation_id: string;
  title: string;
  month: string;
  created_at: string;
  platform: PlatformType;
  score: number;
  movingAverage: number;
  label: SentimentLabel;
}

export interface MonthlySentimentBucket {
  month: string;
  total: number;
  positive: number;
  neutral: number;
  negative: number;
  positivePct: number;
  neutralPct: number;
  negativePct: number;
  avgScore: number;
  movingAvgScore: number;
}

/**
 * Basic weighted polarity lexicon (+1.0 to +2.0 for positive terms, -1.0 to -2.0 for negative terms).
 */
export const POLARITY_LEXICON: Record<string, number> = {
  // Positive cues
  thanks: 1.4,
  thank: 1.2,
  great: 1.5,
  good: 1.1,
  clean: 1.2,
  cleanly: 1.2,
  clear: 1.1,
  clarity: 1.2,
  solved: 1.6,
  works: 1.4,
  working: 1.2,
  reliable: 1.3,
  reliably: 1.3,
  balanced: 1.1,
  concise: 1.2,
  verified: 1.4,
  recommend: 1.1,
  align: 1.1,
  aligned: 1.2,
  improved: 1.4,
  improvement: 1.4,
  smooth: 1.3,
  fast: 1.1,
  effective: 1.3,
  precise: 1.2,
  tightened: 1.1,
  success: 1.5,
  successfully: 1.5,
  awesome: 1.6,
  perfect: 1.7,
  helpful: 1.4,
  rigor: 1.0,
  stable: 1.1,

  // Negative / friction cues
  crash: -1.8,
  crashes: -1.8,
  crashed: -1.8,
  broken: -1.7,
  fail: -1.5,
  failed: -1.6,
  failing: -1.6,
  error: -1.3,
  errors: -1.3,
  bug: -1.4,
  bugs: -1.4,
  wrong: -1.5,
  stalls: -1.4,
  stalled: -1.4,
  denied: -1.4,
  deadlock: -1.6,
  timeout: -1.4,
  timeouts: -1.4,
  flickering: -1.3,
  frustrating: -1.8,
  stuck: -1.4,
  issue: -1.1,
  issues: -1.1,
  rejected: -1.3,
  unfortunately: -1.2,
  confusing: -1.4,
  slow: -1.1,
  corrupt: -1.7,
  corrupted: -1.7,
  warning: -1.0,
  abandoned: -1.3,
  missing: -1.1,
};

const NEGATORS = new Set(['not', "don't", 'never', 'no', 'without', 'cannot', "can't"]);

const CORRECTION_CUE_RE =
  /\b(no,\s*actually|wait,|fix that|change that|try again|not what i meant|instead)\b/i;

export function scoreTextPolarity(text: string): PolarityScoreResult {
  let posWeight = 0;
  let negWeight = 0;

  const tokens = text
    .toLowerCase()
    .replace(/```[\s\S]*?```/g, ' ')
    .split(/[^a-z']+/g)
    .filter(Boolean);

  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i];
    const polarity = POLARITY_LEXICON[tok];
    if (polarity === undefined) continue;

    const prev = i > 0 ? tokens[i - 1] : '';
    const isNegated = NEGATORS.has(prev);

    if (polarity > 0) {
      if (isNegated) negWeight += polarity;
      else posWeight += polarity;
    } else {
      const mag = Math.abs(polarity);
      if (isNegated) posWeight += mag * 0.5;
      else negWeight += mag;
    }
  }

  const totalSignal = posWeight + negWeight;
  const rawScore = totalSignal > 0 ? (posWeight - negWeight) / (totalSignal + 1.5) : 0;
  const score = Number(Math.max(-1, Math.min(1, rawScore)).toFixed(3));

  let label: SentimentLabel = 'neutral';
  if (score >= 0.12) label = 'positive';
  else if (score <= -0.12) label = 'negative';

  return {
    score,
    label,
    positiveWeight: Number(posWeight.toFixed(2)),
    negativeWeight: Number(negWeight.toFixed(2)),
  };
}

export function scoreConversationPolarity(conv: CanonicalConversation): PolarityScoreResult {
  let posWeight = 0;
  let negWeight = 0;

  for (const msg of conv.messages) {
    const roleWeight = msg.role === 'user' ? 1.0 : 0.4;
    const turnScore = scoreTextPolarity(msg.content);
    posWeight += turnScore.positiveWeight * roleWeight;
    negWeight += turnScore.negativeWeight * roleWeight;

    if (msg.role === 'user' && msg.turn_index > 0 && CORRECTION_CUE_RE.test(msg.content)) {
      negWeight += 0.9;
    }
  }

  const totalSignal = posWeight + negWeight;
  const rawScore = totalSignal > 0 ? (posWeight - negWeight) / (totalSignal + 1.5) : 0;
  const score = Number(Math.max(-1, Math.min(1, rawScore)).toFixed(3));

  let label: SentimentLabel = 'neutral';
  if (score >= 0.12) label = 'positive';
  else if (score <= -0.12) label = 'negative';

  return {
    score,
    label,
    positiveWeight: Number(posWeight.toFixed(2)),
    negativeWeight: Number(negWeight.toFixed(2)),
  };
}

export function calculateSentimentAnalysis(
  conversations: CanonicalConversation[],
  platformFilter: PlatformType | 'all' = 'all',
  movingWindowSize = 5
): {
  series: ConversationSentimentPoint[];
  monthly: MonthlySentimentBucket[];
  totals: {
    positive: number;
    neutral: number;
    negative: number;
    avgScore: number;
    latestMovingAvg: number;
  };
} {
  const filtered = (
    platformFilter === 'all'
      ? conversations
      : conversations.filter((c) => c.platform === platformFilter)
  )
    .slice()
    .sort((a, b) => a.created_at.localeCompare(b.created_at));

  const windowSize = Math.max(1, movingWindowSize);
  const series: ConversationSentimentPoint[] = [];
  const byMonth = new Map<string, ConversationSentimentPoint[]>();

  let totalPos = 0;
  let totalNeu = 0;
  let totalNeg = 0;
  let totalScoreSum = 0;

  for (let i = 0; i < filtered.length; i += 1) {
    const conv = filtered[i];
    const scored = scoreConversationPolarity(conv);

    const startIdx = Math.max(0, i - windowSize + 1);
    const windowSlice = series.slice(startIdx).map((p) => p.score);
    windowSlice.push(scored.score);
    const movingAvg =
      windowSlice.reduce((acc, val) => acc + val, 0) / windowSlice.length;

    const point: ConversationSentimentPoint = {
      conversation_id: conv.conversation_id,
      title: conv.title,
      month: conv.created_at.slice(0, 7),
      created_at: conv.created_at,
      platform: conv.platform,
      score: scored.score,
      movingAverage: Number(movingAvg.toFixed(3)),
      label: scored.label,
    };

    series.push(point);
    const monthList = byMonth.get(point.month) ?? [];
    monthList.push(point);
    byMonth.set(point.month, monthList);

    if (scored.label === 'positive') totalPos += 1;
    else if (scored.label === 'negative') totalNeg += 1;
    else totalNeu += 1;
    totalScoreSum += scored.score;
  }

  const months = Array.from(byMonth.keys()).sort();
  const monthly: MonthlySentimentBucket[] = [];

  for (let mIdx = 0; mIdx < months.length; mIdx += 1) {
    const month = months[mIdx];
    const items = byMonth.get(month)!;
    const n = items.length || 1;
    const positive = items.filter((p) => p.label === 'positive').length;
    const neutral = items.filter((p) => p.label === 'neutral').length;
    const negative = items.filter((p) => p.label === 'negative').length;
    const avgScore = items.reduce((acc, p) => acc + p.score, 0) / n;

    // 3-month trailing moving average of monthly mean polarity
    const mStart = Math.max(0, mIdx - 2);
    const priorScores = monthly.slice(mStart).map((m) => m.avgScore);
    priorScores.push(avgScore);
    const movingAvgScore =
      priorScores.reduce((acc, v) => acc + v, 0) / priorScores.length;

    monthly.push({
      month,
      total: items.length,
      positive,
      neutral,
      negative,
      positivePct: Number(((positive / n) * 100).toFixed(1)),
      neutralPct: Number(((neutral / n) * 100).toFixed(1)),
      negativePct: Number(((negative / n) * 100).toFixed(1)),
      avgScore: Number(avgScore.toFixed(3)),
      movingAvgScore: Number(movingAvgScore.toFixed(3)),
    });
  }

  const totalCount = filtered.length || 1;
  return {
    series,
    monthly,
    totals: {
      positive: totalPos,
      neutral: totalNeu,
      negative: totalNeg,
      avgScore: Number((totalScoreSum / totalCount).toFixed(3)),
      latestMovingAvg: series[series.length - 1]?.movingAverage ?? 0,
    },
  };
}

export interface ComplexityScatterPoint {
  conversation_id: string;
  title: string;
  model: string;
  platform: PlatformType;
  promptComplexity: number;
  punctuationDiversity: number;
  codeBlocks: number;
  lineBreaks: number;
  totalResponseWords: number;
  avgResponseWords: number;
  totalAssistantChars: number;
}

export interface ModelComplexitySummary {
  model: string;
  conversations: number;
  avgComplexity: number;
  avgPunctuationDiversity: number;
  avgCodeBlocks: number;
  avgLineBreaks: number;
  avgTotalResponseWords: number;
  avgTurnResponseWords: number;
  color: string;
}

const SCATTER_MODEL_PALETTE = [
  '#1D4ED8',
  '#0F766E',
  '#334155',
  '#D97706',
  '#3B82F6',
  '#14B8A6',
  '#DC2626',
  '#64748B',
];

function computePearsonR(xs: number[], ys: number[]): number {
  const n = xs.length;
  if (n < 2) return 0;
  const meanX = xs.reduce((a, b) => a + b, 0) / n;
  const meanY = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let denX = 0;
  let denY = 0;
  for (let i = 0; i < n; i += 1) {
    const dx = xs[i] - meanX;
    const dy = ys[i] - meanY;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }
  const denom = Math.sqrt(denX * denY);
  if (denom === 0) return 0;
  return Number((num / denom).toFixed(3));
}

export function buildComplexityScatterAnalysis(
  rows: {
    conversation_id: string;
    title: string;
    model: string;
    platform: PlatformType;
    prompt_complexity: number;
    user_punctuation_diversity: number;
    user_code_block_count: number;
    user_line_breaks: number;
    total_assistant_words: number;
    avg_assistant_response_words: number;
    total_assistant_chars: number;
  }[]
): {
  points: ComplexityScatterPoint[];
  models: ModelComplexitySummary[];
  correlationTotalWords: number;
  correlationAvgTurnWords: number;
  avgComplexityOverall: number;
  avgResponseWordsOverall: number;
} {
  const points: ComplexityScatterPoint[] = rows.map((r) => ({
    conversation_id: r.conversation_id,
    title: r.title,
    model: r.model || 'unknown',
    platform: r.platform,
    promptComplexity: r.prompt_complexity,
    punctuationDiversity: r.user_punctuation_diversity,
    codeBlocks: r.user_code_block_count,
    lineBreaks: r.user_line_breaks,
    totalResponseWords: r.total_assistant_words,
    avgResponseWords: r.avg_assistant_response_words,
    totalAssistantChars: r.total_assistant_chars,
  }));

  const byModel = new Map<
    string,
    {
      count: number;
      complexity: number;
      punct: number;
      code: number;
      lines: number;
      totalWords: number;
      avgTurnWords: number;
    }
  >();

  for (const p of points) {
    const entry = byModel.get(p.model) ?? {
      count: 0,
      complexity: 0,
      punct: 0,
      code: 0,
      lines: 0,
      totalWords: 0,
      avgTurnWords: 0,
    };
    entry.count += 1;
    entry.complexity += p.promptComplexity;
    entry.punct += p.punctuationDiversity;
    entry.code += p.codeBlocks;
    entry.lines += p.lineBreaks;
    entry.totalWords += p.totalResponseWords;
    entry.avgTurnWords += p.avgResponseWords;
    byModel.set(p.model, entry);
  }

  const models: ModelComplexitySummary[] = Array.from(byModel.entries())
    .sort((a, b) => b[1].count - a[1].count || b[1].complexity - a[1].complexity)
    .map(([model, s], idx) => ({
      model,
      conversations: s.count,
      avgComplexity: Number((s.complexity / s.count).toFixed(1)),
      avgPunctuationDiversity: Number((s.punct / s.count).toFixed(1)),
      avgCodeBlocks: Number((s.code / s.count).toFixed(2)),
      avgLineBreaks: Number((s.lines / s.count).toFixed(1)),
      avgTotalResponseWords: Math.round(s.totalWords / s.count),
      avgTurnResponseWords: Math.round(s.avgTurnWords / s.count),
      color: SCATTER_MODEL_PALETTE[idx % SCATTER_MODEL_PALETTE.length],
    }));

  const n = points.length || 1;
  const xs = points.map((p) => p.promptComplexity);
  const ysTotal = points.map((p) => p.totalResponseWords);
  const ysTurn = points.map((p) => p.avgResponseWords);

  return {
    points,
    models,
    correlationTotalWords: computePearsonR(xs, ysTotal),
    correlationAvgTurnWords: computePearsonR(xs, ysTurn),
    avgComplexityOverall: Number((xs.reduce((a, b) => a + b, 0) / n).toFixed(1)),
    avgResponseWordsOverall: Math.round(ysTotal.reduce((a, b) => a + b, 0) / n),
  };
}

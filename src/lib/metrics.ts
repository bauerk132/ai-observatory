import type {
  CanonicalConversation,
  InteractionMetricsRow,
  PlatformType,
  TopicCategory,
  TurnMetricsRow,
} from '../types/archive';
import { sumRedactions } from './scrubber';

const CORRECTION_CUE_RE =
  /\b(actually|instead|no,|wait,|wrong|fix that|change that|try again|not what i meant|revert|correction|missed)\b/i;

const STRUCTURED_FORMAT_RE =
  /(^|\n)\s*(?:[-*+]\s+|\d+\.\s+|#{1,4}\s+|<[a-z_]+>|constraints:|requirements:|acceptance criteria:|output format:)/im;

function getIsoWeek(date: Date): string {
  const tmp = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = tmp.getUTCDay() || 7;
  tmp.setUTCDate(tmp.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(tmp.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((tmp.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${tmp.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function hasStructuredFormatting(text: string): boolean {
  return STRUCTURED_FORMAT_RE.test(text);
}

export function countQuestions(text: string): number {
  const matches = text.match(/\?/g);
  return matches ? matches.length : 0;
}

const PUNCTUATION_RE = /[!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~]/g;

export function countPunctuationDiversity(text: string): number {
  const matches = text.match(PUNCTUATION_RE);
  if (!matches) return 0;
  return new Set(matches).size;
}

export function countLineBreaks(text: string): number {
  const matches = text.match(/\r?\n/g);
  return matches ? matches.length : 0;
}

export interface PromptComplexityResult {
  punctuationDiversity: number;
  codeBlocks: number;
  lineBreaks: number;
  complexityScore: number; // 0.0 - 100.0 normalized composite index
}

export function calculatePromptComplexity(
  text: string,
  explicitCodeBlocks?: number
): PromptComplexityResult {
  const punctuationDiversity = countPunctuationDiversity(text);
  const fenced = (text.match(/```/g) ?? []).length;
  const codeBlocks = explicitCodeBlocks ?? Math.floor(fenced / 2);
  const lineBreaks = countLineBreaks(text);

  // Bounded weighted composite (max 100):
  // - Punctuation diversity up to 35 pts (saturates around 18 unique symbols)
  // - Use of code blocks up to 35 pts (presence bonus 18 + 8.5 per block capped at 17)
  // - Line breaks up to 30 pts (logarithmic scaling saturating around 24 line breaks)
  const punctPts = Math.min(35, (punctuationDiversity / 18) * 35);
  const codePts = (codeBlocks > 0 ? 18 : 0) + Math.min(17, codeBlocks * 8.5);
  const linePts = Math.min(30, (Math.log1p(lineBreaks) / Math.log1p(24)) * 30);
  const complexityScore = Number((punctPts + codePts + linePts).toFixed(1));

  return {
    punctuationDiversity,
    codeBlocks,
    lineBreaks,
    complexityScore,
  };
}

export function extractMetrics(conversations: CanonicalConversation[]): {
  interactions: InteractionMetricsRow[];
  turns: TurnMetricsRow[];
} {
  const interactions: InteractionMetricsRow[] = [];
  const turns: TurnMetricsRow[] = [];

  for (const conv of conversations) {
    const dt = new Date(conv.created_at);
    const validDt = Number.isNaN(dt.getTime()) ? new Date() : dt;
    const dateStr = validDt.toISOString().slice(0, 10);
    const monthStr = dateStr.slice(0, 7);
    const isoWeek = getIsoWeek(validDt);
    const jsDay = validDt.getUTCDay(); // 0=Sun..6=Sat
    const dayOfWeek = jsDay === 0 ? 6 : jsDay - 1; // 0=Mon..6=Sun
    const hourOfDay = validDt.getUTCHours();

    const userMsgs = conv.messages.filter((m) => m.role === 'user');
    const asstMsgs = conv.messages.filter((m) => m.role === 'assistant');

    const totalUserWords = userMsgs.reduce((acc, m) => acc + m.word_count, 0);
    const totalAssistantWords = asstMsgs.reduce((acc, m) => acc + m.word_count, 0);
    const avgUserWords = userMsgs.length > 0 ? totalUserWords / userMsgs.length : 0;
    const avgUserChars = userMsgs.length > 0 ? conv.total_user_chars / userMsgs.length : 0;
    const avgAssistantResponseWords =
      asstMsgs.length > 0 ? totalAssistantWords / asstMsgs.length : 0;
    const promptToResponseRatio =
      conv.total_assistant_chars > 0
        ? conv.total_user_chars / conv.total_assistant_chars
        : 0;

    const totalCodeBlocks = conv.messages.reduce((acc, m) => acc + m.code_block_count, 0);
    const userCodeBlocks = userMsgs.reduce((acc, m) => acc + m.code_block_count, 0);
    const combinedUserPrompt = userMsgs.map((m) => m.content).join('\n');
    const complexity = calculatePromptComplexity(combinedUserPrompt, userCodeBlocks);

    const anyStructured = userMsgs.some((m) => hasStructuredFormatting(m.content)) ? 1 : 0;
    const totalQuestions = userMsgs.reduce((acc, m) => acc + countQuestions(m.content), 0);
    const questionDensity = userMsgs.length > 0 ? totalQuestions / userMsgs.length : 0;

    let correctionCount = 0;
    userMsgs.forEach((m, i) => {
      const isCorrection = i > 0 && CORRECTION_CUE_RE.test(m.content);
      if (isCorrection) correctionCount += 1;
    });
    const followupCorrectionRate =
      userMsgs.length > 1 ? correctionCount / (userMsgs.length - 1) : 0;

    interactions.push({
      conversation_id: conv.conversation_id,
      dedup_key: conv.dedup_key,
      platform: conv.platform,
      model: conv.model,
      title: conv.title,
      primary_topic: conv.primary_topic,
      created_at: conv.created_at,
      updated_at: conv.updated_at,
      date: dateStr,
      iso_week: isoWeek,
      month: monthStr,
      day_of_week: dayOfWeek,
      hour_of_day: hourOfDay,
      turn_count: conv.turn_count,
      user_turn_count: userMsgs.length,
      assistant_turn_count: asstMsgs.length,
      avg_user_prompt_words: Number(avgUserWords.toFixed(2)),
      avg_user_prompt_chars: Number(avgUserChars.toFixed(2)),
      total_user_chars: conv.total_user_chars,
      total_assistant_chars: conv.total_assistant_chars,
      total_assistant_words: totalAssistantWords,
      avg_assistant_response_words: Number(avgAssistantResponseWords.toFixed(2)),
      prompt_to_response_ratio: Number(promptToResponseRatio.toFixed(4)),
      code_block_count: totalCodeBlocks,
      user_code_block_count: complexity.codeBlocks,
      user_punctuation_diversity: complexity.punctuationDiversity,
      user_line_breaks: complexity.lineBreaks,
      prompt_complexity: complexity.complexityScore,
      has_code_blocks: totalCodeBlocks > 0 ? 1 : 0,
      has_structured_formatting: anyStructured as 0 | 1,
      question_density: Number(questionDensity.toFixed(2)),
      followup_correction_rate: Number(followupCorrectionRate.toFixed(4)),
      redaction_count: sumRedactions(conv.redaction_summary),
    });

    let userTurnIdx = 0;
    for (const msg of conv.messages) {
      const mDt = new Date(msg.timestamp);
      const mValid = Number.isNaN(mDt.getTime()) ? validDt : mDt;
      const mDate = mValid.toISOString().slice(0, 10);
      const isCorrection =
        msg.role === 'user' && userTurnIdx > 0 && CORRECTION_CUE_RE.test(msg.content) ? 1 : 0;
      if (msg.role === 'user') userTurnIdx += 1;

      const turnComplexity = calculatePromptComplexity(msg.content, msg.code_block_count);

      turns.push({
        conversation_id: conv.conversation_id,
        platform: conv.platform,
        model: conv.model,
        turn_index: msg.turn_index,
        role: msg.role,
        timestamp: msg.timestamp,
        date: mDate,
        month: mDate.slice(0, 7),
        hour_of_day: mValid.getUTCHours(),
        word_count: msg.word_count,
        char_count: msg.content.length,
        code_block_count: msg.code_block_count,
        punctuation_diversity: turnComplexity.punctuationDiversity,
        line_breaks: turnComplexity.lineBreaks,
        prompt_complexity: msg.role === 'user' ? turnComplexity.complexityScore : 0,
        has_structured_formatting: hasStructuredFormatting(msg.content) ? 1 : 0,
        question_count: countQuestions(msg.content),
        is_correction_turn: isCorrection as 0 | 1,
      });
    }
  }

  return { interactions, turns };
}

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function serializeToCsv<T extends object>(rows: T[], headers: (keyof T)[]): string {
  const headerLine = headers.map((h) => escapeCsvCell(String(h))).join(',');
  const bodyLines = rows.map((row) =>
    headers.map((h) => escapeCsvCell(row[h])).join(',')
  );
  return [headerLine, ...bodyLines].join('\r\n');
}

export const INTERACTIONS_CSV_HEADERS: (keyof InteractionMetricsRow)[] = [
  'conversation_id',
  'dedup_key',
  'platform',
  'model',
  'title',
  'primary_topic',
  'created_at',
  'updated_at',
  'date',
  'iso_week',
  'month',
  'day_of_week',
  'hour_of_day',
  'turn_count',
  'user_turn_count',
  'assistant_turn_count',
  'avg_user_prompt_words',
  'avg_user_prompt_chars',
  'total_user_chars',
  'total_assistant_chars',
  'total_assistant_words',
  'avg_assistant_response_words',
  'prompt_to_response_ratio',
  'code_block_count',
  'user_code_block_count',
  'user_punctuation_diversity',
  'user_line_breaks',
  'prompt_complexity',
  'has_code_blocks',
  'has_structured_formatting',
  'question_density',
  'followup_correction_rate',
  'redaction_count',
];

export const TURNS_CSV_HEADERS: (keyof TurnMetricsRow)[] = [
  'conversation_id',
  'platform',
  'model',
  'turn_index',
  'role',
  'timestamp',
  'date',
  'month',
  'hour_of_day',
  'word_count',
  'char_count',
  'code_block_count',
  'punctuation_diversity',
  'line_breaks',
  'prompt_complexity',
  'has_structured_formatting',
  'question_count',
  'is_correction_turn',
];

export interface MonthlyBucketStats {
  month: string;
  totalConversations: number;
  totalTurns: number;
  byPlatform: Record<PlatformType, number>;
  byTopic: Record<TopicCategory, number>;
  avgPromptWords: number;
  avgPromptComplexity: number;
  avgTurnDepth: number;
  structuredPct: number;
  correctionRatePct: number;
}

export function buildMonthlyStats(rows: InteractionMetricsRow[]): MonthlyBucketStats[] {
  const map = new Map<string, InteractionMetricsRow[]>();
  for (const r of rows) {
    const list = map.get(r.month) ?? [];
    list.push(r);
    map.set(r.month, list);
  }

  const months = Array.from(map.keys()).sort();
  return months.map((month) => {
    const bucket = map.get(month)!;
    const byPlatform: Record<PlatformType, number> = {
      chatgpt: 0,
      claude: 0,
      gemini: 0,
      fallback: 0,
    };
    const byTopic: Record<TopicCategory, number> = {
      coding: 0,
      architecture: 0,
      debugging: 0,
      writing: 0,
      research: 0,
      personal_ops: 0,
    };

    let sumWords = 0;
    let sumComplexity = 0;
    let sumTurns = 0;
    let sumStructured = 0;
    let sumCorrection = 0;

    for (const r of bucket) {
      byPlatform[r.platform] += 1;
      byTopic[r.primary_topic] += 1;
      sumWords += r.avg_user_prompt_words;
      sumComplexity += r.prompt_complexity;
      sumTurns += r.turn_count;
      sumStructured += r.has_structured_formatting;
      sumCorrection += r.followup_correction_rate;
    }

    const n = bucket.length || 1;
    return {
      month,
      totalConversations: bucket.length,
      totalTurns: sumTurns,
      byPlatform,
      byTopic,
      avgPromptWords: Number((sumWords / n).toFixed(1)),
      avgPromptComplexity: Number((sumComplexity / n).toFixed(1)),
      avgTurnDepth: Number((sumTurns / n).toFixed(1)),
      structuredPct: Number(((sumStructured / n) * 100).toFixed(1)),
      correctionRatePct: Number(((sumCorrection / n) * 100).toFixed(1)),
    };
  });
}

export function buildUsageHeatmap(rows: InteractionMetricsRow[]): number[][] {
  // 7 rows (Mon..Sun) x 24 columns (00..23 UTC)
  const grid = Array.from({ length: 7 }, () => Array<number>(24).fill(0));
  for (const r of rows) {
    if (r.day_of_week >= 0 && r.day_of_week < 7 && r.hour_of_day >= 0 && r.hour_of_day < 24) {
      grid[r.day_of_week][r.hour_of_day] += 1;
    }
  }
  return grid;
}

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

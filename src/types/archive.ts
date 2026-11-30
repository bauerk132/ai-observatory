export type PlatformType = 'chatgpt' | 'claude' | 'gemini' | 'fallback';

export type RoleType = 'user' | 'assistant';

export type TopicCategory =
  | 'coding'
  | 'architecture'
  | 'debugging'
  | 'writing'
  | 'research'
  | 'personal_ops';

export interface RedactionSummary {
  api_key: number;
  email: number;
  password: number;
  token: number;
  network: number;
  pii_ner: number;
}

export type ReasoningLevel = 'none' | 'low' | 'medium' | 'high' | 'xhigh';

export type ModelFamily = 'opus' | 'sonnet' | 'haiku' | 'gemini' | 'other';

export interface TokenUsageBreakdown {
  input_tokens: number;
  output_tokens: number;
  reasoning_tokens: number;
  subagent_tokens: number;
  is_estimated: boolean;
}

export interface ToolCallRecord {
  tool_name: string;
  calls: number;
  tokens_used: number;
  success_count: number;
  reasoning_level?: ReasoningLevel;
}

export interface SubagentRunRecord {
  agent_role: string;
  invocations: number;
  tokens_used: number;
}

export interface CanonicalMessage {
  turn_index: number;
  message_id: string;
  role: RoleType;
  timestamp: string; // ISO-8601 UTC ('...Z')
  content: string;
  code_block_count: number;
  word_count: number;
}

export interface CanonicalConversation {
  dedup_key: string;
  conversation_id: string;
  content_hash: string;
  platform: PlatformType;
  model: string;
  title: string;
  project_name: string | null;
  created_at: string;
  updated_at: string;
  turn_count: number;
  total_user_chars: number;
  total_assistant_chars: number;
  primary_topic: TopicCategory;
  redaction_summary: RedactionSummary;
  messages: CanonicalMessage[];
  reasoning_level?: ReasoningLevel;
  token_usage?: TokenUsageBreakdown;
  tool_calls?: ToolCallRecord[];
  subagent_runs?: SubagentRunRecord[];
}

export interface CanonicalArchive {
  schema_version: '1.0';
  generated_at: string;
  archive_stats: {
    conversation_count: number;
    turn_count: number;
    platforms: PlatformType[];
    redactions_applied: number;
  };
  conversations: CanonicalConversation[];
}

export interface InteractionMetricsRow {
  conversation_id: string;
  dedup_key: string;
  platform: PlatformType;
  model: string;
  title: string;
  primary_topic: TopicCategory;
  created_at: string;
  updated_at: string;
  date: string;
  iso_week: string;
  month: string;
  day_of_week: number; // 0 = Mon .. 6 = Sun
  hour_of_day: number; // 0 .. 23
  turn_count: number;
  user_turn_count: number;
  assistant_turn_count: number;
  avg_user_prompt_words: number;
  avg_user_prompt_chars: number;
  total_user_chars: number;
  total_assistant_chars: number;
  total_assistant_words: number;
  avg_assistant_response_words: number;
  prompt_to_response_ratio: number;
  code_block_count: number;
  user_code_block_count: number;
  user_punctuation_diversity: number;
  user_line_breaks: number;
  prompt_complexity: number;
  has_code_blocks: 0 | 1;
  has_structured_formatting: 0 | 1;
  question_density: number;
  followup_correction_rate: number;
  redaction_count: number;
}

export interface TurnMetricsRow {
  conversation_id: string;
  platform: PlatformType;
  model: string;
  turn_index: number;
  role: RoleType;
  timestamp: string;
  date: string;
  month: string;
  hour_of_day: number;
  word_count: number;
  char_count: number;
  code_block_count: number;
  punctuation_diversity: number;
  line_breaks: number;
  prompt_complexity: number;
  has_structured_formatting: 0 | 1;
  question_count: number;
  is_correction_turn: 0 | 1;
}

export interface QuarantinedRecord {
  index: string;
  platform: string;
  error: string;
}

export interface MergeReport {
  added: number;
  updated: number;
  skipped: number;
  quarantined: number;
  redactions: number;
  quarantined_details: QuarantinedRecord[];
}

export interface IngestionBatchLog {
  batch_id: string;
  timestamp: string;
  filename: string;
  detected_platform: PlatformType | 'mixed';
  added: number;
  updated: number;
  skipped: number;
  quarantined: number;
  redactions: number;
}

export interface TopicDomainShift {
  domain: string;
  trend: 'rising' | 'stable' | 'declining';
  share_pct: number;
  delta_pts: number;
  evidence: string;
}

export interface EvolutionReport {
  report_id: string;
  report_schema_version: '1.0';
  generated_at: string;
  model_used: string;
  window: {
    current_start: string;
    current_end: string;
    baseline_start: string;
    baseline_end: string;
  };
  quantitative_snapshot: {
    conversation_count: number;
    avg_prompt_words: number;
    avg_turn_depth: number;
    structured_prompt_pct: number;
    correction_rate_pct: number;
  };
  period_over_period_diff: {
    conversation_count_delta_pct: number;
    avg_prompt_words_delta_pct: number;
    structured_prompt_delta_pts: number;
    correction_rate_delta_pts: number;
    summary: string;
  };
  executive_summary: string;
  topic_domain_shifts: TopicDomainShift[];
  prompting_maturity: {
    current_stage: string;
    strengths: string[];
    growth_opportunities: string[];
  };
  interaction_patterns: {
    delegation_style: string;
    iteration_loops: string;
    platform_preferences: string;
    recurring_friction_points: string[];
  };
  recommendations: string[];
  markdown_body: string;
}

export interface TurnVectorRecord {
  doc_id: string;
  conversation_id: string;
  content_hash: string;
  turn_index: number;
  role: RoleType;
  platform: PlatformType;
  model: string;
  primary_topic: TopicCategory;
  month: string;
  timestamp: string;
  title: string;
  snippet: string;
  embedding: number[];
}

export interface SemanticSearchHit {
  doc_id: string;
  conversation_id: string;
  turn_index: number;
  score: number;
  mode: 'vector' | 'lexical';
  platform: PlatformType;
  title: string;
  timestamp: string;
  snippet: string;
}

export interface PythonPipelineFile {
  filename: string;
  title: string;
  description: string;
  content: string;
}

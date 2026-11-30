import type { RedactionSummary } from '../types/archive';

export interface ScrubberOptions {
  enableRegexSecrets: boolean;
  enablePiiAndNer: boolean;
}

export interface ScrubOutcome {
  text: string;
  summary: RedactionSummary;
  totalRedactions: number;
  rulesTriggered: string[];
}

interface RuleDef {
  name: string;
  category: keyof RedactionSummary;
  kind: 'secret' | 'pii';
  pattern: RegExp;
  replacement: string | ((...args: string[]) => string);
}

const NER_ALLOWLIST = new Set([
  'Python',
  'TypeScript',
  'JavaScript',
  'React',
  'Node',
  'PostgreSQL',
  'Postgres',
  'SQLite',
  'DuckDB',
  'FAISS',
  'ChromaDB',
  'ChatGPT',
  'OpenAI',
  'Claude',
  'Anthropic',
  'Gemini',
  'Google',
  'Docker',
  'Kubernetes',
  'Linux',
  'Windows',
  'PowerShell',
  'Vite',
  'Express',
  'Tailwind',
]);

const SCRUB_RULES: RuleDef[] = [
  {
    name: 'pem_private_key',
    category: 'api_key',
    kind: 'secret',
    pattern: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]+?-----END [A-Z0-9 ]*PRIVATE KEY-----/gm,
    replacement: '[REDACTED_PRIVATE_KEY]',
  },
  {
    name: 'anthropic_key',
    category: 'api_key',
    kind: 'secret',
    pattern: /\bsk-ant-[A-Za-z0-9\-_]{16,}\b/g,
    replacement: '[REDACTED_API_KEY]',
  },
  {
    name: 'openai_key',
    category: 'api_key',
    kind: 'secret',
    pattern: /\bsk-(?:proj-|svcacct-)?[A-Za-z0-9\-_]{20,}\b/g,
    replacement: '[REDACTED_API_KEY]',
  },
  {
    name: 'google_api_key',
    category: 'api_key',
    kind: 'secret',
    pattern: /\bAIza[0-9A-Za-z\-_]{28,}\b/g,
    replacement: '[REDACTED_API_KEY]',
  },
  {
    name: 'aws_access_key',
    category: 'api_key',
    kind: 'secret',
    pattern: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g,
    replacement: '[REDACTED_AWS_KEY]',
  },
  {
    name: 'github_token',
    category: 'api_key',
    kind: 'secret',
    pattern: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{24,}\b/g,
    replacement: '[REDACTED_GITHUB_TOKEN]',
  },
  {
    name: 'stripe_key',
    category: 'api_key',
    kind: 'secret',
    pattern: /\b(?:sk|rk)_(?:live|test)_[0-9A-Za-z]{16,}\b/g,
    replacement: '[REDACTED_STRIPE_KEY]',
  },
  {
    name: 'jwt_token',
    category: 'token',
    kind: 'secret',
    pattern: /\beyJ[A-Za-z0-9\-_]{10,}\.eyJ[A-Za-z0-9\-_]{10,}\.[A-Za-z0-9\-_]{10,}\b/g,
    replacement: '[REDACTED_JWT]',
  },
  {
    name: 'bearer_token',
    category: 'token',
    kind: 'secret',
    pattern: /\bBearer\s+[A-Za-z0-9\-_.=]{16,}\b/gi,
    replacement: 'Bearer [REDACTED_TOKEN]',
  },
  {
    name: 'db_connection_password',
    category: 'password',
    kind: 'secret',
    pattern: /([a-zA-Z0-9+]+:\/\/[^:\s/]+:)([^@\s]+)(@)/g,
    replacement: (_full, prefix, _pwd, at) => `${prefix}[REDACTED_PASSWORD]${at}`,
  },
  {
    name: 'password_assignment',
    category: 'password',
    kind: 'secret',
    pattern: /((?:password|passwd|pwd|secret|api_secret|client_secret|db_pass)\s*[:=]\s*['"]?)([^\s'",;]{4,})(['"]?)/gi,
    replacement: (_full, pre, _val, post) => `${pre}[REDACTED_PASSWORD]${post}`,
  },
  {
    name: 'email_address',
    category: 'email',
    kind: 'pii',
    pattern: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
    replacement: '[REDACTED_EMAIL]',
  },
  {
    name: 'ssn_pattern',
    category: 'pii_ner',
    kind: 'pii',
    pattern: /\b\d{3}-\d{2}-\d{4}\b/g,
    replacement: '[REDACTED_SSN]',
  },
  {
    name: 'ipv4_address',
    category: 'network',
    kind: 'pii',
    pattern: /\b(?!(?:127\.0\.0\.1|0\.0\.0\.0)\b)(?:\d{1,3}\.){3}\d{1,3}\b/g,
    replacement: '[REDACTED_IP]',
  },
];

const CONTEXTUAL_PERSON_RE =
  /\b(my name is|contact|signed by|reported by|author:|hi,?\s+i'?m|from)\s+([A-Z][a-z]{1,20}\s+[A-Z][a-z]{1,20})\b/gi;

const CONTEXTUAL_ORG_RE =
  /\b([A-Z][A-Za-z0-9]{2,20}\s+(?:Corp|Inc|LLC|Ltd|Systems|Labs|Health|Financial)\.?)\b/g;

export function emptyRedactionSummary(): RedactionSummary {
  return {
    api_key: 0,
    email: 0,
    password: 0,
    token: 0,
    network: 0,
    pii_ner: 0,
  };
}

export function mergeRedactionSummaries(
  target: RedactionSummary,
  incoming: RedactionSummary
): RedactionSummary {
  return {
    api_key: target.api_key + incoming.api_key,
    email: target.email + incoming.email,
    password: target.password + incoming.password,
    token: target.token + incoming.token,
    network: target.network + incoming.network,
    pii_ner: target.pii_ner + incoming.pii_ner,
  };
}

export function sumRedactions(summary: RedactionSummary): number {
  return (
    summary.api_key +
    summary.email +
    summary.password +
    summary.token +
    summary.network +
    summary.pii_ner
  );
}

export function scrubText(
  input: string,
  options: ScrubberOptions = { enableRegexSecrets: true, enablePiiAndNer: true }
): ScrubOutcome {
  if (!input) {
    return {
      text: '',
      summary: emptyRedactionSummary(),
      totalRedactions: 0,
      rulesTriggered: [],
    };
  }

  let working = input;
  const summary = emptyRedactionSummary();
  const triggered = new Set<string>();

  for (const rule of SCRUB_RULES) {
    if (rule.kind === 'secret' && !options.enableRegexSecrets) continue;
    if (rule.kind === 'pii' && !options.enablePiiAndNer) continue;

    let count = 0;
    const regex = new RegExp(rule.pattern.source, rule.pattern.flags);
    working = working.replace(regex, (...args) => {
      count += 1;
      if (typeof rule.replacement === 'function') {
        return rule.replacement(...(args as string[]));
      }
      return rule.replacement;
    });

    if (count > 0) {
      summary[rule.category] += count;
      triggered.add(rule.name);
    }
  }

  if (options.enablePiiAndNer) {
    let nerPersonCount = 0;
    working = working.replace(CONTEXTUAL_PERSON_RE, (full, prefix: string, name: string) => {
      const words = name.split(/\s+/);
      if (words.some((w) => NER_ALLOWLIST.has(w))) return full;
      nerPersonCount += 1;
      return `${prefix} [REDACTED_PERSON]`;
    });

    let nerOrgCount = 0;
    working = working.replace(CONTEXTUAL_ORG_RE, (full, orgName: string) => {
      const first = orgName.split(/\s+/)[0];
      if (NER_ALLOWLIST.has(first)) return full;
      nerOrgCount += 1;
      return '[REDACTED_ORG]';
    });

    if (nerPersonCount + nerOrgCount > 0) {
      summary.pii_ner += nerPersonCount + nerOrgCount;
      triggered.add('ner_entity');
    }
  }

  return {
    text: working,
    summary,
    totalRedactions: sumRedactions(summary),
    rulesTriggered: Array.from(triggered),
  };
}

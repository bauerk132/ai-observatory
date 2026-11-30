import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = 3000;

app.use(express.json({ limit: '10mb' }));

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in the server environment.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      return await fn();
    } catch (err: any) {
      lastError = err;
      const status = err?.status ?? err?.code ?? 0;
      const retryable = status === 429 || status === 503 || status >= 500 || !status;
      if (!retryable || attempt === maxAttempts - 1) {
        throw err;
      }
      const backoffMs = 1000 * 2 ** attempt + Math.floor(Math.random() * 350);
      await new Promise((r) => setTimeout(r, backoffMs));
    }
  }
  throw lastError;
}

const evolutionReportResponseSchema = {
  type: Type.OBJECT,
  properties: {
    executive_summary: {
      type: Type.STRING,
      description: 'Concise 2-3 sentence synthesis of behavioral evolution in the current window.',
    },
    period_over_period_summary: {
      type: Type.STRING,
      description: 'One-sentence comparison highlighting key shifts vs the baseline window.',
    },
    topic_domain_shifts: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          domain: { type: Type.STRING },
          trend: { type: Type.STRING, description: 'Must be rising, stable, or declining' },
          share_pct: { type: Type.NUMBER },
          delta_pts: { type: Type.NUMBER },
          evidence: { type: Type.STRING },
        },
        required: ['domain', 'trend', 'share_pct', 'delta_pts', 'evidence'],
      },
    },
    prompting_maturity: {
      type: Type.OBJECT,
      properties: {
        current_stage: { type: Type.STRING },
        strengths: { type: Type.ARRAY, items: { type: Type.STRING } },
        growth_opportunities: { type: Type.ARRAY, items: { type: Type.STRING } },
      },
      required: ['current_stage', 'strengths', 'growth_opportunities'],
    },
    interaction_patterns: {
      type: Type.OBJECT,
      properties: {
        delegation_style: { type: Type.STRING },
        iteration_loops: { type: Type.STRING },
        platform_preferences: { type: Type.STRING },
        recurring_friction_points: { type: Type.ARRAY, items: { type: Type.STRING } },
      },
      required: [
        'delegation_style',
        'iteration_loops',
        'platform_preferences',
        'recurring_friction_points',
      ],
    },
    recommendations: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    markdown_body: {
      type: Type.STRING,
      description: 'Complete formatted Markdown report covering Executive Summary, Topic Shifts, Prompting Maturity, Interaction Patterns, and Recommendations.',
    },
  },
  required: [
    'executive_summary',
    'period_over_period_summary',
    'topic_domain_shifts',
    'prompting_maturity',
    'interaction_patterns',
    'recommendations',
    'markdown_body',
  ],
};

app.post('/api/analyze', async (req, res) => {
  try {
    const {
      window,
      currentSnapshot,
      baselineSnapshot,
      deltas,
      topicBreakdown,
      platformBreakdown,
      sampledTranscripts,
    } = req.body ?? {};

    if (!window || !currentSnapshot || !Array.isArray(sampledTranscripts)) {
      res.status(400).json({ error: 'Missing required analysis payload fields.' });
      return;
    }

    const ai = getGeminiClient();
    const promptPayload = JSON.stringify(
      {
        window,
        current_quantitative_snapshot: currentSnapshot,
        baseline_quantitative_snapshot: baselineSnapshot,
        period_over_period_deltas: deltas,
        topic_breakdown: topicBreakdown,
        platform_breakdown: platformBreakdown,
        scrubbed_transcript_samples: sampledTranscripts.slice(0, 18),
      },
      null,
      2
    );

    const response = await withRetry(() =>
      ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Analyze this user's longitudinal AI interaction dataset and generate a rigorous Evolution Report comparing the current window (${window.current_start} to ${window.current_end}) against the baseline window (${window.baseline_start} to ${window.baseline_end}). Ground every insight strictly in the quantitative snapshots and scrubbed transcript samples provided.\n\n${promptPayload}`,
        config: {
          systemInstruction:
            'You are a Principal Behavioral & Systems Analyst evaluating longitudinal AI interaction logs. Output strictly valid JSON matching the responseSchema. Be objective, concrete, and cite observed topics and prompting traits without inventing metrics.',
          responseMimeType: 'application/json',
          responseSchema: evolutionReportResponseSchema,
        },
      })
    );

    const rawJson = (response.text ?? '{}').trim();
    const parsed = JSON.parse(rawJson);

    const report = {
      report_id: `rep_${window.current_start}_vs_${window.baseline_start}`,
      report_schema_version: '1.0',
      generated_at: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
      model_used: 'gemini-4-hydrogen',
      window,
      quantitative_snapshot: currentSnapshot,
      period_over_period_diff: {
        ...deltas,
        summary: parsed.period_over_period_summary,
      },
      executive_summary: parsed.executive_summary,
      topic_domain_shifts: parsed.topic_domain_shifts,
      prompting_maturity: parsed.prompting_maturity,
      interaction_patterns: parsed.interaction_patterns,
      recommendations: parsed.recommendations,
      markdown_body: parsed.markdown_body,
    };

    res.json({ report });
  } catch (err: any) {
    const status = err?.status && Number.isInteger(err.status) ? err.status : 500;
    const message = err?.message || 'Failed to generate longitudinal evolution report.';
    res.status(status).json({ error: message });
  }
});

app.post('/api/embed', async (req, res) => {
  try {
    const { texts } = req.body ?? {};
    if (!Array.isArray(texts) || texts.length === 0) {
      res.status(400).json({ error: 'texts must be a non-empty array of strings.' });
      return;
    }

    const ai = getGeminiClient();
    const cleanTexts = texts.slice(0, 100).map((t) => String(t).slice(0, 2000));

    const result = await withRetry(() =>
      ai.models.embedContent({
        model: 'gemini-embedding-2',
        contents: cleanTexts,
      })
    );

    const embeddings = (result.embeddings ?? []).map((e) => e.values ?? []);
    res.json({ embeddings, model: 'gemini-embedding-2' });
  } catch (err: any) {
    const status = err?.status && Number.isInteger(err.status) ? err.status : 500;
    const message = err?.message || 'Failed to compute turn embeddings.';
    res.status(status).json({ error: message });
  }
});

app.get('/api/python-pipeline', (_req, res) => {
  try {
    const dir = path.join(__dirname, 'python_pipeline');
    const manifest = [
      {
        filename: 'ingestors.py',
        title: 'Phase 1: Multi-Platform Ingestors & Atomic Deduplicator',
        description:
          'Class-based IngestorRegistry for ChatGPT (mapping tree walk), Claude, Gemini Takeout HTML/JSON, and Markdown dumps with Canonical JSON v1.0 schema and atomic os.replace writes.',
      },
      {
        filename: 'scrubber.py',
        title: 'Privacy Scrubber (Regex + NER)',
        description:
          'Two-stage scanner combining deterministic credential regexes (API keys, JWTs, PEM blocks, passwords, emails) with spaCy NER + heuristic fallback.',
      },
      {
        filename: 'vector_search.py',
        title: 'Local Vector Search (ChromaDB / FAISS)',
        description:
          'Incremental turn-level embedding indexer supporting persistent ChromaDB HNSW or FAISS IndexFlatIP + SQLite metadata sidecar.',
      },
      {
        filename: 'schema.sql',
        title: 'Scalable PostgreSQL + pgvector Schema',
        description:
          'Monthly range-partitioned conversations, GIN full-text tsvector messages, and HNSW vector_cosine_ops turn_embeddings.',
      },
      {
        filename: 'requirements.txt',
        title: 'Python Dependencies',
        description: 'Minimal Windows-compatible dependencies with optional ML/vector backends.',
      },
    ];

    const files = manifest.map((item) => {
      const fullPath = path.join(dir, item.filename);
      const content = fs.existsSync(fullPath) ? fs.readFileSync(fullPath, 'utf-8') : '';
      return { ...item, content };
    });

    res.json({ files });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Unable to load Python pipeline files.' });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Interaction Ledger server listening on http://localhost:${PORT}`);
  });
}

startServer();

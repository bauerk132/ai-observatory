import { useState, type ChangeEvent, type DragEvent } from 'react';
import { Upload, ShieldCheck, FlaskConical, Trash2, CheckCircle2, Loader2 } from 'lucide-react';
import type {
  CanonicalConversation,
  IngestionBatchLog,
  MergeReport,
} from '../types/archive';
import {
  ingestRawExport,
  mergeConversationsAtomically,
  SAMPLE_EXPORTS,
} from '../lib/ingestors';
import { scrubText } from '../lib/scrubber';

interface IngestViewProps {
  conversations: CanonicalConversation[];
  logs: IngestionBatchLog[];
  onCommitMerge: (
    merged: CanonicalConversation[],
    logEntry: IngestionBatchLog,
    report: MergeReport
  ) => void;
  onResetArchive: () => void;
  onRestoreSeedArchive: () => void;
}

export default function IngestView({
  conversations,
  logs,
  onCommitMerge,
  onResetArchive,
  onRestoreSeedArchive,
}: IngestViewProps) {
  const [enableRegexSecrets, setEnableRegexSecrets] = useState(true);
  const [enablePiiAndNer, setEnablePiiAndNer] = useState(true);
  const [isDragging, setIsDragging] = useState(false);
  const [isIngesting, setIsIngesting] = useState(false);
  const [lastMergeReport, setLastMergeReport] = useState<MergeReport | null>(null);
  const [ingestError, setIngestError] = useState<string | null>(null);

  const [sandboxInput, setSandboxInput] = useState(
    'Connecting with key sk-ant-api03-DemoSecretKey1234567890abcd and postgresql://admin:Passw0rd123@prod.db:5432/app. Contact Elena Rostova at elena@acme.io from 10.24.18.9.'
  );

  const sandboxResult = scrubText(sandboxInput, {
    enableRegexSecrets,
    enablePiiAndNer,
  });

  async function processRawFile(rawText: string, filename: string) {
    setIngestError(null);
    setIsIngesting(true);
    try {
      const result = await ingestRawExport(rawText, filename, {
        enableRegexSecrets,
        enablePiiAndNer,
      });

      if (result.conversations.length === 0 && result.quarantined.length === 0) {
        setIngestError(`No valid conversations detected in "${filename}".`);
        return;
      }

      const { merged, report } = mergeConversationsAtomically(
        conversations,
        result.conversations,
        result.quarantined
      );

      const logEntry: IngestionBatchLog = {
        batch_id: `batch_${Date.now()}`,
        timestamp: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
        filename,
        detected_platform:
          result.detectedPlatform === 'canonical' ? 'mixed' : result.detectedPlatform,
        added: report.added,
        updated: report.updated,
        skipped: report.skipped,
        quarantined: report.quarantined,
        redactions: report.redactions,
      };

      setLastMergeReport(report);
      onCommitMerge(merged, logEntry, report);
    } catch (err) {
      setIngestError(
        err instanceof Error ? err.message : 'Failed to parse export file.'
      );
    } finally {
      setIsIngesting(false);
    }
  }

  async function handleFileInput(e: ChangeEvent<HTMLInputElement>) {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setIsIngesting(true);
    let working = conversations;

    for (const file of Array.from(files)) {
      const text = await file.text();
      const res = await ingestRawExport(text, file.name, {
        enableRegexSecrets,
        enablePiiAndNer,
      });
      const { merged, report } = mergeConversationsAtomically(
        working,
        res.conversations,
        res.quarantined
      );
      working = merged;
      const logEntry: IngestionBatchLog = {
        batch_id: `batch_${Date.now()}_${file.name}`,
        timestamp: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
        filename: file.name,
        detected_platform:
          res.detectedPlatform === 'canonical' ? 'mixed' : res.detectedPlatform,
        added: report.added,
        updated: report.updated,
        skipped: report.skipped,
        quarantined: report.quarantined,
        redactions: report.redactions,
      };
      setLastMergeReport(report);
      onCommitMerge(merged, logEntry, report);
    }
    setIsIngesting(false);
    e.target.value = '';
  }

  async function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    const text = await file.text();
    await processRawFile(text, file.name);
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-5">
        <div>
          <h1 className="text-[24px] leading-tight font-semibold text-slate-950 tracking-[-0.02em]">
            Multi-Platform Ingestion & Privacy Scrubber
          </h1>
          <p className="text-[14px] text-slate-600 mt-1">
            Parse ChatGPT, Claude, Gemini Takeout, and Markdown dumps into deduplicated Canonical JSON v1.0
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={onRestoreSeedArchive}
            className="px-3.5 py-2 text-xs font-medium text-slate-800 bg-gradient-to-b from-white to-slate-50 border border-slate-300/80 rounded-lg shadow-[0_1px_2px_rgba(15,23,42,0.04)] hover:border-slate-400 transition-all duration-150 whitespace-nowrap"
          >
            Load 6-Month Sample
          </button>
          <button
            onClick={onResetArchive}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-red-700 bg-gradient-to-b from-white to-slate-50 border border-slate-300/80 rounded-lg shadow-[0_1px_2px_rgba(15,23,42,0.04)] hover:bg-red-50 hover:border-red-300 transition-all duration-150 whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear Archive
          </button>
        </div>
      </div>

      {/* Dropzone + Scrubber Settings */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-7">
        <div className="lg:col-span-2 enterprise-card p-7">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className={`border-2 border-dashed rounded-xl p-9 text-center transition-all duration-150 ${
              isDragging
                ? 'border-blue-600 bg-blue-50/60 scale-[1.005]'
                : 'border-slate-300 bg-gradient-to-b from-slate-50/90 to-slate-100/50'
            }`}
          >
            {isIngesting ? (
              <Loader2 className="w-7 h-7 text-blue-700 mx-auto mb-3 animate-spin" />
            ) : (
              <Upload className="w-7 h-7 text-slate-600 mx-auto mb-3" />
            )}
            <p className="text-sm font-semibold text-slate-950">
              Drop ChatGPT `conversations.json`, Claude export, Gemini Takeout HTML/JSON, or Markdown
            </p>
            <p className="text-xs text-slate-600 mt-1.5">
              Processed locally in-browser · Deterministic SHA-256 deduplication prevents duplicates
            </p>
            <label className="mt-5 inline-block px-4 py-2 text-xs font-medium text-white bg-gradient-to-b from-blue-600 to-blue-700 rounded-lg hover:from-blue-700 hover:to-blue-800 cursor-pointer shadow-xs transition-all duration-150">
              {isIngesting ? 'Ingesting Export...' : 'Select Export File(s)'}
              <input
                type="file"
                multiple
                accept=".json,.html,.htm,.md,.txt"
                onChange={handleFileInput}
                className="hidden"
              />
            </label>
          </div>

          {/* Sample Export Quick-Loaders */}
          <div className="mt-6">
            <div className="text-xs font-semibold text-slate-800 mb-2.5">
              Test Ingestion & Deduplication with Synthetic Platform Exports
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {Object.entries(SAMPLE_EXPORTS).map(([key, sample]) => (
                <button
                  key={key}
                  onClick={() => processRawFile(sample.content, sample.filename)}
                  className="text-left p-3.5 enterprise-subpanel hover:border-slate-400 transition-all duration-150"
                >
                  <div className="text-xs font-semibold text-slate-950 capitalize">
                    {key}
                  </div>
                  <div className="text-xs text-slate-600 mt-0.5 line-clamp-1">
                    {sample.label}
                  </div>
                </button>
              ))}
            </div>
          </div>

          {ingestError && (
            <div className="mt-4 p-3.5 border border-red-200 bg-red-50 text-red-900 text-xs rounded-lg animate-data-refresh">
              {ingestError}
            </div>
          )}

          {lastMergeReport && (
            <div
              key={`${logs[0]?.batch_id ?? 'merge'}`}
              className="mt-5 p-4 enterprise-subpanel flex flex-wrap items-center justify-between gap-4 animate-data-refresh"
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-950">
                <CheckCircle2 className="w-4 h-4 text-teal-700" />
                <span>Atomic Merge Complete</span>
              </div>
              <div className="flex flex-wrap items-center gap-4 text-xs font-mono tabular-nums text-slate-800">
                <span>Added: {lastMergeReport.added}</span>
                <span>Updated: {lastMergeReport.updated}</span>
                <span>Skipped (Dup): {lastMergeReport.skipped}</span>
                <span>Redacted: {lastMergeReport.redactions}</span>
                <span>Quarantined: {lastMergeReport.quarantined}</span>
              </div>
            </div>
          )}
        </div>

        {/* Privacy Hygiene Rules */}
        <div className="enterprise-card p-7 space-y-5">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-blue-700" />
            <h2 className="text-[15px] font-semibold text-slate-950">
              Pre-Storage Privacy Hygiene
            </h2>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            Scrubbing runs before saving to IndexedDB or sending any slice to Gemini analysis.
          </p>

          <label className="flex items-start gap-3 p-3 border border-slate-200 rounded-md cursor-pointer">
            <input
              type="checkbox"
              checked={enableRegexSecrets}
              onChange={(e) => setEnableRegexSecrets(e.target.checked)}
              className="mt-0.5 accent-blue-700"
            />
            <div>
              <div className="text-xs font-medium text-slate-900">
                Stage 1: Regex Secret Scanner
              </div>
              <div className="text-xs text-slate-500 mt-0.5">
                API keys (OpenAI, Anthropic, Google, AWS, GitHub, Stripe), JWTs, Bearer tokens, PEM keys, DB URLs, passwords.
              </div>
            </div>
          </label>

          <label className="flex items-start gap-3 p-3 border border-slate-200 rounded-md cursor-pointer">
            <input
              type="checkbox"
              checked={enablePiiAndNer}
              onChange={(e) => setEnablePiiAndNer(e.target.checked)}
              className="mt-0.5 accent-blue-700"
            />
            <div>
              <div className="text-xs font-medium text-slate-900">
                Stage 2: NER & PII Redaction
              </div>
              <div className="text-xs text-slate-500 mt-0.5">
                Emails, IPv4 addresses, SSNs, plus contextual person/organization entities while preserving tech terms.
              </div>
            </div>
          </label>
        </div>
      </div>

      {/* Live Redaction Sandbox */}
      <section className="enterprise-card p-7">
        <div className="flex items-center justify-between gap-4 pb-5 border-b border-slate-200/70 mb-5">
          <div className="flex items-center gap-2">
            <FlaskConical className="w-4 h-4 text-slate-700" />
            <h2 className="text-[15px] font-semibold text-slate-950">
              Live Regex + NER Scrubber Sandbox
            </h2>
          </div>
          <div className="text-xs font-mono tabular-nums text-slate-700">
            {sandboxResult.totalRedactions} redactions ·{' '}
            {sandboxResult.rulesTriggered.length > 0
              ? sandboxResult.rulesTriggered.join(', ')
              : 'No matches'}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-2">
              Raw Unscrubbed Input
            </label>
            <textarea
              rows={4}
              value={sandboxInput}
              onChange={(e) => setSandboxInput(e.target.value)}
              className="w-full p-3.5 text-xs font-mono bg-slate-50 border border-slate-300/80 rounded-lg text-slate-950 focus:outline-none focus:border-blue-700"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-2">
              Scrubbed Output (Stored & Sent to LLM)
            </label>
            <div className="w-full min-h-[112px] p-3.5 text-xs font-mono bg-white border border-slate-300/80 rounded-lg text-slate-950 whitespace-pre-wrap">
              {sandboxResult.text}
            </div>
          </div>
        </div>
      </section>

      {/* Ingestion Audit Log */}
      <section className="enterprise-card overflow-hidden">
        <div className="px-7 py-5 border-b border-slate-200/80 flex items-center justify-between">
          <h2 className="text-[15px] font-semibold text-slate-950">Ingestion Audit Log</h2>
          <span className="text-xs text-slate-600 font-mono tabular-nums">
            {logs.length} batches
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="enterprise-th">
              <tr>
                <th className="py-2.5 px-4 font-semibold">Timestamp (UTC)</th>
                <th className="py-2.5 px-4 font-semibold">Source File</th>
                <th className="py-2.5 px-4 font-semibold">Platform</th>
                <th className="py-2.5 px-4 font-semibold text-right">Added</th>
                <th className="py-2.5 px-4 font-semibold text-right">Updated</th>
                <th className="py-2.5 px-4 font-semibold text-right">Skipped</th>
                <th className="py-2.5 px-4 font-semibold text-right">Redacted</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.map((log) => (
                <tr key={log.batch_id} className="hover:bg-slate-50/80">
                  <td className="py-2.5 px-4 font-mono tabular-nums text-slate-600">
                    {log.timestamp}
                  </td>
                  <td className="py-2.5 px-4 font-medium text-slate-900">{log.filename}</td>
                  <td className="py-2.5 px-4 text-slate-600 capitalize">
                    {log.detected_platform}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-teal-700">
                    {log.added}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-blue-700">
                    {log.updated}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-500">
                    {log.skipped}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-amber-700">
                    {log.redactions}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

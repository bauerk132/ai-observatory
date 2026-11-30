import { useEffect, useState } from 'react';
import { Copy, Download, Check } from 'lucide-react';
import type { PythonPipelineFile } from '../types/archive';
import { downloadTextFile } from '../lib/metrics';

export default function PythonPipelineView() {
  const [files, setFiles] = useState<PythonPipelineFile[]>([]);
  const [selectedFilename, setSelectedFilename] = useState<string>('ingestors.py');
  const [copied, setCopied] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    setIsLoading(true);
    fetch('/api/python-pipeline')
      .then((res) => res.json())
      .then((data) => {
        if (!mounted) return;
        if (Array.isArray(data.files)) {
          setFiles(data.files);
          if (data.files[0]) setSelectedFilename(data.files[0].filename);
        }
      })
      .catch((err) => {
        if (!mounted) return;
        setError(err instanceof Error ? err.message : 'Unable to fetch Python modules.');
      })
      .finally(() => {
        if (mounted) setIsLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const activeFile = files.find((f) => f.filename === selectedFilename) ?? files[0];

  async function handleCopy() {
    if (!activeFile) return;
    await navigator.clipboard.writeText(activeFile.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-[24px] leading-tight font-semibold text-slate-950 tracking-[-0.02em]">
          Exportable Python Pipeline & Scalable Schema
        </h1>
        <p className="text-[14px] text-slate-600 mt-1">
          Windows-compatible local Python modules for Phase 1 ingestion, Regex + NER scrubbing, FAISS/ChromaDB vector indexing, and PostgreSQL + pgvector scale-out
        </p>
      </div>

      {/* Windows Quickstart */}
      <div className="enterprise-card p-6">
        <div className="text-xs font-semibold text-slate-950 mb-2.5">
          Local Windows PowerShell Setup
        </div>
        <pre className="p-4 bg-slate-950 text-slate-100 rounded-lg text-xs font-mono overflow-x-auto leading-relaxed">
{`python -m venv .venv
.\\.venv\\Scripts\\Activate.ps1
pip install -r python_pipeline\\requirements.txt
python -c "from pathlib import Path; from python_pipeline.ingestors import IngestorRegistry, AtomicArchiveStore; reg = IngestorRegistry(); convs, q = reg.ingest_text(Path('conversations.json').read_text(encoding='utf-8')); print(AtomicArchiveStore(Path('canonical_archive_v1.json')).merge_and_save(convs, len(q)))"`}
        </pre>
      </div>

      {error && (
        <div className="p-4 text-xs bg-red-50 border border-red-200 text-red-900 rounded-lg animate-data-refresh">
          {error}
        </div>
      )}

      {isLoading ? (
        <div className="enterprise-card p-7 space-y-4 skeleton-pulse">
          <div className="flex gap-2">
            <div className="h-8 w-28 bg-slate-200 rounded-md" />
            <div className="h-8 w-28 bg-slate-200 rounded-md" />
            <div className="h-8 w-28 bg-slate-200 rounded-md" />
          </div>
          <div className="h-72 bg-slate-100 rounded-lg" />
        </div>
      ) : (
        files.length > 0 && (
          <div className="enterprise-card overflow-hidden animate-data-refresh">
            <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-slate-200/80 bg-gradient-to-b from-slate-50 to-slate-100/60">
              <div className="flex flex-wrap items-center gap-1.5">
                {files.map((f) => (
                  <button
                    key={f.filename}
                    onClick={() => setSelectedFilename(f.filename)}
                    className={`px-3.5 py-1.5 text-xs font-mono rounded-md transition-all duration-150 whitespace-nowrap ${
                      activeFile?.filename === f.filename
                        ? 'bg-white text-slate-950 border border-slate-300/80 shadow-xs font-semibold'
                        : 'text-slate-700 hover:text-slate-950'
                    }`}
                  >
                    {f.filename}
                  </button>
                ))}
              </div>

              {activeFile && (
                <div className="flex items-center gap-2.5">
                  <button
                    onClick={handleCopy}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300/80 rounded-md hover:bg-slate-50 transition-colors"
                  >
                    {copied ? (
                      <Check className="w-3.5 h-3.5 text-teal-700" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                  <button
                    onClick={() =>
                      downloadTextFile(
                        activeFile.filename,
                        activeFile.content,
                        'text/plain;charset=utf-8'
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-gradient-to-b from-blue-600 to-blue-700 rounded-md hover:from-blue-700 hover:to-blue-800 transition-all duration-150"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download {activeFile.filename}
                  </button>
                </div>
              )}
            </div>

            {activeFile && (
              <div key={activeFile.filename} className="p-7 animate-tab-enter">
                <div className="mb-4">
                  <div className="text-sm font-semibold text-slate-950">
                    {activeFile.title}
                  </div>
                  <div className="text-xs text-slate-600 mt-1">
                    {activeFile.description}
                  </div>
                </div>
                <pre className="p-5 bg-slate-950 text-slate-100 rounded-lg text-xs font-mono overflow-x-auto max-h-[540px] leading-relaxed">
                  {activeFile.content}
                </pre>
              </div>
            )}
          </div>
        )
      )}
    </div>
  );
}

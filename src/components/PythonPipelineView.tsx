import { useEffect, useState } from 'react';
import { Copy, Download, Check } from 'lucide-react';
import type { PythonPipelineFile } from '../types/archive';
import { downloadTextFile } from '../lib/metrics';

export default function PythonPipelineView() {
  const [files, setFiles] = useState<PythonPipelineFile[]>([]);
  const [selectedFilename, setSelectedFilename] = useState<string>('ingestors.py');
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/python-pipeline')
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data.files)) {
          setFiles(data.files);
          if (data.files[0]) setSelectedFilename(data.files[0].filename);
        }
      })
      .catch((err) =>
        setError(err instanceof Error ? err.message : 'Unable to fetch Python modules.')
      );
  }, []);

  const activeFile = files.find((f) => f.filename === selectedFilename) ?? files[0];

  async function handleCopy() {
    if (!activeFile) return;
    await navigator.clipboard.writeText(activeFile.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
          Exportable Python Pipeline & Scalable Schema
        </h1>
        <p className="text-sm text-slate-600 mt-0.5">
          Windows-compatible local Python modules for Phase 1 ingestion, Regex + NER scrubbing, FAISS/ChromaDB vector indexing, and PostgreSQL + pgvector scale-out
        </p>
      </div>

      {/* Windows Quickstart */}
      <div className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="text-xs font-semibold text-slate-900 mb-2">
          Local Windows PowerShell Setup
        </div>
        <pre className="p-3 bg-slate-50 border border-slate-200 rounded-md text-xs font-mono text-slate-800 overflow-x-auto">
{`python -m venv .venv
.\\.venv\\Scripts\\Activate.ps1
pip install -r python_pipeline\\requirements.txt
python -c "from pathlib import Path; from python_pipeline.ingestors import IngestorRegistry, AtomicArchiveStore; reg = IngestorRegistry(); convs, q = reg.ingest_text(Path('conversations.json').read_text(encoding='utf-8')); print(AtomicArchiveStore(Path('canonical_archive_v1.json')).merge_and_save(convs, len(q)))"`}
        </pre>
      </div>

      {error && (
        <div className="p-4 text-xs bg-red-50 border border-red-200 text-red-800 rounded-md">
          {error}
        </div>
      )}

      {files.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-200 bg-slate-50">
            <div className="flex flex-wrap items-center gap-1.5">
              {files.map((f) => (
                <button
                  key={f.filename}
                  onClick={() => setSelectedFilename(f.filename)}
                  className={`px-3 py-1.5 text-xs font-mono rounded-md transition-colors whitespace-nowrap ${
                    activeFile?.filename === f.filename
                      ? 'bg-white text-slate-900 border border-slate-200 shadow-xs font-medium'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {f.filename}
                </button>
              ))}
            </div>

            {activeFile && (
              <div className="flex items-center gap-2">
                <button
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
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
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download {activeFile.filename}
                </button>
              </div>
            )}
          </div>

          {activeFile && (
            <div className="p-5">
              <div className="mb-3">
                <div className="text-sm font-semibold text-slate-900">
                  {activeFile.title}
                </div>
                <div className="text-xs text-slate-600 mt-0.5">
                  {activeFile.description}
                </div>
              </div>
              <pre className="p-4 bg-slate-950 text-slate-100 rounded-md text-xs font-mono overflow-x-auto max-h-[540px] leading-relaxed">
                {activeFile.content}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

import { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Cpu,
  Upload,
  Search,
  FileText,
  Code2,
  Download,
  Menu,
  X,
} from 'lucide-react';
import type {
  CanonicalConversation,
  EvolutionReport,
  IngestionBatchLog,
  MergeReport,
  TurnVectorRecord,
} from './types/archive';
import {
  downloadTextFile,
  extractMetrics,
  INTERACTIONS_CSV_HEADERS,
  serializeToCsv,
} from './lib/metrics';
import {
  clearWorkspaceState,
  loadWorkspaceState,
  saveWorkspaceState,
} from './lib/storage';
import {
  buildSeedConversations,
  SEED_LOGS,
  SEED_REPORTS,
} from './data/seedArchive';
import OverviewView from './components/OverviewView';
import IngestView from './components/IngestView';
import ArchiveSearchView from './components/ArchiveSearchView';
import ReportsView from './components/ReportsView';
import PythonPipelineView from './components/PythonPipelineView';
import TokenAnalyticsView from './components/TokenAnalyticsView';

type ActiveTab = 'overview' | 'tokens' | 'ingest' | 'archive' | 'reports' | 'python';

const NAV_ITEMS: Array<{ id: ActiveTab; label: string; icon: typeof BarChart3 }> = [
  { id: 'overview', label: 'Overview', icon: BarChart3 },
  { id: 'tokens', label: 'Tokens & Tools', icon: Cpu },
  { id: 'ingest', label: 'Ingest & Scrub', icon: Upload },
  { id: 'archive', label: 'Archive & Search', icon: Search },
  { id: 'reports', label: 'Evolution Reports', icon: FileText },
  { id: 'python', label: 'Python Pipeline', icon: Code2 },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  const [conversations, setConversations] = useState<CanonicalConversation[]>(() =>
    buildSeedConversations()
  );
  const [reports, setReports] = useState<EvolutionReport[]>(SEED_REPORTS);
  const [vectors, setVectors] = useState<TurnVectorRecord[]>([]);
  const [logs, setLogs] = useState<IngestionBatchLog[]>(SEED_LOGS);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    loadWorkspaceState().then((saved) => {
      if (!mounted) return;
      if (saved && saved.initialized) {
        const isOnlyInitialSeed =
          saved.seedVersion !== 2 &&
          (saved.logs?.length ?? 0) === 1 &&
          saved.logs?.[0]?.batch_id === 'seed_init_batch';
        if (!isOnlyInitialSeed) {
          setConversations(saved.conversations ?? []);
          setReports(saved.reports ?? []);
          setVectors(saved.vectors ?? []);
          setLogs(saved.logs ?? []);
        }
      }
      setHydrated(true);
    });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    saveWorkspaceState({
      conversations,
      reports,
      vectors,
      logs,
      initialized: true,
      seedVersion: 2,
    });
  }, [conversations, reports, vectors, logs, hydrated]);

  const { interactions, turns } = useMemo(
    () => extractMetrics(conversations),
    [conversations]
  );

  function showToast(message: string) {
    setToast(message);
    setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 3500);
  }

  function handleCommitMerge(
    merged: CanonicalConversation[],
    logEntry: IngestionBatchLog,
    report: MergeReport
  ) {
    setConversations(merged);
    setLogs((prev) => [logEntry, ...prev]);
    showToast(
      `Ingested ${logEntry.filename}: ${report.added} added, ${report.updated} updated, ${report.skipped} skipped`
    );
  }

  async function handleResetArchive() {
    setConversations([]);
    setVectors([]);
    setReports([]);
    setLogs([]);
    await clearWorkspaceState();
    await saveWorkspaceState({
      conversations: [],
      reports: [],
      vectors: [],
      logs: [],
      initialized: true,
    });
    showToast('Cleared local archive. Import any export or reload sample data.');
  }

  function handleRestoreSeedArchive() {
    setConversations(buildSeedConversations());
    setReports(SEED_REPORTS);
    setLogs(SEED_LOGS);
    setVectors([]);
    showToast('Restored 6-month multi-platform sample archive.');
  }

  function handleSaveVectors(nextVectors: TurnVectorRecord[]) {
    setVectors(nextVectors);
    showToast(`Vector index updated (${nextVectors.length} turns indexed).`);
  }

  function handleAddReport(report: EvolutionReport) {
    setReports((prev) => {
      const filtered = prev.filter((r) => r.report_id !== report.report_id);
      return [...filtered, report];
    });
    showToast(`Saved Evolution Report (${report.window.current_start.slice(0, 7)}).`);
  }

  const activeNavLabel =
    NAV_ITEMS.find((item) => item.id === activeTab)?.label ?? 'Overview';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-[248px] md:flex-col bg-white border-r border-slate-200 shrink-0">
        <div className="h-14 px-5 border-b border-slate-200 flex items-center">
          <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
            Interaction Ledger
          </span>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-blue-50 text-blue-800'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 text-xs text-slate-500 space-y-1">
          <div className="font-mono tabular-nums text-slate-700">
            {conversations.length} conversations · {turns.length} turns
          </div>
          <div>Canonical Schema v1.0 · Local IndexedDB</div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/30 md:hidden flex">
          <div className="w-64 bg-white h-full border-r border-slate-200 flex flex-col">
            <div className="h-14 px-4 border-b border-slate-200 flex items-center justify-between">
              <span className="text-base font-bold text-slate-900">
                Interaction Ledger
              </span>
              <button
                onClick={() => setMobileNavOpen(false)}
                aria-label="Close navigation"
                className="p-1.5 text-slate-500 hover:text-slate-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <nav className="p-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileNavOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2 text-sm font-medium rounded-md ${
                      active
                        ? 'bg-blue-50 text-blue-800'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Breadcrumb on left, max 2 single-line actions on right */}
        <header className="h-14 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-6 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation"
              className="md:hidden p-1.5 text-slate-600 hover:text-slate-900 rounded-md hover:bg-slate-100"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="text-sm text-slate-500 truncate">
              <span>Interaction Ledger</span>
              <span className="mx-2 text-slate-300">/</span>
              <span className="font-medium text-slate-900">{activeNavLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => {
                const csv = serializeToCsv(interactions, INTERACTIONS_CSV_HEADERS);
                downloadTextFile(
                  'interactions_metrics.csv',
                  csv,
                  'text/csv;charset=utf-8'
                );
                showToast('Exported interactions_metrics.csv');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
            <button
              onClick={() => setActiveTab('ingest')}
              className="px-3.5 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
            >
              Import Export
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1280px] w-full mx-auto">
          {activeTab === 'overview' && (
            <OverviewView
              conversations={conversations}
              interactions={interactions}
              onNavigateIngest={() => setActiveTab('ingest')}
            />
          )}
          {activeTab === 'tokens' && (
            <TokenAnalyticsView conversations={conversations} />
          )}
          {activeTab === 'ingest' && (
            <IngestView
              conversations={conversations}
              logs={logs}
              onCommitMerge={handleCommitMerge}
              onResetArchive={handleResetArchive}
              onRestoreSeedArchive={handleRestoreSeedArchive}
            />
          )}
          {activeTab === 'archive' && (
            <ArchiveSearchView
              conversations={conversations}
              interactions={interactions}
              turns={turns}
              vectors={vectors}
              onSaveVectors={handleSaveVectors}
            />
          )}
          {activeTab === 'reports' && (
            <ReportsView
              conversations={conversations}
              interactions={interactions}
              reports={reports}
              onAddReport={handleAddReport}
            />
          )}
          {activeTab === 'python' && <PythonPipelineView />}
        </main>
      </div>

      {toast && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 bg-slate-900 text-white text-xs px-4 py-2.5 rounded-md shadow-lg border border-slate-800"
        >
          {toast}
        </div>
      )}
    </div>
  );
}

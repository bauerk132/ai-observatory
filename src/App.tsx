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

interface NavGroup {
  label: string;
  items: Array<{ id: ActiveTab; label: string; icon: typeof BarChart3 }>;
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Analytics',
    items: [
      { id: 'overview', label: 'Overview', icon: BarChart3 },
      { id: 'tokens', label: 'Tokens & Tools', icon: Cpu },
    ],
  },
  {
    label: 'Data & Retrieval',
    items: [
      { id: 'ingest', label: 'Ingest & Scrub', icon: Upload },
      { id: 'archive', label: 'Archive & Search', icon: Search },
    ],
  },
  {
    label: 'Intelligence',
    items: [
      { id: 'reports', label: 'Evolution Reports', icon: FileText },
      { id: 'python', label: 'Python Pipeline', icon: Code2 },
    ],
  },
];

const ALL_NAV_ITEMS = NAV_GROUPS.flatMap((g) => g.items);

function BrandMark() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="w-5 h-5 shrink-0"
    >
      <rect x="2" y="2" width="20" height="20" rx="5" fill="#1D4ED8" />
      <path
        d="M7 15.5V10.5M12 15.5V7.5M17 15.5V12"
        stroke="#FFFFFF"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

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
  const [dataRevision, setDataRevision] = useState<number>(0);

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
          setDataRevision((r) => r + 1);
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
    setDataRevision((r) => r + 1);
    showToast(
      `Ingested ${logEntry.filename}: ${report.added} added, ${report.updated} updated, ${report.skipped} skipped`
    );
  }

  async function handleResetArchive() {
    setConversations([]);
    setVectors([]);
    setReports([]);
    setLogs([]);
    setDataRevision((r) => r + 1);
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
    setDataRevision((r) => r + 1);
    showToast('Restored 6-month multi-platform sample archive.');
  }

  function handleSaveVectors(nextVectors: TurnVectorRecord[]) {
    setVectors(nextVectors);
    setDataRevision((r) => r + 1);
    showToast(`Vector index updated (${nextVectors.length} turns indexed).`);
  }

  function handleAddReport(report: EvolutionReport) {
    setReports((prev) => {
      const filtered = prev.filter((r) => r.report_id !== report.report_id);
      return [...filtered, report];
    });
    setDataRevision((r) => r + 1);
    showToast(`Saved Evolution Report (${report.window.current_start.slice(0, 7)}).`);
  }

  const activeNavLabel =
    ALL_NAV_ITEMS.find((item) => item.id === activeTab)?.label ?? 'Overview';

  return (
    <div className="min-h-screen bg-[#eef2f6] text-slate-950 flex">
      {/* Desktop Executive Rail */}
      <aside className="hidden md:flex md:w-[268px] md:flex-col enterprise-sidebar text-slate-200 border-r border-slate-800/90 shrink-0 sticky top-0 h-screen">
        <div className="h-16 px-6 border-b border-slate-800/90 flex items-center gap-3">
          <BrandMark />
          <span className="text-[15px] font-semibold tracking-tight text-white whitespace-nowrap">
            Interaction Ledger
          </span>
        </div>

        <nav className="flex-1 px-3.5 py-6 space-y-6 overflow-y-auto">
          {NAV_GROUPS.map((group) => (
            <div key={group.label}>
              <div className="px-3 mb-2 text-[11px] font-semibold text-slate-400 tracking-wide">
                {group.label}
              </div>
              <div className="space-y-1">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => setActiveTab(item.id)}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 text-[13px] font-medium rounded-lg transition-all duration-150 whitespace-nowrap ${
                        active
                          ? 'bg-gradient-to-r from-slate-800 to-slate-800/80 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
                          : 'text-slate-300 hover:bg-slate-800/50 hover:text-white'
                      }`}
                    >
                      <Icon
                        className={`w-4 h-4 shrink-0 transition-colors duration-150 ${
                          active ? 'text-blue-400' : 'text-slate-400'
                        }`}
                      />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="px-5 py-4 border-t border-slate-800/90 text-xs text-slate-400 space-y-1">
          <div className="font-mono tabular-nums text-slate-200 font-medium">
            {conversations.length} conversations · {turns.length} turns
          </div>
          <div>Canonical Schema v1.0 · Local IndexedDB</div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-[1px] md:hidden flex">
          <div className="w-72 enterprise-sidebar text-slate-200 h-full border-r border-slate-800 flex flex-col animate-drawer-enter">
            <div className="h-16 px-5 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <BrandMark />
                <span className="text-[15px] font-semibold text-white">
                  Interaction Ledger
                </span>
              </div>
              <button
                onClick={() => setMobileNavOpen(false)}
                aria-label="Close navigation"
                className="p-1.5 text-slate-300 hover:text-white rounded-md"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <nav className="p-4 space-y-5 overflow-y-auto">
              {NAV_GROUPS.map((group) => (
                <div key={group.label}>
                  <div className="px-3 mb-1.5 text-[11px] font-semibold text-slate-400">
                    {group.label}
                  </div>
                  <div className="space-y-1">
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      const active = activeTab === item.id;
                      return (
                        <button
                          key={item.id}
                          onClick={() => {
                            setActiveTab(item.id);
                            setMobileNavOpen(false);
                          }}
                          className={`w-full flex items-center gap-3 px-3 py-2.5 text-[13px] font-medium rounded-lg transition-colors ${
                            active
                              ? 'bg-slate-800 text-white'
                              : 'text-slate-300 hover:bg-slate-800/50 hover:text-white'
                          }`}
                        >
                          <Icon className="w-4 h-4 shrink-0" />
                          <span>{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </nav>
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Sticky Top Bar Contract: Breadcrumb on left, max 2 crisp single-line actions on right */}
        <header className="sticky top-0 z-20 h-16 bg-gradient-to-b from-white/98 to-slate-50/95 backdrop-blur-xs border-b border-slate-200/95 px-6 sm:px-8 lg:px-10 flex items-center justify-between gap-6 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation"
              className="md:hidden p-1.5 text-slate-700 hover:text-slate-950 rounded-md hover:bg-slate-100"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="text-[13px] text-slate-600 truncate flex items-center">
              <span>Interaction Ledger</span>
              <span className="mx-2.5 text-slate-400">/</span>
              <span className="font-semibold text-slate-950">{activeNavLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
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
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-gradient-to-b from-white to-slate-50 border border-slate-300/80 rounded-lg shadow-[0_1px_2px_rgba(15,23,42,0.04)] hover:border-slate-400 hover:bg-slate-50 transition-all duration-150 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5 text-slate-600" />
              Export CSV
            </button>
            <button
              onClick={() => setActiveTab('ingest')}
              className="px-4 py-2 text-xs font-medium text-white bg-gradient-to-b from-slate-800 to-slate-950 rounded-lg shadow-[0_1px_3px_rgba(15,23,42,0.2)] hover:from-slate-700 hover:to-slate-900 transition-all duration-150 whitespace-nowrap shrink-0"
            >
              Import Export
            </button>
          </div>
        </header>

        <main className="flex-1 p-6 sm:p-8 lg:p-10 max-w-[1400px] w-full mx-auto">
          <div key={activeTab} className="animate-tab-enter">
            {activeTab === 'overview' && (
              <OverviewView
                conversations={conversations}
                interactions={interactions}
                dataRevision={dataRevision}
                onNavigateIngest={() => setActiveTab('ingest')}
              />
            )}
            {activeTab === 'tokens' && (
              <TokenAnalyticsView
                conversations={conversations}
                dataRevision={dataRevision}
              />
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
          </div>
        </main>
      </div>

      {toast && (
        <div
          role="status"
          className="fixed bottom-6 right-6 z-50 bg-slate-950 text-white text-xs font-medium px-4 py-3 rounded-lg shadow-xl border border-slate-800 animate-toast-enter"
        >
          {toast}
        </div>
      )}
    </div>
  );
}

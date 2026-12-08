import { useCallback, useEffect, useState } from 'react';
import type { CatalogScene, RecognitionResult } from './types';
import { RecognizerView } from './components/RecognizerView';
import { VectorDatabaseView } from './components/VectorDatabaseView';
import { PythonRustStudioView } from './components/PythonRustStudioView';
import { HistoryView } from './components/HistoryView';
import { IndexSceneModal } from './components/IndexSceneModal';

type NavTab = 'recognizer' | 'database' | 'architecture' | 'history';

const HISTORY_STORAGE_KEY = 'cinescan_history_v1';

function loadHistory(): RecognitionResult[] {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('recognizer');
  const [scenes, setScenes] = useState<CatalogScene[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [history, setHistory] = useState<RecognitionResult[]>(loadHistory);
  const [activeResult, setActiveResult] = useState<RecognitionResult | null>(null);
  const [indexModalOpen, setIndexModalOpen] = useState(false);
  const [generatingBatchPreviews, setGeneratingBatchPreviews] = useState(false);

  const fetchCatalog = useCallback(async () => {
    setLoadingCatalog(true);
    try {
      const res = await fetch('/api/catalog');
      if (res.ok) {
        const data = await res.json();
        setScenes(Array.isArray(data.scenes) ? data.scenes : []);
      }
    } catch {
      // Keep existing scenes if transient error
    } finally {
      setLoadingCatalog(false);
    }
  }, []);

  useEffect(() => {
    fetchCatalog();
  }, [fetchCatalog]);

  useEffect(() => {
    try {
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(history.slice(0, 50)));
    } catch {
      // Ignore storage quota errors
    }
  }, [history]);

  const handleRecognized = (result: RecognitionResult) => {
    setActiveResult(result);
    setHistory((prev) => [result, ...prev].slice(0, 50));
  };

  const handleIndexedScene = (scene: CatalogScene) => {
    setScenes((prev) => [scene, ...prev]);
    setActiveTab('database');
  };

  const handleDeleteCustomScene = async (id: string) => {
    const res = await fetch(`/api/catalog/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (res.ok) {
      setScenes((prev) => prev.filter((s) => s.id !== id));
    }
  };

  const handleAutoCategorizeScene = async (id: string) => {
    const res = await fetch(`/api/catalog/${encodeURIComponent(id)}/categorize`, {
      method: 'POST',
    });
    if (res.ok) {
      const data = await res.json();
      if (data.scene) {
        setScenes((prev) => prev.map((s) => (s.id === id ? data.scene : s)));
      }
    }
  };

  const handleGenerateScenePreview = async (id: string) => {
    const res = await fetch(`/api/catalog/${encodeURIComponent(id)}/generate-preview`, {
      method: 'POST',
    });
    if (res.ok) {
      const data = await res.json();
      if (data.scene) {
        setScenes((prev) => prev.map((s) => (s.id === id ? data.scene : s)));
      }
    }
  };

  const handleGenerateMissingPreviews = async () => {
    setGeneratingBatchPreviews(true);
    try {
      const res = await fetch('/api/catalog/generate-missing-previews', {
        method: 'POST',
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.scenes)) {
          setScenes(data.scenes);
        }
      }
    } finally {
      setGeneratingBatchPreviews(false);
    }
  };

  const handleSelectHistoryItem = (item: RecognitionResult) => {
    setActiveResult(item);
    setActiveTab('recognizer');
  };

  const handleImportHistory = (imported: RecognitionResult[]) => {
    setHistory((prev) => {
      const seen = new Set(prev.map((p) => p.id));
      const merged = [...prev];
      for (const item of imported) {
        if (!seen.has(item.id)) {
          seen.add(item.id);
          merged.push(item);
        }
      }
      merged.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
      return merged.slice(0, 100);
    });
  };

  const navItems: Array<{ id: NavTab; label: string }> = [
    { id: 'recognizer', label: 'Riconoscitore' },
    { id: 'database', label: 'Database' },
    { id: 'architecture', label: 'Python & Rust' },
    { id: 'history', label: 'Cronologia' },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#0B0D11] text-[#F3F4F6]">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-[#0B0D11]/95 backdrop-blur-md border-b border-white/[0.07]">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single text element wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('recognizer')}
            className="font-display text-xl font-bold tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            Cinescan
          </button>

          {/* Zone 2: 4 clean single-line text nav links */}
          <nav
            aria-label="Navigazione principale"
            className="hidden md:flex items-center gap-7 text-sm font-medium"
          >
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`py-1 whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
                    active
                      ? 'text-white border-[#E55A2B]'
                      : 'text-slate-400 border-transparent hover:text-slate-100'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setIndexModalOpen(true)}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#E55A2B] hover:bg-[#F06A3B] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Indicizza scena
            </button>
          </div>
        </div>

        {/* Mobile compact nav row (only on < md) */}
        <nav
          aria-label="Navigazione mobile"
          className="md:hidden flex items-center gap-4 px-4 pb-2.5 overflow-x-auto text-xs font-medium border-t border-white/[0.04] pt-2"
        >
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`whitespace-nowrap shrink-0 pb-1 border-b-2 transition-colors cursor-pointer ${
                  active
                    ? 'text-white border-[#E55A2B]'
                    : 'text-slate-400 border-transparent'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Main Studio Viewport */}
      <main className="flex-1 w-full max-w-[1360px] mx-auto px-4 sm:px-6 py-8">
        {activeTab === 'recognizer' && (
          <RecognizerView
            activeResult={activeResult}
            history={history}
            scenes={scenes}
            onRecognized={handleRecognized}
            indexedCount={scenes.length}
            onOpenIndexModal={() => setIndexModalOpen(true)}
          />
        )}

        {activeTab === 'database' && (
          <VectorDatabaseView
            scenes={scenes}
            history={history}
            isLoading={loadingCatalog}
            onOpenIndexModal={() => setIndexModalOpen(true)}
            onDeleteCustomScene={handleDeleteCustomScene}
            onAutoCategorizeScene={handleAutoCategorizeScene}
            onGeneratePreview={handleGenerateScenePreview}
            onGenerateMissingPreviews={handleGenerateMissingPreviews}
            generatingBatchPreviews={generatingBatchPreviews}
          />
        )}

        {activeTab === 'architecture' && <PythonRustStudioView />}

        {activeTab === 'history' && (
          <HistoryView
            history={history}
            scenes={scenes}
            onSelectResult={handleSelectHistoryItem}
            onDeleteItem={(id) => setHistory((prev) => prev.filter((item) => item.id !== id))}
            onClearAll={() => setHistory([])}
            onImportHistory={handleImportHistory}
            onGoToRecognizer={() => setActiveTab('recognizer')}
          />
        )}
      </main>

      {/* Minimal quiet footer */}
      <footer className="border-t border-white/[0.06] mt-12">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <span>Cinescan · Riconoscimento dialoghi e scene per cinema e serie TV</span>
          <span>Analisi spettrale audio · Ricerca vettoriale coseno · Starter Python & Rust</span>
        </div>
      </footer>

      <IndexSceneModal
        isOpen={indexModalOpen}
        onClose={() => setIndexModalOpen(false)}
        onIndexed={handleIndexedScene}
      />
    </div>
  );
}

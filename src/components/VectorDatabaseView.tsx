import { useMemo, useState, type FormEvent } from 'react';
import {
  Search,
  Plus,
  Trash2,
  Loader2,
  ChevronDown,
  ChevronUp,
  X,
  RefreshCw,
  Sparkles,
  FileText,
  Check,
  Columns2,
  List,
} from 'lucide-react';
import type { CatalogScene, RecognitionResult, VectorNeighbor } from '../types';
import { ScenePreviewFrame } from './ScenePreviewFrame';
import { SceneCompareView } from './SceneCompareView';
import { exportCatalogScenesPdf } from '../lib/exportPdfReport';

interface VectorDatabaseViewProps {
  scenes: CatalogScene[];
  history: RecognitionResult[];
  isLoading: boolean;
  onOpenIndexModal: () => void;
  onDeleteCustomScene: (id: string) => Promise<void>;
  onAutoCategorizeScene: (id: string) => Promise<void>;
  onGeneratePreview: (id: string) => Promise<void>;
  onGenerateMissingPreviews: () => Promise<void>;
  generatingBatchPreviews: boolean;
}

type FilterFormat = 'all' | 'Film' | 'Serie TV' | 'custom';
type DatabaseViewMode = 'list' | 'compare';

export function VectorDatabaseView({
  scenes,
  history,
  isLoading,
  onOpenIndexModal,
  onDeleteCustomScene,
  onAutoCategorizeScene,
  onGeneratePreview,
  onGenerateMissingPreviews,
  generatingBatchPreviews,
}: VectorDatabaseViewProps) {
  const [viewMode, setViewMode] = useState<DatabaseViewMode>('list');
  const [compareAId, setCompareAId] = useState<string>('');
  const [compareBId, setCompareBId] = useState<string>('');
  const [filter, setFilter] = useState<FilterFormat>('all');
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [textFilter, setTextFilter] = useState('');
  const [semanticQuery, setSemanticQuery] = useState('');
  const [categorizingId, setCategorizingId] = useState<string | null>(null);
  const [generatingPreviewId, setGeneratingPreviewId] = useState<string | null>(null);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [pdfExported, setPdfExported] = useState(false);
  const [searchingVector, setSearchingVector] = useState(false);
  const [vectorError, setVectorError] = useState<string | null>(null);
  const [vectorScores, setVectorScores] = useState<Record<string, VectorNeighbor> | null>(null);
  const [queryMeta, setQueryMeta] = useState<{
    dims: number;
    preview: number[];
    latencyMs: { embedding: number; search: number; total: number };
  } | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const effectiveCompareAId =
    scenes.some((s) => s.id === compareAId) ? compareAId : (scenes[0]?.id ?? '');
  const effectiveCompareBId =
    scenes.some((s) => s.id === compareBId)
      ? compareBId
      : (scenes.find((s) => s.id !== effectiveCompareAId)?.id ?? scenes[0]?.id ?? '');

  const handleQuickCompare = (sceneId: string) => {
    const nextB =
      effectiveCompareAId && effectiveCompareAId !== sceneId
        ? effectiveCompareAId
        : (scenes.find((s) => s.id !== sceneId)?.id ?? sceneId);
    setCompareAId(sceneId);
    setCompareBId(nextB);
    setViewMode('compare');
  };

  const handleSwapCompare = () => {
    const a = effectiveCompareAId;
    const b = effectiveCompareBId;
    setCompareAId(b);
    setCompareBId(a);
  };

  const handleVectorSearch = async (e: FormEvent) => {
    e.preventDefault();
    if (!semanticQuery.trim()) return;
    setSearchingVector(true);
    setVectorError(null);
    try {
      const res = await fetch('/api/vector/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: semanticQuery.trim(), topK: 12 }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Errore nella ricerca vettoriale.');
      }
      const map: Record<string, VectorNeighbor> = {};
      for (const n of data.neighbors as VectorNeighbor[]) {
        map[n.sceneId] = n;
      }
      setVectorScores(map);
      setQueryMeta({
        dims: data.vectorDims,
        preview: data.queryVectorPreview ?? [],
        latencyMs: data.latencyMs,
      });
    } catch (err) {
      setVectorError(err instanceof Error ? err.message : 'Errore imprevisto.');
    } finally {
      setSearchingVector(false);
    }
  };

  const clearVectorSearch = () => {
    setSemanticQuery('');
    setVectorScores(null);
    setQueryMeta(null);
    setVectorError(null);
  };

  const availableTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of scenes) {
      for (const tag of s.tags ?? []) {
        counts.set(tag, (counts.get(tag) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'it'))
      .map(([tag, count]) => ({ tag, count }));
  }, [scenes]);

  const visibleScenes = useMemo(() => {
    let list = scenes.filter((s) => {
      if (filter === 'Film' && s.mediaType !== 'Film') return false;
      if (filter === 'Serie TV' && s.mediaType !== 'Serie TV') return false;
      if (filter === 'custom' && !s.isCustom) return false;
      if (selectedTag && !(s.tags ?? []).includes(selectedTag)) return false;
      return true;
    });

    if (textFilter.trim()) {
      const q = textFilter.toLowerCase();
      list = list.filter(
        (s) =>
          s.title.toLowerCase().includes(q) ||
          s.originalTitle.toLowerCase().includes(q) ||
          s.sceneTitle.toLowerCase().includes(q) ||
          s.directorOrCreator.toLowerCase().includes(q) ||
          s.genre.toLowerCase().includes(q) ||
          (s.tags ?? []).some((t) => t.toLowerCase().includes(q)) ||
          s.characters.some((c) => c.toLowerCase().includes(q))
      );
    }

    if (vectorScores) {
      list = [...list].sort((a, b) => {
        const sa = vectorScores[a.id]?.cosineSimilarity ?? -1;
        const sb = vectorScores[b.id]?.cosineSimilarity ?? -1;
        return sb - sa;
      });
    }
    return list;
  }, [scenes, filter, selectedTag, textFilter, vectorScores]);

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    try {
      await onDeleteCustomScene(id);
      if (expandedId === id) setExpandedId(null);
    } finally {
      setDeletingId(null);
    }
  };

  const missingPreviewsCount = useMemo(
    () => scenes.filter((s) => !s.previewImageUrl && !s.visualPreview).length,
    [scenes]
  );

  const handleRecategorize = async (id: string) => {
    setCategorizingId(id);
    try {
      await onAutoCategorizeScene(id);
    } finally {
      setCategorizingId(null);
    }
  };

  const handleGeneratePreview = async (id: string) => {
    setGeneratingPreviewId(id);
    try {
      await onGeneratePreview(id);
    } finally {
      setGeneratingPreviewId(null);
    }
  };

  const handleExportCatalogPdf = async () => {
    if (visibleScenes.length === 0 || exportingPdf) return;
    setExportingPdf(true);
    try {
      const filterParts: string[] = [];
      if (filter !== 'all') filterParts.push(`Formato: ${filter}`);
      if (selectedTag) filterParts.push(`Tag: ${selectedTag}`);
      if (textFilter.trim()) filterParts.push(`Ricerca: "${textFilter.trim()}"`);
      await exportCatalogScenesPdf(visibleScenes, history, {
        filterSummary: filterParts.length > 0 ? filterParts.join(' · ') : 'Catalogo completo',
      });
      setPdfExported(true);
      window.setTimeout(() => setPdfExported(false), 1800);
    } finally {
      setExportingPdf(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Semantic Vector Query Bar */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-white">Database Vettoriale Scene</h1>
          <p className="mt-1 text-sm text-slate-400">
            Esplora le scene indicizzate, ispeziona le anteprime visive e le bande Log-Mel, e interroga l’indice tramite similarità del coseno.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 self-start lg:self-auto">
          <button
            type="button"
            disabled={visibleScenes.length === 0 || exportingPdf}
            onClick={handleExportCatalogPdf}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-200 bg-[#181C26] hover:bg-[#232938] border border-white/[0.1] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {exportingPdf ? (
              <Loader2 className="w-4 h-4 animate-spin text-[#E55A2B]" />
            ) : pdfExported ? (
              <Check className="w-4 h-4 text-emerald-400" />
            ) : (
              <FileText className="w-4 h-4 text-slate-300" />
            )}
            {exportingPdf
              ? 'Creazione PDF...'
              : pdfExported
                ? 'PDF scaricato'
                : 'Report PDF'}
          </button>
          {missingPreviewsCount > 0 && (
            <button
              type="button"
              disabled={generatingBatchPreviews}
              onClick={onGenerateMissingPreviews}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-200 bg-[#181C26] hover:bg-[#232938] border border-white/[0.1] disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {generatingBatchPreviews ? (
                <Loader2 className="w-4 h-4 animate-spin text-[#E55A2B]" />
              ) : (
                <Sparkles className="w-4 h-4 text-[#E55A2B]" />
              )}
              {generatingBatchPreviews
                ? 'Generazione anteprime...'
                : `Genera anteprime AI (${missingPreviewsCount})`}
            </button>
          )}
          <button
            type="button"
            onClick={onOpenIndexModal}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#E55A2B] hover:bg-[#F06A3B] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Indicizza nuova scena
          </button>
        </div>
      </div>

      {/* Mode Switcher: Elenco scene vs Confronto spettrale */}
      <div className="flex items-center justify-between gap-4 border-b border-white/[0.07]">
        <div className="flex items-center gap-6 text-sm font-medium">
          <button
            type="button"
            onClick={() => setViewMode('list')}
            className={`inline-flex items-center gap-2 pb-3 border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
              viewMode === 'list'
                ? 'text-white border-[#E55A2B]'
                : 'text-slate-400 border-transparent hover:text-slate-200'
            }`}
          >
            <List className="w-4 h-4" />
            Elenco scene ({scenes.length})
          </button>
          <button
            type="button"
            onClick={() => setViewMode('compare')}
            className={`inline-flex items-center gap-2 pb-3 border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
              viewMode === 'compare'
                ? 'text-white border-[#E55A2B]'
                : 'text-slate-400 border-transparent hover:text-slate-200'
            }`}
          >
            <Columns2 className="w-4 h-4" />
            Confronto spettrale
          </button>
        </div>
      </div>

      {viewMode === 'compare' ? (
        <SceneCompareView
          scenes={scenes}
          sceneAId={effectiveCompareAId}
          sceneBId={effectiveCompareBId}
          onChangeSceneA={setCompareAId}
          onChangeSceneB={setCompareBId}
          onSwap={handleSwapCompare}
          onGeneratePreview={handleGeneratePreview}
          generatingPreviewId={generatingPreviewId}
        />
      ) : (
        <>
          {/* Live Semantic Embedding Search */}
          <section className="rounded-xl border border-white/[0.08] bg-[#12151C] p-5 space-y-4">
        <form onSubmit={handleVectorSearch} className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={semanticQuery}
              onChange={(e) => setSemanticQuery(e.target.value)}
              placeholder="Interroga i vettori per dialogo, emozione o contesto (es. 'monologo pioggia ricordi spazio')..."
              className="w-full pl-10 pr-10 py-2.5 text-sm bg-[#0B0D11] border border-white/[0.1] rounded-lg text-white placeholder-slate-500 focus:outline-none focus:border-[#E55A2B]"
            />
            {semanticQuery && (
              <button
                type="button"
                onClick={clearVectorSearch}
                aria-label="Cancella ricerca vettoriale"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <button
            type="submit"
            disabled={searchingVector || !semanticQuery.trim()}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1D222E] hover:bg-[#272E3E] border border-white/[0.1] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {searchingVector && <Loader2 className="w-4 h-4 animate-spin" />}
            Ricerca ANN coseno
          </button>
        </form>

        {vectorError && (
          <div className="text-xs text-red-300 bg-red-950/40 border border-red-500/30 rounded-lg px-3.5 py-2.5">
            {vectorError}
          </div>
        )}

        {queryMeta && (
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/[0.06] text-xs text-slate-400">
            <div className="font-mono tabular-nums truncate">
              Query embedding ({queryMeta.dims}D): [
              {queryMeta.preview.map((n) => n.toFixed(3)).join(', ')}, ...]
            </div>
            <div className="font-mono tabular-nums whitespace-nowrap">
              Embed {queryMeta.latencyMs.embedding}ms · Ricerca {queryMeta.latencyMs.search}ms
            </div>
          </div>
        )}
      </section>

      {/* Filter Bar & Table */}
      <section className="rounded-xl border border-white/[0.08] bg-[#12151C] overflow-hidden">
        <div className="px-5 py-4 border-b border-white/[0.07] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-[#0B0D11] border border-white/[0.07] rounded-lg self-start">
            {(
              [
                ['all', `Tutte (${scenes.length})`],
                ['Film', 'Film'],
                ['Serie TV', 'Serie TV'],
                ['custom', 'Personalizzate'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  filter === key
                    ? 'bg-[#1D222E] text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <input
            type="text"
            value={textFilter}
            onChange={(e) => setTextFilter(e.target.value)}
            placeholder="Filtra per titolo, tag, genere o regista..."
            className="w-full sm:w-64 px-3 py-1.5 text-xs bg-[#0B0D11] border border-white/[0.1] rounded-lg text-white placeholder-slate-500 focus:outline-none focus:border-[#E55A2B]"
          />
        </div>

        {/* Interactive Automatic Tag Filter Bar */}
        {availableTags.length > 0 && (
          <div className="px-5 py-3 border-b border-white/[0.06] bg-[#0D1016]/70 flex items-center gap-2 overflow-x-auto">
            <span className="text-[11px] text-slate-500 whitespace-nowrap shrink-0 mr-1">
              Tag automatici:
            </span>
            <button
              type="button"
              onClick={() => setSelectedTag(null)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                selectedTag === null
                  ? 'bg-[#E55A2B] text-white'
                  : 'bg-[#12151C] text-slate-400 hover:text-white border border-white/[0.07]'
              }`}
            >
              Tutti
            </button>
            {availableTags.map(({ tag, count }) => {
              const active = selectedTag === tag;
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setSelectedTag(active ? null : tag)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-[#E55A2B] text-white'
                      : 'bg-[#12151C] text-slate-300 hover:text-white border border-white/[0.07]'
                  }`}
                >
                  {tag} <span className="font-mono tabular-nums opacity-70 ml-0.5">{count}</span>
                </button>
              );
            })}
          </div>
        )}

        {isLoading ? (
          <div className="p-6 space-y-3">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-10 bg-white/[0.03] rounded animate-pulse" />
            ))}
          </div>
        ) : visibleScenes.length === 0 ? (
          <div className="px-6 py-14 text-center space-y-3">
            <p className="text-sm text-slate-300">Nessuna scena corrisponde ai filtri attuali.</p>
            <button
              type="button"
              onClick={() => {
                setFilter('all');
                setSelectedTag(null);
                setTextFilter('');
              }}
              className="text-xs font-medium text-[#E55A2B] hover:text-[#F06A3B] cursor-pointer"
            >
              Reimposta filtri
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-white/[0.07] text-xs text-slate-400">
                  <th className="py-3 pl-5 pr-3 font-medium">Titolo e formato</th>
                  <th className="py-3 px-3 font-medium">Scena</th>
                  <th className="py-3 px-3 font-medium">Timecode</th>
                  <th className="py-3 px-3 font-medium text-right">Centroide</th>
                  <th className="py-3 px-3 font-medium text-right">Picchi STFT</th>
                  {vectorScores && (
                    <th className="py-3 px-3 font-medium text-right">Coseno</th>
                  )}
                  <th className="py-3 pl-3 pr-5 font-medium text-right">Dettagli</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {visibleScenes.map((scene) => {
                  const isOpen = expandedId === scene.id;
                  const score = vectorScores?.[scene.id];
                  return (
                    <tr key={scene.id} className="group hover:bg-white/[0.02] align-top">
                      <td colSpan={vectorScores ? 7 : 6} className="p-0">
                        <div
                          onClick={() => setExpandedId(isOpen ? null : scene.id)}
                          className="grid items-center cursor-pointer px-5 py-3 gap-3"
                          style={{
                            gridTemplateColumns: vectorScores
                              ? 'minmax(220px, 1.55fr) minmax(170px, 1.35fr) 92px 86px 82px 80px 64px'
                              : 'minmax(220px, 1.55fr) minmax(170px, 1.45fr) 92px 86px 82px 64px',
                          }}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-16 shrink-0">
                              <ScenePreviewFrame scene={scene} compact />
                            </div>
                            <div className="min-w-0">
                              <div className="font-medium text-white truncate">
                                {scene.title}
                                {scene.isCustom && (
                                  <span className="ml-2 text-[11px] font-normal text-[#E55A2B]">
                                    · Personale
                                  </span>
                                )}
                              </div>
                              <div className="text-xs text-slate-400 truncate mt-0.5">
                                {scene.mediaType} · {scene.year}
                                {scene.seasonEpisode ? ` · ${scene.seasonEpisode}` : ''}
                              </div>
                            </div>
                          </div>

                          <div className="min-w-0">
                            <div className="text-slate-200 truncate">{scene.sceneTitle}</div>
                            <div className="text-xs text-slate-500 truncate mt-0.5">
                              {(scene.tags ?? []).length > 0
                                ? scene.tags.slice(0, 4).join(' · ')
                                : scene.characters.join(', ')}
                            </div>
                          </div>

                          <div className="font-mono tabular-nums text-xs text-slate-300 whitespace-nowrap">
                            {scene.timecode}
                          </div>

                          <div className="font-mono tabular-nums text-xs text-right text-slate-300 whitespace-nowrap">
                            {scene.acousticProfile.spectralCentroidHz} Hz
                          </div>

                          <div className="font-mono tabular-nums text-xs text-right text-slate-300 whitespace-nowrap">
                            {scene.acousticProfile.constellationPeaks}
                          </div>

                          {vectorScores && (
                            <div className="font-mono tabular-nums text-xs text-right font-semibold whitespace-nowrap text-[#E55A2B]">
                              {score ? score.cosineSimilarity.toFixed(3) : '—'}
                            </div>
                          )}

                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleQuickCompare(scene.id);
                              }}
                              title="Confronta questa scena"
                              aria-label={`Confronta ${scene.title}`}
                              className="p-1 text-slate-500 hover:text-[#38BDF8] transition-colors cursor-pointer"
                            >
                              <Columns2 className="w-3.5 h-3.5" />
                            </button>
                            {scene.isCustom && (
                              <button
                                type="button"
                                disabled={deletingId === scene.id}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleDelete(scene.id);
                                }}
                                aria-label="Elimina scena personalizzata"
                                className="p-1 text-slate-500 hover:text-red-400 transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <span className="text-slate-400">
                              {isOpen ? (
                                <ChevronUp className="w-4 h-4" />
                              ) : (
                                <ChevronDown className="w-4 h-4" />
                              )}
                            </span>
                          </div>
                        </div>

                        {isOpen && (
                          <div className="px-5 pb-5 pt-3 bg-[#0D1016] border-t border-white/[0.05] grid grid-cols-1 lg:grid-cols-12 gap-6 text-xs">
                            <div className="lg:col-span-4 space-y-2">
                              <ScenePreviewFrame
                                scene={scene}
                                isGenerating={generatingPreviewId === scene.id}
                                onGenerate={() => handleGeneratePreview(scene.id)}
                              />
                              {scene.previewImageUrl ? (
                                <p className="text-[11px] text-slate-400 leading-relaxed">
                                  Fotogramma di riferimento associato alla scena.
                                </p>
                              ) : scene.visualPreview ? (
                                <div className="space-y-1.5">
                                  <p className="text-[11px] text-slate-300 leading-relaxed">
                                    {scene.visualPreview.visualDescription}
                                  </p>
                                  <div className="flex items-center justify-between gap-2 text-[11px]">
                                    <span className="text-slate-500">Anteprima descrittiva AI</span>
                                    <button
                                      type="button"
                                      disabled={generatingPreviewId === scene.id}
                                      onClick={() => handleGeneratePreview(scene.id)}
                                      className="inline-flex items-center gap-1 font-medium text-[#E55A2B] hover:text-[#F06A3B] disabled:opacity-50 transition-colors cursor-pointer"
                                    >
                                      <RefreshCw
                                        className={`w-3 h-3 ${
                                          generatingPreviewId === scene.id ? 'animate-spin' : ''
                                        }`}
                                      />
                                      {generatingPreviewId === scene.id
                                        ? 'Rigenerazione...'
                                        : 'Rigenera anteprima'}
                                    </button>
                                  </div>
                                </div>
                              ) : null}
                            </div>

                            <div className="lg:col-span-5 space-y-2">
                              <div className="text-slate-400">
                                Regista / Creatore: <span className="text-slate-200">{scene.directorOrCreator}</span> · Lingua: <span className="text-slate-200">{scene.language}</span> · Genere: <span className="text-slate-200">{scene.genre}</span>
                              </div>
                              <p className="text-slate-200 leading-relaxed text-sm">
                                {scene.dialogueIt}
                              </p>
                              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                                <div className="text-xs text-slate-400">
                                  Tag: <span className="text-slate-200">{(scene.tags ?? []).join(' · ') || '—'}</span>
                                </div>
                                <button
                                  type="button"
                                  disabled={categorizingId === scene.id}
                                  onClick={() => handleRecategorize(scene.id)}
                                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#E55A2B] hover:text-[#F06A3B] disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
                                >
                                  <RefreshCw
                                    className={`w-3.5 h-3.5 ${categorizingId === scene.id ? 'animate-spin' : ''}`}
                                  />
                                  {categorizingId === scene.id ? 'Categorizzazione...' : 'Rigenera tag AI'}
                                </button>
                              </div>
                              <div className="pt-1 font-mono text-[11px] text-slate-500">
                                Embedding ({scene.vectorDims}D):{' '}
                                {scene.vectorPreview.length > 0
                                  ? `[${scene.vectorPreview.map((v) => v.toFixed(3)).join(', ')}, ...]`
                                  : 'Calcolato on-demand alla prima query'}
                              </div>
                            </div>

                            <div className="lg:col-span-3 space-y-2">
                              <div className="flex flex-col gap-0.5 text-slate-400">
                                <span>Firma acustica 16 bande Log-Mel</span>
                                <span className="font-mono tabular-nums text-[11px] text-slate-500">
                                  ZCR {scene.acousticProfile.zeroCrossingRate.toFixed(3)} · RMS {scene.acousticProfile.rmsDb} dB
                                </span>
                              </div>
                              <div className="h-16 flex items-end gap-1 pt-2">
                                {scene.acousticProfile.dominantBands.map((b, i) => (
                                  <div
                                    key={i}
                                    className="flex-1 rounded-t-sm"
                                    style={{
                                      height: `${Math.max(12, Math.round(b * 100))}%`,
                                      backgroundColor: b > 0.68 ? '#E55A2B' : 'rgba(148,163,184,0.35)',
                                    }}
                                  />
                                ))}
                              </div>
                            </div>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
        </>
      )}
    </div>
  );
}

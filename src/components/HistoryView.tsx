import { useMemo, useState, type ChangeEvent } from 'react';
import {
  Trash2,
  ArrowUpRight,
  Clock,
  FileSpreadsheet,
  FileJson,
  FileText,
  Image as ImageIcon,
  Calendar,
  Check,
  X,
  Code2,
  Copy,
  Upload,
  Download,
  Loader2,
} from 'lucide-react';
import {
  buildRecognitionHistoryJson,
  exportHistoryVisualPng,
  exportResultsToCsv,
  exportResultsToJson,
  exportSingleResultVisualPng,
  getConfidenceTier,
  parseImportedHistoryJson,
} from '../lib/exportVisualReport';
import {
  exportRecognitionHistoryPdf,
  findCatalogSceneForRecognition,
} from '../lib/exportPdfReport';
import type { CatalogScene, RecognitionResult } from '../types';

interface HistoryViewProps {
  history: RecognitionResult[];
  scenes: CatalogScene[];
  onSelectResult: (result: RecognitionResult) => void;
  onDeleteItem: (id: string) => void;
  onClearAll: () => void;
  onImportHistory: (items: RecognitionResult[]) => void;
  onGoToRecognizer: () => void;
}

type ConfidenceBucket = 'all' | 'verified' | 'probable' | 'uncertain';

export function HistoryView({
  history,
  scenes,
  onSelectResult,
  onDeleteItem,
  onClearAll,
  onImportHistory,
  onGoToRecognizer,
}: HistoryViewProps) {
  const [bucket, setBucket] = useState<ConfidenceBucket>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [exportedFeedback, setExportedFeedback] = useState<'csv' | 'json' | 'png' | 'pdf' | null>(null);
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [hoveredScanId, setHoveredScanId] = useState<string | null>(null);
  const [jsonModalOpen, setJsonModalOpen] = useState(false);
  const [jsonScope, setJsonScope] = useState<'filtered' | 'full'>('filtered');
  const [copiedJson, setCopiedJson] = useState(false);
  const [importNotice, setImportNotice] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

  const filtered = useMemo(() => {
    return history.filter((item) => {
      // Confidence bucket filter
      if (bucket === 'verified' && (!item.matched || item.confidence < 78)) return false;
      if (bucket === 'probable' && (!item.matched || item.confidence < 45 || item.confidence >= 78)) {
        return false;
      }
      if (bucket === 'uncertain' && item.matched && item.confidence >= 45) return false;

      // Date range filter (inclusive local date comparison)
      const itemDate = new Date(item.timestamp);
      if (dateFrom) {
        const from = new Date(`${dateFrom}T00:00:00`);
        if (itemDate < from) return false;
      }
      if (dateTo) {
        const to = new Date(`${dateTo}T23:59:59.999`);
        if (itemDate > to) return false;
      }

      return true;
    });
  }, [history, bucket, dateFrom, dateTo]);

  const stats = useMemo(() => {
    const total = filtered.length;
    if (total === 0) {
      return {
        total: 0,
        avgConfidence: 0,
        matchRate: 0,
        avgLatencyMs: 0,
        verified: 0,
        probable: 0,
        uncertain: 0,
      };
    }
    const matchedCount = filtered.filter((i) => i.matched).length;
    const verified = filtered.filter((i) => i.matched && i.confidence >= 78).length;
    const probable = filtered.filter((i) => i.matched && i.confidence >= 45 && i.confidence < 78).length;
    const uncertain = total - verified - probable;
    const avgConfidence = Math.round(
      filtered.reduce((acc, i) => acc + i.confidence, 0) / total
    );
    const avgLatencyMs = Math.round(
      filtered.reduce((acc, i) => acc + i.processingMs.total, 0) / total
    );
    return {
      total,
      avgConfidence,
      matchRate: Math.round((matchedCount / total) * 100),
      avgLatencyMs,
      verified,
      probable,
      uncertain,
    };
  }, [filtered]);

  const dateRangeLabel = useMemo(() => {
    if (dateFrom && dateTo) return `Periodo: ${dateFrom} → ${dateTo}`;
    if (dateFrom) return `Dal ${dateFrom}`;
    if (dateTo) return `Fino al ${dateTo}`;
    return 'Tutte le date';
  }, [dateFrom, dateTo]);

  const notifyExport = (fmt: 'csv' | 'json' | 'png' | 'pdf') => {
    setExportedFeedback(fmt);
    window.setTimeout(() => setExportedFeedback(null), 1800);
  };

  const handleExportPdf = async () => {
    if (filtered.length === 0 || generatingPdf) return;
    setGeneratingPdf(true);
    try {
      await exportRecognitionHistoryPdf(filtered, scenes, {
        dateRangeLabel,
        filenamePrefix: 'cinescan-report-riconoscimenti',
      });
      notifyExport('pdf');
    } finally {
      setGeneratingPdf(false);
    }
  };

  const handleExportSinglePdf = async (item: RecognitionResult) => {
    if (generatingPdf) return;
    setGeneratingPdf(true);
    try {
      const slug =
        item.title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .slice(0, 28) || 'scena';
      await exportRecognitionHistoryPdf([item], scenes, {
        dateRangeLabel: `Singola scansione · ${formatDate(item.timestamp)}`,
        filenamePrefix: `cinescan-scheda-${slug}`,
      });
      notifyExport('pdf');
    } finally {
      setGeneratingPdf(false);
    }
  };

  const handleExportCsv = () => {
    if (filtered.length === 0) return;
    exportResultsToCsv(filtered, 'cinescan-cronologia');
    notifyExport('csv');
  };

  const handleExportJson = (scope: 'filtered' | 'full' = 'filtered') => {
    const targetItems = scope === 'full' ? history : filtered;
    if (targetItems.length === 0) return;
    exportResultsToJson(
      targetItems,
      {
        dateFrom: scope === 'filtered' ? dateFrom || undefined : undefined,
        dateTo: scope === 'filtered' ? dateTo || undefined : undefined,
        scope,
      },
      scope === 'full' ? 'cinescan-storico-completo' : 'cinescan-storico-scene'
    );
    notifyExport('json');
  };

  const handleImportJsonFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportNotice(null);
    try {
      const text = await file.text();
      const imported = parseImportedHistoryJson(text);
      onImportHistory(imported);
      setImportNotice({
        type: 'ok',
        text: `Importate ${imported.length} scene dallo storico JSON.`,
      });
    } catch (err) {
      setImportNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'File JSON non valido.',
      });
    } finally {
      e.target.value = '';
    }
  };

  const previewJsonText = useMemo(() => {
    if (!jsonModalOpen) return '';
    const targetItems = jsonScope === 'full' ? history : filtered;
    return buildRecognitionHistoryJson(targetItems, {
      dateFrom: jsonScope === 'filtered' ? dateFrom || undefined : undefined,
      dateTo: jsonScope === 'filtered' ? dateTo || undefined : undefined,
      scope: jsonScope,
    });
  }, [jsonModalOpen, jsonScope, history, filtered, dateFrom, dateTo]);

  const handleCopyJson = async () => {
    await navigator.clipboard.writeText(previewJsonText);
    setCopiedJson(true);
    window.setTimeout(() => setCopiedJson(false), 1800);
  };

  const handleExportPng = () => {
    if (filtered.length === 0) return;
    exportHistoryVisualPng(filtered, dateRangeLabel);
    notifyExport('png');
  };

  const formatDate = (iso: string) => {
    try {
      return new Intl.DateTimeFormat('it-IT', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(iso));
    } catch {
      return iso;
    }
  };

  const formatShortDay = (iso: string) => {
    try {
      const d = new Date(iso);
      return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
    } catch {
      return '';
    }
  };

  const modeLabel: Record<RecognitionResult['inputMode'], string> = {
    microphone: 'Microfono',
    upload: 'File audio',
    dialogue: 'Testo dialogo',
    probe: 'Scena test',
  };

  const timelineItems = useMemo(() => [...filtered].slice(0, 18).reverse(), [filtered]);
  const hoveredItem = useMemo(
    () => timelineItems.find((i) => i.id === hoveredScanId) ?? null,
    [timelineItems, hoveredScanId]
  );

  const hasActiveFilters = bucket !== 'all' || Boolean(dateFrom) || Boolean(dateTo);

  return (
    <div className="space-y-6">
      {/* Header & Multi-Format Export Controls */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-white">
            Cronologia, Confidenza Visiva ed Esportazione
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Analizza l’andamento della confidenza per data ed esporta il report PDF con anteprime e tag, oppure CSV, JSON e PNG.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start lg:self-auto">
          {history.length > 0 && (
            <>
              <button
                type="button"
                disabled={filtered.length === 0 || generatingPdf}
                onClick={handleExportPdf}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#E55A2B] hover:bg-[#F06A3B] disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {generatingPdf ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : exportedFeedback === 'pdf' ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  <FileText className="w-3.5 h-3.5" />
                )}
                {generatingPdf
                  ? 'Creazione PDF...'
                  : exportedFeedback === 'pdf'
                    ? 'PDF scaricato'
                    : 'Report PDF'}
              </button>

              <button
                type="button"
                disabled={filtered.length === 0}
                onClick={() => handleExportJson('filtered')}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 bg-[#12151C] hover:bg-[#1D222E] border border-white/[0.1] disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {exportedFeedback === 'json' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <FileJson className="w-3.5 h-3.5 text-slate-400" />
                )}
                {exportedFeedback === 'json' ? 'JSON scaricato' : 'JSON'}
              </button>

              <button
                type="button"
                disabled={filtered.length === 0}
                onClick={() => {
                  setJsonScope(hasActiveFilters ? 'filtered' : 'full');
                  setJsonModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 bg-[#12151C] hover:bg-[#1D222E] border border-white/[0.1] disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Code2 className="w-3.5 h-3.5 text-slate-400" />
                Anteprima JSON
              </button>

              <button
                type="button"
                disabled={filtered.length === 0}
                onClick={handleExportPng}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 bg-[#12151C] hover:bg-[#1D222E] border border-white/[0.1] disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {exportedFeedback === 'png' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <ImageIcon className="w-3.5 h-3.5 text-slate-400" />
                )}
                Report PNG
              </button>

              <button
                type="button"
                disabled={filtered.length === 0}
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 bg-[#12151C] hover:bg-[#1D222E] border border-white/[0.1] disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {exportedFeedback === 'csv' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <FileSpreadsheet className="w-3.5 h-3.5 text-slate-400" />
                )}
                CSV
              </button>
            </>
          )}

          <label className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-300 hover:text-white bg-[#12151C] hover:bg-[#1D222E] border border-white/[0.1] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer">
            <Upload className="w-3.5 h-3.5 text-slate-400" />
            Importa JSON
            <input
              type="file"
              accept="application/json,.json"
              onChange={handleImportJsonFile}
              className="hidden"
            />
          </label>

          {history.length > 0 && (
            <button
              type="button"
              onClick={onClearAll}
              className="px-3 py-2 text-xs font-medium text-slate-400 hover:text-red-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Svuota
            </button>
          )}
        </div>
      </div>

      {importNotice && (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-2.5 text-xs rounded-lg border ${
            importNotice.type === 'ok'
              ? 'text-emerald-200 bg-emerald-950/40 border-emerald-500/30'
              : 'text-red-200 bg-red-950/40 border-red-500/30'
          }`}
        >
          <span>{importNotice.text}</span>
          <button
            type="button"
            onClick={() => setImportNotice(null)}
            aria-label="Chiudi notifica"
            className="text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Visual Confidence Analytics & Date Chart (shown whenever history has entries) */}
      {history.length > 0 && (
        <section className="rounded-xl border border-white/[0.08] bg-[#12151C] p-6 space-y-6">
          {/* 4-column KPI strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-6">
            <div>
              <div className="text-xs text-slate-400">Scansioni filtrate</div>
              <div className="mt-1 text-2xl font-mono tabular-nums font-semibold text-white">
                {stats.total}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">{dateRangeLabel}</div>
            </div>
            <div>
              <div className="text-xs text-slate-400">Confidenza media</div>
              <div className="mt-1 text-2xl font-mono tabular-nums font-semibold text-[#E55A2B]">
                {stats.avgConfidence}%
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {stats.verified} verificate · {stats.probable} probabili
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-400">Tasso di riconoscimento</div>
              <div className="mt-1 text-2xl font-mono tabular-nums font-semibold text-white">
                {stats.matchRate}%
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {stats.uncertain} senza riscontro certo
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-400">Latenza media pipeline</div>
              <div className="mt-1 text-2xl font-mono tabular-nums font-semibold text-white">
                {stats.avgLatencyMs} <span className="text-sm text-slate-400">ms</span>
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">Trascrizione + ANN + Match</div>
            </div>
          </div>

          <div className="border-t border-white/[0.07]" />

          {/* Interactive Chronological Visual Confidence Chart + Tier Distribution */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-end">
            <div className="lg:col-span-8 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-medium text-slate-200">
                  Grafico confidenza visiva per data (ultime {timelineItems.length} scansioni)
                </span>
                <span className="font-mono tabular-nums text-slate-400">
                  {hoveredItem
                    ? `${hoveredItem.title} · ${hoveredItem.confidence}% · ${formatDate(hoveredItem.timestamp)}`
                    : 'Passa su una barra per i dettagli'}
                </span>
              </div>

              {timelineItems.length === 0 ? (
                <div className="h-36 rounded-lg bg-[#0B0D11] border border-white/[0.06] flex items-center justify-center text-xs text-slate-500">
                  Nessuna scansione nel periodo selezionato
                </div>
              ) : (
                <div className="relative h-40 rounded-lg bg-[#0B0D11] border border-white/[0.06] px-4 pt-5 pb-7 flex items-end gap-2">
                  {/* Threshold guide lines (78% verified, 45% probable) */}
                  <div
                    className="absolute inset-x-3 border-t border-dashed border-emerald-500/25 pointer-events-none"
                    style={{ bottom: 'calc(28px + (100% - 48px) * 0.78)' }}
                  />
                  <div
                    className="absolute inset-x-3 border-t border-dashed border-amber-500/25 pointer-events-none"
                    style={{ bottom: 'calc(28px + (100% - 48px) * 0.45)' }}
                  />

                  {timelineItems.map((item) => {
                    const tier = getConfidenceTier(item.matched, item.confidence);
                    const isHovered = hoveredScanId === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => onSelectResult(item)}
                        onMouseEnter={() => setHoveredScanId(item.id)}
                        onMouseLeave={() => setHoveredScanId(null)}
                        aria-label={`${item.title}: confidenza ${item.confidence}%`}
                        className="group relative flex-1 h-full flex flex-col justify-end items-center cursor-pointer focus-visible:outline-1 focus-visible:outline-[#E55A2B]"
                      >
                        <div className="w-full max-w-[34px] flex-1 flex items-end">
                          <div
                            className="w-full rounded-t transition-opacity duration-150"
                            style={{
                              height: `${Math.max(8, item.confidence)}%`,
                              backgroundColor: tier.color,
                              opacity: hoveredScanId && !isHovered ? 0.45 : 0.92,
                            }}
                          />
                        </div>
                        <span className="absolute -bottom-5 text-[10px] font-mono tabular-nums text-slate-500 whitespace-nowrap">
                          {formatShortDay(item.timestamp)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Tier Distribution Visual Meter */}
            <div className="lg:col-span-4 space-y-3">
              <div className="text-xs font-medium text-slate-200">
                Distribuzione livelli di confidenza
              </div>

              <div className="h-3 rounded-md bg-[#0B0D11] overflow-hidden flex">
                {stats.total > 0 && (
                  <>
                    <div
                      className="h-full bg-emerald-500 transition-all duration-300"
                      style={{ width: `${(stats.verified / stats.total) * 100}%` }}
                    />
                    <div
                      className="h-full bg-amber-500 transition-all duration-300"
                      style={{ width: `${(stats.probable / stats.total) * 100}%` }}
                    />
                    <div
                      className="h-full bg-red-500 transition-all duration-300"
                      style={{ width: `${(stats.uncertain / stats.total) * 100}%` }}
                    />
                  </>
                )}
              </div>

              <div className="space-y-2 text-xs pt-1">
                <div className="flex items-center justify-between">
                  <span className="text-emerald-400">Verificata (≥ 78%)</span>
                  <span className="font-mono tabular-nums text-slate-200">
                    {stats.verified} ({stats.total ? Math.round((stats.verified / stats.total) * 100) : 0}%)
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-amber-400">Probabile (45% – 77%)</span>
                  <span className="font-mono tabular-nums text-slate-200">
                    {stats.probable} ({stats.total ? Math.round((stats.probable / stats.total) * 100) : 0}%)
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-red-400">Incerta (&lt; 45%)</span>
                  <span className="font-mono tabular-nums text-slate-200">
                    {stats.uncertain} ({stats.total ? Math.round((stats.uncertain / stats.total) * 100) : 0}%)
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Filter Bar (Confidence + Date Range) & Table */}
      <section className="rounded-xl border border-white/[0.08] bg-[#12151C] overflow-hidden">
        <div className="px-5 py-4 border-b border-white/[0.07] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-[#0B0D11] border border-white/[0.07] rounded-lg self-start">
            {(
              [
                ['all', `Tutte (${history.length})`],
                ['verified', 'Verificate ≥78%'],
                ['probable', 'Probabili 45–77%'],
                ['uncertain', 'Incerte <45%'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setBucket(key)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  bucket === key
                    ? 'bg-[#1D222E] text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Date Range Picker for Filtering & Exporting by Date */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <label className="flex items-center gap-1.5 text-slate-400">
              <span>Da</span>
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="px-2.5 py-1.5 font-mono tabular-nums text-xs bg-[#0B0D11] border border-white/[0.1] rounded-md text-slate-200 focus:outline-none focus:border-[#E55A2B]"
              />
            </label>
            <label className="flex items-center gap-1.5 text-slate-400">
              <span>A</span>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="px-2.5 py-1.5 font-mono tabular-nums text-xs bg-[#0B0D11] border border-white/[0.1] rounded-md text-slate-200 focus:outline-none focus:border-[#E55A2B]"
              />
            </label>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setBucket('all');
                  setDateFrom('');
                  setDateTo('');
                }}
                className="inline-flex items-center gap-1 px-2 py-1.5 text-xs text-slate-400 hover:text-white transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                Reset
              </button>
            )}
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="px-6 py-16 text-center space-y-4">
            <Clock className="w-8 h-8 text-slate-600 mx-auto" />
            <div className="space-y-1">
              <p className="text-sm font-medium text-slate-200">
                {history.length === 0
                  ? 'Nessuna scansione registrata'
                  : 'Nessuna scansione corrisponde ai filtri di data o confidenza'}
              </p>
              <p className="text-xs text-slate-400 max-w-sm mx-auto">
                {history.length === 0
                  ? 'Avvia il microfono o prova una scena di esempio nel riconoscitore per visualizzare grafici di confidenza ed esportare i dati.'
                  : 'Modifica l’intervallo di date o il livello di confidenza per visualizzare ed esportare i risultati.'}
              </p>
            </div>
            {history.length === 0 ? (
              <button
                type="button"
                onClick={onGoToRecognizer}
                className="px-4 py-2 text-xs font-medium text-white bg-[#E55A2B] hover:bg-[#F06A3B] rounded-lg transition-colors cursor-pointer"
              >
                Vai al riconoscitore
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setBucket('all');
                  setDateFrom('');
                  setDateTo('');
                }}
                className="px-4 py-2 text-xs font-medium text-white bg-[#1D222E] hover:bg-[#272E3E] rounded-lg transition-colors cursor-pointer"
              >
                Mostra tutte le scansioni
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-white/[0.07] text-xs text-slate-400">
                  <th className="py-3 pl-5 pr-3 font-medium">Titolo e scena</th>
                  <th className="py-3 px-3 font-medium">Sorgente</th>
                  <th className="py-3 px-3 font-medium">Timecode</th>
                  <th className="py-3 px-3 font-medium">Confidenza visiva</th>
                  <th className="py-3 px-3 font-medium text-right">Data</th>
                  <th className="py-3 pl-3 pr-5 font-medium text-right">Azioni</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {filtered.map((item) => {
                  const tier = getConfidenceTier(item.matched, item.confidence);
                  const matchedScene = findCatalogSceneForRecognition(item, scenes);
                  return (
                    <tr key={item.id} className="hover:bg-white/[0.02]">
                      <td className="py-3.5 pl-5 pr-3">
                        <div className="font-medium text-white">
                          {item.title}
                          {item.year > 0 && (
                            <span className="ml-1.5 text-xs font-mono tabular-nums text-slate-400">
                              ({item.year})
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-400 mt-0.5 truncate max-w-md">
                          {item.sceneTitle}
                          {item.seasonEpisode ? ` · ${item.seasonEpisode}` : ''}
                        </div>
                        {matchedScene && matchedScene.tags.length > 0 && (
                          <div className="text-[11px] text-slate-500 mt-0.5 truncate max-w-md">
                            {matchedScene.tags.slice(0, 4).join(' · ')}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-3 text-xs text-slate-400 whitespace-nowrap">
                        {modeLabel[item.inputMode]}
                      </td>
                      <td className="py-3.5 px-3 font-mono tabular-nums text-xs text-slate-300 whitespace-nowrap">
                        {item.estimatedTimecode}
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <div className="w-40 space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span style={{ color: tier.color }} className="font-medium">
                              {tier.label}
                            </span>
                            <span className="font-mono tabular-nums text-slate-200">
                              {item.confidence}%
                            </span>
                          </div>
                          <div className="h-1.5 w-full bg-[#0B0D11] rounded-full overflow-hidden">
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${Math.max(4, item.confidence)}%`,
                                backgroundColor: tier.color,
                              }}
                            />
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-3 font-mono tabular-nums text-xs text-right text-slate-400 whitespace-nowrap">
                        {formatDate(item.timestamp)}
                      </td>
                      <td className="py-3.5 pl-3 pr-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={generatingPdf}
                            onClick={() => handleExportSinglePdf(item)}
                            title="Scarica scheda PDF"
                            aria-label={`Scarica scheda PDF per ${item.title}`}
                            className="p-1.5 text-slate-400 hover:text-[#E55A2B] disabled:opacity-40 transition-colors cursor-pointer"
                          >
                            <FileText className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              exportResultsToJson(
                                [item],
                                { scope: 'single' },
                                `cinescan-${item.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 28) || 'scena'}`
                              )
                            }
                            title="Scarica scena in JSON"
                            aria-label={`Scarica JSON per ${item.title}`}
                            className="p-1.5 text-slate-400 hover:text-white transition-colors cursor-pointer"
                          >
                            <FileJson className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => exportSingleResultVisualPng(item)}
                            title="Esporta scheda PNG"
                            aria-label={`Esporta scheda PNG per ${item.title}`}
                            className="p-1.5 text-slate-400 hover:text-[#E55A2B] transition-colors cursor-pointer"
                          >
                            <ImageIcon className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onSelectResult(item)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-200 hover:text-white bg-[#1D222E] rounded-md transition-colors cursor-pointer"
                          >
                            Apri
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteItem(item.id)}
                            aria-label="Rimuovi dalla cronologia"
                            className="p-1.5 text-slate-500 hover:text-red-400 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* JSON History Preview & Download Modal */}
      {jsonModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="json-preview-title"
        >
          <div className="w-full max-w-3xl bg-[#12151C] border border-white/[0.09] rounded-xl overflow-hidden max-h-[88vh] flex flex-col">
            <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-white/[0.07]">
              <div>
                <h2 id="json-preview-title" className="text-base font-semibold text-white">
                  Esportazione JSON dello storico scene
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Ispeziona, copia o scarica il file JSON direttamente dal browser.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setJsonModalOpen(false)}
                aria-label="Chiudi anteprima JSON"
                className="p-2 text-slate-400 hover:text-white rounded-lg hover:bg-white/[0.05] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-6 py-3 border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-3 bg-[#0D1016]">
              <div className="flex items-center gap-1 p-1 bg-[#0B0D11] border border-white/[0.07] rounded-lg">
                <button
                  type="button"
                  onClick={() => setJsonScope('filtered')}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    jsonScope === 'filtered'
                      ? 'bg-[#1D222E] text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Selezione filtrata ({filtered.length})
                </button>
                <button
                  type="button"
                  onClick={() => setJsonScope('full')}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    jsonScope === 'full'
                      ? 'bg-[#1D222E] text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Storico completo ({history.length})
                </button>
              </div>

              <span className="text-xs font-mono tabular-nums text-slate-400">
                {(new Blob([previewJsonText]).size / 1024).toFixed(1)} KB
              </span>
            </div>

            <div className="flex-1 overflow-auto bg-[#0B0D11] p-5">
              <pre className="text-xs font-mono text-slate-200 leading-relaxed whitespace-pre">
                <code>{previewJsonText}</code>
              </pre>
            </div>

            <div className="px-6 py-4 border-t border-white/[0.07] flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={handleCopyJson}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-200 bg-[#0B0D11] hover:bg-[#1D222E] border border-white/[0.1] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                {copiedJson ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    JSON copiato
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copia JSON
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => handleExportJson(jsonScope)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#E55A2B] hover:bg-[#F06A3B] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Scarica file .json
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

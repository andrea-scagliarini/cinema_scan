import { useState } from 'react';
import {
  Download,
  Image as ImageIcon,
  FileSpreadsheet,
  FileJson,
  FileText,
  Check,
  Loader2,
} from 'lucide-react';
import {
  exportResultsToCsv,
  exportResultsToJson,
  exportSingleResultVisualPng,
  getConfidenceTier,
} from '../lib/exportVisualReport';
import { exportRecognitionHistoryPdf } from '../lib/exportPdfReport';
import type { CatalogScene, RecognitionResult } from '../types';

interface ConfidenceVisualPanelProps {
  result: RecognitionResult;
  scenes?: CatalogScene[];
  minConfidence?: number;
}

export function ConfidenceVisualPanel({
  result,
  scenes = [],
  minConfidence = 75,
}: ConfidenceVisualPanelProps) {
  const [exportedFormat, setExportedFormat] = useState<'png' | 'csv' | 'json' | 'pdf' | null>(null);
  const [exportingPdf, setExportingPdf] = useState(false);

  const baseTier = getConfidenceTier(result.matched, result.confidence);
  const tier = !result.matched
    ? baseTier
    : result.confidence >= minConfidence
      ? { label: 'Validato', color: '#22C55E' }
      : { label: 'Sotto soglia', color: '#F59E0B' };
  const topHit = result.vectorMatches[0];
  const secondHit = result.vectorMatches[1];

  const cosinePct = Math.round((topHit?.cosineSimilarity ?? 0) * 100);
  const hybridPct = Math.round((topHit?.hybridScore ?? 0) * 100);
  const acousticPct = topHit
    ? Math.max(0, Math.min(100, Math.round((1 - topHit.acousticDistance) * 100)))
    : 0;
  const marginRaw = topHit && secondHit ? Math.max(0, topHit.hybridScore - secondHit.hybridScore) : 0;
  const marginPct = Math.min(100, Math.round(marginRaw * 350));

  // SVG Radial Gauge geometry (270-degree arc)
  const radius = 36;
  const circumference = 2 * Math.PI * radius;
  const arcLength = circumference * 0.75;
  const dashOffset = arcLength * (1 - result.confidence / 100);

  const markExported = (fmt: 'png' | 'csv' | 'json' | 'pdf') => {
    setExportedFormat(fmt);
    window.setTimeout(() => setExportedFormat(null), 1800);
  };

  const handlePdf = async () => {
    if (exportingPdf) return;
    setExportingPdf(true);
    try {
      const slug =
        result.title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .slice(0, 28) || 'scena';
      await exportRecognitionHistoryPdf([result], scenes, {
        dateRangeLabel: `Scheda singola`,
        filenamePrefix: `cinescan-scheda-${slug}`,
      });
      markExported('pdf');
    } finally {
      setExportingPdf(false);
    }
  };

  const handlePng = () => {
    exportSingleResultVisualPng(result);
    markExported('png');
  };

  const handleCsv = () => {
    exportResultsToCsv([result], 'cinescan-scena');
    markExported('csv');
  };

  const handleJson = () => {
    exportResultsToJson([result], { minConfidence, scope: 'single' }, 'cinescan-scena');
    markExported('json');
  };

  const factors = [
    {
      label: 'Similarità vettoriale coseno',
      value: cosinePct,
      detail: topHit ? topHit.cosineSimilarity.toFixed(3) : '—',
      color: '#E55A2B',
    },
    {
      label: 'Coerenza acustica DSP',
      value: result.acousticSignature ? acousticPct : hybridPct,
      detail: result.acousticSignature
        ? `${result.acousticSignature.spectralCentroidHz} Hz`
        : `${hybridPct}%`,
      color: '#F59E0B',
    },
    {
      label: 'Separazione dal 2° candidato',
      value: marginPct,
      detail: `+${(marginRaw * 100).toFixed(1)} pt`,
      color: '#38BDF8',
    },
  ];

  return (
    <div className="pt-4 border-t border-white/[0.07] space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-xs font-semibold text-slate-200">
            Confidenza visiva e diagnostica matching
          </h3>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Scomposizione del punteggio e salvataggio scheda dati
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={exportingPdf}
            onClick={handlePdf}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-white bg-[#E55A2B] hover:bg-[#F06A3B] disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {exportingPdf ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : exportedFormat === 'pdf' ? (
              <Check className="w-3.5 h-3.5" />
            ) : (
              <FileText className="w-3.5 h-3.5" />
            )}
            {exportingPdf ? 'PDF...' : exportedFormat === 'pdf' ? 'PDF salvato' : 'Report PDF'}
          </button>
          <button
            type="button"
            onClick={handlePng}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-200 bg-[#0B0D11] hover:bg-[#1D222E] border border-white/[0.1] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {exportedFormat === 'png' ? (
              <Check className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <ImageIcon className="w-3.5 h-3.5 text-slate-400" />
            )}
            {exportedFormat === 'png' ? 'Salvata' : 'PNG'}
          </button>
          <button
            type="button"
            onClick={handleCsv}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-200 bg-[#0B0D11] hover:bg-[#1D222E] border border-white/[0.1] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {exportedFormat === 'csv' ? (
              <Check className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <FileSpreadsheet className="w-3.5 h-3.5 text-slate-400" />
            )}
            CSV
          </button>
          <button
            type="button"
            onClick={handleJson}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-200 bg-[#0B0D11] hover:bg-[#1D222E] border border-white/[0.1] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {exportedFormat === 'json' ? (
              <Check className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <FileJson className="w-3.5 h-3.5 text-slate-400" />
            )}
            JSON
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-center">
        {/* Radial SVG Confidence Gauge */}
        <div className="sm:col-span-4 flex items-center gap-4">
          <div className="relative w-24 h-24 shrink-0">
            <svg viewBox="0 0 100 100" className="w-full h-full -rotate-[225deg]">
              <circle
                cx="50"
                cy="50"
                r={radius}
                fill="none"
                stroke="#1E2430"
                strokeWidth="8"
                strokeDasharray={`${arcLength} ${circumference}`}
                strokeLinecap="round"
              />
              <circle
                cx="50"
                cy="50"
                r={radius}
                fill="none"
                stroke={tier.color}
                strokeWidth="8"
                strokeDasharray={`${arcLength} ${circumference}`}
                strokeDashoffset={dashOffset}
                strokeLinecap="round"
                className="transition-all duration-300"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-lg font-mono tabular-nums font-bold text-white leading-none">
                {result.confidence}%
              </span>
              <span
                className="text-[10px] font-medium mt-1"
                style={{ color: tier.color }}
              >
                {tier.label}
              </span>
            </div>
          </div>

          <div className="text-xs space-y-1">
            <div className="text-slate-400">Soglia attiva</div>
            <div className="font-mono tabular-nums text-slate-200">≥ {minConfidence}% richiesta</div>
            <div className="text-[11px] text-slate-500 inline-flex items-center gap-1 pt-0.5">
              <Download className="w-3 h-3" />
              Pronto per export
            </div>
          </div>
        </div>

        {/* Horizontal Factor Bars */}
        <div className="sm:col-span-8 space-y-3">
          {factors.map((f) => (
            <div key={f.label} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-300">{f.label}</span>
                <span className="font-mono tabular-nums text-slate-200">{f.detail}</span>
              </div>
              <div className="h-1.5 bg-[#0B0D11] rounded-full overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${Math.max(4, Math.min(100, f.value))}%`,
                    backgroundColor: f.color,
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

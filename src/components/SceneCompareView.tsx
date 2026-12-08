import { useMemo, useState } from 'react';
import { ArrowLeftRight, Sparkles, SlidersHorizontal } from 'lucide-react';
import type { CatalogScene } from '../types';
import { ScenePreviewFrame } from './ScenePreviewFrame';

interface SceneCompareViewProps {
  scenes: CatalogScene[];
  sceneAId: string;
  sceneBId: string;
  onChangeSceneA: (id: string) => void;
  onChangeSceneB: (id: string) => void;
  onSwap: () => void;
  onGeneratePreview: (id: string) => Promise<void>;
  generatingPreviewId: string | null;
}

const MEL_BAND_LABELS = [
  '80 Hz',
  '125 Hz',
  '190 Hz',
  '280 Hz',
  '410 Hz',
  '590 Hz',
  '830 Hz',
  '1.1 kHz',
  '1.6 kHz',
  '2.1 kHz',
  '2.9 kHz',
  '3.9 kHz',
  '5.2 kHz',
  '7.0 kHz',
  '9.2 kHz',
  '12 kHz',
];

function bandCosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let magA = 0;
  let magB = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    magA += a[i] * a[i];
    magB += b[i] * b[i];
  }
  const denom = Math.sqrt(magA) * Math.sqrt(magB);
  return denom > 0 ? Math.max(0, Math.min(1, dot / denom)) : 0;
}

function bandPearsonCorrelation(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len < 2) return 0;
  let sumA = 0;
  let sumB = 0;
  for (let i = 0; i < len; i++) {
    sumA += a[i];
    sumB += b[i];
  }
  const meanA = sumA / len;
  const meanB = sumB / len;
  let num = 0;
  let denA = 0;
  let denB = 0;
  for (let i = 0; i < len; i++) {
    const da = a[i] - meanA;
    const db = b[i] - meanB;
    num += da * db;
    denA += da * da;
    denB += db * db;
  }
  const denom = Math.sqrt(denA * denB);
  return denom > 0 ? num / denom : 0;
}

function findMostSpectrallySimilarPair(scenes: CatalogScene[]): [string, string] | null {
  if (scenes.length < 2) return null;
  let bestScore = -1;
  let bestPair: [string, string] = [scenes[0].id, scenes[1].id];
  for (let i = 0; i < scenes.length; i++) {
    for (let j = i + 1; j < scenes.length; j++) {
      const sim = bandCosineSimilarity(
        scenes[i].acousticProfile.dominantBands,
        scenes[j].acousticProfile.dominantBands
      );
      if (sim > bestScore) {
        bestScore = sim;
        bestPair = [scenes[i].id, scenes[j].id];
      }
    }
  }
  return bestPair;
}

export function SceneCompareView({
  scenes,
  sceneAId,
  sceneBId,
  onChangeSceneA,
  onChangeSceneB,
  onSwap,
  onGeneratePreview,
  generatingPreviewId,
}: SceneCompareViewProps) {
  const [chartMode, setChartMode] = useState<'overlay' | 'delta'>('overlay');
  const [hoveredBand, setHoveredBand] = useState<number | null>(null);

  const sceneA = useMemo(
    () => scenes.find((s) => s.id === sceneAId) ?? scenes[0] ?? null,
    [scenes, sceneAId]
  );
  const sceneB = useMemo(
    () => scenes.find((s) => s.id === sceneBId) ?? scenes[1] ?? scenes[0] ?? null,
    [scenes, sceneBId]
  );

  const metrics = useMemo(() => {
    if (!sceneA || !sceneB) return null;
    const bandsA = sceneA.acousticProfile.dominantBands;
    const bandsB = sceneB.acousticProfile.dominantBands;
    const cosine = bandCosineSimilarity(bandsA, bandsB);
    const pearson = bandPearsonCorrelation(bandsA, bandsB);
    const centroidDelta =
      sceneA.acousticProfile.spectralCentroidHz - sceneB.acousticProfile.spectralCentroidHz;
    const rmsDelta = Number(
      (sceneA.acousticProfile.rmsDb - sceneB.acousticProfile.rmsDb).toFixed(1)
    );
    const zcrDelta = Number(
      (sceneA.acousticProfile.zeroCrossingRate - sceneB.acousticProfile.zeroCrossingRate).toFixed(3)
    );
    const peaksDelta =
      sceneA.acousticProfile.constellationPeaks - sceneB.acousticProfile.constellationPeaks;

    // Normalized acoustic similarity combining Log-Mel cosine + centroid & ZCR closeness
    const centroidSim = Math.max(0, 1 - Math.abs(centroidDelta) / 2500);
    const rmsSim = Math.max(0, 1 - Math.abs(rmsDelta) / 24);
    const overallSpectralPct = Math.round((cosine * 0.72 + centroidSim * 0.18 + rmsSim * 0.1) * 100);

    const setA = new Set((sceneA.tags ?? []).map((t) => t.toLowerCase()));
    const sharedTags = (sceneB.tags ?? []).filter((t) => setA.has(t.toLowerCase()));
    const unionCount = new Set([
      ...(sceneA.tags ?? []).map((t) => t.toLowerCase()),
      ...(sceneB.tags ?? []).map((t) => t.toLowerCase()),
    ]).size;
    const tagAffinityPct = unionCount > 0 ? Math.round((sharedTags.length / unionCount) * 100) : 0;

    // Band-level max divergence & max convergence
    let maxDiffBand = 0;
    let maxDiffVal = -1;
    for (let i = 0; i < Math.min(bandsA.length, bandsB.length); i++) {
      const diff = Math.abs(bandsA[i] - bandsB[i]);
      if (diff > maxDiffVal) {
        maxDiffVal = diff;
        maxDiffBand = i;
      }
    }

    return {
      cosine,
      pearson,
      overallSpectralPct,
      centroidDelta,
      rmsDelta,
      zcrDelta,
      peaksDelta,
      sharedTags,
      tagAffinityPct,
      maxDiffBand,
      maxDiffVal,
    };
  }, [sceneA, sceneB]);

  const handleSelectMostSimilar = () => {
    const pair = findMostSpectrallySimilarPair(scenes);
    if (!pair) return;
    onChangeSceneA(pair[0]);
    onChangeSceneB(pair[1]);
  };

  if (scenes.length < 2 || !sceneA || !sceneB || !metrics) {
    return (
      <section className="rounded-xl border border-white/[0.08] bg-[#12151C] px-6 py-16 text-center space-y-2">
        <SlidersHorizontal className="w-7 h-7 text-slate-600 mx-auto" />
        <p className="text-sm font-medium text-slate-200">
          Servono almeno due scene indicizzate per il confronto spettrale
        </p>
        <p className="text-xs text-slate-400">
          Indicizza un’altra scena nel database per confrontarne le bande Log-Mel e i metadati.
        </p>
      </section>
    );
  }

  const bandsA = sceneA.acousticProfile.dominantBands;
  const bandsB = sceneB.acousticProfile.dominantBands;
  const bandCount = Math.min(bandsA.length, bandsB.length, MEL_BAND_LABELS.length);

  // SVG chart geometry
  const svgW = 760;
  const svgH = 220;
  const padL = 42;
  const padR = 16;
  const padT = 18;
  const padB = 34;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;

  const xForBand = (i: number) =>
    bandCount > 1 ? padL + (i / (bandCount - 1)) * plotW : padL + plotW / 2;
  const yForEnergy = (v: number) => padT + (1 - Math.max(0, Math.min(1, v))) * plotH;

  const linePathA = bandsA
    .slice(0, bandCount)
    .map((v, i) => `${i === 0 ? 'M' : 'L'} ${xForBand(i).toFixed(1)} ${yForEnergy(v).toFixed(1)}`)
    .join(' ');
  const areaPathA = `${linePathA} L ${xForBand(bandCount - 1).toFixed(1)} ${(padT + plotH).toFixed(
    1
  )} L ${xForBand(0).toFixed(1)} ${(padT + plotH).toFixed(1)} Z`;

  const linePathB = bandsB
    .slice(0, bandCount)
    .map((v, i) => `${i === 0 ? 'M' : 'L'} ${xForBand(i).toFixed(1)} ${yForEnergy(v).toFixed(1)}`)
    .join(' ');
  const areaPathB = `${linePathB} L ${xForBand(bandCount - 1).toFixed(1)} ${(padT + plotH).toFixed(
    1
  )} L ${xForBand(0).toFixed(1)} ${(padT + plotH).toFixed(1)} Z`;

  const activeBandIdx = hoveredBand ?? metrics.maxDiffBand;
  const activeEnergyA = Math.round((bandsA[activeBandIdx] ?? 0) * 100);
  const activeEnergyB = Math.round((bandsB[activeBandIdx] ?? 0) * 100);
  const activeDelta = activeEnergyA - activeEnergyB;

  const sharedTagSet = new Set(metrics.sharedTags.map((t) => t.toLowerCase()));

  const similarityVerdict =
    sceneA.id === sceneB.id
      ? 'Stessa scena selezionata'
      : metrics.overallSpectralPct >= 88
        ? 'Profilo spettrale quasi sovrapponibile'
        : metrics.overallSpectralPct >= 72
          ? 'Forte affinità timbrica e spettrale'
          : metrics.overallSpectralPct >= 52
            ? 'Somiglianza moderata in alcune bande'
            : 'Impronte spettrali nettamente distinte';

  const formatSigned = (n: number, unit: string) =>
    `${n > 0 ? '+' : ''}${n}${unit ? ` ${unit}` : ''}`;

  return (
    <div className="space-y-6">
      {/* Selector Bar */}
      <section className="rounded-xl border border-white/[0.08] bg-[#12151C] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-white">
              Seleziona due scene da confrontare
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Confronta bande Log-Mel, centroide, dinamica RMS e tag tra scene diverse o versioni della stessa sequenza.
            </p>
          </div>
          <button
            type="button"
            onClick={handleSelectMostSimilar}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-[#0B0D11] hover:bg-[#1D222E] border border-white/[0.1] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#E55A2B]" />
            Coppia più affine
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] items-end gap-3">
          <div>
            <label className="flex items-center gap-2 text-xs font-medium text-slate-300 mb-1.5">
              <span className="w-2.5 h-0.5 bg-[#E55A2B] inline-block" />
              Scena A (riferimento)
            </label>
            <select
              value={sceneA.id}
              onChange={(e) => onChangeSceneA(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm bg-[#0B0D11] border border-white/[0.1] rounded-lg text-white focus:outline-none focus:border-[#E55A2B]"
            >
              {scenes.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title} ({s.year}) — {s.sceneTitle} [{s.timecode}]
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={onSwap}
            title="Inverti Scena A e Scena B"
            aria-label="Inverti Scena A e Scena B"
            className="inline-flex items-center justify-center p-2.5 text-slate-300 hover:text-white bg-[#0B0D11] hover:bg-[#1D222E] border border-white/[0.1] rounded-lg transition-colors cursor-pointer self-center md:self-end"
          >
            <ArrowLeftRight className="w-4 h-4" />
          </button>

          <div>
            <label className="flex items-center gap-2 text-xs font-medium text-slate-300 mb-1.5">
              <span className="w-2.5 h-0.5 bg-[#38BDF8] inline-block" />
              Scena B (confronto)
            </label>
            <select
              value={sceneB.id}
              onChange={(e) => onChangeSceneB(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm bg-[#0B0D11] border border-white/[0.1] rounded-lg text-white focus:outline-none focus:border-[#38BDF8]"
            >
              {scenes.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title} ({s.year}) — {s.sceneTitle} [{s.timecode}]
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {/* KPI Similarity Strip */}
      <section className="rounded-xl border border-white/[0.08] bg-[#12151C] p-6 space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-6">
          <div>
            <div className="text-xs text-slate-400">Somiglianza spettrale</div>
            <div className="mt-1 text-2xl font-mono tabular-nums font-semibold text-[#E55A2B]">
              {metrics.overallSpectralPct}%
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              Coseno {metrics.cosine.toFixed(3)} · r = {metrics.pearson.toFixed(2)}
            </div>
          </div>

          <div>
            <div className="text-xs text-slate-400">Scarto centroide (A − B)</div>
            <div className="mt-1 text-2xl font-mono tabular-nums font-semibold text-white">
              {formatSigned(metrics.centroidDelta, 'Hz')}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              A {sceneA.acousticProfile.spectralCentroidHz} Hz · B {sceneB.acousticProfile.spectralCentroidHz} Hz
            </div>
          </div>

          <div>
            <div className="text-xs text-slate-400">Delta dinamica RMS / STFT</div>
            <div className="mt-1 text-2xl font-mono tabular-nums font-semibold text-white">
              {formatSigned(metrics.rmsDelta, 'dB')}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              Δ Picchi {formatSigned(metrics.peaksDelta, '')} · Δ ZCR {formatSigned(metrics.zcrDelta, '')}
            </div>
          </div>

          <div>
            <div className="text-xs text-slate-400">Affinità tag condivisi</div>
            <div className="mt-1 text-2xl font-mono tabular-nums font-semibold text-white">
              {metrics.tagAffinityPct}%
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5 truncate">
              {metrics.sharedTags.length > 0
                ? metrics.sharedTags.join(' · ')
                : 'Nessun tag in comune'}
            </div>
          </div>
        </div>

        <div className="border-t border-white/[0.07]" />

        {/* Dual-Layer Spectral Comparison Chart */}
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="text-sm font-medium text-white">
                Confronto profilo 16 bande Log-Mel
              </div>
              <div className="text-xs text-slate-400">
                {similarityVerdict} ·{' '}
                <span className="font-mono tabular-nums text-slate-300">
                  {hoveredBand !== null ? 'Banda attiva' : 'Massimo scarto'}:{' '}
                  {MEL_BAND_LABELS[activeBandIdx]} (A {activeEnergyA}% · B {activeEnergyB}% · Δ{' '}
                  {activeDelta > 0 ? `+${activeDelta}` : activeDelta}%)
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1 p-1 bg-[#0B0D11] border border-white/[0.07] rounded-lg self-start">
              <button
                type="button"
                onClick={() => setChartMode('overlay')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  chartMode === 'overlay'
                    ? 'bg-[#1D222E] text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Sovrapposizione curve
              </button>
              <button
                type="button"
                onClick={() => setChartMode('delta')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  chartMode === 'delta'
                    ? 'bg-[#1D222E] text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Differenza bande (Δ)
              </button>
            </div>
          </div>

          <div className="rounded-lg bg-[#0B0D11] border border-white/[0.06] p-3 overflow-x-auto">
            <svg
              viewBox={`0 0 ${svgW} ${svgH}`}
              className="w-full min-w-[540px] h-auto block select-none"
              role="img"
              aria-label={`Confronto spettrale tra ${sceneA.title} e ${sceneB.title}`}
              onMouseLeave={() => setHoveredBand(null)}
            >
              {chartMode === 'overlay' ? (
                <>
                  {/* Horizontal grid lines */}
                  {[0, 0.25, 0.5, 0.75, 1].map((level) => {
                    const y = yForEnergy(level);
                    return (
                      <g key={level}>
                        <line
                          x1={padL}
                          y1={y}
                          x2={svgW - padR}
                          y2={y}
                          stroke="rgba(255,255,255,0.06)"
                          strokeWidth="1"
                        />
                        <text
                          x={padL - 8}
                          y={y + 3}
                          textAnchor="end"
                          fill="#64748B"
                          fontSize="9.5"
                          fontFamily="JetBrains Mono, monospace"
                        >
                          {Math.round(level * 100)}%
                        </text>
                      </g>
                    );
                  })}

                  {/* Filled areas */}
                  <path d={areaPathA} fill="#E55A2B" opacity="0.14" />
                  <path d={areaPathB} fill="#38BDF8" opacity="0.13" />

                  {/* Curves */}
                  <path
                    d={linePathA}
                    fill="none"
                    stroke="#E55A2B"
                    strokeWidth="2.2"
                    strokeLinejoin="round"
                  />
                  <path
                    d={linePathB}
                    fill="none"
                    stroke="#38BDF8"
                    strokeWidth="2.2"
                    strokeLinejoin="round"
                    strokeDasharray={sceneA.id === sceneB.id ? '5 4' : undefined}
                  />

                  {/* Active hover column guide & points */}
                  {Array.from({ length: bandCount }).map((_, i) => {
                    const cx = xForBand(i);
                    const yA = yForEnergy(bandsA[i]);
                    const yB = yForEnergy(bandsB[i]);
                    const isFocused = activeBandIdx === i;
                    const slotW = plotW / bandCount;
                    return (
                      <g key={i} onMouseEnter={() => setHoveredBand(i)} className="cursor-crosshair">
                        {isFocused && (
                          <line
                            x1={cx}
                            y1={padT}
                            x2={cx}
                            y2={padT + plotH}
                            stroke="rgba(255,255,255,0.18)"
                            strokeDasharray="3 3"
                          />
                        )}
                        <circle
                          cx={cx}
                          cy={yA}
                          r={isFocused ? 4.2 : 2.6}
                          fill="#E55A2B"
                          stroke="#0B0D11"
                          strokeWidth="1.2"
                        />
                        <circle
                          cx={cx}
                          cy={yB}
                          r={isFocused ? 4.2 : 2.6}
                          fill="#38BDF8"
                          stroke="#0B0D11"
                          strokeWidth="1.2"
                        />
                        {(i % 2 === 0 || isFocused) && (
                          <text
                            x={cx}
                            y={svgH - 10}
                            textAnchor="middle"
                            fill={isFocused ? '#F8FAFC' : '#64748B'}
                            fontSize="9"
                            fontFamily="JetBrains Mono, monospace"
                          >
                            {MEL_BAND_LABELS[i]}
                          </text>
                        )}
                        <rect
                          x={cx - slotW / 2}
                          y={padT}
                          width={slotW}
                          height={plotH + padB}
                          fill="transparent"
                        />
                      </g>
                    );
                  })}
                </>
              ) : (
                <>
                  {/* Diverging delta chart (A - B), centered at 0 */}
                  {[-0.5, -0.25, 0, 0.25, 0.5].map((val) => {
                    const y = padT + (0.5 - val) * plotH;
                    return (
                      <g key={val}>
                        <line
                          x1={padL}
                          y1={y}
                          x2={svgW - padR}
                          y2={y}
                          stroke={val === 0 ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.06)'}
                          strokeWidth={val === 0 ? '1.2' : '1'}
                        />
                        <text
                          x={padL - 8}
                          y={y + 3}
                          textAnchor="end"
                          fill="#64748B"
                          fontSize="9.5"
                          fontFamily="JetBrains Mono, monospace"
                        >
                          {val > 0 ? `+${Math.round(val * 100)}` : Math.round(val * 100)}%
                        </text>
                      </g>
                    );
                  })}

                  {Array.from({ length: bandCount }).map((_, i) => {
                    const slotW = plotW / bandCount;
                    const barW = Math.max(12, slotW * 0.56);
                    const x = padL + i * slotW + (slotW - barW) / 2;
                    const delta = Math.max(-0.5, Math.min(0.5, bandsA[i] - bandsB[i]));
                    const zeroY = padT + plotH / 2;
                    const barH = Math.max(2, Math.abs(delta) * plotH);
                    const y = delta >= 0 ? zeroY - barH : zeroY;
                    const isFocused = activeBandIdx === i;

                    return (
                      <g key={i} onMouseEnter={() => setHoveredBand(i)} className="cursor-crosshair">
                        <rect
                          x={x}
                          y={y}
                          width={barW}
                          height={barH}
                          rx="2"
                          fill={delta >= 0 ? '#E55A2B' : '#38BDF8'}
                          opacity={hoveredBand !== null && !isFocused ? 0.45 : 0.92}
                        />
                        {(i % 2 === 0 || isFocused) && (
                          <text
                            x={x + barW / 2}
                            y={svgH - 10}
                            textAnchor="middle"
                            fill={isFocused ? '#F8FAFC' : '#64748B'}
                            fontSize="9"
                            fontFamily="JetBrains Mono, monospace"
                          >
                            {MEL_BAND_LABELS[i]}
                          </text>
                        )}
                        <rect
                          x={padL + i * slotW}
                          y={padT}
                          width={slotW}
                          height={plotH + padB}
                          fill="transparent"
                        />
                      </g>
                    );
                  })}
                </>
              )}
            </svg>

            <div className="mt-2 pt-2 border-t border-white/[0.05] flex flex-wrap items-center justify-between gap-3 text-[11px] text-slate-400">
              <div className="flex flex-wrap items-center gap-5">
                <span className="inline-flex items-center gap-2">
                  <span className="w-3 h-0.5 bg-[#E55A2B] inline-block" />
                  <span className="text-slate-200 font-medium">A:</span> {sceneA.title} — {sceneA.sceneTitle}
                </span>
                <span className="inline-flex items-center gap-2">
                  <span className="w-3 h-0.5 bg-[#38BDF8] inline-block" />
                  <span className="text-slate-200 font-medium">B:</span> {sceneB.title} — {sceneB.sceneTitle}
                </span>
              </div>
              <span className="font-mono tabular-nums text-slate-500">
                {chartMode === 'delta'
                  ? 'Sopra 0 = più energia in Scena A · Sotto 0 = più energia in Scena B'
                  : 'Energia normalizzata 16 bande Log-Mel (80 Hz – 12 kHz)'}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Side-by-Side Scene Inspection Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {(
          [
            { slot: 'A', scene: sceneA, other: sceneB, accent: '#E55A2B' },
            { slot: 'B', scene: sceneB, other: sceneA, accent: '#38BDF8' },
          ] as const
        ).map(({ slot, scene, other, accent }) => (
          <article
            key={`${slot}-${scene.id}`}
            className="rounded-xl border border-white/[0.08] bg-[#12151C] overflow-hidden flex flex-col"
          >
            <div className="h-1 w-full" style={{ backgroundColor: accent }} />

            <div className="p-5 space-y-5 flex-1 flex flex-col">
              {/* Header */}
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
                    <span style={{ color: accent }} className="font-semibold">
                      Scena {slot}
                    </span>{' '}
                    · {scene.mediaType} · {scene.year}
                    {scene.seasonEpisode ? ` · ${scene.seasonEpisode}` : ''}
                  </div>
                  <h3 className="text-lg font-semibold text-white mt-0.5 truncate">
                    {scene.title}
                  </h3>
                  <p className="text-sm text-slate-300 truncate">{scene.sceneTitle}</p>
                </div>
                <div className="text-right font-mono tabular-nums shrink-0">
                  <div className="text-xs font-semibold text-white">{scene.timecode}</div>
                  <div className="text-[11px] text-slate-500">/ {scene.runtimeTotal}</div>
                </div>
              </div>

              {/* 16:9 Scene Preview */}
              <ScenePreviewFrame
                scene={scene}
                isGenerating={generatingPreviewId === scene.id}
                onGenerate={() => onGeneratePreview(scene.id)}
              />

              {/* Synchronized Acoustic Metrics Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 py-3 border-y border-white/[0.07] text-xs">
                <div>
                  <div className="text-[11px] text-slate-500">Centroide</div>
                  <div className="font-mono tabular-nums text-white font-medium mt-0.5">
                    {scene.acousticProfile.spectralCentroidHz} Hz
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">RMS medio</div>
                  <div className="font-mono tabular-nums text-white font-medium mt-0.5">
                    {scene.acousticProfile.rmsDb} dB
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">ZCR</div>
                  <div className="font-mono tabular-nums text-white font-medium mt-0.5">
                    {scene.acousticProfile.zeroCrossingRate.toFixed(3)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Picchi STFT</div>
                  <div className="font-mono tabular-nums text-white font-medium mt-0.5">
                    {scene.acousticProfile.constellationPeaks}
                  </div>
                </div>
              </div>

              {/* Metadata & Tags (shared tags highlighted) */}
              <div className="space-y-2 text-xs">
                <div className="text-slate-400">
                  Regia: <span className="text-slate-200">{scene.directorOrCreator}</span> · Lingua:{' '}
                  <span className="text-slate-200">{scene.language}</span> · Genere:{' '}
                  <span className="text-slate-200">{scene.genre}</span>
                </div>

                <div className="text-slate-400">
                  Tag:{' '}
                  {(scene.tags ?? []).length > 0 ? (
                    (scene.tags ?? []).map((tag, idx) => {
                      const isShared = sharedTagSet.has(tag.toLowerCase());
                      return (
                        <span key={tag}>
                          {idx > 0 && <span className="text-slate-600"> · </span>}
                          <span
                            className={isShared ? 'text-white font-medium' : 'text-slate-400'}
                          >
                            {tag}
                          </span>
                        </span>
                      );
                    })
                  ) : (
                    <span className="text-slate-500">—</span>
                  )}
                </div>

                <p className="text-slate-300 leading-relaxed pt-1">
                  {scene.dialogueIt}
                </p>
              </div>

              {/* Timeline position & vector preview */}
              <div className="mt-auto pt-3 border-t border-white/[0.06] space-y-2">
                <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono tabular-nums">
                  <span>Posizione sequenza: {scene.progressPercent}%</span>
                  <span>
                    Durata campione: {scene.acousticProfile.durationSec}s ·{' '}
                    {Math.round(scene.acousticProfile.sampleRate / 1000)} kHz
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-[#0B0D11] overflow-hidden">
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${Math.max(3, Math.min(100, scene.progressPercent))}%`,
                      backgroundColor: accent,
                    }}
                  />
                </div>
                {scene.id !== other.id && (
                  <div className="font-mono tabular-nums text-[10.5px] text-slate-500 truncate">
                    Embedding ({scene.vectorDims}D):{' '}
                    {scene.vectorPreview.length > 0
                      ? `[${scene.vectorPreview.slice(0, 6).map((v) => v.toFixed(3)).join(', ')}, ...]`
                      : 'Disponibile alla prima query ANN'}
                  </div>
                )}
              </div>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}

import { useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import type { AcousticProfile } from '../types';

interface D3SpectrogramProps {
  analyser: AnalyserNode | null;
  isRecording: boolean;
  isAnalyzing: boolean;
  acousticProfile: AcousticProfile | null;
}

type ColorPalette = 'inferno' | 'magma' | 'cividis';

interface PeakPoint {
  col: number;
  freqHz: number;
  magnitude: number;
}

interface CentroidPoint {
  col: number;
  freqHz: number;
}

const MEL_BAND_FREQS = [
  85, 130, 190, 270, 370, 500, 660, 860, 1120, 1450, 1880, 2420, 3120, 4020, 5200, 6800,
];

const MARGIN = { top: 14, right: 54, bottom: 26, left: 48 };
const TOTAL_HEIGHT = 224;
const MAX_COLS = 110;
const FREQ_ROWS = 48;
const MIN_FREQ = 80;
const MAX_FREQ = 8000;

function getInterpolator(palette: ColorPalette): (t: number) => string {
  switch (palette) {
    case 'magma':
      return d3.interpolateMagma;
    case 'cividis':
      return d3.interpolateCividis;
    case 'inferno':
    default:
      return d3.interpolateInferno;
  }
}

function formatHz(hz: number): string {
  if (hz >= 1000) {
    const k = hz / 1000;
    return `${Number.isInteger(k) ? k : k.toFixed(1)}k`;
  }
  return `${Math.round(hz)}`;
}

export function D3Spectrogram({
  analyser,
  isRecording,
  isAnalyzing,
  acousticProfile,
}: D3SpectrogramProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const [width, setWidth] = useState(640);
  const [palette, setPalette] = useState<ColorPalette>('inferno');
  const [showOverlay, setShowOverlay] = useState(true);
  const [hoverReadout, setHoverReadout] = useState<{
    label: string;
    value: string;
  } | null>(null);

  const historyRef = useRef<Float32Array[]>([]);
  const peaksRef = useRef<PeakPoint[]>([]);
  const centroidsRef = useRef<CentroidPoint[]>([]);

  // Precompute 256-entry RGB lookup table from D3 sequential interpolator for 60fps canvas rendering
  const colorLut = useMemo(() => {
    const interp = getInterpolator(palette);
    const lut: Array<[number, number, number]> = [];
    for (let i = 0; i < 256; i++) {
      const c = d3.rgb(interp(i / 255));
      lut.push([c.r, c.g, c.b]);
    }
    return lut;
  }, [palette]);

  // Responsive container width measurement
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateSize = () => {
      const nextW = Math.max(300, Math.floor(el.getBoundingClientRect().width));
      setWidth(nextW);
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const innerW = Math.max(120, width - MARGIN.left - MARGIN.right);
  const innerH = TOTAL_HEIGHT - MARGIN.top - MARGIN.bottom;

  // Render D3 axes, color legend, and live/static data layers
  useEffect(() => {
    const svgEl = svgRef.current;
    const canvasEl = canvasRef.current;
    if (!svgEl || !canvasEl) return;

    const svg = d3.select(svgEl);
    svg.selectAll('*').remove();

    const g = svg
      .append('g')
      .attr('transform', `translate(${MARGIN.left},${MARGIN.top})`);

    const yScale = d3.scaleLog().domain([MIN_FREQ, MAX_FREQ]).range([innerH, 0]).clamp(true);
    const xLiveScale = d3.scaleLinear().domain([-6, 0]).range([0, innerW]);

    // Frequency Y axis (logarithmic Hz scale)
    const yAxis = d3
      .axisLeft(yScale)
      .tickValues([100, 250, 500, 1000, 2000, 4000, 8000])
      .tickFormat((d) => formatHz(Number(d)))
      .tickSize(-innerW)
      .tickPadding(8);

    const yAxisG = g.append('g').call(yAxis);
    yAxisG.select('.domain').attr('stroke', 'rgba(255,255,255,0.12)');
    yAxisG.selectAll('.tick line').attr('stroke', 'rgba(255,255,255,0.05)');
    yAxisG
      .selectAll('.tick text')
      .attr('fill', '#64748B')
      .attr('font-family', '"JetBrains Mono", monospace')
      .attr('font-size', '10px');

    // Vertical D3 Color Scale Legend (right gutter)
    const defs = svg.append('defs');
    const gradId = `d3-spec-grad-${palette}`;
    const lg = defs
      .append('linearGradient')
      .attr('id', gradId)
      .attr('x1', '0%')
      .attr('y1', '100%')
      .attr('x2', '0%')
      .attr('y2', '0%');
    const interp = getInterpolator(palette);
    for (let s = 0; s <= 10; s++) {
      const t = s / 10;
      lg.append('stop').attr('offset', `${t * 100}%`).attr('stop-color', interp(t));
    }

    const legendX = innerW + 12;
    g.append('rect')
      .attr('x', legendX)
      .attr('y', 0)
      .attr('width', 8)
      .attr('height', innerH)
      .attr('rx', 2)
      .attr('fill', `url(#${gradId})`);

    const dbScale = d3.scaleLinear().domain([-80, 0]).range([innerH, 0]);
    const dbAxis = d3.axisRight(dbScale).tickValues([-80, -40, 0]).tickFormat((d) => `${d}`).tickSize(3);
    const dbG = g.append('g').attr('transform', `translate(${legendX + 8},0)`).call(dbAxis);
    dbG.select('.domain').remove();
    dbG.selectAll('.tick line').attr('stroke', 'rgba(255,255,255,0.15)');
    dbG
      .selectAll('.tick text')
      .attr('fill', '#64748B')
      .attr('font-family', '"JetBrains Mono", monospace')
      .attr('font-size', '9px');

    // Clear canvas helper
    const dpr = window.devicePixelRatio || 1;
    canvasEl.width = Math.max(1, Math.floor(innerW * dpr));
    canvasEl.height = Math.max(1, Math.floor(innerH * dpr));
    const ctx = canvasEl.getContext('2d');

    if (isRecording && analyser && ctx) {
      // Bottom time axis for live scrolling spectrogram
      const xAxis = d3
        .axisBottom(xLiveScale)
        .ticks(6)
        .tickFormat((d) => (Number(d) === 0 ? 'ora' : `${d}s`))
        .tickSize(4);
      const xAxisG = g.append('g').attr('transform', `translate(0,${innerH})`).call(xAxis);
      xAxisG.select('.domain').attr('stroke', 'rgba(255,255,255,0.12)');
      xAxisG.selectAll('.tick line').attr('stroke', 'rgba(255,255,255,0.12)');
      xAxisG
        .selectAll('.tick text')
        .attr('fill', '#64748B')
        .attr('font-family', '"JetBrains Mono", monospace')
        .attr('font-size', '10px');

      const centroidPath = g
        .append('path')
        .attr('fill', 'none')
        .attr('stroke', '#F8FAFC')
        .attr('stroke-width', 1.5)
        .attr('stroke-opacity', 0.85);

      const peaksGroup = g.append('g').attr('class', 'd3-peaks-layer');

      const colToX = d3.scaleLinear().domain([0, MAX_COLS - 1]).range([0, innerW]);
      const centroidLine = d3
        .line<CentroidPoint>()
        .x((d) => colToX(d.col))
        .y((d) => yScale(Math.max(MIN_FREQ, Math.min(MAX_FREQ, d.freqHz))))
        .curve(d3.curveMonotoneX);

      historyRef.current = [];
      peaksRef.current = [];
      centroidsRef.current = [];

      const freqBins = new Uint8Array(analyser.frequencyBinCount);
      const sampleRate = analyser.context.sampleRate || 44100;
      const nyquist = sampleRate / 2;

      // Map each vertical row (0..FREQ_ROWS-1) logarithmically to FFT bin range
      const rowBinRanges: Array<[number, number, number]> = [];
      for (let r = 0; r < FREQ_ROWS; r++) {
        const f0 = MIN_FREQ * Math.pow(MAX_FREQ / MIN_FREQ, r / FREQ_ROWS);
        const f1 = MIN_FREQ * Math.pow(MAX_FREQ / MIN_FREQ, (r + 1) / FREQ_ROWS);
        const b0 = Math.max(1, Math.floor((f0 / nyquist) * freqBins.length));
        const b1 = Math.max(b0 + 1, Math.min(freqBins.length, Math.ceil((f1 / nyquist) * freqBins.length)));
        rowBinRanges.push([b0, b1, (f0 + f1) * 0.5]);
      }

      let rafId = 0;
      let frameTick = 0;

      const renderFrame = () => {
        analyser.getByteFrequencyData(freqBins);
        frameTick++;

        // Push a new spectrogram column every 2 animation frames (~30 columns/sec => ~3.6-6s window)
        if (frameTick % 2 === 0) {
          const col = new Float32Array(FREQ_ROWS);
          let colSum = 0;
          let weightedFreq = 0;
          let totalWeight = 1e-6;

          for (let r = 0; r < FREQ_ROWS; r++) {
            const [b0, b1, fMid] = rowBinRanges[r];
            let sum = 0;
            for (let b = b0; b < b1; b++) {
              sum += freqBins[b] / 255;
            }
            const val = sum / Math.max(1, b1 - b0);
            col[r] = val;
            colSum += val;
            weightedFreq += val * fMid;
            totalWeight += val;
          }

          const colMean = colSum / FREQ_ROWS;
          historyRef.current.push(col);
          if (historyRef.current.length > MAX_COLS) {
            historyRef.current.shift();
            peaksRef.current = peaksRef.current
              .map((p) => ({ ...p, col: p.col - 1 }))
              .filter((p) => p.col >= 0);
            centroidsRef.current = centroidsRef.current
              .map((c) => ({ ...c, col: c.col - 1 }))
              .filter((c) => c.col >= 0);
          }

          const colIdx = historyRef.current.length - 1;
          const centroidHz = weightedFreq / totalWeight;
          if (colMean > 0.03) {
            centroidsRef.current.push({ col: colIdx, freqHz: centroidHz });
          }

          // Detect local spectral peaks (constellation anchors)
          for (let r = 2; r < FREQ_ROWS - 2; r++) {
            if (
              col[r] > col[r - 1] &&
              col[r] > col[r + 1] &&
              col[r] > colMean * 1.65 &&
              col[r] > 0.3
            ) {
              peaksRef.current.push({
                col: colIdx,
                freqHz: rowBinRanges[r][2],
                magnitude: col[r],
              });
            }
          }

          // Draw scrolling D3-colored heatmap onto pixel-aligned canvas
          ctx.save();
          ctx.scale(dpr, dpr);
          ctx.clearRect(0, 0, innerW, innerH);

          const colW = innerW / MAX_COLS;
          const rowH = innerH / FREQ_ROWS;
          const offsetCols = MAX_COLS - historyRef.current.length;

          for (let c = 0; c < historyRef.current.length; c++) {
            const dataCol = historyRef.current[c];
            const x = (offsetCols + c) * colW;
            for (let r = 0; r < FREQ_ROWS; r++) {
              const v = dataCol[r];
              if (v < 0.03) continue;
              const lutIdx = Math.min(255, Math.max(0, Math.floor(Math.pow(v, 0.85) * 255)));
              const [red, green, blue] = colorLut[lutIdx];
              ctx.fillStyle = `rgb(${red},${green},${blue})`;
              const y = innerH - (r + 1) * rowH;
              ctx.fillRect(x, y, Math.ceil(colW) + 0.5, Math.ceil(rowH) + 0.5);
            }
          }
          ctx.restore();

          // Update D3 SVG overlay (Spectral Centroid line + Constellation peaks)
          if (showOverlay) {
            const shiftedCentroids = centroidsRef.current.map((c) => ({
              ...c,
              col: offsetCols + c.col,
            }));
            centroidPath.attr('d', centroidLine(shiftedCentroids) || '');

            const shiftedPeaks = peaksRef.current.slice(-60).map((p) => ({
              ...p,
              col: offsetCols + p.col,
            }));
            peaksGroup
              .selectAll<SVGCircleElement, PeakPoint>('circle')
              .data(shiftedPeaks)
              .join('circle')
              .attr('cx', (d) => colToX(d.col))
              .attr('cy', (d) => yScale(Math.max(MIN_FREQ, Math.min(MAX_FREQ, d.freqHz))))
              .attr('r', 2.4)
              .attr('fill', '#FDBA74')
              .attr('stroke', '#0B0D11')
              .attr('stroke-width', 0.8);
          } else {
            centroidPath.attr('d', '');
            peaksGroup.selectAll('circle').remove();
          }
        }

        rafId = requestAnimationFrame(renderFrame);
      };

      rafId = requestAnimationFrame(renderFrame);
      return () => cancelAnimationFrame(rafId);
    }

    // Static / Analyzed / Processing state rendered directly via D3.js
    if (ctx) {
      ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);
    }

    const xBandScale = d3
      .scaleBand<number>()
      .domain(MEL_BAND_FREQS)
      .range([0, innerW])
      .padding(0.24);

    const xBandAxis = d3
      .axisBottom(xBandScale)
      .tickValues([85, 270, 660, 1450, 3120, 6800])
      .tickFormat((d) => `${formatHz(Number(d))} Hz`)
      .tickSize(4);

    const xBandG = g.append('g').attr('transform', `translate(0,${innerH})`).call(xBandAxis);
    xBandG.select('.domain').attr('stroke', 'rgba(255,255,255,0.12)');
    xBandG.selectAll('.tick line').attr('stroke', 'rgba(255,255,255,0.12)');
    xBandG
      .selectAll('.tick text')
      .attr('fill', '#64748B')
      .attr('font-family', '"JetBrains Mono", monospace')
      .attr('font-size', '10px');

    if (acousticProfile && acousticProfile.dominantBands.length === MEL_BAND_FREQS.length) {
      const bandData = MEL_BAND_FREQS.map((freq, idx) => ({
        freq,
        energy: acousticProfile.dominantBands[idx],
        db: Math.round(-72 + acousticProfile.dominantBands[idx] * 66),
      }));

      const energyY = d3.scaleLinear().domain([0, 1]).range([innerH, 0]);

      // D3 Heatmap-colored Mel bars
      g.selectAll<SVGRectElement, (typeof bandData)[number]>('rect.mel-bar')
        .data(bandData)
        .join('rect')
        .attr('class', 'mel-bar')
        .attr('x', (d) => xBandScale(d.freq) ?? 0)
        .attr('y', (d) => energyY(d.energy))
        .attr('width', xBandScale.bandwidth())
        .attr('height', (d) => Math.max(3, innerH - energyY(d.energy)))
        .attr('rx', 2)
        .attr('fill', (d) => interp(Math.max(0.18, d.energy * 0.92)))
        .attr('fill-opacity', 0.85)
        .style('cursor', 'crosshair')
        .on('mouseenter', function (_event, d) {
          d3.select(this).attr('fill-opacity', 1).attr('stroke', '#F8FAFC').attr('stroke-width', 1);
          setHoverReadout({
            label: `Banda ${formatHz(d.freq)} Hz`,
            value: `${Math.round(d.energy * 100)}% · ${d.db} dB`,
          });
        })
        .on('mouseleave', function () {
          d3.select(this).attr('fill-opacity', 0.85).attr('stroke', 'none');
          setHoverReadout(null);
        });

      // D3 smooth spectral envelope curve + peak constellation dots
      if (showOverlay) {
        const envLine = d3
          .line<(typeof bandData)[number]>()
          .x((d) => (xBandScale(d.freq) ?? 0) + xBandScale.bandwidth() / 2)
          .y((d) => energyY(d.energy))
          .curve(d3.curveCatmullRom.alpha(0.5));

        g.append('path')
          .datum(bandData)
          .attr('fill', 'none')
          .attr('stroke', 'rgba(248, 250, 252, 0.72)')
          .attr('stroke-width', 1.4)
          .attr('pointer-events', 'none')
          .attr('d', envLine);

        const peakBands = bandData.filter((d) => d.energy >= 0.66);
        g.selectAll<SVGCircleElement, (typeof bandData)[number]>('circle.mel-peak')
          .data(peakBands)
          .join('circle')
          .attr('class', 'mel-peak')
          .attr('cx', (d) => (xBandScale(d.freq) ?? 0) + xBandScale.bandwidth() / 2)
          .attr('cy', (d) => energyY(d.energy) - 6)
          .attr('r', 3)
          .attr('fill', '#FDBA74')
          .attr('stroke', '#0B0D11')
          .attr('stroke-width', 1)
          .attr('pointer-events', 'none');

        // Vertical marker for extracted spectral centroid
        const closestBand = MEL_BAND_FREQS.reduce((prev, curr) =>
          Math.abs(curr - acousticProfile.spectralCentroidHz) <
          Math.abs(prev - acousticProfile.spectralCentroidHz)
            ? curr
            : prev
        );
        const cx = (xBandScale(closestBand) ?? 0) + xBandScale.bandwidth() / 2;
        g.append('line')
          .attr('x1', cx)
          .attr('x2', cx)
          .attr('y1', 0)
          .attr('y2', innerH)
          .attr('stroke', '#E55A2B')
          .attr('stroke-dasharray', '4 3')
          .attr('stroke-width', 1.2)
          .attr('pointer-events', 'none');
      }
    } else if (isAnalyzing) {
      // Animated D3 scanning wave while server pipeline processes dialogue/audio
      const scanSamples = d3.range(0, 40).map((i) => ({
        i,
        x: (i / 39) * innerW,
      }));
      const scanPath = g
        .append('path')
        .attr('fill', 'none')
        .attr('stroke', '#E55A2B')
        .attr('stroke-width', 1.8);

      let phase = 0;
      let rafId = 0;
      const animateScan = () => {
        phase += 0.12;
        const lineGen = d3
          .line<{ i: number; x: number }>()
          .x((d) => d.x)
          .y(
            (d) =>
              innerH * 0.5 +
              Math.sin(d.i * 0.42 + phase) * (innerH * 0.22) * Math.cos(d.i * 0.13 - phase * 0.4)
          )
          .curve(d3.curveCatmullRom);
        scanPath.attr('d', lineGen(scanSamples) || '');
        rafId = requestAnimationFrame(animateScan);
      };
      rafId = requestAnimationFrame(animateScan);
      return () => cancelAnimationFrame(rafId);
    } else {
      // Idle quiet baseline reference curve
      g.append('line')
        .attr('x1', 0)
        .attr('x2', innerW)
        .attr('y1', innerH * 0.5)
        .attr('y2', innerH * 0.5)
        .attr('stroke', 'rgba(148,163,184,0.22)')
        .attr('stroke-dasharray', '3 4');

      g.append('text')
        .attr('x', innerW / 2)
        .attr('y', innerH * 0.5 - 10)
        .attr('text-anchor', 'middle')
        .attr('fill', '#64748B')
        .attr('font-family', '"Plus Jakarta Sans", sans-serif')
        .attr('font-size', '12px')
        .text('Avvia il microfono o carica una clip per lo spettrogramma D3 in tempo reale');
    }
  }, [analyser, isRecording, isAnalyzing, acousticProfile, innerW, innerH, colorLut, palette, showOverlay]);

  return (
    <div className="space-y-2.5">
      {/* Compact D3 Spectrogram Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-medium text-slate-200 whitespace-nowrap">
            Spettrogramma D3.js
          </span>
          <span className="text-slate-600" aria-hidden="true">·</span>
          <span className="font-mono tabular-nums text-[11px] text-slate-400 truncate">
            {hoverReadout
              ? `${hoverReadout.label}: ${hoverReadout.value}`
              : isRecording
                ? 'Live STFT 2048 FFT · Scala logaritmica Hz'
                : isAnalyzing
                  ? 'Analisi spettrale e vettoriale in corso'
                  : acousticProfile
                    ? `16 bande Log-Mel · Centroide ${acousticProfile.spectralCentroidHz} Hz`
                    : '80 Hz – 8 kHz · Scala dB'}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowOverlay((prev) => !prev)}
            className={`px-2 py-1 text-[11px] font-medium rounded border transition-colors whitespace-nowrap cursor-pointer ${
              showOverlay
                ? 'bg-[#1D222E] border-white/[0.14] text-white'
                : 'bg-[#0B0D11] border-white/[0.07] text-slate-400 hover:text-slate-200'
            }`}
          >
            Picchi e centroide
          </button>

          <div className="flex items-center p-0.5 bg-[#0B0D11] border border-white/[0.07] rounded">
            {(['inferno', 'magma', 'cividis'] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPalette(p)}
                className={`px-2 py-0.5 text-[11px] capitalize rounded-sm transition-colors whitespace-nowrap cursor-pointer ${
                  palette === p
                    ? 'bg-[#1D222E] text-white font-medium'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {p}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Layered Canvas (D3 color-mapped heatmap) + D3 SVG (log axes, centroid line, peaks, dB legend) */}
      <div
        ref={containerRef}
        className="relative w-full rounded-lg bg-[#0D1016] border border-white/[0.08] overflow-hidden"
        style={{ height: TOTAL_HEIGHT }}
      >
        <canvas
          ref={canvasRef}
          className="absolute pointer-events-none"
          style={{
            left: MARGIN.left,
            top: MARGIN.top,
            width: innerW,
            height: innerH,
          }}
        />
        <svg
          ref={svgRef}
          width={width}
          height={TOTAL_HEIGHT}
          className="relative z-10 block w-full h-full"
          role="img"
          aria-label="Spettrogramma audio interattivo D3.js"
        />
      </div>
    </div>
  );
}

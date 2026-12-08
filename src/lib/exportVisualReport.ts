import type { RecognitionResult } from '../types';

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function csvEscape(val: string | number | boolean | null | undefined): string {
  const s = val == null ? '' : String(val);
  if (/[",\n\r;]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function getConfidenceTier(matched: boolean, confidence: number): {
  label: string;
  color: string;
} {
  if (!matched || confidence < 45) {
    return { label: 'Incerta', color: '#EF4444' };
  }
  if (confidence >= 78) {
    return { label: 'Verificata', color: '#22C55E' };
  }
  return { label: 'Probabile', color: '#F59E0B' };
}

export function formatIsoDateIt(iso: string): string {
  try {
    return new Intl.DateTimeFormat('it-IT', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function exportResultsToCsv(items: RecognitionResult[], filenamePrefix = 'cinescan-esportazione') {
  const headers = [
    'Data_Ora',
    'Stato_Match',
    'Livello_Confidenza',
    'Confidenza_Pct',
    'Titolo',
    'Titolo_Originale',
    'Formato',
    'Anno',
    'Stagione_Episodio',
    'Scena',
    'Timecode',
    'Durata_Totale',
    'Sorgente',
    'Lingua',
    'Top_Coseno',
    'Top_Score_Ibrido_Pct',
    'Centroide_Hz',
    'Latenza_Totale_ms',
    'Dialogo_Rilevato',
  ];

  const rows = items.map((item) => {
    const tier = getConfidenceTier(item.matched, item.confidence).label;
    const topMatch = item.vectorMatches[0];
    return [
      formatIsoDateIt(item.timestamp),
      item.matched ? 'Identificato' : 'Non identificato',
      tier,
      item.confidence,
      item.title,
      item.originalTitle,
      item.mediaType,
      item.year || '',
      item.seasonEpisode,
      item.sceneTitle,
      item.estimatedTimecode,
      item.runtimeTotal,
      item.inputMode,
      item.languageDetected,
      topMatch ? topMatch.cosineSimilarity.toFixed(4) : '',
      topMatch ? (topMatch.hybridScore * 100).toFixed(1) : '',
      item.acousticSignature ? item.acousticSignature.spectralCentroidHz : '',
      item.processingMs.total,
      item.transcribedDialogue,
    ]
      .map(csvEscape)
      .join(',');
  });

  // UTF-8 BOM for proper Italian character rendering in Excel/Numbers
  const csv = '\uFEFF' + [headers.join(','), ...rows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const stamp = new Date().toISOString().slice(0, 10);
  triggerDownload(blob, `${filenamePrefix}-${stamp}.csv`);
}

export interface JsonExportMeta {
  dateFrom?: string;
  dateTo?: string;
  minConfidence?: number;
  scope?: 'filtered' | 'full' | 'single';
}

export function buildRecognitionHistoryJson(
  items: RecognitionResult[],
  meta: JsonExportMeta = {}
): string {
  const avgConfidence =
    items.length > 0
      ? Number((items.reduce((acc, i) => acc + i.confidence, 0) / items.length).toFixed(1))
      : 0;
  const matchedCount = items.filter((i) => i.matched).length;

  const payload = {
    schemaVersion: '1.0',
    application: 'Cinescan',
    exportedAt: new Date().toISOString(),
    scope: meta.scope ?? 'full',
    filters: {
      dateFrom: meta.dateFrom || null,
      dateTo: meta.dateTo || null,
      minConfidence: meta.minConfidence ?? 0,
    },
    summary: {
      totalScans: items.length,
      matchedScans: matchedCount,
      matchRatePct: items.length > 0 ? Number(((matchedCount / items.length) * 100).toFixed(1)) : 0,
      averageConfidencePct: avgConfidence,
    },
    records: items,
  };

  return JSON.stringify(payload, null, 2);
}

export function exportResultsToJson(
  items: RecognitionResult[],
  meta: JsonExportMeta = {},
  filenamePrefix = 'cinescan-storico-scene'
) {
  const jsonText = buildRecognitionHistoryJson(items, meta);
  const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8;' });
  const stamp = new Date().toISOString().slice(0, 10);
  triggerDownload(blob, `${filenamePrefix}-${stamp}.json`);
}

export function parseImportedHistoryJson(rawText: string): RecognitionResult[] {
  const parsed = JSON.parse(rawText);
  const list = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.records)
      ? parsed.records
      : null;

  if (!list) {
    throw new Error('Formato JSON non riconosciuto: atteso un archivio esportato da Cinescan.');
  }

  const valid = list.filter(
    (item: unknown): item is RecognitionResult =>
      Boolean(
        item &&
          typeof item === 'object' &&
          typeof (item as RecognitionResult).id === 'string' &&
          typeof (item as RecognitionResult).title === 'string' &&
          typeof (item as RecognitionResult).timestamp === 'string'
      )
  );

  if (valid.length === 0) {
    throw new Error('Nessuna scena valida trovata nel file JSON selezionato.');
  }

  return valid;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines: number
): number {
  const words = text.split(/\s+/);
  let line = '';
  let currentY = y;
  let lineCount = 0;

  for (let i = 0; i < words.length; i++) {
    const testLine = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(testLine).width > maxWidth && line) {
      lineCount++;
      if (lineCount >= maxLines) {
        ctx.fillText(line.slice(0, Math.max(0, line.length - 3)) + '...', x, currentY);
        return currentY + lineHeight;
      }
      ctx.fillText(line, x, currentY);
      line = words[i];
      currentY += lineHeight;
    } else {
      line = testLine;
    }
  }
  if (line) {
    ctx.fillText(line, x, currentY);
    currentY += lineHeight;
  }
  return currentY;
}

/**
 * Generates and downloads a high-resolution PNG visual confidence report card
 * for a single recognized movie/TV scene.
 */
export function exportSingleResultVisualPng(result: RecognitionResult) {
  const width = 1200;
  const height = 680;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Background
  ctx.fillStyle = '#0B0D11';
  ctx.fillRect(0, 0, width, height);

  // Main surface panel
  drawRoundedRect(ctx, 36, 36, width - 72, height - 72, 16);
  ctx.fillStyle = '#12151C';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.09)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Header
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 22px "Bricolage Grotesque", system-ui, sans-serif';
  ctx.fillText('Cinescan', 72, 86);

  ctx.fillStyle = '#94A3B8';
  ctx.font = '400 14px "JetBrains Mono", monospace';
  const dateText = `Scheda confidenza visiva · ${formatIsoDateIt(result.timestamp)}`;
  const dateWidth = ctx.measureText(dateText).width;
  ctx.fillText(dateText, width - 72 - dateWidth, 84);

  // Hairline divider
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.beginPath();
  ctx.moveTo(72, 108);
  ctx.lineTo(width - 72, 108);
  ctx.stroke();

  // Left side: Movie & Scene details
  const metaParts = [
    result.mediaType,
    result.year ? String(result.year) : '',
    result.directorOrCreator,
    result.seasonEpisode,
  ].filter(Boolean);
  ctx.fillStyle = '#94A3B8';
  ctx.font = '500 14px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(metaParts.join(' · '), 72, 148);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 40px "Bricolage Grotesque", system-ui, sans-serif';
  ctx.fillText(result.title.slice(0, 34), 72, 198);

  ctx.fillStyle = '#E55A2B';
  ctx.font = '600 16px "JetBrains Mono", monospace';
  ctx.fillText(`${result.estimatedTimecode}  /  ${result.runtimeTotal || '—'}`, 72, 236);

  ctx.fillStyle = '#E2E8F0';
  ctx.font = '600 18px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(result.sceneTitle.slice(0, 56), 72, 274);

  // Scrubber timeline bar
  drawRoundedRect(ctx, 72, 294, 640, 8, 4);
  ctx.fillStyle = '#0B0D11';
  ctx.fill();
  drawRoundedRect(ctx, 72, 294, Math.max(16, (640 * result.progressPercent) / 100), 8, 4);
  ctx.fillStyle = '#E55A2B';
  ctx.fill();

  // Dialogue quote
  ctx.fillStyle = '#94A3B8';
  ctx.font = '500 13px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(`Dialogo rilevato · ${result.languageDetected}`, 72, 344);

  ctx.fillStyle = '#F3F4F6';
  ctx.font = '400 16px "Plus Jakarta Sans", system-ui, sans-serif';
  wrapText(ctx, `“${result.transcribedDialogue}”`, 72, 372, 640, 24, 3);

  // Acoustic bands chart at bottom-left
  ctx.fillStyle = '#94A3B8';
  ctx.font = '500 13px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('Impronta spettrale Log-Mel & Vettore', 72, 474);

  const bands =
    result.acousticSignature?.dominantBands ??
    Array.from({ length: 16 }, (_, i) => 0.25 + 0.55 * Math.abs(Math.sin((i + 1) * 0.7)));
  const chartX = 72;
  const chartY = 492;
  const chartW = 640;
  const chartH = 92;

  drawRoundedRect(ctx, chartX, chartY, chartW, chartH, 8);
  ctx.fillStyle = '#0B0D11';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  ctx.stroke();

  const step = (chartW - 32) / bands.length;
  bands.forEach((v, i) => {
    const bw = Math.max(12, step * 0.54);
    const bh = Math.max(6, v * (chartH - 28));
    const bx = chartX + 16 + i * step + (step - bw) / 2;
    const by = chartY + chartH - 12 - bh;
    ctx.fillStyle = v > 0.68 ? '#E55A2B' : 'rgba(148,163,184,0.45)';
    ctx.fillRect(bx, by, bw, bh);
  });

  // Right column: Visual Confidence Gauge & Multi-factor Breakdown
  const rightX = 768;
  const tier = getConfidenceTier(result.matched, result.confidence);

  // Radial gauge
  const cx = rightX + 180;
  const cy = 248;
  const radius = 84;

  ctx.beginPath();
  ctx.arc(cx, cy, radius, Math.PI * 0.75, Math.PI * 2.25);
  ctx.strokeStyle = '#1E2430';
  ctx.lineWidth = 14;
  ctx.lineCap = 'round';
  ctx.stroke();

  const endAngle = Math.PI * 0.75 + Math.PI * 1.5 * (result.confidence / 100);
  ctx.beginPath();
  ctx.arc(cx, cy, radius, Math.PI * 0.75, endAngle);
  ctx.strokeStyle = tier.color;
  ctx.lineWidth = 14;
  ctx.lineCap = 'round';
  ctx.stroke();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 42px "JetBrains Mono", monospace';
  const pctStr = `${result.confidence}%`;
  const pctW = ctx.measureText(pctStr).width;
  ctx.fillText(pctStr, cx - pctW / 2, cy + 12);

  ctx.fillStyle = tier.color;
  ctx.font = '600 14px "Plus Jakarta Sans", system-ui, sans-serif';
  const tierW = ctx.measureText(tier.label).width;
  ctx.fillText(tier.label, cx - tierW / 2, cy + 40);

  // Multi-factor visual bars
  const topCosine = Math.round((result.vectorMatches[0]?.cosineSimilarity ?? 0) * 100);
  const topHybrid = Math.round((result.vectorMatches[0]?.hybridScore ?? 0) * 100);
  const secondHybrid = Math.round((result.vectorMatches[1]?.hybridScore ?? 0) * 100);
  const marginPct = Math.max(0, Math.min(100, (topHybrid - secondHybrid) * 3));

  const bars = [
    { label: 'Confidenza identificazione', value: result.confidence, color: tier.color },
    { label: 'Similarità vettoriale coseno', value: topCosine, color: '#E55A2B' },
    { label: 'Score ibrido (vettore + DSP)', value: topHybrid, color: '#F59E0B' },
    { label: 'Separazione dal 2° candidato', value: marginPct, color: '#38BDF8' },
  ];

  let barY = 392;
  bars.forEach((b) => {
    ctx.fillStyle = '#CBD5E1';
    ctx.font = '500 13px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(b.label, rightX, barY);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '600 13px "JetBrains Mono", monospace';
    const vStr = `${b.value}%`;
    ctx.fillText(vStr, rightX + 360 - ctx.measureText(vStr).width, barY);

    drawRoundedRect(ctx, rightX, barY + 10, 360, 8, 4);
    ctx.fillStyle = '#0B0D11';
    ctx.fill();

    drawRoundedRect(ctx, rightX, barY + 10, Math.max(8, (360 * b.value) / 100), 8, 4);
    ctx.fillStyle = b.color;
    ctx.fill();

    barY += 50;
  });

  // Footer telemetry
  ctx.fillStyle = '#64748B';
  ctx.font = '400 12px "JetBrains Mono", monospace';
  ctx.fillText(
    `Embed ${result.processingMs.embedding}ms · ANN ${result.processingMs.vectorSearch}ms · Totale ${result.processingMs.total}ms · ${result.vectorDimensionCount}D`,
    72,
    height - 54
  );

  canvas.toBlob((blob) => {
    if (!blob) return;
    const slug = result.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32);
    triggerDownload(blob, `cinescan-confidenza-${slug || 'scena'}.png`);
  }, 'image/png');
}

/**
 * Generates and downloads a high-resolution PNG visual confidence & date summary report
 * for a filtered list of recognition scans.
 */
export function exportHistoryVisualPng(items: RecognitionResult[], dateRangeLabel: string) {
  const width = 1200;
  const height = 740;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = '#0B0D11';
  ctx.fillRect(0, 0, width, height);

  drawRoundedRect(ctx, 36, 36, width - 72, height - 72, 16);
  ctx.fillStyle = '#12151C';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.09)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Header
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 24px "Bricolage Grotesque", system-ui, sans-serif';
  ctx.fillText('Cinescan · Report Visivo Confidenza & Date', 72, 88);

  ctx.fillStyle = '#94A3B8';
  ctx.font = '400 13px "JetBrains Mono", monospace';
  const rangeW = ctx.measureText(dateRangeLabel).width;
  ctx.fillText(dateRangeLabel, width - 72 - rangeW, 86);

  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.beginPath();
  ctx.moveTo(72, 110);
  ctx.lineTo(width - 72, 110);
  ctx.stroke();

  // KPI strip
  const total = items.length;
  const matched = items.filter((i) => i.matched).length;
  const avgConf = total ? Math.round(items.reduce((s, i) => s + i.confidence, 0) / total) : 0;
  const avgMs = total ? Math.round(items.reduce((s, i) => s + i.processingMs.total, 0) / total) : 0;

  const kpis = [
    { label: 'Scansioni nel periodo', val: String(total) },
    { label: 'Confidenza media', val: `${avgConf}%` },
    { label: 'Tasso di identificazione', val: total ? `${Math.round((matched / total) * 100)}%` : '0%' },
    { label: 'Latenza media pipeline', val: `${avgMs} ms` },
  ];

  kpis.forEach((k, idx) => {
    const x = 72 + idx * 270;
    ctx.fillStyle = '#94A3B8';
    ctx.font = '500 13px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(k.label, x, 148);
    ctx.fillStyle = idx === 1 ? '#E55A2B' : '#FFFFFF';
    ctx.font = '700 32px "JetBrains Mono", monospace';
    ctx.fillText(k.val, x, 188);
  });

  // Visual Confidence Timeline Bar Chart (up to 16 most recent scans)
  ctx.fillStyle = '#E2E8F0';
  ctx.font = '600 15px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('Andamento confidenza per scansione (ordine cronologico)', 72, 242);

  const chartX = 72;
  const chartY = 264;
  const chartW = width - 144;
  const chartH = 210;

  drawRoundedRect(ctx, chartX, chartY, chartW, chartH, 10);
  ctx.fillStyle = '#0B0D11';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  ctx.stroke();

  // Horizontal threshold lines (78% and 45%)
  const y78 = chartY + chartH - 36 - (chartH - 56) * 0.78;
  const y45 = chartY + chartH - 36 - (chartH - 56) * 0.45;
  ctx.setLineDash([4, 4]);
  ctx.strokeStyle = 'rgba(34,197,94,0.3)';
  ctx.beginPath();
  ctx.moveTo(chartX + 16, y78);
  ctx.lineTo(chartX + chartW - 16, y78);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(245,158,11,0.3)';
  ctx.beginPath();
  ctx.moveTo(chartX + 16, y45);
  ctx.lineTo(chartX + chartW - 16, y45);
  ctx.stroke();
  ctx.setLineDash([]);

  const recent = [...items].slice(0, 16).reverse();
  if (recent.length > 0) {
    const slotW = (chartW - 48) / recent.length;
    recent.forEach((item, idx) => {
      const tier = getConfidenceTier(item.matched, item.confidence);
      const bw = Math.min(44, Math.max(14, slotW * 0.56));
      const bh = Math.max(8, ((chartH - 56) * item.confidence) / 100);
      const bx = chartX + 24 + idx * slotW + (slotW - bw) / 2;
      const by = chartY + chartH - 36 - bh;

      drawRoundedRect(ctx, bx, by, bw, bh, 4);
      ctx.fillStyle = tier.color;
      ctx.fill();

      ctx.fillStyle = '#E2E8F0';
      ctx.font = '600 11px "JetBrains Mono", monospace';
      const vTxt = `${item.confidence}%`;
      ctx.fillText(vTxt, bx + bw / 2 - ctx.measureText(vTxt).width / 2, by - 7);

      ctx.fillStyle = '#64748B';
      ctx.font = '400 10px "JetBrains Mono", monospace';
      const d = new Date(item.timestamp);
      const dTxt = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
      ctx.fillText(dTxt, bx + bw / 2 - ctx.measureText(dTxt).width / 2, chartY + chartH - 14);
    });
  }

  // Tier Distribution & Recent Table Preview
  const verified = items.filter((i) => i.matched && i.confidence >= 78).length;
  const probable = items.filter((i) => i.matched && i.confidence >= 45 && i.confidence < 78).length;
  const uncertain = total - verified - probable;

  ctx.fillStyle = '#E2E8F0';
  ctx.font = '600 15px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('Distribuzione fasce di confidenza', 72, 518);

  const distY = 536;
  const distW = width - 144;
  drawRoundedRect(ctx, 72, distY, distW, 18, 6);
  ctx.fillStyle = '#1E2430';
  ctx.fill();

  if (total > 0) {
    let cursorX = 72;
    const segs = [
      { count: verified, color: '#22C55E', label: `Verificata ≥78% (${verified})` },
      { count: probable, color: '#F59E0B', label: `Probabile 45–77% (${probable})` },
      { count: uncertain, color: '#EF4444', label: `Incerta <45% (${uncertain})` },
    ];
    segs.forEach((seg, idx) => {
      const segW = (distW * seg.count) / total;
      if (segW > 0) {
        ctx.fillStyle = seg.color;
        ctx.fillRect(cursorX, distY, segW, 18);
        cursorX += segW;
      }
      ctx.fillStyle = seg.color;
      ctx.fillRect(72 + idx * 260, distY + 32, 10, 10);
      ctx.fillStyle = '#CBD5E1';
      ctx.font = '500 13px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(seg.label, 90 + idx * 260, distY + 41);
    });
  }

  // Footer
  ctx.fillStyle = '#64748B';
  ctx.font = '400 12px "JetBrains Mono", monospace';
  ctx.fillText(
    `Generato da Cinescan il ${formatIsoDateIt(new Date().toISOString())}`,
    72,
    height - 54
  );

  canvas.toBlob((blob) => {
    if (!blob) return;
    const stamp = new Date().toISOString().slice(0, 10);
    triggerDownload(blob, `cinescan-report-confidenza-${stamp}.png`);
  }, 'image/png');
}

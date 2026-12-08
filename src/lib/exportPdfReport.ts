import { jsPDF } from 'jspdf';
import type {
  AcousticProfile,
  CatalogScene,
  RecognitionResult,
  SceneVisualPreview,
} from '../types';
import { formatIsoDateIt, getConfidenceTier } from './exportVisualReport';

function pdfSafeText(input: string | null | undefined): string {
  if (!input) return '';
  return String(input)
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2026/g, '...')
    .replace(/\u2192/g, '->')
    .replace(/\u2190/g, '<-')
    .replace(/\u2265/g, '>=')
    .replace(/\u2264/g, '<=')
    .replace(/\u2013|\u2014/g, '-')
    .replace(/\u00B7/g, ' | ')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '');
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [15, 23, 42];
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Image load failed'));
    img.src = src;
  });
}

function drawVisualPreviewToCanvas(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  preview: SceneVisualPreview,
  timecode: string
) {
  const [bgDark, midtone, accent] = preview.palette;

  // Base vertical gradient
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, bgDark);
  sky.addColorStop(0.58, midtone);
  sky.addColorStop(1, bgDark);
  ctx.fillStyle = bgDark;
  ctx.fillRect(0, 0, w, h);
  ctx.save();
  ctx.globalAlpha = 0.65;
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();

  // Volumetric light origin
  const originMap: Record<SceneVisualPreview['lightingDirection'], [number, number]> = {
    left: [w * 0.18, h * 0.38],
    right: [w * 0.82, h * 0.38],
    top: [w * 0.5, h * 0.14],
    center: [w * 0.5, h * 0.48],
  };
  const [lx, ly] = originMap[preview.lightingDirection] ?? [w * 0.5, h * 0.45];
  const rad = ctx.createRadialGradient(lx, ly, 4, lx, ly, w * 0.62);
  rad.addColorStop(0, accent);
  rad.addColorStop(0.45, midtone);
  rad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.save();
  ctx.globalAlpha = 0.48;
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();

  const sx = w / 320;
  const sy = h / 180;
  ctx.save();
  ctx.scale(sx, sy);

  // Motif artwork
  switch (preview.motif) {
    case 'orbital': {
      ctx.fillStyle = midtone;
      ctx.globalAlpha = 0.45;
      ctx.beginPath();
      ctx.ellipse(160, 212, 195, 96, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.8;
      ctx.globalAlpha = 0.72;
      ctx.stroke();

      ctx.save();
      ctx.translate(160, 82);
      ctx.rotate((-14 * Math.PI) / 180);
      ctx.beginPath();
      ctx.ellipse(0, 0, 46, 14, 0, 0, Math.PI * 2);
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = bgDark;
      ctx.beginPath();
      ctx.arc(0, 0, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      break;
    }

    case 'noir_rain': {
      ctx.fillStyle = bgDark;
      ctx.globalAlpha = 0.88;
      ctx.beginPath();
      ctx.moveTo(0, 180);
      ctx.lineTo(0, 95);
      ctx.lineTo(28, 95);
      ctx.lineTo(28, 62);
      ctx.lineTo(58, 62);
      ctx.lineTo(58, 106);
      ctx.lineTo(82, 106);
      ctx.lineTo(82, 48);
      ctx.lineTo(116, 48);
      ctx.lineTo(116, 92);
      ctx.lineTo(152, 92);
      ctx.lineTo(152, 70);
      ctx.lineTo(190, 70);
      ctx.lineTo(190, 102);
      ctx.lineTo(222, 102);
      ctx.lineTo(222, 44);
      ctx.lineTo(264, 44);
      ctx.lineTo(264, 88);
      ctx.lineTo(294, 88);
      ctx.lineTo(294, 68);
      ctx.lineTo(320, 68);
      ctx.lineTo(320, 180);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = accent;
      ctx.globalAlpha = 0.82;
      ctx.fillRect(36, 72, 14, 3);
      ctx.fillRect(92, 60, 16, 3);
      ctx.fillRect(234, 56, 20, 4);
      break;
    }

    case 'interior_drama': {
      ctx.fillStyle = midtone;
      ctx.globalAlpha = 0.25;
      ctx.fillRect(20, 20, 92, 122);
      ctx.fillStyle = accent;
      for (let i = 0; i < 6; i++) {
        ctx.globalAlpha = 0.08 + i * 0.012;
        ctx.beginPath();
        ctx.moveTo(22, 26 + i * 16);
        ctx.lineTo(110, 26 + i * 16);
        ctx.lineTo(215, 58 + i * 18);
        ctx.lineTo(122, 58 + i * 18);
        ctx.closePath();
        ctx.fill();
      }
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = bgDark;
      ctx.fillRect(0, 138, 320, 42);
      break;
    }

    case 'epic_arena': {
      ctx.fillStyle = midtone;
      ctx.globalAlpha = 0.4;
      ctx.fillRect(0, 124, 320, 56);
      ctx.fillStyle = bgDark;
      ctx.globalAlpha = 0.72;
      for (const x of [18, 66, 114, 162, 210, 258]) {
        ctx.beginPath();
        ctx.arc(x + 18, 68, 18, Math.PI, 0);
        ctx.lineTo(x + 36, 124);
        ctx.lineTo(x, 124);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = accent;
      ctx.globalAlpha = 0.16;
      ctx.beginPath();
      ctx.moveTo(95, 0);
      ctx.lineTo(188, 0);
      ctx.lineTo(264, 180);
      ctx.lineTo(42, 180);
      ctx.closePath();
      ctx.fill();
      break;
    }

    case 'city_terrace': {
      ctx.fillStyle = bgDark;
      ctx.globalAlpha = 0.8;
      ctx.beginPath();
      ctx.moveTo(0, 145);
      ctx.lineTo(0, 126);
      ctx.lineTo(26, 126);
      ctx.lineTo(26, 98);
      ctx.lineTo(54, 98);
      ctx.lineTo(54, 114);
      ctx.lineTo(86, 114);
      ctx.lineTo(86, 84);
      ctx.lineTo(118, 84);
      ctx.lineTo(118, 110);
      ctx.lineTo(154, 110);
      ctx.lineTo(154, 78);
      ctx.lineTo(184, 78);
      ctx.lineTo(184, 108);
      ctx.lineTo(224, 108);
      ctx.lineTo(224, 90);
      ctx.lineTo(262, 90);
      ctx.lineTo(262, 116);
      ctx.lineTo(320, 116);
      ctx.lineTo(320, 145);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = midtone;
      ctx.lineWidth = 2.2;
      ctx.globalAlpha = 0.8;
      ctx.beginPath();
      ctx.moveTo(0, 136);
      ctx.lineTo(320, 136);
      ctx.stroke();
      break;
    }

    case 'retro_radio': {
      ctx.fillStyle = bgDark;
      ctx.globalAlpha = 0.6;
      ctx.fillRect(28, 24, 264, 92);
      ctx.strokeStyle = midtone;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(28, 24, 264, 92);
      ctx.beginPath();
      ctx.moveTo(160, 0);
      ctx.lineTo(160, 66);
      ctx.stroke();
      ctx.fillStyle = bgDark;
      ctx.strokeStyle = accent;
      ctx.fillRect(151, 66, 18, 28);
      ctx.strokeRect(151, 66, 18, 28);
      break;
    }

    case 'courtroom': {
      ctx.fillStyle = midtone;
      ctx.globalAlpha = 0.22;
      for (const x of [32, 84, 136, 188, 240, 292]) {
        ctx.fillRect(x - 16, 26, 32, 98);
      }
      ctx.fillStyle = accent;
      ctx.globalAlpha = 0.14;
      ctx.beginPath();
      ctx.moveTo(105, 0);
      ctx.lineTo(215, 0);
      ctx.lineTo(250, 150);
      ctx.lineTo(70, 150);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = bgDark;
      ctx.globalAlpha = 0.86;
      ctx.fillRect(0, 128, 320, 52);
      break;
    }

    case 'cinema_booth':
    default: {
      ctx.fillStyle = accent;
      ctx.globalAlpha = 0.18;
      ctx.beginPath();
      ctx.moveTo(36, 34);
      ctx.lineTo(320, 8);
      ctx.lineTo(320, 142);
      ctx.lineTo(36, 48);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = bgDark;
      ctx.globalAlpha = 0.9;
      ctx.fillRect(20, 28, 22, 26);
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(38, 41, 4, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
  }

  // Silhouettes
  const positions =
    preview.silhouetteCount === 1
      ? [{ x: 160, scale: 1.05 }]
      : preview.silhouetteCount === 2
        ? [
            { x: 112, scale: 0.98 },
            { x: 212, scale: 0.94 },
          ]
        : [
            { x: 92, scale: 0.9 },
            { x: 162, scale: 1.02 },
            { x: 230, scale: 0.88 },
          ];

  ctx.globalAlpha = 0.95;
  for (const pos of positions) {
    ctx.save();
    ctx.translate(pos.x, 180);
    ctx.scale(pos.scale, pos.scale);
    ctx.fillStyle = bgDark;
    ctx.strokeStyle = accent;
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(-26, 0);
    ctx.bezierCurveTo(-24, -28, -18, -40, -7, -45);
    ctx.bezierCurveTo(-9, -52, -7, -62, 0, -63);
    ctx.bezierCurveTo(7, -62, 9, -52, 7, -45);
    ctx.bezierCurveTo(18, -40, 24, -28, 26, 0);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 0.5;
    ctx.stroke();
    ctx.restore();
  }

  // Atmosphere
  if (preview.atmosphere === 'rain') {
    ctx.strokeStyle = accent;
    ctx.lineWidth = 0.9;
    ctx.globalAlpha = 0.36;
    for (let x = 22; x < 305; x += 28) {
      const y = (x * 7) % 90;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - 6, y + 22);
      ctx.stroke();
    }
  } else if (preview.atmosphere === 'stars') {
    ctx.fillStyle = '#F8FAFC';
    for (const [cx, cy, r] of [
      [28, 24, 1.2],
      [74, 36, 0.9],
      [116, 18, 1.3],
      [152, 42, 0.9],
      [206, 22, 1.2],
      [248, 38, 1.0],
      [292, 26, 1.1],
    ]) {
      ctx.globalAlpha = 0.78;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (preview.atmosphere === 'mist') {
    ctx.fillStyle = accent;
    ctx.globalAlpha = 0.14;
    ctx.beginPath();
    ctx.ellipse(90, 148, 110, 18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(236, 138, 108, 16, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (preview.atmosphere === 'dust') {
    ctx.fillStyle = accent;
    ctx.globalAlpha = 0.5;
    for (const [cx, cy, r] of [
      [66, 48, 1.2],
      [104, 72, 1.0],
      [138, 56, 1.4],
      [164, 92, 1.1],
      [198, 64, 1.2],
      [224, 82, 1.0],
    ]) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Cinema matte bars
  ctx.globalAlpha = 0.92;
  ctx.fillStyle = '#06070A';
  ctx.fillRect(0, 0, 320, 11);
  ctx.fillRect(0, 169, 320, 11);
  ctx.restore();

  // Bottom scrim + timecode label
  const scrim = ctx.createLinearGradient(0, h * 0.65, 0, h);
  scrim.addColorStop(0, 'rgba(0,0,0,0)');
  scrim.addColorStop(1, 'rgba(0,0,0,0.82)');
  ctx.fillStyle = scrim;
  ctx.fillRect(0, h * 0.65, w, h * 0.35);

  ctx.fillStyle = '#E2E8F0';
  ctx.font = '600 13px monospace';
  ctx.fillText(timecode || '00:00:00', w - 82, h - 14);
}

function drawAcousticFallbackToCanvas(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  label: string,
  timecode: string,
  acoustic?: AcousticProfile | null
) {
  ctx.fillStyle = '#0B0D11';
  ctx.fillRect(0, 0, w, h);

  const grad = ctx.createRadialGradient(w * 0.25, h * 0.25, 10, w * 0.5, h * 0.5, w * 0.75);
  grad.addColorStop(0, 'rgba(229, 90, 43, 0.22)');
  grad.addColorStop(1, 'rgba(11, 13, 17, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle cinema matte bars
  ctx.fillStyle = '#06070A';
  ctx.fillRect(0, 0, w, 16);
  ctx.fillRect(0, h - 16, w, 16);

  // 16-band Log-Mel silhouette in center
  const bands =
    acoustic?.dominantBands ??
    [0.32, 0.48, 0.62, 0.76, 0.84, 0.68, 0.55, 0.72, 0.88, 0.64, 0.52, 0.44, 0.58, 0.42, 0.34, 0.28];
  const padX = 48;
  const step = (w - padX * 2) / bands.length;
  bands.forEach((v, idx) => {
    const bw = Math.max(8, step * 0.58);
    const bh = Math.max(14, v * (h * 0.46));
    const bx = padX + idx * step + (step - bw) / 2;
    const by = h * 0.5 - bh / 2;
    ctx.fillStyle = v > 0.68 ? '#E55A2B' : 'rgba(148, 163, 184, 0.42)';
    ctx.fillRect(bx, by, bw, bh);
  });

  ctx.fillStyle = '#94A3B8';
  ctx.font = '600 13px sans-serif';
  ctx.fillText(label.toUpperCase().slice(0, 22), 18, h - 26);

  ctx.fillStyle = '#E2E8F0';
  ctx.font = '600 13px monospace';
  ctx.fillText(timecode || '00:00:00', w - 82, h - 26);
}

async function renderScenePreviewDataUrl(options: {
  previewImageUrl?: string;
  visualPreview?: SceneVisualPreview;
  acousticProfile?: AcousticProfile | null;
  fallbackLabel: string;
  timecode: string;
}): Promise<string> {
  const w = 480;
  const h = 270;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  if (options.previewImageUrl) {
    try {
      const img = await loadImageElement(options.previewImageUrl);
      // Cover-crop into 16:9
      const imgRatio = img.naturalWidth / Math.max(1, img.naturalHeight);
      const targetRatio = w / h;
      let sx = 0;
      let sy = 0;
      let sw = img.naturalWidth;
      let sh = img.naturalHeight;
      if (imgRatio > targetRatio) {
        sw = img.naturalHeight * targetRatio;
        sx = (img.naturalWidth - sw) / 2;
      } else {
        sh = img.naturalWidth / targetRatio;
        sy = (img.naturalHeight - sh) / 2;
      }
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);

      const scrim = ctx.createLinearGradient(0, h * 0.68, 0, h);
      scrim.addColorStop(0, 'rgba(0,0,0,0)');
      scrim.addColorStop(1, 'rgba(0,0,0,0.8)');
      ctx.fillStyle = scrim;
      ctx.fillRect(0, h * 0.68, w, h * 0.32);

      ctx.fillStyle = '#F8FAFC';
      ctx.font = '600 13px monospace';
      ctx.fillText(options.timecode || '00:00:00', w - 82, h - 14);
      return canvas.toDataURL('image/jpeg', 0.88);
    } catch {
      // Fallback gracefully to visualPreview or acoustic preview
    }
  }

  if (options.visualPreview) {
    drawVisualPreviewToCanvas(ctx, w, h, options.visualPreview, options.timecode);
    return canvas.toDataURL('image/jpeg', 0.88);
  }

  drawAcousticFallbackToCanvas(
    ctx,
    w,
    h,
    options.fallbackLabel,
    options.timecode,
    options.acousticProfile
  );
  return canvas.toDataURL('image/jpeg', 0.86);
}

export function findCatalogSceneForRecognition(
  result: RecognitionResult,
  scenes: CatalogScene[]
): CatalogScene | undefined {
  if (result.catalogMatchId) {
    const exact = scenes.find((s) => s.id === result.catalogMatchId);
    if (exact) return exact;
  }

  const normTitle = result.title.trim().toLowerCase();
  const normScene = result.sceneTitle.trim().toLowerCase();

  const byTitleAndScene = scenes.find(
    (s) =>
      s.title.trim().toLowerCase() === normTitle &&
      s.sceneTitle.trim().toLowerCase() === normScene
  );
  if (byTitleAndScene) return byTitleAndScene;

  const byTitle = scenes.find((s) => s.title.trim().toLowerCase() === normTitle);
  if (byTitle) return byTitle;

  const topNeighbor = result.vectorMatches[0];
  if (topNeighbor && topNeighbor.cosineSimilarity >= 0.78) {
    return scenes.find((s) => s.id === topNeighbor.sceneId);
  }

  return undefined;
}

function drawDocumentHeader(
  doc: jsPDF,
  title: string,
  subtitle: string,
  rightLine1: string,
  rightLine2: string
) {
  const pageW = doc.internal.pageSize.getWidth();

  // Deep obsidian header band
  doc.setFillColor(11, 13, 17);
  doc.rect(0, 0, pageW, 29, 'F');

  // Burnt orange hairline accent
  doc.setFillColor(229, 90, 43);
  doc.rect(0, 29, pageW, 1.1, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('CINESCAN', 14, 13);

  doc.setTextColor(226, 232, 240);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(pdfSafeText(title), 14, 19.5);

  doc.setTextColor(148, 163, 184);
  doc.setFontSize(8);
  doc.text(pdfSafeText(subtitle), 14, 24.5);

  doc.setTextColor(203, 213, 225);
  doc.setFont('courier', 'normal');
  doc.setFontSize(8);
  doc.text(pdfSafeText(rightLine1), pageW - 14, 14, { align: 'right' });

  doc.setTextColor(148, 163, 184);
  doc.text(pdfSafeText(rightLine2), pageW - 14, 19.5, { align: 'right' });
}

function drawContinuationHeader(doc: jsPDF, label: string) {
  const pageW = doc.internal.pageSize.getWidth();
  doc.setFillColor(11, 13, 17);
  doc.rect(0, 0, pageW, 13, 'F');
  doc.setFillColor(229, 90, 43);
  doc.rect(0, 13, pageW, 0.7, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text('CINESCAN', 14, 8.5);

  doc.setTextColor(148, 163, 184);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(pdfSafeText(label), pageW - 14, 8.5, { align: 'right' });
}

function drawPageFooters(doc: jsPDF, footerLeft: string) {
  const totalPages = doc.getNumberOfPages();
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();

  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.line(14, pageH - 13, pageW - 14, pageH - 13);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(pdfSafeText(footerLeft), 14, pageH - 8);
    doc.setFont('courier', 'normal');
    doc.text(`Pagina ${p} di ${totalPages}`, pageW - 14, pageH - 8, { align: 'right' });
  }
}

function drawKpiStrip(
  doc: jsPDF,
  y: number,
  kpis: Array<{ label: string; value: string; accent?: boolean }>
) {
  const pageW = doc.internal.pageSize.getWidth();
  const margin = 14;
  const gap = 4;
  const boxW = (pageW - margin * 2 - gap * (kpis.length - 1)) / kpis.length;
  const boxH = 18;

  kpis.forEach((kpi, idx) => {
    const x = margin + idx * (boxW + gap);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.roundedRect(x, y, boxW, boxH, 2, 2, 'FD');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(100, 116, 139);
    doc.text(pdfSafeText(kpi.label), x + 3.5, y + 6);

    doc.setFont('courier', 'bold');
    doc.setFontSize(12);
    if (kpi.accent) {
      doc.setTextColor(229, 90, 43);
    } else {
      doc.setTextColor(15, 23, 42);
    }
    doc.text(pdfSafeText(kpi.value), x + 3.5, y + 14);
  });
}

const MODE_LABELS: Record<RecognitionResult['inputMode'], string> = {
  microphone: 'Microfono',
  upload: 'File audio',
  dialogue: 'Testo dialogo',
  probe: 'Scena test',
};

/**
 * Generates and downloads a multi-page A4 PDF summary report of recognized scenes
 * including 16:9 scene previews, associated tags, recognition timestamps, timecodes,
 * and visual confidence scores.
 */
export async function exportRecognitionHistoryPdf(
  items: RecognitionResult[],
  scenes: CatalogScene[],
  options: { dateRangeLabel?: string; filenamePrefix?: string } = {}
): Promise<void> {
  if (items.length === 0) return;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentW = pageW - margin * 2;
  const generatedLabel = formatIsoDateIt(new Date().toISOString());
  const rangeLabel = options.dateRangeLabel || 'Tutte le date';

  // Resolve previews & tags in parallel
  const enriched = await Promise.all(
    items.map(async (item) => {
      const matchedScene = findCatalogSceneForRecognition(item, scenes);
      const tags =
        matchedScene && matchedScene.tags.length > 0
          ? matchedScene.tags
          : [item.mediaType, item.languageDetected, MODE_LABELS[item.inputMode]].filter(Boolean);

      const previewDataUrl = await renderScenePreviewDataUrl({
        previewImageUrl: matchedScene?.previewImageUrl,
        visualPreview: matchedScene?.visualPreview,
        acousticProfile: item.acousticSignature ?? matchedScene?.acousticProfile,
        fallbackLabel: item.mediaType,
        timecode: item.estimatedTimecode,
      });

      return { item, matchedScene, tags, previewDataUrl };
    })
  );

  // Summary KPIs
  const total = items.length;
  const matchedCount = items.filter((i) => i.matched).length;
  const avgConfidence = Math.round(items.reduce((acc, i) => acc + i.confidence, 0) / total);
  const uniqueTagSet = new Set<string>();
  enriched.forEach((e) => e.tags.forEach((t) => uniqueTagSet.add(t)));

  drawDocumentHeader(
    doc,
    'Report Riassuntivo Riconoscimenti',
    'Anteprime delle scene, tag associati e timestamp di riconoscimento',
    `Generato: ${generatedLabel}`,
    rangeLabel
  );

  drawKpiStrip(doc, 35, [
    { label: 'Scansioni nel report', value: String(total) },
    { label: 'Confidenza media', value: `${avgConfidence}%`, accent: true },
    { label: 'Scene identificate', value: `${matchedCount}/${total}` },
    { label: 'Tag unici associati', value: String(uniqueTagSet.size) },
  ]);

  let cursorY = 60;
  const cardH = 49;
  const cardGap = 5;

  for (let idx = 0; idx < enriched.length; idx++) {
    const { item, matchedScene, tags, previewDataUrl } = enriched[idx];

    if (cursorY + cardH > pageH - 18) {
      doc.addPage();
      drawContinuationHeader(doc, `Report Riassuntivo Riconoscimenti - ${rangeLabel}`);
      cursorY = 20;
    }

    // Card frame
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.roundedRect(margin, cursorY, contentW, cardH, 2.2, 2.2, 'FD');

    // Left 16:9 preview frame (54 x 30.4 mm)
    const imgX = margin + 4;
    const imgY = cursorY + 4;
    const imgW = 54;
    const imgH = 30.4;
    if (previewDataUrl) {
      doc.addImage(previewDataUrl, 'JPEG', imgX, imgY, imgW, imgH);
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.2);
      doc.rect(imgX, imgY, imgW, imgH, 'S');
    }

    // Preview caption under thumbnail
    const previewKind = matchedScene?.previewImageUrl
      ? 'Fotogramma di riferimento'
      : matchedScene?.visualPreview
        ? `Anteprima AI - ${matchedScene.visualPreview.cameraFraming}`
        : `Impronta acustica - ${MODE_LABELS[item.inputMode]}`;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.6);
    doc.setTextColor(100, 116, 139);
    const captionLines = doc.splitTextToSize(pdfSafeText(previewKind), imgW);
    doc.text(captionLines.slice(0, 2), imgX, imgY + imgH + 4.2);

    // Right column details
    const textX = imgX + imgW + 5;
    const textW = contentW - (textX - margin) - 4;
    const tier = getConfidenceTier(item.matched, item.confidence);
    const [tr, tg, tb] = hexToRgb(tier.color);

    // Title & year
    const titleStr = pdfSafeText(
      `${item.title}${item.year > 0 ? ` (${item.year})` : ''}`
    );
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    const truncatedTitle =
      titleStr.length > 44 ? `${titleStr.slice(0, 42)}...` : titleStr;
    doc.text(truncatedTitle, textX, cursorY + 8.5);

    // Confidence right-aligned
    doc.setFont('courier', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(tr, tg, tb);
    doc.text(`${item.confidence}% ${pdfSafeText(tier.label)}`, margin + contentW - 4, cursorY + 8.5, {
      align: 'right',
    });

    // Scene title + format
    const subtitleParts = [
      item.sceneTitle,
      item.mediaType,
      item.seasonEpisode,
      item.directorOrCreator,
    ].filter(Boolean);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(71, 85, 105);
    const subLines = doc.splitTextToSize(pdfSafeText(subtitleParts.join(' | ')), textW);
    doc.text(subLines[0] || '', textX, cursorY + 13.8);

    // Recognition timestamp + scene timecode strip
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(textX, cursorY + 16.5, textW, 7.2, 1.2, 1.2, 'F');
    doc.setFont('courier', 'normal');
    doc.setFontSize(7.4);
    doc.setTextColor(30, 41, 59);
    const tsLine = pdfSafeText(
      `Riconosciuto: ${formatIsoDateIt(item.timestamp)}   |   Timecode: ${item.estimatedTimecode}${
        item.runtimeTotal ? ` / ${item.runtimeTotal}` : ''
      }   |   ${MODE_LABELS[item.inputMode]}`
    );
    doc.text(tsLine.slice(0, 82), textX + 2.5, cursorY + 21.1);

    // Confidence mini-bar
    const barY = cursorY + 26;
    doc.setFillColor(226, 232, 240);
    doc.rect(textX, barY, textW, 1.6, 'F');
    doc.setFillColor(tr, tg, tb);
    doc.rect(textX, barY, Math.max(2, (textW * item.confidence) / 100), 1.6, 'F');

    // Tags line
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.4);
    doc.setTextColor(15, 23, 42);
    doc.text('Tag:', textX, cursorY + 32.2);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(229, 90, 43);
    const tagStr = pdfSafeText(tags.join('  |  ') || 'Nessun tag');
    const tagLines = doc.splitTextToSize(tagStr, textW - 9);
    doc.text(tagLines[0] || '', textX + 8.5, cursorY + 32.2);

    // Dialogue / description excerpt
    const quoteSource = item.transcribedDialogue || matchedScene?.visualPreview?.visualDescription || '';
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(71, 85, 105);
    const quoteLines = doc.splitTextToSize(pdfSafeText(`"${quoteSource}"`), textW);
    doc.text(quoteLines.slice(0, 2), textX, cursorY + 37.8);

    cursorY += cardH + cardGap;
  }

  drawPageFooters(doc, `Cinescan - Report PDF Riconoscimenti (${generatedLabel})`);

  const stamp = new Date().toISOString().slice(0, 10);
  const prefix = options.filenamePrefix || 'cinescan-report-riconoscimenti';
  doc.save(`${prefix}-${stamp}.pdf`);
}

/**
 * Generates and downloads a multi-page A4 PDF summary report of indexed scenes
 * in the vector database, complete with 16:9 scene previews, associated tags,
 * scene timecodes, and latest recognition timestamps (cross-referenced from history).
 */
export async function exportCatalogScenesPdf(
  scenes: CatalogScene[],
  history: RecognitionResult[],
  options: { filterSummary?: string; filenamePrefix?: string } = {}
): Promise<void> {
  if (scenes.length === 0) return;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentW = pageW - margin * 2;
  const generatedLabel = formatIsoDateIt(new Date().toISOString());
  const filterLabel = options.filterSummary || 'Catalogo completo';

  // Map each catalog scene to its most recent recognition timestamp (if any)
  const latestRecognitionByScene = new Map<string, RecognitionResult>();
  for (const h of history) {
    const matched = findCatalogSceneForRecognition(h, scenes);
    if (!matched) continue;
    const prev = latestRecognitionByScene.get(matched.id);
    if (!prev || new Date(h.timestamp).getTime() > new Date(prev.timestamp).getTime()) {
      latestRecognitionByScene.set(matched.id, h);
    }
  }

  const enriched = await Promise.all(
    scenes.map(async (scene) => {
      const previewDataUrl = await renderScenePreviewDataUrl({
        previewImageUrl: scene.previewImageUrl,
        visualPreview: scene.visualPreview,
        acousticProfile: scene.acousticProfile,
        fallbackLabel: scene.mediaType,
        timecode: scene.timecode,
      });
      const lastRecognition = latestRecognitionByScene.get(scene.id) ?? null;
      return { scene, previewDataUrl, lastRecognition };
    })
  );

  const withVisualPreview = scenes.filter((s) => s.previewImageUrl || s.visualPreview).length;
  const recognizedInHistory = enriched.filter((e) => e.lastRecognition !== null).length;
  const uniqueTags = new Set<string>();
  scenes.forEach((s) => (s.tags ?? []).forEach((t) => uniqueTags.add(t)));

  drawDocumentHeader(
    doc,
    'Report PDF Database Scene Indicizzate',
    'Anteprime delle scene, tag automatici, timecode e timestamp di riconoscimento',
    `Generato: ${generatedLabel}`,
    filterLabel
  );

  drawKpiStrip(doc, 35, [
    { label: 'Scene nel report', value: String(scenes.length) },
    { label: 'Anteprime visive', value: `${withVisualPreview}/${scenes.length}`, accent: true },
    { label: 'Riconosciute in storico', value: String(recognizedInHistory) },
    { label: 'Tag unici', value: String(uniqueTags.size) },
  ]);

  let cursorY = 60;
  const cardH = 49;
  const cardGap = 5;

  for (let idx = 0; idx < enriched.length; idx++) {
    const { scene, previewDataUrl, lastRecognition } = enriched[idx];

    if (cursorY + cardH > pageH - 18) {
      doc.addPage();
      drawContinuationHeader(doc, `Report PDF Database Scene - ${filterLabel}`);
      cursorY = 20;
    }

    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.roundedRect(margin, cursorY, contentW, cardH, 2.2, 2.2, 'FD');

    const imgX = margin + 4;
    const imgY = cursorY + 4;
    const imgW = 54;
    const imgH = 30.4;
    if (previewDataUrl) {
      doc.addImage(previewDataUrl, 'JPEG', imgX, imgY, imgW, imgH);
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.2);
      doc.rect(imgX, imgY, imgW, imgH, 'S');
    }

    const previewKind = scene.previewImageUrl
      ? 'Fotogramma di riferimento'
      : scene.visualPreview
        ? `Anteprima AI - ${scene.visualPreview.cameraFraming}`
        : `Impronta Log-Mel (${scene.acousticProfile.spectralCentroidHz} Hz)`;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.6);
    doc.setTextColor(100, 116, 139);
    const captionLines = doc.splitTextToSize(pdfSafeText(previewKind), imgW);
    doc.text(captionLines.slice(0, 2), imgX, imgY + imgH + 4.2);

    const textX = imgX + imgW + 5;
    const textW = contentW - (textX - margin) - 4;

    // Title
    const titleStr = pdfSafeText(`${scene.title} (${scene.year})`);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text(
      titleStr.length > 46 ? `${titleStr.slice(0, 44)}...` : titleStr,
      textX,
      cursorY + 8.5
    );

    // Format / Custom indicator on right
    doc.setFont('courier', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(71, 85, 105);
    doc.text(
      pdfSafeText(`${scene.mediaType}${scene.isCustom ? ' *' : ''}`),
      margin + contentW - 4,
      cursorY + 8.5,
      { align: 'right' }
    );

    // Scene title + director
    const subParts = [scene.sceneTitle, scene.seasonEpisode, scene.directorOrCreator, scene.genre].filter(
      Boolean
    );
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(71, 85, 105);
    const subLines = doc.splitTextToSize(pdfSafeText(subParts.join(' | ')), textW);
    doc.text(subLines[0] || '', textX, cursorY + 13.8);

    // Timestamp & Timecode bar
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(textX, cursorY + 16.5, textW, 7.2, 1.2, 1.2, 'F');
    doc.setFont('courier', 'normal');
    doc.setFontSize(7.4);
    doc.setTextColor(30, 41, 59);
    const recText = lastRecognition
      ? `Ultimo riconoscimento: ${formatIsoDateIt(lastRecognition.timestamp)} (${lastRecognition.confidence}%)`
      : scene.indexedAt
        ? `Indicizzata: ${formatIsoDateIt(scene.indexedAt)}`
        : 'Riconoscimento: non ancora registrato';
    const tsLine = pdfSafeText(
      `Timecode: ${scene.timecode} / ${scene.runtimeTotal}   |   ${recText}`
    );
    doc.text(tsLine.slice(0, 84), textX + 2.5, cursorY + 21.1);

    // Tags
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.4);
    doc.setTextColor(15, 23, 42);
    doc.text('Tag:', textX, cursorY + 29.2);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(229, 90, 43);
    const tagStr = pdfSafeText((scene.tags ?? []).join('  |  ') || scene.genre);
    const tagLines = doc.splitTextToSize(tagStr, textW - 9);
    doc.text(tagLines[0] || '', textX + 8.5, cursorY + 29.2);

    // Visual description or dialogue summary
    const bodyText = scene.visualPreview?.visualDescription || scene.dialogueIt;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(71, 85, 105);
    const bodyLines = doc.splitTextToSize(pdfSafeText(bodyText), textW);
    doc.text(bodyLines.slice(0, 2), textX, cursorY + 35.2);

    // Acoustic summary line
    doc.setFont('courier', 'normal');
    doc.setFontSize(6.9);
    doc.setTextColor(148, 163, 184);
    doc.text(
      pdfSafeText(
        `Centroide: ${scene.acousticProfile.spectralCentroidHz} Hz | Picchi STFT: ${scene.acousticProfile.constellationPeaks} | Lingua: ${scene.language}`
      ),
      textX,
      cursorY + 45.2
    );

    cursorY += cardH + cardGap;
  }

  drawPageFooters(doc, `Cinescan - Report PDF Database Scene (${generatedLabel})`);

  const stamp = new Date().toISOString().slice(0, 10);
  const prefix = options.filenamePrefix || 'cinescan-report-scene';
  doc.save(`${prefix}-${stamp}.pdf`);
}

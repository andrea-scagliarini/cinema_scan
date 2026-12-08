import { useId, useState } from 'react';
import { Film, Loader2, Sparkles } from 'lucide-react';
import type { CatalogScene, ScenePreviewMotif, SceneVisualPreview } from '../types';

interface ScenePreviewFrameProps {
  scene: CatalogScene;
  compact?: boolean;
  isGenerating?: boolean;
  onGenerate?: () => void;
}

function LightOrigin(dir: SceneVisualPreview['lightingDirection']): { cx: string; cy: string } {
  switch (dir) {
    case 'left':
      return { cx: '18%', cy: '38%' };
    case 'right':
      return { cx: '82%', cy: '38%' };
    case 'top':
      return { cx: '50%', cy: '14%' };
    case 'center':
    default:
      return { cx: '50%', cy: '48%' };
  }
}

function MotifLayer({
  motif,
  midtone,
  accent,
  bgDark,
  uid,
}: {
  motif: ScenePreviewMotif;
  midtone: string;
  accent: string;
  bgDark: string;
  uid: string;
}) {
  switch (motif) {
    case 'orbital':
      return (
        <g>
          <ellipse cx="160" cy="212" rx="195" ry="96" fill={midtone} opacity="0.45" />
          <ellipse
            cx="160"
            cy="212"
            rx="195"
            ry="96"
            fill="none"
            stroke={accent}
            strokeWidth="1.8"
            opacity="0.7"
          />
          <g transform="translate(160 82) rotate(-14)">
            <ellipse
              cx="0"
              cy="0"
              rx="46"
              ry="14"
              fill="none"
              stroke={accent}
              strokeWidth="1.4"
              opacity="0.75"
            />
            <circle cx="0" cy="0" r="11" fill={bgDark} stroke={accent} strokeWidth="1.5" />
            <line x1="-46" y1="0" x2="46" y2="0" stroke={midtone} strokeWidth="2.5" opacity="0.85" />
            <rect x="-6" y="-22" width="12" height="44" rx="2" fill={midtone} opacity="0.7" />
          </g>
          <line
            x1="0"
            y1="82"
            x2="320"
            y2="82"
            stroke={`url(#${uid}-flare)`}
            strokeWidth="1.2"
            opacity="0.55"
          />
        </g>
      );

    case 'noir_rain':
      return (
        <g>
          <path
            d="M0 180 L0 95 L28 95 L28 62 L58 62 L58 106 L82 106 L82 48 L116 48 L116 92 L152 92 L152 70 L190 70 L190 102 L222 102 L222 44 L264 44 L264 88 L294 88 L294 68 L320 68 L320 180 Z"
            fill={bgDark}
            opacity="0.88"
          />
          <rect x="36" y="72" width="14" height="3" fill={accent} opacity="0.75" />
          <rect x="92" y="60" width="16" height="3" fill={accent} opacity="0.8" />
          <rect x="92" y="68" width="10" height="2" fill={midtone} opacity="0.6" />
          <rect x="234" y="56" width="20" height="4" fill={accent} opacity="0.85" />
          <rect x="234" y="66" width="14" height="2.5" fill={midtone} opacity="0.55" />
          <rect x="0" y="142" width="320" height="38" fill={bgDark} opacity="0.75" />
          <ellipse cx="98" cy="158" rx="34" ry="4" fill={accent} opacity="0.22" />
          <ellipse cx="242" cy="162" rx="40" ry="5" fill={accent} opacity="0.26" />
        </g>
      );

    case 'interior_drama':
      return (
        <g>
          <rect x="20" y="20" width="92" height="122" fill={midtone} opacity="0.24" />
          {[0, 1, 2, 3, 4, 5, 6].map((idx) => (
            <polygon
              key={idx}
              points={`22,${26 + idx * 16} 110,${26 + idx * 16} 215,${58 + idx * 18} 122,${58 + idx * 18}`}
              fill={accent}
              opacity={0.07 + idx * 0.01}
            />
          ))}
          <rect x="18" y="18" width="96" height="126" fill="none" stroke={bgDark} strokeWidth="5" />
          <line x1="66" y1="18" x2="66" y2="144" stroke={bgDark} strokeWidth="4" />
          <rect x="0" y="138" width="320" height="42" fill={bgDark} opacity="0.85" />
          <path d="M210 138 L296 138 L286 154 L220 154 Z" fill={midtone} opacity="0.55" />
          <circle cx="268" cy="112" r="14" fill={accent} opacity="0.22" />
          <path d="M258 116 L278 116 L274 104 L262 104 Z" fill={accent} opacity="0.72" />
          <rect x="267" y="116" width="2" height="22" fill={midtone} opacity="0.8" />
        </g>
      );

    case 'epic_arena':
      return (
        <g>
          <path d="M0 128 Q160 112 320 128 L320 180 L0 180 Z" fill={midtone} opacity="0.38" />
          {[18, 66, 114, 162, 210, 258].map((x) => (
            <g key={x}>
              <path
                d={`M${x} 122 L${x} 64 A18 18 0 0 1 ${x + 36} 64 L${x + 36} 122 Z`}
                fill={bgDark}
                opacity="0.72"
              />
              <path
                d={`M${x + 5} 122 L${x + 5} 68 A13 13 0 0 1 ${x + 31} 68 L${x + 31} 122 Z`}
                fill={midtone}
                opacity="0.28"
              />
            </g>
          ))}
          <polygon points="95,0 188,0 264,180 42,180" fill={accent} opacity="0.14" />
          <path d="M0 144 Q160 132 320 144 L320 180 L0 180 Z" fill={bgDark} opacity="0.72" />
        </g>
      );

    case 'city_terrace':
      return (
        <g>
          <path
            d="M0 126 L26 126 L26 98 L54 98 L54 114 L86 114 L86 84 L118 84 L118 110 L154 110 L154 78 L184 78 L184 108 L224 108 L224 90 L262 90 L262 116 L292 116 L292 94 L320 94 L320 145 L0 145 Z"
            fill={bgDark}
            opacity="0.78"
          />
          {[36, 94, 104, 162, 172, 234, 246, 300].map((x, idx) => (
            <rect
              key={x}
              x={x}
              y={94 + (idx % 3) * 8}
              width="5"
              height="3"
              fill={accent}
              opacity="0.72"
            />
          ))}
          <line x1="0" y1="136" x2="320" y2="136" stroke={midtone} strokeWidth="2.5" opacity="0.8" />
          <line x1="0" y1="150" x2="320" y2="150" stroke={midtone} strokeWidth="1.2" opacity="0.45" />
          {[24, 72, 120, 168, 216, 264, 304].map((x) => (
            <line
              key={x}
              x1={x}
              y1="136"
              x2={x}
              y2="180"
              stroke={midtone}
              strokeWidth="1.5"
              opacity="0.5"
            />
          ))}
        </g>
      );

    case 'retro_radio':
      return (
        <g>
          <rect
            x="28"
            y="24"
            width="264"
            height="92"
            rx="4"
            fill={bgDark}
            opacity="0.55"
            stroke={midtone}
            strokeWidth="1.5"
          />
          <line x1="160" y1="24" x2="160" y2="116" stroke={midtone} strokeWidth="1" opacity="0.35" />
          <line x1="160" y1="0" x2="160" y2="66" stroke={midtone} strokeWidth="2" opacity="0.85" />
          <rect
            x="151"
            y="66"
            width="18"
            height="28"
            rx="9"
            fill={bgDark}
            stroke={accent}
            strokeWidth="1.8"
          />
          {[73, 78, 83, 88].map((y) => (
            <line key={y} x1="154" y1={y} x2="166" y2={y} stroke={accent} strokeWidth="1" opacity="0.7" />
          ))}
          <rect x="0" y="132" width="320" height="48" fill={bgDark} opacity="0.9" />
          {[56, 86, 116, 204, 234, 264].map((x, i) => (
            <rect
              key={x}
              x={x}
              y="144"
              width="18"
              height="9"
              rx="1.5"
              fill={i % 2 === 0 ? accent : midtone}
              opacity="0.58"
            />
          ))}
        </g>
      );

    case 'courtroom':
      return (
        <g>
          {[32, 84, 136, 188, 240, 292].map((x) => (
            <rect
              key={x}
              x={x - 16}
              y="26"
              width="32"
              height="98"
              fill={midtone}
              opacity="0.18"
              stroke={midtone}
              strokeWidth="1"
              strokeOpacity="0.35"
            />
          ))}
          <polygon points="105,0 215,0 250,150 70,150" fill={accent} opacity="0.12" />
          <rect x="0" y="128" width="320" height="52" fill={bgDark} opacity="0.86" />
          <rect x="76" y="114" width="168" height="22" fill={midtone} opacity="0.5" />
          <line x1="76" y1="114" x2="244" y2="114" stroke={accent} strokeWidth="1.5" opacity="0.65" />
        </g>
      );

    case 'cinema_booth':
    default:
      return (
        <g>
          <polygon points="36,34 320,8 320,142 36,48" fill={accent} opacity="0.16" />
          <rect x="20" y="28" width="22" height="26" rx="2" fill={bgDark} stroke={accent} strokeWidth="1.4" />
          <circle cx="38" cy="41" r="4" fill={accent} opacity="0.95" />
          <rect
            x="212"
            y="30"
            width="92"
            height="58"
            rx="2"
            fill={midtone}
            opacity="0.22"
            stroke={accent}
            strokeWidth="1.2"
            strokeOpacity="0.6"
          />
          {[0, 1, 2].map((row) => (
            <path
              key={row}
              d={`M0 ${146 + row * 12} Q160 ${136 + row * 12} 320 ${146 + row * 12} L320 180 L0 180 Z`}
              fill={bgDark}
              opacity={0.45 + row * 0.18}
            />
          ))}
        </g>
      );
  }
}

function SilhouettesLayer({
  count,
  bgDark,
  accent,
}: {
  count: 1 | 2 | 3;
  bgDark: string;
  accent: string;
}) {
  const positions =
    count === 1
      ? [{ x: 160, scale: 1.05 }]
      : count === 2
        ? [
            { x: 112, scale: 0.98 },
            { x: 212, scale: 0.94 },
          ]
        : [
            { x: 92, scale: 0.9 },
            { x: 162, scale: 1.02 },
            { x: 230, scale: 0.88 },
          ];

  return (
    <g>
      {positions.map((pos, idx) => (
        <g key={idx} transform={`translate(${pos.x} 180) scale(${pos.scale})`}>
          <path
            d="M-26 0 C-24 -28 -18 -40 -7 -45 C-9 -52 -7 -62 0 -63 C7 -62 9 -52 7 -45 C18 -40 24 -28 26 0 Z"
            fill={bgDark}
            stroke={accent}
            strokeWidth="0.9"
            strokeOpacity="0.55"
          />
        </g>
      ))}
    </g>
  );
}

function AtmosphereLayer({
  atmosphere,
  accent,
}: {
  atmosphere: SceneVisualPreview['atmosphere'];
  accent: string;
}) {
  if (atmosphere === 'none') return null;

  if (atmosphere === 'rain') {
    const streaks = [
      [24, 18, 18],
      [62, 42, 22],
      [98, 12, 20],
      [134, 54, 24],
      [172, 22, 19],
      [208, 48, 22],
      [246, 16, 21],
      [284, 38, 24],
      [44, 92, 20],
      [118, 96, 22],
      [192, 88, 20],
      [268, 94, 22],
    ];
    return (
      <g stroke={accent} strokeWidth="0.9" opacity="0.34">
        {streaks.map(([x, y, len], i) => (
          <line key={i} x1={x} y1={y} x2={x - 6} y2={y + len} />
        ))}
      </g>
    );
  }

  if (atmosphere === 'stars') {
    const stars = [
      [28, 24, 1.1],
      [74, 36, 0.9],
      [116, 18, 1.3],
      [152, 42, 0.8],
      [206, 22, 1.2],
      [248, 38, 0.9],
      [292, 26, 1.1],
      [52, 62, 0.8],
      [274, 68, 1.0],
      [182, 14, 0.9],
    ];
    return (
      <g fill="#F8FAFC">
        {stars.map(([cx, cy, r], i) => (
          <circle key={i} cx={cx} cy={cy} r={r} opacity={i % 2 === 0 ? 0.85 : 0.45} />
        ))}
      </g>
    );
  }

  if (atmosphere === 'mist') {
    return (
      <g fill={accent} opacity="0.12">
        <ellipse cx="90" cy="148" rx="110" ry="18" />
        <ellipse cx="236" cy="138" rx="108" ry="16" />
        <ellipse cx="160" cy="166" rx="150" ry="18" />
      </g>
    );
  }

  // dust
  const motes = [
    [66, 48, 1.2],
    [104, 72, 0.9],
    [138, 56, 1.4],
    [164, 92, 1.0],
    [198, 64, 1.2],
    [224, 82, 0.9],
    [148, 112, 1.1],
    [88, 104, 0.8],
  ];
  return (
    <g fill={accent}>
      {motes.map(([cx, cy, r], i) => (
        <circle key={i} cx={cx} cy={cy} r={r} opacity="0.48" />
      ))}
    </g>
  );
}

export function ScenePreviewFrame({
  scene,
  compact = false,
  isGenerating = false,
  onGenerate,
}: ScenePreviewFrameProps) {
  const uid = useId().replace(/:/g, '');
  const [imgFailed, setImgFailed] = useState(false);

  const hasReferenceImage = Boolean(scene.previewImageUrl && !imgFailed);
  const preview = scene.visualPreview;

  if (hasReferenceImage && scene.previewImageUrl) {
    return (
      <div
        className={`relative aspect-video overflow-hidden bg-[#090B0F] border border-white/[0.08] ${
          compact ? 'rounded' : 'rounded-lg'
        }`}
      >
        <img
          src={scene.previewImageUrl}
          alt={`Fotogramma di riferimento: ${scene.title} — ${scene.sceneTitle}`}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover"
        />
        {!compact && (
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/35 to-transparent px-3 py-2 flex items-end justify-between gap-2 text-[11px]">
            <span className="text-slate-200 truncate">Fotogramma di riferimento</span>
            <span className="font-mono tabular-nums text-slate-300 shrink-0">{scene.timecode}</span>
          </div>
        )}
      </div>
    );
  }

  if (preview) {
    const [bgDark, midtone, accent] = preview.palette;
    const origin = LightOrigin(preview.lightingDirection);

    return (
      <div
        className={`relative aspect-video overflow-hidden bg-[#090B0F] border border-white/[0.08] ${
          compact ? 'rounded' : 'rounded-lg'
        }`}
      >
        <svg
          viewBox="0 0 320 180"
          role="img"
          aria-label={`Anteprima visiva AI: ${scene.title} — ${preview.visualDescription}`}
          className="w-full h-full block"
          preserveAspectRatio="xMidYMid slice"
        >
          <defs>
            <linearGradient id={`${uid}-sky`} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor={bgDark} />
              <stop offset="58%" stopColor={midtone} stopOpacity="0.62" />
              <stop offset="100%" stopColor={bgDark} />
            </linearGradient>
            <radialGradient id={`${uid}-light`} cx={origin.cx} cy={origin.cy} r="68%">
              <stop offset="0%" stopColor={accent} stopOpacity="0.58" />
              <stop offset="48%" stopColor={midtone} stopOpacity="0.22" />
              <stop offset="100%" stopColor={bgDark} stopOpacity="0" />
            </radialGradient>
            <linearGradient id={`${uid}-flare`} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor={accent} stopOpacity="0" />
              <stop offset="50%" stopColor={accent} stopOpacity="0.95" />
              <stop offset="100%" stopColor={accent} stopOpacity="0" />
            </linearGradient>
          </defs>

          <rect width="320" height="180" fill={bgDark} />
          <rect width="320" height="180" fill={`url(#${uid}-sky)`} />
          <rect width="320" height="180" fill={`url(#${uid}-light)`} />

          <MotifLayer
            motif={preview.motif}
            midtone={midtone}
            accent={accent}
            bgDark={bgDark}
            uid={uid}
          />
          <SilhouettesLayer count={preview.silhouetteCount} bgDark={bgDark} accent={accent} />
          <AtmosphereLayer atmosphere={preview.atmosphere} accent={accent} />

          {/* Subtle anamorphic cinema matte bars */}
          <rect x="0" y="0" width="320" height={compact ? 8 : 11} fill="#06070A" opacity="0.92" />
          <rect
            x="0"
            y={compact ? 172 : 169}
            width="320"
            height={compact ? 8 : 11}
            fill="#06070A"
            opacity="0.92"
          />
        </svg>

        {!compact && (
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/45 to-transparent px-3 pb-2 pt-6 flex items-end justify-between gap-2 text-[11px]">
            <span className="text-slate-200 truncate">
              {preview.cameraFraming} · {preview.lightingMood}
            </span>
            <span className="font-mono tabular-nums text-slate-300 shrink-0">{scene.timecode}</span>
          </div>
        )}
      </div>
    );
  }

  // Empty state (no reference frame & no AI preview yet)
  if (compact) {
    return (
      <div className="relative aspect-video rounded overflow-hidden bg-[#0B0D11] border border-white/[0.08] flex items-center justify-center">
        <Film className="w-3.5 h-3.5 text-slate-600" />
      </div>
    );
  }

  return (
    <div className="relative aspect-video rounded-lg overflow-hidden bg-[#090B0F] border border-dashed border-white/[0.12] flex flex-col items-center justify-center p-4 text-center gap-2.5">
      <Film className="w-5 h-5 text-slate-500" />
      <div className="space-y-0.5 max-w-[240px]">
        <p className="text-xs font-medium text-slate-300">Nessun fotogramma di riferimento</p>
        <p className="text-[11px] text-slate-500">
          Genera un’anteprima descrittiva della scena con l’IA
        </p>
      </div>
      {onGenerate && (
        <button
          type="button"
          disabled={isGenerating}
          onClick={onGenerate}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#E55A2B] hover:bg-[#F06A3B] disabled:opacity-60 rounded-md transition-colors cursor-pointer"
        >
          {isGenerating ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Sparkles className="w-3.5 h-3.5" />
          )}
          {isGenerating ? 'Generazione anteprima...' : 'Genera anteprima AI'}
        </button>
      )}
    </div>
  );
}

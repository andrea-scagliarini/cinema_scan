import { useMemo, useState } from 'react';
import { Copy, Check, Download, FileCode2 } from 'lucide-react';
import {
  STARTER_PROJECT_FILES,
  downloadStarterProjectZip,
} from '../lib/pythonRustTemplates';

interface ComparisonRow {
  stage: string;
  pythonRole: string;
  rustAdvantage: string;
  recommendation: string;
}

const ARCHITECTURE_COMPARISON: ComparisonRow[] = [
  {
    stage: 'Decodifica stream audio/video',
    pythonRole: 'ffmpeg-python / soundfile (overhead subprocess)',
    rustAdvantage: 'symphonia in-process, zero-copy e multithread con Rayon',
    recommendation: 'Rust (3x–8x più veloce su batch di migliaia di film)',
  },
  {
    stage: 'STFT, FFT e picchi costellazione',
    pythonRole: 'librosa.stft + scipy peak picking (limitato dal GIL)',
    rustAdvantage: 'rustfft SIMD + Rayon senza GIL, compilato in modulo PyO3',
    recommendation: 'Rust via maturin (12x–35x throughput su CPU)',
  },
  {
    stage: 'Feature percettive MFCC / Chroma',
    pythonRole: 'librosa.feature.mfcc / spectral_contrast / delta',
    rustAdvantage: 'Implementazione manuale complessa, ecosistema più piccolo',
    recommendation: 'Python + librosa (maturo, accurato, rapido su clip 5–10s)',
  },
  {
    stage: 'Trascrizione ASR & Doppiaggio',
    pythonRole: 'faster-whisper + SentenceTransformers / embedding multimodali',
    rustAdvantage: 'Bind CTranslate2/ONNX possibili, ma iterazione ML più lenta',
    recommendation: 'Python (indispensabile per gestire audio doppiato vs originale)',
  },
  {
    stage: 'Matching vettoriale ANN (HNSW)',
    pythonRole: 'qdrant-client / FAISS Python bindings',
    rustAdvantage: 'Qdrant stesso è scritto in Rust: SIMD AVX-512 e mmap nativo',
    recommendation: 'Qdrant (motore Rust) orchestrato da FastAPI Python',
  },
];

export function PythonRustStudioView() {
  const [selectedPath, setSelectedPath] = useState(STARTER_PROJECT_FILES[1].path);
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);

  // Interactive Pipeline Sizing Calculator state
  const [catalogHours, setCatalogHours] = useState(1500);
  const [windowSec, setWindowSec] = useState(5);
  const [strideSec, setStrideSec] = useState(1.5);
  const [vectorDims, setVectorDims] = useState(512);
  const [engineMode, setEngineMode] = useState<'hybrid' | 'python'>('hybrid');

  const activeFile = useMemo(
    () => STARTER_PROJECT_FILES.find((f) => f.path === selectedPath) ?? STARTER_PROJECT_FILES[0],
    [selectedPath]
  );

  const metrics = useMemo(() => {
    const totalSeconds = catalogHours * 3600;
    const totalVectors = Math.max(1, Math.round(totalSeconds / strideSec));
    // Float32 vector (4 bytes/dim) + HNSW graph overhead (~1.45x) + payload (~220B)
    const rawVectorBytes = totalVectors * vectorDims * 4;
    const hnswRamGb = (rawVectorBytes * 1.45) / 1024 ** 3;
    const quantizedRamGb = (totalVectors * vectorDims * 1.35) / 1024 ** 3; // int8 scalar quantization
    const diskStorageGb = (rawVectorBytes * 1.65 + totalVectors * 240) / 1024 ** 3;

    // Throughput on 8-core CPU: Python librosa ~18x realtime, Rust PyO3 + librosa ~115x realtime
    const realtimeFactor = engineMode === 'hybrid' ? 115 : 18;
    const ingestionHours = catalogHours / realtimeFactor;
    const queryLatencyMs = Math.round(
      (engineMode === 'hybrid' ? 9 : 42) + Math.log10(Math.max(10, totalVectors)) * 2.4
    );

    return {
      totalVectors,
      hnswRamGb,
      quantizedRamGb,
      diskStorageGb,
      ingestionHours,
      queryLatencyMs,
      realtimeFactor,
    };
  }, [catalogHours, strideSec, vectorDims, engineMode]);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(activeFile.content);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const handleDownloadZip = async () => {
    setDownloading(true);
    try {
      await downloadStarterProjectZip();
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="max-w-3xl">
          <h1 className="text-2xl font-semibold text-white">
            Architettura di Produzione: Python (librosa) + Rust (PyO3) + Qdrant
          </h1>
          <p className="mt-1.5 text-sm text-slate-400 leading-relaxed">
            Per un riconoscitore stile Shazam dedicato al cinema conviene un’architettura ibrida:
            Rust accelera decodifica e STFT/picchi senza GIL tramite PyO3, mentre Python gestisce
            librosa, trascrizione multilingua per il doppiaggio e ricerca dual-vector su Qdrant.
          </p>
        </div>
        <button
          type="button"
          onClick={handleDownloadZip}
          disabled={downloading}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#E55A2B] hover:bg-[#F06A3B] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 self-start lg:self-auto cursor-pointer"
        >
          <Download className="w-4 h-4" />
          {downloading ? 'Creazione archivio...' : 'Scarica progetto (.zip)'}
        </button>
      </div>

      {/* Section 1: Python vs Rust Decision Matrix */}
      <section className="rounded-xl border border-white/[0.08] bg-[#12151C] overflow-hidden">
        <div className="px-6 py-4 border-b border-white/[0.07]">
          <h2 className="text-base font-semibold text-white">
            01. Dove conviene Rust rispetto a Python
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Confronto per stadio della pipeline audio: evita riscritture inutili concentrando Rust sui colli di bottiglia CPU.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-white/[0.07] text-xs text-slate-400">
                <th className="py-3 pl-6 pr-4 font-medium">Fase pipeline</th>
                <th className="py-3 px-4 font-medium">Approccio Python</th>
                <th className="py-3 px-4 font-medium">Vantaggio Rust</th>
                <th className="py-3 pl-4 pr-6 font-medium">Scelta consigliata</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05] text-xs">
              {ARCHITECTURE_COMPARISON.map((row) => (
                <tr key={row.stage} className="hover:bg-white/[0.02]">
                  <td className="py-3.5 pl-6 pr-4 font-medium text-white whitespace-nowrap">
                    {row.stage}
                  </td>
                  <td className="py-3.5 px-4 text-slate-300 leading-relaxed">{row.pythonRole}</td>
                  <td className="py-3.5 px-4 text-slate-300 leading-relaxed">{row.rustAdvantage}</td>
                  <td className="py-3.5 pl-4 pr-6 font-medium text-[#FDBA74]">{row.recommendation}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Section 2: Interactive DSP & Vector Index Sizing Calculator */}
      <section className="rounded-xl border border-white/[0.08] bg-[#12151C] p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-white">
              02. Calcolatore dimensionamento DSP e indice vettoriale
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Simula il numero di finestre audio, RAM HNSW richiesta e velocità di indicizzazione del catalogo.
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#0B0D11] border border-white/[0.07] rounded-lg self-start">
            <button
              type="button"
              onClick={() => setEngineMode('hybrid')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                engineMode === 'hybrid'
                  ? 'bg-[#1D222E] text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Ibrido Rust PyO3 + librosa
            </button>
            <button
              type="button"
              onClick={() => setEngineMode('python')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                engineMode === 'python'
                  ? 'bg-[#1D222E] text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Solo Python + librosa
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Controls */}
          <div className="lg:col-span-6 space-y-5">
            <div>
              <div className="flex justify-between text-xs mb-1.5">
                <span className="text-slate-300">Catalogo film e serie TV</span>
                <span className="font-mono tabular-nums text-white">
                  {catalogHours.toLocaleString('it-IT')} ore (~{Math.round(catalogHours / 2)} film)
                </span>
              </div>
              <input
                type="range"
                min={100}
                max={20000}
                step={100}
                value={catalogHours}
                onChange={(e) => setCatalogHours(Number(e.target.value))}
                className="w-full accent-[#E55A2B] cursor-pointer"
              />
            </div>

            <div className="grid grid-cols-2 gap-5">
              <div>
                <div className="flex justify-between text-xs mb-1.5">
                  <span className="text-slate-300">Finestra audio</span>
                  <span className="font-mono tabular-nums text-white">{windowSec} s</span>
                </div>
                <input
                  type="range"
                  min={3}
                  max={10}
                  step={1}
                  value={windowSec}
                  onChange={(e) => setWindowSec(Number(e.target.value))}
                  className="w-full accent-[#E55A2B] cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1.5">
                  <span className="text-slate-300">Stride (hop)</span>
                  <span className="font-mono tabular-nums text-white">{strideSec.toFixed(1)} s</span>
                </div>
                <input
                  type="range"
                  min={0.5}
                  max={3.0}
                  step={0.5}
                  value={strideSec}
                  onChange={(e) => setStrideSec(Number(e.target.value))}
                  className="w-full accent-[#E55A2B] cursor-pointer"
                />
              </div>
            </div>

            <div>
              <span className="block text-xs text-slate-300 mb-2">
                Dimensione combinata vettori (Acustico + Dialogo)
              </span>
              <div className="grid grid-cols-4 gap-2">
                {[128, 384, 512, 1024].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setVectorDims(d)}
                    className={`py-2 text-xs font-mono tabular-nums rounded-lg border transition-colors cursor-pointer ${
                      vectorDims === d
                        ? 'bg-[#E55A2B]/15 border-[#E55A2B] text-white'
                        : 'bg-[#0B0D11] border-white/[0.08] text-slate-400 hover:text-white'
                    }`}
                  >
                    {d} D
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Computed KPI Readout Grid */}
          <div className="lg:col-span-6 grid grid-cols-2 gap-x-6 gap-y-5 pt-1 border-t lg:border-t-0 lg:border-l border-white/[0.07] lg:pl-8">
            <div>
              <div className="text-xs text-slate-400">Vettori totali in Qdrant</div>
              <div className="mt-1 text-2xl font-mono tabular-nums font-semibold text-white">
                {(metrics.totalVectors / 1_000_000).toFixed(2)}M
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Finestra {windowSec}s · passo {strideSec.toFixed(1)}s
              </div>
            </div>

            <div>
              <div className="text-xs text-slate-400">RAM HNSW (FP32 / Int8)</div>
              <div className="mt-1 text-2xl font-mono tabular-nums font-semibold text-white">
                {metrics.hnswRamGb.toFixed(1)} <span className="text-sm text-slate-400">GB</span>
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5 font-mono tabular-nums">
                {metrics.quantizedRamGb.toFixed(1)} GB con quantizzazione Int8
              </div>
            </div>

            <div>
              <div className="text-xs text-slate-400">Tempo indicizzazione (8 core)</div>
              <div className="mt-1 text-2xl font-mono tabular-nums font-semibold text-[#E55A2B]">
                {metrics.ingestionHours < 1
                  ? `${Math.round(metrics.ingestionHours * 60)} min`
                  : `${metrics.ingestionHours.toFixed(1)} h`}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Velocità stimata {metrics.realtimeFactor}x realtime
              </div>
            </div>

            <div>
              <div className="text-xs text-slate-400">Latenza p95 query + DSP</div>
              <div className="mt-1 text-2xl font-mono tabular-nums font-semibold text-white">
                {metrics.queryLatencyMs} <span className="text-sm text-slate-400">ms</span>
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5 font-mono tabular-nums">
                Storage disco ~{metrics.diskStorageGb.toFixed(1)} GB
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 3: Ready-to-Run Starter Code Browser */}
      <section className="rounded-xl border border-white/[0.08] bg-[#12151C] overflow-hidden">
        <div className="px-6 py-4 border-b border-white/[0.07] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-white">
              03. Codice sorgente pronto all’uso (Rust PyO3 + Python librosa + Qdrant)
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">{activeFile.role}</p>
          </div>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-[#0B0D11] hover:bg-[#1D222E] border border-white/[0.1] rounded-lg transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                Copiato
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                Copia file
              </>
            )}
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12">
          {/* File list */}
          <aside className="lg:col-span-3 border-b lg:border-b-0 lg:border-r border-white/[0.07] bg-[#0D1016] p-3 space-y-1">
            {STARTER_PROJECT_FILES.map((file) => {
              const selected = file.path === activeFile.path;
              return (
                <button
                  key={file.path}
                  type="button"
                  onClick={() => setSelectedPath(file.path)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 text-left text-xs font-mono rounded-lg transition-colors cursor-pointer ${
                    selected
                      ? 'bg-[#1D222E] text-white'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.03]'
                  }`}
                >
                  <FileCode2
                    className={`w-3.5 h-3.5 shrink-0 ${
                      selected ? 'text-[#E55A2B]' : 'text-slate-500'
                    }`}
                  />
                  <span className="truncate">{file.path}</span>
                </button>
              );
            })}
          </aside>

          {/* Code Display */}
          <div className="lg:col-span-9 bg-[#0B0D11] overflow-x-auto max-h-[540px] overflow-y-auto">
            <pre className="p-5 text-xs leading-relaxed font-mono text-slate-200">
              <code>{activeFile.content}</code>
            </pre>
          </div>
        </div>
      </section>
    </div>
  );
}

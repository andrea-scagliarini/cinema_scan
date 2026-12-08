import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Mic,
  Square,
  Upload,
  Search,
  Loader2,
  AlertCircle,
  Clock,
  CheckCircle2,
  AudioLines,
  Play,
  FileJson,
  Keyboard,
} from 'lucide-react';
import {
  analyzeAudioBlob,
  blobToBase64,
  buildAcousticProfileFromFrames,
} from '../lib/audioDsp';
import { exportResultsToJson } from '../lib/exportVisualReport';
import type { AcousticProfile, CatalogScene, RecognitionResult } from '../types';
import { D3Spectrogram } from './D3Spectrogram';
import { DominantFrequenciesPanel } from './DominantFrequenciesPanel';
import { ConfidenceVisualPanel } from './ConfidenceVisualPanel';

interface RecognizerViewProps {
  activeResult: RecognitionResult | null;
  history: RecognitionResult[];
  scenes: CatalogScene[];
  onRecognized: (result: RecognitionResult) => void;
  indexedCount: number;
  onOpenIndexModal: () => void;
}

type InputTab = 'microphone' | 'upload' | 'dialogue';

interface SampleProbe {
  id: string;
  label: string;
  subtitle: string;
  dialoguePrompt: string;
  image?: string;
}

const SAMPLE_PROBES: SampleProbe[] = [
  {
    id: 'probe-interstellar',
    label: 'Manovra di attracco orbitale',
    subtitle: 'Fantascienza · 2014 · Audio cabina con organo',
    dialoguePrompt:
      'Cooper avvia la rotazione della navicella per allinearsi alla stazione spaziale Endurance che gira fuori controllo mentre CASE avverte che è impossibile e Cooper risponde che invece è necessario.',
    image: '/src/assets/images/scene_scifi_orbit_1796740834549.jpg',
  },
  {
    id: 'probe-noir',
    label: 'Monologo sotto la pioggia notturna',
    subtitle: 'Noir / Fantascienza · 1982 · Voce riflessiva + pioggia',
    dialoguePrompt:
      'Roy Batty parla a Deckard sul tetto sotto la pioggia battente raccontando visioni nello spazio profondo di navi in fiamme e raggi nell’oscurità prima che i ricordi svaniscano come lacrime nella pioggia.',
    image: '/src/assets/images/scene_noir_rain_1796740834792.jpg',
  },
  {
    id: 'probe-breaking-bad',
    label: 'Confronto sul pericolo in casa',
    subtitle: 'Serie TV · Dramma criminale · Tensione domestica',
    dialoguePrompt:
      'Walter White affronta Skyler dicendole che lui non è in pericolo ma è lui stesso il pericolo, e che quando qualcuno apre la porta e viene colpito lui è quello che bussa.',
  },
  {
    id: 'probe-cinema-paradiso',
    label: 'Addio del proiezionista alla stazione',
    subtitle: 'Cinema italiano · 1988 · Dialogo di commiato',
    dialoguePrompt:
      'Il vecchio proiezionista Alfredo dice al giovane Totò in partenza per Roma di non voltarsi mai indietro, di non scrivere e di non cedere alla nostalgia, e di amare il proprio lavoro come amava la cabina del cinema.',
  },
];

const PIPELINE_STEPS = [
  'Estrazione spettrogramma STFT e picchi costellazione',
  'Trascrizione dialoghi e rilievo acustico',
  'Ricerca nearest-neighbor nel database vettoriale',
  'Identificazione titolo, scena e timecode',
];

export function RecognizerView({
  activeResult,
  history,
  scenes,
  onRecognized,
  indexedCount,
  onOpenIndexModal,
}: RecognizerViewProps) {
  const [inputTab, setInputTab] = useState<InputTab>('microphone');
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSec, setRecordingSec] = useState(0);
  const [liveLevel, setLiveLevel] = useState(0);
  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null);
  const [currentAcoustic, setCurrentAcoustic] = useState<AcousticProfile | null>(
    activeResult?.acousticSignature ?? null
  );

  const [dialogueInput, setDialogueInput] = useState('');
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [activeStageIdx, setActiveStageIdx] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [minConfidence, setMinConfidence] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem('cinescan_min_confidence_v1'));
      if (Number.isFinite(saved) && saved >= 30 && saved <= 95) return Math.round(saved);
    } catch {
      // Ignore storage errors
    }
    return 75;
  });

  const [showShortcuts, setShowShortcuts] = useState(false);
  const [shortcutFeedback, setShortcutFeedback] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const fftFramesRef = useRef<Uint8Array[]>([]);
  const zcrSumRef = useRef(0);
  const rmsSumRef = useRef(0);
  const recordStartRef = useRef(0);
  const timerRef = useRef<number | null>(null);
  const samplerRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dialogueTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const shortcutToastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (activeResult?.acousticSignature) {
      setCurrentAcoustic(activeResult.acousticSignature);
    }
  }, [activeResult]);

  useEffect(() => {
    try {
      localStorage.setItem('cinescan_min_confidence_v1', String(minConfidence));
    } catch {
      // Ignore storage errors
    }
  }, [minConfidence]);

  useEffect(() => {
    return () => {
      cleanupAudioResources();
      if (shortcutToastTimerRef.current) {
        window.clearTimeout(shortcutToastTimerRef.current);
      }
    };
  }, []);

  const flashShortcutFeedback = (msg: string) => {
    setShortcutFeedback(msg);
    if (shortcutToastTimerRef.current) {
      window.clearTimeout(shortcutToastTimerRef.current);
    }
    shortcutToastTimerRef.current = window.setTimeout(() => {
      setShortcutFeedback(null);
      shortcutToastTimerRef.current = null;
    }, 1700);
  };

  useEffect(() => {
    if (!isAnalyzing) {
      setActiveStageIdx(0);
      return;
    }
    const interval = window.setInterval(() => {
      setActiveStageIdx((prev) => (prev < PIPELINE_STEPS.length - 1 ? prev + 1 : prev));
    }, 850);
    return () => window.clearInterval(interval);
  }, [isAnalyzing]);

  const cleanupAudioResources = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (samplerRef.current) {
      window.clearInterval(samplerRef.current);
      samplerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setAnalyser(null);
    setLiveLevel(0);
  };

  const runRecognitionRequest = async (payload: {
    inputMode: 'microphone' | 'upload' | 'dialogue' | 'probe';
    audioBase64?: string;
    mimeType?: string;
    dialogueText?: string;
    acousticProfile?: AcousticProfile | null;
  }) => {
    setIsAnalyzing(true);
    setActiveStageIdx(0);
    setError(null);
    try {
      const response = await fetch('/api/recognize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Errore durante il riconoscimento audio.');
      }
      onRecognized(data as RecognitionResult);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Errore imprevisto nella richiesta.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const startRecording = async () => {
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Il browser non supporta la cattura microfonica. Usa il caricamento file o la modalità testo.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
      streamRef.current = stream;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;

      const source = ctx.createMediaStreamSource(stream);
      const node = ctx.createAnalyser();
      node.fftSize = 2048;
      node.smoothingTimeConstant = 0.72;
      source.connect(node);
      setAnalyser(node);

      fftFramesRef.current = [];
      zcrSumRef.current = 0;
      rmsSumRef.current = 0;
      chunksRef.current = [];
      recordStartRef.current = performance.now();

      const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : 'audio/mp4';

      const recorder = new MediaRecorder(stream, { mimeType: preferredMime });
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        const durationSec = (performance.now() - recordStartRef.current) / 1000;
        const sampleRate = ctx.sampleRate || 44100;
        const capturedFrames = [...fftFramesRef.current];
        const zcrTotal = zcrSumRef.current;
        const rmsTotal = rmsSumRef.current;

        cleanupAudioResources();
        setIsRecording(false);
        setRecordingSec(0);

        const blob = new Blob(chunksRef.current, { type: preferredMime.split(';')[0] });
        if (blob.size < 800) {
          setError('Registrazione troppo breve. Parla o avvicina la sorgente audio per almeno 2 secondi.');
          return;
        }

        const profile = buildAcousticProfileFromFrames(
          capturedFrames,
          sampleRate,
          durationSec,
          zcrTotal,
          rmsTotal
        );
        setCurrentAcoustic(profile);

        const base64 = await blobToBase64(blob);
        await runRecognitionRequest({
          inputMode: 'microphone',
          audioBase64: base64,
          mimeType: preferredMime.split(';')[0],
          acousticProfile: profile,
        });
      };

      const freqBuf = new Uint8Array(node.frequencyBinCount);
      const timeBuf = new Uint8Array(node.fftSize);
      samplerRef.current = window.setInterval(() => {
        node.getByteFrequencyData(freqBuf);
        node.getByteTimeDomainData(timeBuf);
        fftFramesRef.current.push(new Uint8Array(freqBuf));

        let sq = 0;
        let zc = 0;
        for (let i = 0; i < timeBuf.length; i++) {
          const v = (timeBuf[i] - 128) / 128;
          sq += v * v;
          if (i > 0) {
            const prev = (timeBuf[i - 1] - 128) / 128;
            if ((prev >= 0 && v < 0) || (prev < 0 && v >= 0)) zc++;
          }
        }
        const rms = Math.sqrt(sq / timeBuf.length);
        rmsSumRef.current += rms;
        zcrSumRef.current += zc / timeBuf.length;
        setLiveLevel(Math.min(1, rms * 4.5));
      }, 100);

      timerRef.current = window.setInterval(() => {
        const elapsed = (performance.now() - recordStartRef.current) / 1000;
        setRecordingSec(elapsed);
        if (elapsed >= 10) {
          stopRecording();
        }
      }, 100);

      recorder.start(250);
      setIsRecording(true);
    } catch {
      cleanupAudioResources();
      setError(
        'Accesso al microfono negato o non disponibile. Consenti il microfono nel browser oppure carica un file audio.'
      );
    }
  };

  const stopRecording = () => {
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== 'inactive') {
      rec.stop();
    } else {
      cleanupAudioResources();
      setIsRecording(false);
    }
  };

  const handleFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 18 * 1024 * 1024) {
      setError('Il file supera 18 MB. Estrai una clip di 5-20 secondi per il riconoscimento rapido.');
      return;
    }

    setUploadedFileName(file.name);
    setError(null);
    setIsAnalyzing(true);
    setActiveStageIdx(0);

    try {
      const [profile, base64] = await Promise.all([
        analyzeAudioBlob(file).catch(() => null),
        blobToBase64(file),
      ]);
      setCurrentAcoustic(profile);
      await runRecognitionRequest({
        inputMode: 'upload',
        audioBase64: base64,
        mimeType: file.type || 'audio/mpeg',
        acousticProfile: profile,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossibile elaborare il file selezionato.');
      setIsAnalyzing(false);
    } finally {
      e.target.value = '';
    }
  };

  const handleDialogueSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!dialogueInput.trim()) return;
    setCurrentAcoustic(null);
    await runRecognitionRequest({
      inputMode: 'dialogue',
      dialogueText: dialogueInput.trim(),
      acousticProfile: null,
    });
  };

  const runProbe = async (probe: SampleProbe) => {
    setInputTab('dialogue');
    setDialogueInput(probe.dialoguePrompt);
    setCurrentAcoustic(null);
    await runRecognitionRequest({
      inputMode: 'probe',
      dialogueText: probe.dialoguePrompt,
      acousticProfile: null,
    });
  };

  // Ref keeps keyboard handler synced with latest state & callbacks without re-binding on every tick
  const keyboardActionsRef = useRef({
    isRecording,
    isAnalyzing,
    inputTab,
    showShortcuts,
    startRecording,
    stopRecording,
    flashShortcutFeedback,
  });
  keyboardActionsRef.current = {
    isRecording,
    isAnalyzing,
    inputTab,
    showShortcuts,
    startRecording,
    stopRecording,
    flashShortcutFeedback,
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Do not intercept shortcuts when a modal dialog is open
      if (document.querySelector('[role="dialog"]')) return;

      const target = e.target as HTMLElement | null;
      const tagName = target?.tagName ?? '';
      const isEditable =
        tagName === 'INPUT' ||
        tagName === 'TEXTAREA' ||
        tagName === 'SELECT' ||
        Boolean(target?.isContentEditable);

      const {
        isRecording: recording,
        isAnalyzing: analyzing,
        inputTab: tab,
        showShortcuts: legendOpen,
        startRecording: startMic,
        stopRecording: stopMic,
        flashShortcutFeedback: notify,
      } = keyboardActionsRef.current;

      // Allow Esc to stop active recording or close shortcut guide even when focused
      if (e.key === 'Escape') {
        if (recording) {
          e.preventDefault();
          stopMic();
          notify('Registrazione fermata (Esc)');
          return;
        }
        if (legendOpen) {
          e.preventDefault();
          setShowShortcuts(false);
          return;
        }
        if (isEditable) {
          target?.blur();
        }
        return;
      }

      if (isEditable) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      // Space: Start / stop microphone capture
      if (e.code === 'Space') {
        if (e.repeat) {
          e.preventDefault();
          return;
        }
        // Let focused buttons/links other than the mic button handle their own Space click naturally
        if (tagName === 'BUTTON' || tagName === 'A') {
          const ariaLabel = target?.getAttribute('aria-label') || '';
          if (
            !ariaLabel.includes('microfono') &&
            !ariaLabel.includes('registrazione')
          ) {
            return;
          }
        }
        e.preventDefault();
        if (analyzing) return;
        if (recording) {
          stopMic();
          notify('Matching avviato (Spazio)');
        } else {
          if (tab !== 'microphone') setInputTab('microphone');
          void startMic();
          notify('Ascolto microfono (Spazio)');
        }
        return;
      }

      if (e.repeat) return;

      // 1 / 2 / 3: Switch input mode
      if ((e.key === '1' || e.key === '2' || e.key === '3') && !recording && !analyzing) {
        e.preventDefault();
        if (e.key === '1') {
          setInputTab('microphone');
          notify('Modalità Microfono (1)');
        } else if (e.key === '2') {
          setInputTab('upload');
          notify('Modalità Carica clip (2)');
        } else {
          setInputTab('dialogue');
          notify('Modalità Dialogo (3)');
          window.setTimeout(() => dialogueTextareaRef.current?.focus(), 20);
        }
        return;
      }

      // U: Open audio clip file picker directly
      if ((e.key === 'u' || e.key === 'U') && !recording && !analyzing) {
        e.preventDefault();
        setInputTab('upload');
        notify('Seleziona clip audio (U)');
        window.setTimeout(() => fileInputRef.current?.click(), 20);
        return;
      }

      // [ / ] or - / +: Adjust minimum confidence threshold by 5%
      if (e.key === '[' || e.key === '-') {
        e.preventDefault();
        setMinConfidence((prev) => {
          const next = Math.max(30, prev - 5);
          notify(`Soglia confidenza: ${next}%`);
          return next;
        });
        return;
      }

      if (e.key === ']' || e.key === '+' || e.key === '=') {
        e.preventDefault();
        setMinConfidence((prev) => {
          const next = Math.min(95, prev + 5);
          notify(`Soglia confidenza: ${next}%`);
          return next;
        });
        return;
      }

      // ?: Toggle keyboard shortcuts panel
      if (e.key === '?') {
        e.preventDefault();
        setShowShortcuts((prev) => !prev);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const sensitivityLabel =
    minConfidence < 60 ? 'Permissiva' : minConfidence <= 80 ? 'Bilanciata' : 'Rigorosa';

  const confidenceTone = (result: RecognitionResult) => {
    if (!result.matched) {
      return {
        validated: false,
        belowThreshold: false,
        label: 'Nessun riscontro certo',
        textClass: 'text-red-400',
        barClass: 'bg-red-500',
      };
    }
    if (result.confidence >= minConfidence) {
      return {
        validated: true,
        belowThreshold: false,
        label: `Validato (≥ ${minConfidence}%)`,
        textClass: 'text-emerald-400',
        barClass: 'bg-emerald-500',
      };
    }
    return {
      validated: false,
      belowThreshold: true,
      label: `Sotto soglia (< ${minConfidence}%)`,
      textClass: 'text-amber-400',
      barClass: 'bg-amber-500',
    };
  };

  return (
    <div className="space-y-8">
      {/* Main 2-column studio split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left Column: Primary Focal Anchor — Shazam-style Cinema Audio Capture Console */}
        <section className="lg:col-span-5 relative rounded-xl border border-white/[0.08] bg-[#12151C] overflow-hidden flex flex-col justify-between">
          {/* Subtle atmospheric Foley studio photography behind upper stage with measured dark scrim */}
          <div className="relative px-6 pt-6 pb-8 flex-1 flex flex-col justify-between">
            <div className="absolute inset-0 pointer-events-none">
              <img
                src="/src/assets/images/cinema_soundstage_hero_1796740834593.jpg"
                alt="Console di missaggio audio cinematografico"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover opacity-20"
              />
              <div className="absolute inset-0 bg-gradient-to-b from-[#12151C]/75 via-[#12151C]/90 to-[#12151C]" />
            </div>

            <div className="relative z-10">
              <div className="flex items-center justify-between gap-4">
                <span className="text-xs text-slate-400">
                  Cattura audio e impronta spettrale
                </span>
                <span className="text-xs font-mono tabular-nums text-slate-400">
                  {indexedCount} scene in indice
                </span>
              </div>
              <h1 className="mt-2 text-2xl sm:text-3xl font-semibold tracking-tight text-white">
                Identifica film e scene dal dialogo
              </h1>
              <p className="mt-2 text-sm text-slate-300 leading-relaxed">
                Avvicina il microfono allo schermo, carica un estratto audio o incolla una battuta per
                risalire a titolo, episodio e timecode.
              </p>

              {/* Segmented functional mode switcher */}
              <div className="mt-6 grid grid-cols-3 gap-1 p-1 bg-[#0B0D11]/90 border border-white/[0.07] rounded-lg">
                <button
                  type="button"
                  onClick={() => setInputTab('microphone')}
                  disabled={isRecording || isAnalyzing}
                  className={`px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    inputTab === 'microphone'
                      ? 'bg-[#1D222E] text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Microfono
                </button>
                <button
                  type="button"
                  onClick={() => setInputTab('upload')}
                  disabled={isRecording || isAnalyzing}
                  className={`px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    inputTab === 'upload'
                      ? 'bg-[#1D222E] text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Carica clip
                </button>
                <button
                  type="button"
                  onClick={() => setInputTab('dialogue')}
                  disabled={isRecording || isAnalyzing}
                  className={`px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    inputTab === 'dialogue'
                      ? 'bg-[#1D222E] text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Dialogo / Test
                </button>
              </div>
            </div>

            {/* Mode Content */}
            <div className="relative z-10 my-8 flex flex-col items-center justify-center">
              {inputTab === 'microphone' && (
                <div className="flex flex-col items-center text-center w-full">
                  <div className="relative flex items-center justify-center">
                    {/* Live acoustic amplitude ring */}
                    <div
                      className="absolute rounded-full border border-[#E55A2B]/40 transition-transform duration-100 pointer-events-none"
                      style={{
                        width: 176,
                        height: 176,
                        transform: isRecording ? `scale(${1 + liveLevel * 0.32})` : 'scale(0.96)',
                        opacity: isRecording ? 0.85 : 0.2,
                      }}
                    />
                    <div
                      className="absolute rounded-full bg-[#E55A2B]/10 transition-transform duration-150 pointer-events-none"
                      style={{
                        width: 204,
                        height: 204,
                        transform: isRecording ? `scale(${1 + liveLevel * 0.45})` : 'scale(0.92)',
                        opacity: isRecording ? 0.6 : 0,
                      }}
                    />
                    <button
                      type="button"
                      onClick={isRecording ? stopRecording : startRecording}
                      disabled={isAnalyzing}
                      aria-label={isRecording ? 'Ferma registrazione e identifica' : 'Avvia ascolto dal microfono'}
                      className={`relative z-10 w-36 h-36 rounded-full flex flex-col items-center justify-center gap-2 transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#E55A2B] cursor-pointer ${
                        isRecording
                          ? 'bg-[#DC2626] hover:bg-[#B91C1C] text-white shadow-[0_0_40px_rgba(220,38,38,0.35)]'
                          : 'bg-[#E55A2B] hover:bg-[#F06A3B] text-white shadow-[0_0_40px_rgba(229,90,43,0.28)]'
                      } disabled:opacity-60`}
                    >
                      {isAnalyzing ? (
                        <>
                          <Loader2 className="w-8 h-8 animate-spin" />
                          <span className="text-xs font-medium">Analisi...</span>
                        </>
                      ) : isRecording ? (
                        <>
                          <Square className="w-7 h-7 fill-current" />
                          <span className="text-xs font-mono tabular-nums font-medium">
                            00:{recordingSec.toFixed(1).padStart(4, '0')}
                          </span>
                        </>
                      ) : (
                        <>
                          <Mic className="w-8 h-8" />
                          <span className="text-xs font-semibold">Ascolta scena</span>
                        </>
                      )}
                    </button>
                  </div>

                  <p className="mt-6 text-xs text-slate-400 max-w-xs">
                    {isRecording
                      ? 'Registrazione attiva (stop automatico a 10s). Clicca o premi Spazio per fermare e lanciare il matching.'
                      : 'Cattura 4–10 secondi di dialogo da TV, cinema o laptop. Funziona sia con doppiaggio italiano che audio originale.'}
                  </p>
                  <div className="mt-3 flex items-center justify-center gap-2 text-[11px] text-slate-500">
                    <span>
                      Premi{' '}
                      <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#0B0D11] border border-white/[0.12] text-slate-300">
                        Spazio
                      </kbd>{' '}
                      per {isRecording ? 'fermare' : 'avviare'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={() => setShowShortcuts((prev) => !prev)}
                      className="inline-flex items-center gap-1 text-slate-400 hover:text-white transition-colors cursor-pointer"
                    >
                      <Keyboard className="w-3 h-3" />
                      Scorciatoie
                    </button>
                  </div>
                </div>
              )}

              {inputTab === 'upload' && (
                <div className="w-full">
                  <label className="flex flex-col items-center justify-center gap-3 px-6 py-10 bg-[#0B0D11]/85 border border-dashed border-white/[0.18] hover:border-[#E55A2B] rounded-xl cursor-pointer transition-colors text-center">
                    <div className="w-12 h-12 rounded-full bg-[#1D222E] flex items-center justify-center text-[#E55A2B]">
                      {isAnalyzing ? (
                        <Loader2 className="w-6 h-6 animate-spin" />
                      ) : (
                        <Upload className="w-5 h-5" />
                      )}
                    </div>
                    <div>
                      <p className="text-sm font-medium text-white">
                        {uploadedFileName && isAnalyzing
                          ? `Analisi di ${uploadedFileName}...`
                          : 'Seleziona un file audio o estratto video'}
                      </p>
                      <p className="mt-1 text-xs text-slate-400">
                        MP3, WAV, M4A, OGG, WEBM o MP4 fino a 18 MB
                      </p>
                    </div>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="audio/*,video/mp4,video/webm"
                      onChange={handleFileUpload}
                      disabled={isAnalyzing}
                      className="hidden"
                    />
                  </label>
                </div>
              )}

              {inputTab === 'dialogue' && (
                <form onSubmit={handleDialogueSubmit} className="w-full space-y-3">
                  <label className="block text-xs font-medium text-slate-300">
                    Descrivi la scena o trascrivi una battuta sentita nel video
                  </label>
                  <textarea
                    ref={dialogueTextareaRef}
                    rows={4}
                    value={dialogueInput}
                    onChange={(e) => setDialogueInput(e.target.value)}
                    onKeyDown={(e) => {
                      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && dialogueInput.trim() && !isAnalyzing) {
                        e.preventDefault();
                        void runRecognitionRequest({
                          inputMode: 'dialogue',
                          dialogueText: dialogueInput.trim(),
                          acousticProfile: null,
                        });
                      }
                    }}
                    placeholder="Es. Una scena in una stanza di interrogatorio dove Joker provoca Batman sul caos..."
                    className="w-full px-3.5 py-2.5 text-sm bg-[#0B0D11] border border-white/[0.12] rounded-lg text-white placeholder-slate-500 focus:outline-none focus:border-[#E55A2B]"
                  />
                  <button
                    type="submit"
                    disabled={isAnalyzing || !dialogueInput.trim()}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#E55A2B] hover:bg-[#F06A3B] disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
                  >
                    {isAnalyzing ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Search className="w-4 h-4" />
                    )}
                    {isAnalyzing ? 'Ricerca vettoriale in corso...' : 'Identifica titolo e scena'}
                  </button>
                  <p className="text-[11px] text-slate-500 text-center">
                    Premi{' '}
                    <kbd className="font-mono text-[10px] px-1 py-0.5 rounded bg-[#0B0D11] border border-white/[0.1] text-slate-300">
                      Ctrl/⌘ + Invio
                    </kbd>{' '}
                    per inviare subito
                  </p>
                </form>
              )}
            </div>

            {shortcutFeedback && (
              <div className="relative z-10 mb-3 text-center text-[11px] font-mono text-[#E55A2B]">
                {shortcutFeedback}
              </div>
            )}

            {showShortcuts && (
              <div className="relative z-10 mb-4 rounded-lg bg-[#0B0D11]/95 border border-white/[0.09] p-3.5 text-xs space-y-2">
                <div className="flex items-center justify-between text-slate-200 font-medium">
                  <span className="inline-flex items-center gap-1.5">
                    <Keyboard className="w-3.5 h-3.5 text-[#E55A2B]" />
                    Scorciatoie da tastiera
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowShortcuts(false)}
                    className="text-[11px] text-slate-400 hover:text-white cursor-pointer"
                  >
                    Chiudi
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-[11px] text-slate-400">
                  <div className="flex items-center justify-between gap-2">
                    <span>Avvia / ferma mic</span>
                    <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#12151C] border border-white/[0.1] text-slate-200">
                      Spazio
                    </kbd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span>Stop rapido</span>
                    <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#12151C] border border-white/[0.1] text-slate-200">
                      Esc
                    </kbd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span>Cambia modalità</span>
                    <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#12151C] border border-white/[0.1] text-slate-200">
                      1 / 2 / 3
                    </kbd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span>Carica clip audio</span>
                    <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#12151C] border border-white/[0.1] text-slate-200">
                      U
                    </kbd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span>Soglia ±5%</span>
                    <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#12151C] border border-white/[0.1] text-slate-200">
                      [ / ]
                    </kbd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span>Mostra / nascondi</span>
                    <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#12151C] border border-white/[0.1] text-slate-200">
                      ?
                    </kbd>
                  </div>
                </div>
              </div>
            )}

            {/* Bottom confidence threshold slider, quick probes & error */}
            <div className="relative z-10 space-y-4 pt-4 border-t border-white/[0.07]">
              {/* Minimum Confidence Validation Slider */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <label htmlFor="min-confidence-slider" className="text-slate-300 font-medium">
                    Soglia confidenza minima
                  </label>
                  <span className="font-mono tabular-nums text-white">
                    {minConfidence}% <span className="text-slate-400 font-sans">· {sensitivityLabel}</span>
                  </span>
                </div>
                <input
                  id="min-confidence-slider"
                  type="range"
                  min={30}
                  max={95}
                  step={1}
                  value={minConfidence}
                  onChange={(e) => setMinConfidence(Number(e.target.value))}
                  aria-label="Soglia di confidenza minima per validare il riconoscimento audio"
                  className="w-full h-1.5 bg-[#0B0D11] rounded-lg accent-[#E55A2B] cursor-pointer"
                />
                <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-slate-500">
                  <span>30%</span>
                  <span>60%</span>
                  <span>75%</span>
                  <span>95%</span>
                </div>
              </div>

              {error && (
                <div className="flex items-start gap-2.5 px-3.5 py-2.5 text-xs text-red-200 bg-red-950/50 border border-red-500/30 rounded-lg">
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-slate-400">Test rapidi su scene campionate</span>
                <div className="flex items-center gap-3">
                  {history.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        exportResultsToJson(history, { scope: 'full' }, 'cinescan-storico-scene')
                      }
                      className="inline-flex items-center gap-1 text-xs font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <FileJson className="w-3.5 h-3.5 text-[#E55A2B]" />
                      Storico JSON ({history.length})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onOpenIndexModal}
                    className="text-xs font-medium text-[#E55A2B] hover:text-[#F06A3B] transition-colors whitespace-nowrap cursor-pointer"
                  >
                    + Aggiungi tua scena
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {SAMPLE_PROBES.slice(2).map((probe) => (
                  <button
                    key={probe.id}
                    type="button"
                    disabled={isAnalyzing || isRecording}
                    onClick={() => runProbe(probe)}
                    className="text-left px-3 py-2 rounded-lg bg-[#0B0D11]/80 border border-white/[0.07] hover:border-white/[0.18] transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    <div className="text-xs font-medium text-slate-200 truncate">{probe.label}</div>
                    <div className="text-[11px] text-slate-500 truncate mt-0.5">{probe.subtitle}</div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Right Column: Live Spectrogram + Recognition Output */}
        <section className="lg:col-span-7 rounded-xl border border-white/[0.08] bg-[#12151C] p-6 flex flex-col justify-between gap-6">
          {/* Top Spectrogram & Real DSP Telemetry Strip */}
          <div className="space-y-3">
            <D3Spectrogram
              analyser={analyser}
              isRecording={isRecording}
              isAnalyzing={isAnalyzing}
              acousticProfile={currentAcoustic}
            />

            <DominantFrequenciesPanel
              analyser={analyser}
              isRecording={isRecording}
              isAnalyzing={isAnalyzing}
              acousticProfile={currentAcoustic}
            />

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-1 text-xs">
              <div>
                <div className="text-slate-500">Centroide spettrale</div>
                <div className="mt-0.5 font-mono tabular-nums text-slate-200">
                  {currentAcoustic ? `${currentAcoustic.spectralCentroidHz} Hz` : '—'}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Zero Crossing Rate</div>
                <div className="mt-0.5 font-mono tabular-nums text-slate-200">
                  {currentAcoustic ? currentAcoustic.zeroCrossingRate.toFixed(4) : '—'}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Picchi costellazione</div>
                <div className="mt-0.5 font-mono tabular-nums text-slate-200">
                  {currentAcoustic ? currentAcoustic.constellationPeaks : '—'}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Dimensioni vettore</div>
                <div className="mt-0.5 font-mono tabular-nums text-slate-200">
                  {activeResult?.vectorDimensionCount
                    ? `${activeResult.vectorDimensionCount} D`
                    : '3072 D'}
                </div>
              </div>
            </div>
          </div>

          <div className="border-t border-white/[0.07]" />

          {/* Lower Region: Processing State / Result Showcase / Idle Featured Probes */}
          {isAnalyzing ? (
            <div className="py-6 space-y-5 flex-1 flex flex-col justify-center">
              <div className="flex items-center gap-3">
                <Loader2 className="w-5 h-5 text-[#E55A2B] animate-spin" />
                <h2 className="text-lg font-semibold text-white">
                  Elaborazione impronta audio e matching vettoriale
                </h2>
              </div>
              <div className="space-y-2.5">
                {PIPELINE_STEPS.map((step, idx) => {
                  const done = idx < activeStageIdx;
                  const active = idx === activeStageIdx;
                  return (
                    <div
                      key={step}
                      className="flex items-center justify-between text-sm py-1.5 border-b border-white/[0.04] last:border-b-0"
                    >
                      <span
                        className={
                          done
                            ? 'text-slate-300'
                            : active
                              ? 'text-white font-medium'
                              : 'text-slate-500'
                        }
                      >
                        {idx + 1}. {step}
                      </span>
                      <span className="text-xs font-mono text-slate-400">
                        {done ? 'Completato' : active ? 'In corso' : 'In coda'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : activeResult ? (
            <div className="space-y-6 flex-1">
              {/* Primary Identification Header */}
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                    <span>{activeResult.mediaType}</span>
                    {activeResult.year > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{activeResult.year}</span>
                      </>
                    )}
                    {activeResult.directorOrCreator && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{activeResult.directorOrCreator}</span>
                      </>
                    )}
                    {activeResult.seasonEpisode && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-slate-200 font-medium">{activeResult.seasonEpisode}</span>
                      </>
                    )}
                  </div>
                  <h2 className="text-2xl sm:text-3xl font-semibold text-white leading-tight">
                    {activeResult.title}
                  </h2>
                  {activeResult.originalTitle && activeResult.originalTitle !== activeResult.title && (
                    <p className="text-xs text-slate-400">
                      Titolo originale: {activeResult.originalTitle}
                    </p>
                  )}
                </div>

                <div className="sm:text-right shrink-0">
                  <div className="flex items-center sm:justify-end gap-1.5 text-xs font-medium">
                    {confidenceTone(activeResult).validated ? (
                      <CheckCircle2 className={`w-4 h-4 ${confidenceTone(activeResult).textClass}`} />
                    ) : (
                      <AlertCircle className={`w-4 h-4 ${confidenceTone(activeResult).textClass}`} />
                    )}
                    <span className={confidenceTone(activeResult).textClass}>
                      {confidenceTone(activeResult).label}
                    </span>
                  </div>
                  <div className="mt-1 text-2xl font-mono tabular-nums font-semibold text-white">
                    {activeResult.confidence}%
                  </div>
                </div>
              </div>

              {confidenceTone(activeResult).belowThreshold && (
                <div className="flex items-start gap-2.5 px-3.5 py-2.5 text-xs text-amber-200 bg-amber-950/35 border border-amber-500/30 rounded-lg">
                  <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <span>
                    Corrispondenza non validata: la confidenza rilevata ({activeResult.confidence}%) è
                    inferiore alla soglia minima impostata ({minConfidence}%). Riduci la soglia o ripeti
                    la cattura audio.
                  </span>
                </div>
              )}

              {/* Scene Name & Timecode Timeline */}
              <div className="space-y-2.5 pt-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <div className="flex items-center gap-2 font-medium text-slate-100">
                    <Clock className="w-4 h-4 text-[#E55A2B] shrink-0" />
                    <span>{activeResult.sceneTitle}</span>
                  </div>
                  <div className="font-mono tabular-nums text-xs text-slate-300">
                    <span className="text-[#E55A2B] font-semibold">{activeResult.estimatedTimecode}</span>
                    {activeResult.runtimeTotal && activeResult.runtimeTotal !== '00:00:00' && (
                      <span className="text-slate-500"> / {activeResult.runtimeTotal}</span>
                    )}
                  </div>
                </div>

                {/* Scrubber bar */}
                <div className="relative h-1.5 bg-[#0B0D11] rounded-full overflow-hidden">
                  <div
                    className="absolute inset-y-0 left-0 bg-[#E55A2B] rounded-full transition-all duration-300"
                    style={{ width: `${Math.max(2, activeResult.progressPercent)}%` }}
                  />
                </div>
              </div>

              {/* Dialogue & Context */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-1 text-sm">
                <div className="space-y-1.5">
                  <div className="text-xs text-slate-400">
                    Dialogo rilevato · {activeResult.languageDetected}
                  </div>
                  <p className="text-slate-100 leading-relaxed">
                    “{activeResult.transcribedDialogue}”
                  </p>
                  {activeResult.characters.length > 0 && (
                    <div className="pt-1 text-xs text-slate-400">
                      Personaggi: <span className="text-slate-200">{activeResult.characters.join(', ')}</span>
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <div className="text-xs text-slate-400">Contesto della scena e acustica</div>
                  <p className="text-slate-300 leading-relaxed">{activeResult.sceneContext}</p>
                  {activeResult.acousticNotes && (
                    <p className="text-xs text-slate-400 pt-1">{activeResult.acousticNotes}</p>
                  )}
                </div>
              </div>

              {/* Visual Confidence Diagnostic & Instant Export */}
              <ConfidenceVisualPanel
                result={activeResult}
                scenes={scenes}
                minConfidence={minConfidence}
              />

              {/* Vector Nearest Neighbors Table */}
              {activeResult.vectorMatches.length > 0 && (
                <div className="pt-4 border-t border-white/[0.07] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-slate-200">
                      Top candidati nel database vettoriale (Cosine + DSP)
                    </span>
                    <span className="font-mono tabular-nums text-slate-400">
                      Embed {activeResult.processingMs.embedding}ms · ANN {activeResult.processingMs.vectorSearch}ms · Totale {activeResult.processingMs.total}ms
                    </span>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-white/[0.07] text-slate-400">
                          <th className="py-2 pr-3 font-medium">Titolo e scena</th>
                          <th className="py-2 px-3 font-medium">Timecode</th>
                          <th className="py-2 px-3 font-medium text-right">Coseno</th>
                          <th className="py-2 pl-3 font-medium text-right">Score ibrido</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.05]">
                        {activeResult.vectorMatches.slice(0, 4).map((hit) => {
                          const isWinner = activeResult.catalogMatchId === hit.sceneId;
                          return (
                            <tr
                              key={hit.sceneId}
                              className={isWinner ? 'bg-[#E55A2B]/[0.08]' : 'hover:bg-white/[0.02]'}
                            >
                              <td className="py-2 pr-3">
                                <span className={isWinner ? 'text-white font-medium' : 'text-slate-200'}>
                                  {hit.title}
                                </span>
                                <span className="text-slate-500"> · {hit.sceneTitle}</span>
                              </td>
                              <td className="py-2 px-3 font-mono tabular-nums text-slate-400 whitespace-nowrap">
                                {hit.timecode}
                              </td>
                              <td className="py-2 px-3 font-mono tabular-nums text-right text-slate-300">
                                {hit.cosineSimilarity.toFixed(3)}
                              </td>
                              <td className="py-2 pl-3 font-mono tabular-nums text-right font-medium text-slate-100">
                                {(hit.hybridScore * 100).toFixed(1)}%
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-5 flex-1 flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-2 text-xs text-slate-400">
                  <AudioLines className="w-3.5 h-3.5 text-[#E55A2B]" />
                  <span>Pronto per la scansione</span>
                </div>
                <h2 className="mt-1.5 text-lg font-semibold text-white">
                  Prova subito su due scene cinematografiche di esempio
                </h2>
                <p className="mt-1 text-sm text-slate-400">
                  Seleziona un fotogramma per simulare una query di dialogo e osservare il matching vettoriale
                  e la risoluzione del timecode in tempo reale.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {SAMPLE_PROBES.slice(0, 2).map((probe) => (
                  <button
                    key={probe.id}
                    type="button"
                    onClick={() => runProbe(probe)}
                    className="group relative aspect-video rounded-lg overflow-hidden border border-white/[0.08] hover:border-[#E55A2B]/60 text-left transition-colors cursor-pointer bg-[#0B0D11]"
                  >
                    {probe.image && (
                      <img
                        src={probe.image}
                        alt={probe.label}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                      />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/45 to-transparent" />
                    <div className="absolute inset-x-0 bottom-0 p-3.5 flex items-end justify-between gap-2">
                      <div>
                        <div className="text-sm font-semibold text-white leading-snug">
                          {probe.label}
                        </div>
                        <div className="text-[11px] text-slate-300 mt-0.5">{probe.subtitle}</div>
                      </div>
                      <span className="w-8 h-8 rounded-full bg-[#E55A2B] text-white flex items-center justify-center shrink-0">
                        <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

import { useEffect, useMemo, useRef, useState } from 'react';
import { Activity, Lock, RotateCcw } from 'lucide-react';
import type { AcousticProfile } from '../types';

interface DominantFrequenciesPanelProps {
  analyser: AnalyserNode | null;
  isRecording: boolean;
  isAnalyzing: boolean;
  acousticProfile: AcousticProfile | null;
}

interface DominantPeak {
  freqHz: number;
  intensity: number; // 0..1
  db: number; // approx -70..0 dB
  note: string;
  role: string;
}

interface BandBalance {
  low: number; // < 250 Hz
  voice: number; // 250 - 1500 Hz
  presence: number; // 1500 - 4500 Hz
  air: number; // > 4500 Hz
}

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

const MEL_BAND_FREQS = [
  85, 130, 190, 270, 370, 500, 660, 860, 1120, 1450, 1880, 2420, 3120, 4020, 5200, 6800,
];

function freqToNote(hz: number): string {
  if (!Number.isFinite(hz) || hz < 20) return '—';
  const midi = Math.round(12 * Math.log2(hz / 440) + 69);
  const name = NOTE_NAMES[((midi % 12) + 12) % 12];
  const octave = Math.floor(midi / 12) - 1;
  return `${name}${octave}`;
}

function classifyCinemaBand(hz: number): string {
  if (hz < 120) return 'Sub-bass / Effetti';
  if (hz < 320) return 'Fondamentale voce';
  if (hz < 1000) return 'Corpo dialogo';
  if (hz < 3200) return 'Formanti dialogo';
  if (hz < 6500) return 'Presenza / Sibilanti';
  return 'Aria / Brillantezza';
}

function formatFreq(hz: number): string {
  if (hz >= 1000) {
    return `${(hz / 1000).toFixed(2)} kHz`;
  }
  return `${Math.round(hz)} Hz`;
}

function extractLivePeaks(
  byteData: Uint8Array,
  sampleRate: number,
  fftSize: number
): { peaks: DominantPeak[]; balance: BandBalance; f0Hz: number | null } {
  const binHz = sampleRate / fftSize;
  const minBin = Math.max(2, Math.floor(60 / binHz));
  const maxBin = Math.min(byteData.length - 2, Math.floor(10000 / binHz));

  // Compute 4-band cinema energy balance
  let lowSum = 0;
  let lowN = 0;
  let voiceSum = 0;
  let voiceN = 0;
  let presSum = 0;
  let presN = 0;
  let airSum = 0;
  let airN = 0;

  for (let i = minBin; i <= maxBin; i++) {
    const f = i * binHz;
    const v = byteData[i] / 255;
    if (f < 250) {
      lowSum += v;
      lowN++;
    } else if (f < 1500) {
      voiceSum += v;
      voiceN++;
    } else if (f < 4500) {
      presSum += v;
      presN++;
    } else {
      airSum += v;
      airN++;
    }
  }

  const rawLow = lowN ? lowSum / lowN : 0;
  const rawVoice = voiceN ? voiceSum / voiceN : 0;
  const rawPres = presN ? presSum / presN : 0;
  const rawAir = airN ? airSum / airN : 0;
  const totalRaw = rawLow + rawVoice + rawPres + rawAir;

  const balance: BandBalance =
    totalRaw > 0.001
      ? {
          low: Math.round((rawLow / totalRaw) * 100),
          voice: Math.round((rawVoice / totalRaw) * 100),
          presence: Math.round((rawPres / totalRaw) * 100),
          air: Math.max(
            0,
            100 -
              Math.round((rawLow / totalRaw) * 100) -
              Math.round((rawVoice / totalRaw) * 100) -
              Math.round((rawPres / totalRaw) * 100)
          ),
        }
      : { low: 0, voice: 0, presence: 0, air: 0 };

  // Find local maxima with parabolic sub-bin interpolation
  const candidates: Array<{ bin: number; mag: number; freqHz: number }> = [];
  for (let i = minBin; i <= maxBin; i++) {
    const curr = byteData[i];
    if (curr < 24) continue;
    const prev = byteData[i - 1];
    const next = byteData[i + 1];
    if (curr >= prev && curr >= next && (curr > prev || curr > next)) {
      const denom = prev - 2 * curr + next;
      const delta = denom !== 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (prev - next)) / denom)) : 0;
      const freqHz = (i + delta) * binHz;
      candidates.push({ bin: i, mag: curr, freqHz });
    }
  }

  // Sort strongest first and enforce minimum frequency separation so peaks represent distinct bands/formants
  candidates.sort((a, b) => b.mag - a.mag);
  const selected: typeof candidates = [];
  for (const cand of candidates) {
    const tooClose = selected.some(
      (s) => Math.abs(s.bin - cand.bin) < 4 || Math.abs(s.freqHz - cand.freqHz) < Math.max(55, s.freqHz * 0.14)
    );
    if (!tooClose) {
      selected.push(cand);
      if (selected.length >= 5) break;
    }
  }

  const peaks: DominantPeak[] = selected.map((c) => {
    const intensity = Math.max(0, Math.min(1, c.mag / 255));
    const db = Number((-68 + intensity * 64).toFixed(1));
    return {
      freqHz: c.freqHz,
      intensity,
      db,
      note: freqToNote(c.freqHz),
      role: classifyCinemaBand(c.freqHz),
    };
  });

  // Fundamental vocal frequency estimate (strongest peak in human voice fundamental range 85-420 Hz)
  const vocalPeak = candidates.find((c) => c.freqHz >= 85 && c.freqHz <= 420);
  return {
    peaks,
    balance,
    f0Hz: vocalPeak ? vocalPeak.freqHz : peaks[0]?.freqHz ?? null,
  };
}

function extractProfilePeaks(profile: AcousticProfile): {
  peaks: DominantPeak[];
  balance: BandBalance;
  f0Hz: number | null;
} {
  const bands = profile.dominantBands ?? [];
  const indexed = bands.map((energy, i) => ({
    freqHz: MEL_BAND_FREQS[i] ?? 100 + i * 380,
    energy: Math.max(0, Math.min(1, energy)),
  }));

  let low = 0;
  let voice = 0;
  let presence = 0;
  let air = 0;
  for (const b of indexed) {
    if (b.freqHz < 250) low += b.energy;
    else if (b.freqHz < 1500) voice += b.energy;
    else if (b.freqHz < 4500) presence += b.energy;
    else air += b.energy;
  }
  const sum = low + voice + presence + air;
  const balance: BandBalance =
    sum > 0.001
      ? {
          low: Math.round((low / sum) * 100),
          voice: Math.round((voice / sum) * 100),
          presence: Math.round((presence / sum) * 100),
          air: Math.max(
            0,
            100 -
              Math.round((low / sum) * 100) -
              Math.round((voice / sum) * 100) -
              Math.round((presence / sum) * 100)
          ),
        }
      : { low: 25, voice: 35, presence: 25, air: 15 };

  const top = [...indexed]
    .sort((a, b) => b.energy - a.energy)
    .slice(0, 5)
    .map((b) => ({
      freqHz: b.freqHz,
      intensity: b.energy,
      db: Number((profile.rmsDb - (1 - b.energy) * 26).toFixed(1)),
      note: freqToNote(b.freqHz),
      role: classifyCinemaBand(b.freqHz),
    }));

  const vocal = indexed
    .filter((b) => b.freqHz >= 85 && b.freqHz <= 420)
    .sort((a, b) => b.energy - a.energy)[0];

  return {
    peaks: top,
    balance,
    f0Hz: vocal?.freqHz ?? top[0]?.freqHz ?? null,
  };
}

export function DominantFrequenciesPanel({
  analyser,
  isRecording,
  isAnalyzing,
  acousticProfile,
}: DominantFrequenciesPanelProps) {
  const [peakHold, setPeakHold] = useState(false);
  const [liveData, setLiveData] = useState<{
    peaks: DominantPeak[];
    balance: BandBalance;
    f0Hz: number | null;
  } | null>(null);

  const heldBinsRef = useRef<Uint8Array | null>(null);
  const smoothedBinsRef = useRef<Float32Array | null>(null);
  const peakHoldRef = useRef(peakHold);
  peakHoldRef.current = peakHold;

  useEffect(() => {
    if (!isRecording || !analyser) {
      heldBinsRef.current = null;
      smoothedBinsRef.current = null;
      if (!isRecording) {
        setLiveData(null);
      }
      return;
    }

    const binCount = analyser.frequencyBinCount;
    const rawBuf = new Uint8Array(binCount);
    const smoothBuf = new Float32Array(binCount);
    const workBuf = new Uint8Array(binCount);
    const heldBuf = new Uint8Array(binCount);
    smoothedBinsRef.current = smoothBuf;
    heldBinsRef.current = heldBuf;

    let rafId = 0;
    let lastUiUpdate = 0;

    const tick = (now: number) => {
      analyser.getByteFrequencyData(rawBuf);

      for (let i = 0; i < binCount; i++) {
        // Light exponential smoothing for readable peak readouts
        smoothBuf[i] = smoothBuf[i] * 0.55 + rawBuf[i] * 0.45;
        const val = Math.round(smoothBuf[i]);
        if (val > heldBuf[i]) {
          heldBuf[i] = val;
        }
        workBuf[i] = peakHoldRef.current ? heldBuf[i] : val;
      }

      if (now - lastUiUpdate >= 75) {
        lastUiUpdate = now;
        const sampleRate = analyser.context.sampleRate || 44100;
        setLiveData(extractLivePeaks(workBuf, sampleRate, analyser.fftSize));
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [analyser, isRecording]);

  const staticData = useMemo(
    () => (acousticProfile ? extractProfilePeaks(acousticProfile) : null),
    [acousticProfile]
  );

  const activeData = isRecording && liveData ? liveData : staticData;

  const handleResetHold = () => {
    if (heldBinsRef.current) {
      heldBinsRef.current.fill(0);
    }
  };

  return (
    <div className="rounded-lg bg-[#0B0D11] border border-white/[0.07] p-4 space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Activity className={`w-3.5 h-3.5 shrink-0 ${isRecording ? 'text-[#E55A2B]' : 'text-slate-400'}`} />
          <span className="text-xs font-medium text-slate-200 truncate">
            Frequenze dominanti {isRecording ? 'in tempo reale (FFT)' : acousticProfile ? '(profilo estratto)' : ''}
          </span>
        </div>

        <div className="flex items-center gap-3 text-[11px]">
          {activeData?.f0Hz && (
            <span className="font-mono tabular-nums text-slate-400">
              Picco F0:{' '}
              <span className="text-white font-semibold">{formatFreq(activeData.f0Hz)}</span>{' '}
              ({freqToNote(activeData.f0Hz)})
            </span>
          )}
          {isRecording && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPeakHold((p) => !p)}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] transition-colors cursor-pointer ${
                  peakHold
                    ? 'bg-[#E55A2B]/15 border-[#E55A2B]/50 text-[#F06A3B]'
                    : 'bg-[#12151C] border-white/[0.08] text-slate-400 hover:text-slate-200'
                }`}
              >
                <Lock className="w-2.5 h-2.5" />
                Peak Hold
              </button>
              {peakHold && (
                <button
                  type="button"
                  onClick={handleResetHold}
                  title="Azzera picchi memorizzati"
                  aria-label="Azzera picchi memorizzati"
                  className="p-1 text-slate-400 hover:text-white transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {!activeData || activeData.peaks.length === 0 ? (
        <div className="py-4 text-center text-xs text-slate-500">
          {isAnalyzing
            ? 'Estrazione picchi spettrali dominanti dal segnale...'
            : isRecording
              ? 'In ascolto: avvicina la sorgente audio per rilevare le frequenze dominanti...'
              : 'Avvia il microfono (Spazio) o carica una clip per estrarre i 5 picchi di frequenza dominanti e il bilanciamento vocale.'}
        </div>
      ) : (
        <div className="space-y-3.5">
          {/* Top 5 Dominant Frequency Peak Bars */}
          <div className="space-y-2">
            {activeData.peaks.map((peak, idx) => {
              const pct = Math.max(6, Math.round(peak.intensity * 100));
              const isPrimary = idx === 0;
              return (
                <div
                  key={`${idx}-${Math.round(peak.freqHz)}`}
                  className="grid grid-cols-[20px_78px_40px_1fr_54px] items-center gap-2.5 text-xs"
                >
                  <span className="font-mono tabular-nums text-[10px] text-slate-500">
                    #{idx + 1}
                  </span>

                  <span
                    className={`font-mono tabular-nums font-semibold whitespace-nowrap ${
                      isPrimary ? 'text-[#E55A2B]' : 'text-white'
                    }`}
                  >
                    {formatFreq(peak.freqHz)}
                  </span>

                  <span className="font-mono tabular-nums text-[11px] text-slate-400">
                    {peak.note}
                  </span>

                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center justify-between gap-2 text-[10.5px] leading-none">
                      <span className="text-slate-400 truncate">{peak.role}</span>
                      <span className="font-mono tabular-nums text-slate-500 shrink-0">{pct}%</span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-[#161A23] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-100"
                        style={{
                          width: `${pct}%`,
                          backgroundColor: isPrimary
                            ? '#E55A2B'
                            : idx === 1
                              ? '#F59E0B'
                              : '#38BDF8',
                        }}
                      />
                    </div>
                  </div>

                  <span className="font-mono tabular-nums text-[11px] text-right text-slate-400 whitespace-nowrap">
                    {peak.db.toFixed(1)} dB
                  </span>
                </div>
              );
            })}
          </div>

          {/* 4-Band Cinema Frequency Distribution Meter */}
          <div className="pt-2.5 border-t border-white/[0.06] space-y-1.5">
            <div className="h-1.5 w-full rounded-full bg-[#161A23] overflow-hidden flex">
              <div
                className="h-full bg-[#6366F1] transition-all duration-150"
                style={{ width: `${activeData.balance.low}%` }}
              />
              <div
                className="h-full bg-[#E55A2B] transition-all duration-150"
                style={{ width: `${activeData.balance.voice}%` }}
              />
              <div
                className="h-full bg-[#F59E0B] transition-all duration-150"
                style={{ width: `${activeData.balance.presence}%` }}
              />
              <div
                className="h-full bg-[#38BDF8] transition-all duration-150"
                style={{ width: `${activeData.balance.air}%` }}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] font-mono tabular-nums text-slate-400">
              <span>
                <span className="text-[#818CF8]">Bassi</span> {activeData.balance.low}%
              </span>
              <span>
                <span className="text-[#E55A2B]">Voce</span> {activeData.balance.voice}%
              </span>
              <span>
                <span className="text-[#F59E0B]">Presenza</span> {activeData.balance.presence}%
              </span>
              <span>
                <span className="text-[#38BDF8]">Alti</span> {activeData.balance.air}%
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

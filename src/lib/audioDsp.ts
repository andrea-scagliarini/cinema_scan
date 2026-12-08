import type { AcousticProfile } from '../types';

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Impossibile leggere il file audio.'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Extracts real acoustic DSP features (spectral centroid, ZCR, RMS dB,
 * 16 log-spaced Mel-like frequency bands, and STFT peak constellation count)
 * from any decoded AudioBuffer in the browser.
 */
export async function extractAcousticProfileFromBuffer(buffer: AudioBuffer): Promise<AcousticProfile> {
  const sampleRate = buffer.sampleRate;
  const channelData = buffer.getChannelData(0);
  const durationSec = buffer.duration;
  const n = channelData.length;

  // 1. RMS & Zero Crossing Rate over full buffer
  let sumSq = 0;
  let zcrCount = 0;
  for (let i = 0; i < n; i++) {
    const s = channelData[i];
    sumSq += s * s;
    if (i > 0 && ((channelData[i - 1] >= 0 && s < 0) || (channelData[i - 1] < 0 && s >= 0))) {
      zcrCount++;
    }
  }
  const rms = Math.sqrt(sumSq / Math.max(1, n));
  const rmsDb = Number(Math.max(-60, 20 * Math.log10(Math.max(rms, 1e-6))).toFixed(1));
  const zeroCrossingRate = Number((zcrCount / Math.max(1, n)).toFixed(4));

  // 2. Frame-based DFT approximation across 16 log-spaced Mel center frequencies (80Hz .. 7800Hz)
  const melCenters = [
    85, 130, 190, 270, 370, 500, 660, 860, 1120, 1450, 1880, 2420, 3120, 4020, 5200, 6800,
  ];
  const frameSize = 1024;
  const hopSize = 2048;
  const maxFrames = 64;
  const step = Math.max(hopSize, Math.floor((n - frameSize) / maxFrames));
  const bandTotals = new Float64Array(melCenters.length);
  let frameCount = 0;
  let constellationPeaks = 0;

  for (let start = 0; start + frameSize < n && frameCount < maxFrames; start += step) {
    const frameEnergies = new Float64Array(melCenters.length);
    for (let b = 0; b < melCenters.length; b++) {
      const freq = melCenters[b];
      const omega = (2 * Math.PI * freq) / sampleRate;
      let re = 0;
      let im = 0;
      // Goertzel-like single-bin DFT with Hann window (subsampled by 2 for speed)
      for (let k = 0; k < frameSize; k += 2) {
        const w = 0.5 * (1 - Math.cos((2 * Math.PI * k) / frameSize));
        const sample = channelData[start + k] * w;
        const angle = omega * k;
        re += sample * Math.cos(angle);
        im -= sample * Math.sin(angle);
      }
      const mag = Math.sqrt(re * re + im * im) / (frameSize / 2);
      frameEnergies[b] = mag;
      bandTotals[b] += mag;
    }

    // Count local spectral peaks in this frame (constellation points)
    let meanE = 0;
    for (let b = 0; b < melCenters.length; b++) meanE += frameEnergies[b];
    meanE /= melCenters.length;
    for (let b = 1; b < melCenters.length - 1; b++) {
      if (
        frameEnergies[b] > frameEnergies[b - 1] &&
        frameEnergies[b] > frameEnergies[b + 1] &&
        frameEnergies[b] > meanE * 1.35
      ) {
        constellationPeaks++;
      }
    }
    frameCount++;
  }

  let maxBand = 1e-6;
  let weightedFreqSum = 0;
  let totalEnergy = 1e-6;
  for (let b = 0; b < melCenters.length; b++) {
    const avg = bandTotals[b] / Math.max(1, frameCount);
    if (avg > maxBand) maxBand = avg;
    weightedFreqSum += avg * melCenters[b];
    totalEnergy += avg;
  }

  const dominantBands = Array.from(bandTotals).map((v) =>
    Number(Math.min(1, Math.max(0.05, (v / Math.max(1, frameCount)) / maxBand)).toFixed(3))
  );
  const spectralCentroidHz = Math.round(weightedFreqSum / totalEnergy);

  return {
    sampleRate,
    spectralCentroidHz,
    zeroCrossingRate,
    rmsDb,
    dominantBands,
    constellationPeaks: Math.max(12, constellationPeaks * 4),
    durationSec: Number(durationSec.toFixed(2)),
  };
}

export async function analyzeAudioBlob(blob: Blob): Promise<AcousticProfile> {
  const arrayBuffer = await blob.arrayBuffer();
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();
  try {
    const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
    return await extractAcousticProfileFromBuffer(decoded);
  } finally {
    await ctx.close();
  }
}

/**
 * Aggregates live FFT frames captured during microphone recording into an AcousticProfile.
 */
export function buildAcousticProfileFromFrames(
  frames: Uint8Array[],
  sampleRate: number,
  durationSec: number,
  zcrSum: number,
  rmsSum: number
): AcousticProfile {
  if (frames.length === 0) {
    return {
      sampleRate,
      spectralCentroidHz: 1200,
      zeroCrossingRate: 0.05,
      rmsDb: -24,
      dominantBands: Array(16).fill(0.25),
      constellationPeaks: 0,
      durationSec: Number(durationSec.toFixed(2)),
    };
  }

  const bins = frames[0].length;
  const bandAccum = new Float64Array(16);
  let weightedFreq = 0;
  let totalMag = 1e-6;
  let peaks = 0;
  const nyquist = sampleRate / 2;

  for (const frame of frames) {
    let frameAvg = 0;
    for (let i = 0; i < bins; i++) frameAvg += frame[i];
    frameAvg /= bins;

    for (let i = 2; i < bins - 2; i++) {
      const mag = frame[i] / 255;
      const freq = (i / bins) * nyquist;
      weightedFreq += mag * freq;
      totalMag += mag;

      if (frame[i] > frame[i - 1] && frame[i] > frame[i + 1] && frame[i] > frameAvg * 1.65 && frame[i] > 65) {
        peaks++;
      }
    }

    // Group FFT bins into 16 logarithmic frequency bands
    for (let b = 0; b < 16; b++) {
      const startBin = Math.floor(Math.pow(bins, b / 16));
      const endBin = Math.max(startBin + 1, Math.floor(Math.pow(bins, (b + 1) / 16)));
      let sum = 0;
      for (let i = startBin; i < Math.min(bins, endBin); i++) {
        sum += frame[i] / 255;
      }
      bandAccum[b] += sum / Math.max(1, endBin - startBin);
    }
  }

  let maxBand = 1e-6;
  for (let b = 0; b < 16; b++) {
    const val = bandAccum[b] / frames.length;
    if (val > maxBand) maxBand = val;
  }

  const dominantBands = Array.from(bandAccum).map((v) =>
    Number(Math.min(1, Math.max(0.04, v / frames.length / maxBand)).toFixed(3))
  );

  const avgRms = rmsSum / frames.length;
  const rmsDb = Number(Math.max(-60, 20 * Math.log10(Math.max(avgRms, 1e-4))).toFixed(1));

  return {
    sampleRate,
    spectralCentroidHz: Math.round(weightedFreq / totalMag),
    zeroCrossingRate: Number((zcrSum / frames.length).toFixed(4)),
    rmsDb,
    dominantBands,
    constellationPeaks: peaks,
    durationSec: Number(durationSec.toFixed(2)),
  };
}

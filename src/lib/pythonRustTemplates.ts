import JSZip from 'jszip';

export interface CodeTemplateFile {
  path: string;
  language: 'rust' | 'python' | 'toml' | 'yaml' | 'markdown';
  role: string;
  content: string;
}

export const STARTER_PROJECT_FILES: CodeTemplateFile[] = [
  {
    path: 'rust_dsp/Cargo.toml',
    language: 'toml',
    role: 'Crate Rust + PyO3 per estensione nativa Python (maturin)',
    content: `[package]
name = "cinescan_dsp"
version = "0.1.0"
edition = "2021"

[lib]
name = "cinescan_dsp"
crate-type = ["cdylib"]

[dependencies]
pyo3 = { version = "0.22", features = ["extension-module"] }
numpy = "0.22"
rustfft = "6.2"
rayon = "1.10"
symphonia = { version = "0.5", features = ["mp3", "aac", "wav", "ogg", "isomp4"] }
`,
  },
  {
    path: 'rust_dsp/src/lib.rs',
    language: 'rust',
    role: 'STFT parallelo con Rayon + estrazione picchi costellazione Shazam-style',
    content: `use numpy::PyReadonlyArray1;
use pyo3::prelude::*;
use rayon::prelude::*;
use rustfft::{num_complex::Complex, FftPlanner};
use std::f32::consts::PI;

/// Calcola una finestra di Hann pre-allocata per ridurre il leakage spettrale.
fn hann_window(size: usize) -> Vec<f32> {
    (0..size)
        .map(|i| 0.5 * (1.0 - (2.0 * PI * i as f32 / size as f32).cos()))
        .collect()
}

/// Estrae i picchi spettrali locali (mappa a costellazione) e i 16 band energy
/// in parallelo su tutti i frame audio usando Rayon + RustFFT.
#[pyfunction]
fn extract_constellation_and_bands(
    samples: PyReadonlyArray1<f32>,
    sample_rate: u32,
    n_fft: usize,
    hop_length: usize,
) -> PyResult<(Vec<(usize, usize, f32)>, Vec<f32>)> {
    let pcm = samples.as_slice()?;
    if pcm.len() < n_fft {
        return Ok((Vec::new(), vec![0.0; 16]));
    }

    let window = hann_window(n_fft);
    let num_frames = (pcm.len() - n_fft) / hop_length + 1;
    let nyquist_bins = n_fft / 2;

    // Elaborazione parallela lock-free dei frame STFT
    let frame_results: Vec<(Vec<(usize, usize, f32)>, [f32; 16])> = (0..num_frames)
        .into_par_iter()
        .map(|frame_idx| {
            let mut planner = FftPlanner::<f32>::new();
            let fft = planner.plan_fft_forward(n_fft);
            let start = frame_idx * hop_length;

            let mut buffer: Vec<Complex<f32>> = (0..n_fft)
                .map(|i| Complex::new(pcm[start + i] * window[i], 0.0))
                .collect();

            fft.process(&mut buffer);

            let mags: Vec<f32> = buffer[..nyquist_bins]
                .iter()
                .map(|c| (c.re * c.re + c.im * c.im).sqrt())
                .collect();

            let mean_mag: f32 = mags.iter().sum::<f32>() / nyquist_bins.max(1) as f32;
            let threshold = mean_mag * 3.2;

            // Picchi locali nelle bande vocali/cinematografiche (120Hz .. 6500Hz)
            let min_bin = ((120.0 / (sample_rate as f32)) * n_fft as f32) as usize;
            let max_bin = (((6500.0 / (sample_rate as f32)) * n_fft as f32) as usize)
                .min(nyquist_bins.saturating_sub(2));

            let mut local_peaks = Vec::with_capacity(8);
            for b in min_bin.max(2)..max_bin {
                let m = mags[b];
                if m > threshold && m > mags[b - 1] && m > mags[b + 1] && m > mags[b - 2] && m > mags[b + 2] {
                    local_peaks.push((frame_idx, b, m));
                }
            }

            // Aggregazione logaritmica su 16 bande Mel-like per vector matching rapido
            let mut bands = [0.0f32; 16];
            for band_idx in 0..16 {
                let b_start = (nyquist_bins as f32).powf(band_idx as f32 / 16.0) as usize;
                let b_end = ((nyquist_bins as f32).powf((band_idx + 1) as f32 / 16.0) as usize)
                    .max(b_start + 1)
                    .min(nyquist_bins);
                let sum: f32 = mags[b_start..b_end].iter().sum();
                bands[band_idx] = (sum / (b_end - b_start) as f32).ln_1p();
            }

            (local_peaks, bands)
        })
        .collect();

    let mut all_peaks = Vec::new();
    let mut avg_bands = vec![0.0f32; 16];

    for (peaks, bands) in frame_results {
        all_peaks.extend(peaks);
        for i in 0..16 {
            avg_bands[i] += bands[i];
        }
    }

    let norm = avg_bands.iter().map(|x| x * x).sum::<f32>().sqrt().max(1e-6);
    for v in &mut avg_bands {
        *v /= norm;
    }

    Ok((all_peaks, avg_bands))
}

#[pymodule]
fn cinescan_dsp(m: &Bound<'_, PyModule>) -> PyResult<()> {
    m.add_function(wrap_pyfunction!(extract_constellation_and_bands, m)?)?;
    Ok(())
}
`,
  },
  {
    path: 'python_engine/extractor.py',
    language: 'python',
    role: 'Estrazione feature audio librosa (MFCC, Chroma, Spectral) + acceleratore Rust PyO3',
    content: `from __future__ import annotations
import numpy as np
import librosa

try:
    import cinescan_dsp  # Modulo nativo compilato da rust_dsp tramite maturin
    HAS_RUST_DSP = True
except ImportError:
    HAS_RUST_DSP = False


def extract_window_vector(
    y: np.ndarray,
    sr: int = 22050,
    n_fft: int = 2048,
    hop_length: int = 512,
    n_mfcc: int = 40,
) -> dict:
    """
    Estrae un vettore acustico compatto (128-D L2-normalizzato) combinando:
    - MFCC + Delta + Delta2 (timbro vocale e doppiaggio)
    - Spectral Contrast + Chroma CQT (colonna sonora e atmosfera scena)
    - Constellation Peaks accelerati in Rust quando disponibile
    """
    y = y.astype(np.float32, copy=False)

    # 1. Estrazione percettiva librosa
    mfcc = librosa.feature.mfcc(y=y, sr=sr, n_mfcc=n_mfcc, n_fft=n_fft, hop_length=hop_length)
    mfcc_delta = librosa.feature.delta(mfcc)
    contrast = librosa.feature.spectral_contrast(y=y, sr=sr, n_fft=n_fft, hop_length=hop_length)
    chroma = librosa.feature.chroma_stft(y=y, sr=sr, n_fft=n_fft, hop_length=hop_length)
    centroid = float(np.mean(librosa.feature.spectral_centroid(y=y, sr=sr)))
    zcr = float(np.mean(librosa.feature.zero_crossing_rate(y)))

    # 2. Accelerazione Rust per picchi costellazione e bande logaritmiche
    if HAS_RUST_DSP:
        peaks, rust_bands = cinescan_dsp.extract_constellation_and_bands(y, sr, n_fft, hop_length)
        band_vec = np.array(rust_bands, dtype=np.float32)
        peak_count = len(peaks)
    else:
        mel = librosa.feature.melspectrogram(y=y, sr=sr, n_mels=16, n_fft=n_fft, hop_length=hop_length)
        band_vec = np.mean(librosa.power_to_db(mel + 1e-6), axis=1).astype(np.float32)
        peak_count = int(np.sum(mel > np.percentile(mel, 97)))

    # 3. Concatenazione statistiche mean/std -> vettore acustico 128-D normalizzato L2
    raw_vec = np.concatenate([
        np.mean(mfcc, axis=1),         # 40
        np.std(mfcc, axis=1),          # 40
        np.mean(mfcc_delta, axis=1)[:13],  # 13
        np.mean(contrast, axis=1),     # 7
        np.mean(chroma, axis=1),       # 12
        band_vec,                      # 16  => totale 128 dimensioni
    ]).astype(np.float32)

    norm = float(np.linalg.norm(raw_vec)) + 1e-8
    acoustic_vector = (raw_vec / norm).tolist()

    return {
        "acoustic_vector": acoustic_vector,
        "spectral_centroid_hz": round(centroid, 1),
        "zcr": round(zcr, 4),
        "constellation_peaks": peak_count,
        "engine": "rust_pyo3+librosa" if HAS_RUST_DSP else "python_librosa",
    }
`,
  },
  {
    path: 'python_engine/indexer.py',
    language: 'python',
    role: 'Indicizzazione film/serie TV a finestre scorrevoli (5s / hop 1.5s) in Qdrant multi-vettore',
    content: `from __future__ import annotations
import uuid
import librosa
from qdrant_client import QdrantClient
from qdrant_client.models import Distance, PointStruct, VectorParams
from faster_whisper import WhisperModel
from sentence_transformers import SentenceTransformer
from extractor import extract_window_vector

COLLECTION = "cinescan_scenes"
SR = 22050
WINDOW_SEC = 5.0
STRIDE_SEC = 1.5


def init_qdrant(host: str = "localhost", port: int = 6333) -> QdrantClient:
    client = QdrantClient(host=host, port=port)
    if not client.collection_exists(COLLECTION):
        # Multi-vector index: matching acustico (librosa/Rust) + matching dialogo multilingua
        client.create_collection(
            collection_name=COLLECTION,
            vectors_config={
                "acoustic": VectorParams(size=128, distance=Distance.COSINE),
                "dialogue": VectorParams(size=384, distance=Distance.COSINE),
            },
        )
    return client


def index_media_file(
    audio_path: str,
    title: str,
    media_type: str,
    year: int,
    season_episode: str = "",
) -> int:
    client = init_qdrant()
    asr = WhisperModel("small", device="auto", compute_type="int8")
    embedder = SentenceTransformer("sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2")

    y, sr = librosa.load(audio_path, sr=SR, mono=True)
    win_samples = int(WINDOW_SEC * sr)
    stride_samples = int(STRIDE_SEC * sr)

    points: list[PointStruct] = []
    for start in range(0, max(1, len(y) - win_samples + 1), stride_samples):
        chunk = y[start : start + win_samples]
        start_sec = start / sr

        dsp = extract_window_vector(chunk, sr=sr)
        segments, info = asr.transcribe(chunk, beam_size=1, vad_filter=True)
        transcript = " ".join(seg.text.strip() for seg in segments).strip()

        dialogue_vec = embedder.encode(
            transcript if transcript else f"{title} ambient audio",
            normalize_embeddings=True,
        ).tolist()

        points.append(
            PointStruct(
                id=str(uuid.uuid4()),
                vector={
                    "acoustic": dsp["acoustic_vector"],
                    "dialogue": dialogue_vec,
                },
                payload={
                    "title": title,
                    "media_type": media_type,
                    "year": year,
                    "season_episode": season_episode,
                    "timecode_sec": round(start_sec, 2),
                    "transcript": transcript,
                    "language": info.language,
                    "spectral_centroid_hz": dsp["spectral_centroid_hz"],
                },
            )
        )

    if points:
        client.upsert(collection_name=COLLECTION, points=points)
    return len(points)
`,
  },
  {
    path: 'python_engine/api.py',
    language: 'python',
    role: 'Endpoint FastAPI per riconoscimento real-time con fusione ibrida (acustica + semantica)',
    content: `from __future__ import annotations
import io
import soundfile as sf
import librosa
from fastapi import FastAPI, File, UploadFile
from qdrant_client import QdrantClient
from faster_whisper import WhisperModel
from sentence_transformers import SentenceTransformer
from extractor import extract_window_vector

app = FastAPI(title="Cinescan Audio Recognition Engine")
qdrant = QdrantClient(host="localhost", port=6333)
asr = WhisperModel("small", device="auto", compute_type="int8")
embedder = SentenceTransformer("sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2")


@app.post("/recognize")
async def recognize_clip(file: UploadFile = File(...)):
    raw_bytes = await file.read()
    y, sr = sf.read(io.BytesIO(raw_bytes))
    if y.ndim > 1:
        y = y.mean(axis=1)
    if sr != 22050:
        y = librosa.resample(y, orig_sr=sr, target_sr=22050)
        sr = 22050

    # 1. Vettore acustico librosa + Rust PyO3
    dsp = extract_window_vector(y, sr=sr)

    # 2. Trascrizione dialoghi resistente a rumore e doppiaggio
    segments, info = asr.transcribe(y, beam_size=1, vad_filter=True)
    transcript = " ".join(s.text.strip() for s in segments).strip()
    dialogue_vec = embedder.encode(transcript or "ambient", normalize_embeddings=True).tolist()

    # 3. Ricerca ANN dual-vector su Qdrant (HNSW sub-15ms)
    ac_hits = qdrant.query_points(
        collection_name="cinescan_scenes",
        query=dsp["acoustic_vector"],
        using="acoustic",
        limit=10,
    ).points

    dl_hits = qdrant.query_points(
        collection_name="cinescan_scenes",
        query=dialogue_vec,
        using="dialogue",
        limit=10,
    ).points

    # 4. Reciprocal Rank Fusion (0.45 acustico + 0.55 dialogo semantico)
    scores: dict[str, dict] = {}
    for hit in ac_hits:
        scores[str(hit.id)] = {"payload": hit.payload, "acoustic": hit.score, "dialogue": 0.0}
    for hit in dl_hits:
        entry = scores.setdefault(str(hit.id), {"payload": hit.payload, "acoustic": 0.0, "dialogue": 0.0})
        entry["dialogue"] = hit.score

    ranked = sorted(
        scores.values(),
        key=lambda x: 0.45 * x["acoustic"] + 0.55 * x["dialogue"],
        reverse=True,
    )

    best = ranked[0] if ranked else None
    return {
        "transcript": transcript,
        "language": info.language,
        "engine": dsp["engine"],
        "best_match": best,
        "top_candidates": ranked[:5],
    }
`,
  },
  {
    path: 'docker-compose.yml',
    language: 'yaml',
    role: 'Stack pronto con Qdrant Vector DB + API Python/Rust',
    content: `services:
  qdrant:
    image: qdrant/qdrant:latest
    ports:
      - "6333:6333"
      - "6334:6334"
    volumes:
      - qdrant_storage:/qdrant/storage

volumes:
  qdrant_storage:
`,
  },
  {
    path: 'requirements.txt',
    language: 'markdown',
    role: 'Dipendenze Python per audio DSP, ASR e client vettoriale',
    content: `fastapi>=0.115.0
uvicorn[standard]>=0.32.0
librosa>=0.10.2
soundfile>=0.12.1
numpy>=1.26.4
qdrant-client>=1.12.0
faster-whisper>=1.0.3
sentence-transformers>=3.2.0
maturin>=1.7.0
python-multipart>=0.0.12
`,
  },
  {
    path: 'README.md',
    language: 'markdown',
    role: 'Guida avvio rapido build Rust + Python + Qdrant',
    content: `# Cinescan — Motore Python (librosa) + Rust (PyO3/RustFFT) + Qdrant

## 1. Avvia il database vettoriale Qdrant
\`\`\`bash
docker compose up -d
\`\`\`

## 2. Compila l'acceleratore DSP in Rust come modulo Python
\`\`\`bash
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cd rust_dsp && maturin develop --release && cd ..
\`\`\`

## 3. Indicizza un film o episodio e avvia l'API di riconoscimento
\`\`\`bash
uvicorn python_engine.api:app --host 0.0.0.0 --port 8000
\`\`\`
`,
  },
];

export async function downloadStarterProjectZip(): Promise<void> {
  const zip = new JSZip();
  for (const file of STARTER_PROJECT_FILES) {
    zip.file(file.path, file.content);
  }
  const blob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'cinescan-python-rust-starter.zip';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

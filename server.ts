import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  INITIAL_SCENES,
  acousticBandSimilarity,
  autoCategorizeScene,
  cosineSimilarity,
  sceneToEmbeddingText,
  type IndexedSceneRecord,
} from './server/catalog.ts';
import type {
  AcousticProfile,
  CatalogScene,
  IndexScenePayload,
  RecognitionResult,
  ScenePreviewMotif,
  SceneVisualPreview,
  VectorNeighbor,
} from './src/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// In-memory vector store seeded with curated scenes; lazily embedded via gemini-embedding-2
const vectorStore: IndexedSceneRecord[] = INITIAL_SCENES.map((scene) => ({
  ...scene,
  embedding: null,
}));

let embeddingsInitPromise: Promise<void> | null = null;

function sanitizeError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('API_KEY_INVALID') || raw.includes('PERMISSION_DENIED') || raw.includes('403')) {
    return {
      status: 403,
      message:
        'Chiave API Gemini non valida o non configurata. Verifica la chiave in Settings > Secrets.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message:
        'Quota API Gemini temporaneamente esaurita. Riprova tra qualche secondo oppure seleziona una chiave con piano a pagamento in Settings > Secrets.',
    };
  }
  if (raw.includes('UNAVAILABLE') || raw.includes('503')) {
    return {
      status: 503,
      message:
        'Il modello Gemini sta registrando un picco di richieste temporaneo. Riprova tra pochi secondi.',
    };
  }
  return {
    status: 500,
    message: raw || 'Errore imprevisto durante l’elaborazione audio.',
  };
}

function toPublicScene(rec: IndexedSceneRecord): CatalogScene {
  const { embedding, ...rest } = rec;
  return {
    ...rest,
    vectorDims: embedding ? embedding.length : rest.vectorDims,
    vectorPreview: embedding ? embedding.slice(0, 8).map((v) => Number(v.toFixed(4))) : rest.vectorPreview,
  };
}

async function ensureCatalogEmbeddings(): Promise<void> {
  const missing = vectorStore.filter((item) => !item.embedding);
  if (missing.length === 0) return;

  if (!embeddingsInitPromise) {
    embeddingsInitPromise = (async () => {
      try {
        const toEmbed = vectorStore.filter((item) => !item.embedding);
        if (toEmbed.length === 0) return;
        const texts = toEmbed.map((scene) => sceneToEmbeddingText(scene));
        const result = await ai.models.embedContent({
          model: 'gemini-embedding-2',
          contents: texts,
        });
        const embeddings = result.embeddings ?? [];
        for (let i = 0; i < toEmbed.length; i++) {
          const vals = embeddings[i]?.values;
          if (vals && vals.length > 0) {
            toEmbed[i].embedding = vals;
            toEmbed[i].vectorDims = vals.length;
            toEmbed[i].vectorPreview = vals.slice(0, 8).map((v) => Number(v.toFixed(4)));
          }
        }
      } finally {
        embeddingsInitPromise = null;
      }
    })();
  }
  await embeddingsInitPromise;
}

function parseTimecodeToSec(tc: string): number {
  const parts = tc.split(':').map((p) => Number(p) || 0);
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] || 0;
}

function searchVectorIndex(
  queryVector: number[],
  acousticProfile: AcousticProfile | null | undefined,
  topK = 5
): VectorNeighbor[] {
  const scored: VectorNeighbor[] = [];
  for (const rec of vectorStore) {
    if (!rec.embedding || rec.embedding.length !== queryVector.length) continue;
    const cosSim = Math.max(0, Math.min(1, cosineSimilarity(queryVector, rec.embedding)));
    const acSim = acousticBandSimilarity(acousticProfile, rec.acousticProfile);
    const acousticDistance = Number((1 - acSim).toFixed(4));
    const hybridScore = acousticProfile
      ? Number((0.78 * cosSim + 0.22 * acSim).toFixed(4))
      : Number(cosSim.toFixed(4));
    scored.push({
      sceneId: rec.id,
      title: rec.title,
      sceneTitle: rec.sceneTitle,
      mediaType: rec.mediaType,
      year: rec.year,
      timecode: rec.timecode,
      seasonEpisode: rec.seasonEpisode,
      cosineSimilarity: Number(cosSim.toFixed(4)),
      acousticDistance,
      hybridScore,
    });
  }
  scored.sort((a, b) => b.hybridScore - a.hybridScore);
  return scored.slice(0, topK);
}

const RECOGNITION_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    matched: {
      type: Type.BOOLEAN,
      description: 'True se la scena/opera cinematografica o televisiva è stata identificata con ragionevole certezza.',
    },
    title: { type: Type.STRING, description: 'Titolo italiano ufficiale dell’opera (o titolo internazionale se inedito).' },
    originalTitle: { type: Type.STRING, description: 'Titolo originale dell’opera.' },
    mediaType: {
      type: Type.STRING,
      description: 'Uno tra: Film, Serie TV, Documentario, Anime, Video.',
    },
    year: { type: Type.INTEGER, description: 'Anno di uscita del film o dell’episodio.' },
    directorOrCreator: { type: Type.STRING, description: 'Regista o creatore della serie.' },
    seasonEpisode: {
      type: Type.STRING,
      description: 'Formato "S01E05 — Titolo episodio" per le serie TV, stringa vuota per i film.',
    },
    sceneTitle: { type: Type.STRING, description: 'Nome conciso e descrittivo della scena riconosciuta.' },
    estimatedTimecode: { type: Type.STRING, description: 'Timecode stimato della scena in formato HH:MM:SS.' },
    runtimeTotal: { type: Type.STRING, description: 'Durata totale dell’opera/episodio in formato HH:MM:SS.' },
    progressPercent: { type: Type.INTEGER, description: 'Posizione percentuale della scena nella durata totale (0-100).' },
    characters: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: 'Elenco dei personaggi presenti o parlanti nella scena.',
    },
    transcribedDialogue: {
      type: Type.STRING,
      description: 'Trascrizione fedele o sintesi del dialogo rilevato nell’audio/input.',
    },
    originalQuote: {
      type: Type.STRING,
      description: 'Breve riferimento tematico al momento del dialogo nella lingua originale (non trascrivere lunghi script).',
    },
    languageDetected: { type: Type.STRING, description: 'Lingua rilevata (es. Italiano, Inglese, Napoletano).' },
    confidence: { type: Type.INTEGER, description: 'Confidenza percentuale reale del riconoscimento (0-100).' },
    sceneContext: {
      type: Type.STRING,
      description: 'Spiegazione in italiano (2-3 frasi) di cosa accade nella scena e perché corrisponde al dialogo.',
    },
    acousticNotes: {
      type: Type.STRING,
      description: 'Osservazioni acustiche su atmosfera, musica di sottofondo, riverbero o intonazione vocale rilevati.',
    },
    catalogMatchId: {
      type: Type.STRING,
      description: 'ID della scena del catalogo locale se corrisponde esattamente a uno dei candidati forniti, altrimenti stringa vuota.',
    },
  },
  required: [
    'matched',
    'title',
    'originalTitle',
    'mediaType',
    'year',
    'directorOrCreator',
    'seasonEpisode',
    'sceneTitle',
    'estimatedTimecode',
    'runtimeTotal',
    'progressPercent',
    'characters',
    'transcribedDialogue',
    'originalQuote',
    'languageDetected',
    'confidence',
    'sceneContext',
    'acousticNotes',
    'catalogMatchId',
  ],
};

const AUTO_TAG_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    tags: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description:
        'Elenco di 3-5 tag brevi in italiano (1-2 parole ciascuno) che classificano genere, tipo di contenuto e atmosfera della scena (es. Fantascienza, Thriller, Monologo, Confronto, Cinema italiano).',
    },
  },
  required: ['tags'],
};

async function generateAutoTagsWithGemini(
  scene: Pick<
    CatalogScene,
    'title' | 'mediaType' | 'genre' | 'language' | 'dialogueIt' | 'sceneTitle' | 'year' | 'acousticProfile'
  >,
  manualTags: string[] = []
): Promise<string[]> {
  let aiTags: string[] = [];
  try {
    const prompt = [
      'Categorizza automaticamente questa scena cinematografica/televisiva con 3-5 tag brevi in italiano per il filtraggio in un database.',
      `Titolo: ${scene.title} (${scene.year})`,
      `Formato: ${scene.mediaType}`,
      `Genere dichiarato: ${scene.genre}`,
      `Lingua: ${scene.language}`,
      `Scena: ${scene.sceneTitle}`,
      `Dialogo/Contesto: ${scene.dialogueIt}`,
    ].join('\n');

    const resp = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: AUTO_TAG_SCHEMA,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });
    const parsed = JSON.parse((resp.text ?? '{}').trim());
    if (Array.isArray(parsed.tags)) {
      aiTags = parsed.tags.filter((t: unknown): t is string => typeof t === 'string');
    }
  } catch {
    // Fallback cleanly to deterministic rule-based autoCategorizeScene
  }
  return autoCategorizeScene(scene, [...aiTags, ...manualTags]);
}

const VALID_MOTIFS: Set<ScenePreviewMotif> = new Set([
  'orbital',
  'noir_rain',
  'interior_drama',
  'epic_arena',
  'city_terrace',
  'retro_radio',
  'courtroom',
  'cinema_booth',
]);

const VISUAL_PREVIEW_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    motif: {
      type: Type.STRING,
      description:
        'Uno tra: orbital, noir_rain, interior_drama, epic_arena, city_terrace, retro_radio, courtroom, cinema_booth.',
    },
    palette: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description:
        'Esattamente 3 colori esadecimali cinematografici (#RRGGBB): [sfondo scuro, mezzotono ambientale, accento luce calda/fredda].',
    },
    lightingDirection: {
      type: Type.STRING,
      description: 'Uno tra: left, right, top, center.',
    },
    atmosphere: {
      type: Type.STRING,
      description: 'Uno tra: none, rain, stars, mist, dust.',
    },
    silhouetteCount: {
      type: Type.INTEGER,
      description: 'Numero di figure/sagome in scena: 1, 2 oppure 3.',
    },
    cameraFraming: {
      type: Type.STRING,
      description: 'Inquadratura cinematografica sintetica in italiano (es. "Piano americano anamorfico", "Campo lungo 35mm").',
    },
    lightingMood: {
      type: Type.STRING,
      description: 'Stile illuminazione in 2-4 parole (es. "Chiaroscuro tungsteno caldo", "Luce fredda al neon").',
    },
    visualDescription: {
      type: Type.STRING,
      description:
        'Descrizione visiva cinematografica della scena in italiano (1-2 frasi evocative su ambientazione, luce e composizione).',
    },
  },
  required: [
    'motif',
    'palette',
    'lightingDirection',
    'atmosphere',
    'silhouetteCount',
    'cameraFraming',
    'lightingMood',
    'visualDescription',
  ],
};

function sanitizeHexColor(raw: unknown, fallback: string): string {
  if (typeof raw === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.trim())) {
    return raw.trim();
  }
  return fallback;
}

async function generateSceneVisualPreviewWithGemini(
  scene: Pick<
    CatalogScene,
    'title' | 'mediaType' | 'year' | 'directorOrCreator' | 'sceneTitle' | 'characters' | 'dialogueIt' | 'genre' | 'tags'
  >
): Promise<SceneVisualPreview> {
  const prompt = [
    'Sei un direttore della fotografia cinematografico. Crea la scheda visiva di anteprima per rappresentare questa scena in formato 16:9.',
    `Opera: ${scene.title} (${scene.year}, ${scene.mediaType})`,
    `Regia/Creazione: ${scene.directorOrCreator}`,
    `Scena: ${scene.sceneTitle}`,
    `Personaggi: ${scene.characters.join(', ') || 'Non specificati'}`,
    `Genere / Tag: ${scene.genre} / ${(scene.tags || []).join(', ')}`,
    `Contesto dialogo: ${scene.dialogueIt}`,
    '',
    'Scegli il motif più fedele all’ambientazione della scena, una palette di 3 colori cinematografici coerenti (sfondo scuro leggibile, mezzotono, luce d’accento), l’atmosfera e una descrizione visiva evocativa in italiano.',
  ].join('\n');

  let resp;
  try {
    resp = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: VISUAL_PREVIEW_SCHEMA,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('503') || msg.includes('UNAVAILABLE')) {
      resp = await ai.models.generateContent({
        model: 'gemini-3.1-flash-lite',
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema: VISUAL_PREVIEW_SCHEMA,
        },
      });
    } else {
      throw err;
    }
  }

  const parsed = JSON.parse((resp.text ?? '{}').trim());
  const motif: ScenePreviewMotif = VALID_MOTIFS.has(parsed.motif)
    ? parsed.motif
    : 'interior_drama';
  const rawPalette = Array.isArray(parsed.palette) ? parsed.palette : [];
  const palette: [string, string, string] = [
    sanitizeHexColor(rawPalette[0], '#0E121A'),
    sanitizeHexColor(rawPalette[1], '#243044'),
    sanitizeHexColor(rawPalette[2], '#E58E49'),
  ];
  const lightingDirection = (['left', 'right', 'top', 'center'] as const).includes(
    parsed.lightingDirection
  )
    ? parsed.lightingDirection
    : 'top';
  const atmosphere = (['none', 'rain', 'stars', 'mist', 'dust'] as const).includes(
    parsed.atmosphere
  )
    ? parsed.atmosphere
    : 'mist';
  const silhouetteCount: 1 | 2 | 3 =
    parsed.silhouetteCount === 1 || parsed.silhouetteCount === 3 ? parsed.silhouetteCount : 2;

  return {
    motif,
    palette,
    lightingDirection,
    atmosphere,
    silhouetteCount,
    cameraFraming: String(parsed.cameraFraming || 'Campo medio 35mm'),
    lightingMood: String(parsed.lightingMood || 'Luce cinematografica contrastata'),
    visualDescription: String(parsed.visualDescription || scene.dialogueIt),
    generatedAt: new Date().toISOString(),
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      indexedScenes: vectorStore.length,
      embeddingsReady: vectorStore.every((s) => Boolean(s.embedding)),
    });
  });

  app.get('/api/catalog', (_req, res) => {
    res.json({
      scenes: vectorStore.map(toPublicScene),
      embeddingsReady: vectorStore.every((s) => Boolean(s.embedding)),
    });
  });

  app.post('/api/catalog/index', async (req, res) => {
    try {
      const payload = req.body as IndexScenePayload;
      if (!payload?.title?.trim() || !payload?.sceneTitle?.trim() || !payload?.dialogueIt?.trim()) {
        res.status(400).json({ error: 'Titolo, nome scena e descrizione/dialogo sono obbligatori.' });
        return;
      }

      const id = `scn-custom-${Date.now()}`;
      const totalSec = Math.max(60, parseTimecodeToSec(payload.runtimeTotal || '01:50:00'));
      const sceneSec = parseTimecodeToSec(payload.timecode || '00:30:00');
      const progressPercent = Math.max(0, Math.min(100, Math.round((sceneSec / totalSec) * 100)));

      const acousticProfile: AcousticProfile = payload.acousticProfile ?? {
        sampleRate: 22050,
        spectralCentroidHz: 1350,
        zeroCrossingRate: 0.058,
        rmsDb: -17.5,
        dominantBands: Array.from({ length: 16 }, (_, i) =>
          Number((0.25 + 0.5 * Math.abs(Math.sin(Date.now() * 0.001 + i * 0.6))).toFixed(3))
        ),
        constellationPeaks: 310,
        durationSec: 6.0,
      };

      const draftScene = {
        id,
        title: payload.title.trim(),
        originalTitle: (payload.originalTitle || payload.title).trim(),
        mediaType: payload.mediaType || 'Film',
        year: Number(payload.year) || 2024,
        directorOrCreator: (payload.directorOrCreator || 'Non specificato').trim(),
        seasonEpisode: (payload.seasonEpisode || '').trim(),
        sceneTitle: payload.sceneTitle.trim(),
        timecode: (payload.timecode || '00:30:00').trim(),
        runtimeTotal: (payload.runtimeTotal || '01:50:00').trim(),
        progressPercent,
        characters: (payload.characters || []).filter(Boolean),
        dialogueIt: payload.dialogueIt.trim(),
        dialogueOrig: (payload.dialogueOrig || payload.dialogueIt).trim(),
        language: (payload.language || 'Italiano').trim(),
        genre: (payload.genre || 'Drammatico').trim(),
        acousticProfile,
        vectorDims: 3072,
        vectorPreview: [] as number[],
        isCustom: true,
        indexedAt: new Date().toISOString(),
      };

      const computedTags = await generateAutoTagsWithGemini(
        draftScene,
        Array.isArray(payload.tags) ? payload.tags : []
      );

      const safePreviewUrl =
        typeof payload.previewImageUrl === 'string' &&
        (payload.previewImageUrl.startsWith('data:image/') ||
          payload.previewImageUrl.startsWith('/src/assets/'))
          ? payload.previewImageUrl
          : undefined;

      let visualPreview: SceneVisualPreview | undefined;
      if (!safePreviewUrl) {
        try {
          visualPreview = await generateSceneVisualPreviewWithGemini({
            ...draftScene,
            tags: computedTags,
          });
        } catch {
          // Leave undefined so user can retry generation on demand
        }
      }

      const newRecord: IndexedSceneRecord = {
        ...draftScene,
        tags: computedTags,
        previewImageUrl: safePreviewUrl,
        visualPreview,
        embedding: null,
      };

      const embedContents: Array<string | { inlineData: { mimeType: string; data: string } }> = [
        sceneToEmbeddingText(newRecord),
      ];
      if (payload.audioBase64 && payload.mimeType) {
        embedContents.push({
          inlineData: {
            mimeType: payload.mimeType,
            data: payload.audioBase64,
          },
        });
      }

      const embedResult = await ai.models.embedContent({
        model: 'gemini-embedding-2',
        contents: embedContents,
      });

      const primaryVec = embedResult.embeddings?.[0]?.values ?? [];
      const audioVec = embedResult.embeddings?.[1]?.values;

      // If audio was supplied alongside metadata, fuse normalized embeddings (0.65 text + 0.35 audio)
      let finalVec = primaryVec;
      if (audioVec && audioVec.length === primaryVec.length && primaryVec.length > 0) {
        finalVec = primaryVec.map((v, idx) => 0.65 * v + 0.35 * audioVec[idx]);
      }

      if (finalVec.length > 0) {
        newRecord.embedding = finalVec;
        newRecord.vectorDims = finalVec.length;
        newRecord.vectorPreview = finalVec.slice(0, 8).map((v) => Number(v.toFixed(4)));
      }

      vectorStore.unshift(newRecord);
      res.status(201).json({ scene: toPublicScene(newRecord) });
    } catch (err) {
      const { status, message } = sanitizeError(err);
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/catalog/:id/categorize', async (req, res) => {
    try {
      const record = vectorStore.find((s) => s.id === req.params.id);
      if (!record) {
        res.status(404).json({ error: 'Scena non trovata nel database.' });
        return;
      }
      record.tags = await generateAutoTagsWithGemini(record);
      res.json({ scene: toPublicScene(record) });
    } catch (err) {
      const { status, message } = sanitizeError(err);
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/catalog/:id/generate-preview', async (req, res) => {
    try {
      const record = vectorStore.find((s) => s.id === req.params.id);
      if (!record) {
        res.status(404).json({ error: 'Scena non trovata nel database.' });
        return;
      }
      record.visualPreview = await generateSceneVisualPreviewWithGemini(record);
      res.json({ scene: toPublicScene(record) });
    } catch (err) {
      const { status, message } = sanitizeError(err);
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/catalog/generate-missing-previews', async (_req, res) => {
    try {
      const targets = vectorStore
        .filter((s) => !s.previewImageUrl && !s.visualPreview)
        .slice(0, 6);

      if (targets.length === 0) {
        res.json({ updatedCount: 0, scenes: vectorStore.map(toPublicScene) });
        return;
      }

      await Promise.all(
        targets.map(async (rec) => {
          rec.visualPreview = await generateSceneVisualPreviewWithGemini(rec);
        })
      );

      res.json({
        updatedCount: targets.length,
        remainingMissing: vectorStore.filter((s) => !s.previewImageUrl && !s.visualPreview).length,
        scenes: vectorStore.map(toPublicScene),
      });
    } catch (err) {
      const { status, message } = sanitizeError(err);
      res.status(status).json({ error: message });
    }
  });

  app.delete('/api/catalog/:id', (req, res) => {
    const idx = vectorStore.findIndex((s) => s.id === req.params.id && s.isCustom);
    if (idx === -1) {
      res.status(404).json({ error: 'Scena personalizzata non trovata.' });
      return;
    }
    vectorStore.splice(idx, 1);
    res.json({ deleted: true });
  });

  app.post('/api/vector/search', async (req, res) => {
    try {
      const { query, topK = 6 } = req.body as { query?: string; topK?: number };
      if (!query?.trim()) {
        res.status(400).json({ error: 'Inserisci una frase, un dialogo o una descrizione di scena.' });
        return;
      }

      const t0 = performance.now();
      await ensureCatalogEmbeddings();

      const embedRes = await ai.models.embedContent({
        model: 'gemini-embedding-2',
        contents: [query.trim()],
      });
      const queryVec = embedRes.embeddings?.[0]?.values ?? [];
      const tEmbed = performance.now();

      const neighbors = searchVectorIndex(queryVec, null, Math.min(12, Math.max(1, topK)));
      const tEnd = performance.now();

      res.json({
        neighbors,
        vectorDims: queryVec.length,
        queryVectorPreview: queryVec.slice(0, 8).map((v) => Number(v.toFixed(4))),
        latencyMs: {
          embedding: Math.round(tEmbed - t0),
          search: Math.max(1, Math.round(tEnd - tEmbed)),
          total: Math.round(tEnd - t0),
        },
      });
    } catch (err) {
      const { status, message } = sanitizeError(err);
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/recognize', async (req, res) => {
    try {
      const {
        inputMode = 'dialogue',
        audioBase64,
        mimeType,
        dialogueText,
        acousticProfile,
      } = req.body as {
        inputMode?: 'microphone' | 'upload' | 'dialogue' | 'probe';
        audioBase64?: string;
        mimeType?: string;
        dialogueText?: string;
        acousticProfile?: AcousticProfile | null;
      };

      if (!audioBase64 && !dialogueText?.trim()) {
        res.status(400).json({ error: 'Fornisci una registrazione audio, un file o una battuta di dialogo.' });
        return;
      }

      const totalStart = performance.now();
      let transcript = dialogueText?.trim() || '';
      let transcriptionMs = 0;

      // Stage 1: Audio Transcription via gemini-3.5-transcribe
      if (audioBase64 && mimeType) {
        const tTransStart = performance.now();
        const transResp = await ai.models.generateContent({
          model: 'gemini-3.5-transcribe',
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType,
                  data: audioBase64,
                },
              },
              {
                text: 'Trascrivi fedelmente il dialogo parlato in questo estratto audio di film o serie TV nella lingua originale parlata. Se percepisci rumori ambientali o musica distintiva (pioggia, organo, sirene, statica radio), annotali brevemente tra parentesi quadre alla fine.',
              },
            ],
          },
        });
        transcript = (transResp.text ?? '').trim();
        transcriptionMs = Math.round(performance.now() - tTransStart);
      }

      // Stage 2: Multimodal Vector Embedding & ANN Cosine Matching via gemini-embedding-2
      const tEmbedStart = performance.now();
      await ensureCatalogEmbeddings();

      const embedInputs: Array<string | { inlineData: { mimeType: string; data: string } }> = [];
      if (transcript) {
        embedInputs.push(transcript);
      }
      if (audioBase64 && mimeType) {
        embedInputs.push({
          inlineData: {
            mimeType,
            data: audioBase64,
          },
        });
      }

      const embedRes = await ai.models.embedContent({
        model: 'gemini-embedding-2',
        contents: embedInputs.length > 0 ? embedInputs : ['audio clip senza dialogo'],
      });

      const textVec = embedRes.embeddings?.[0]?.values ?? [];
      const audioVec = embedRes.embeddings?.[1]?.values;
      const queryVector =
        audioVec && audioVec.length === textVec.length && textVec.length > 0
          ? textVec.map((v, i) => 0.72 * v + 0.28 * audioVec[i])
          : textVec;

      const embeddingMs = Math.round(performance.now() - tEmbedStart);

      const tSearchStart = performance.now();
      const vectorMatches = searchVectorIndex(queryVector, acousticProfile, 5);
      const vectorSearchMs = Math.max(1, Math.round(performance.now() - tSearchStart));

      // Stage 3: Scene & Timecode Resolution via gemini-4-hydrogen
      const tIdStart = performance.now();
      const candidateSummary = vectorMatches
        .map(
          (m, idx) =>
            `${idx + 1}. [id=${m.sceneId}] ${m.title} (${m.year}, ${m.mediaType}${
              m.seasonEpisode ? ', ' + m.seasonEpisode : ''
            }) — Scena: "${m.sceneTitle}" [${m.timecode}] | cosine=${m.cosineSimilarity} | hybrid=${m.hybridScore}`
        )
        .join('\n');

      const acousticSummary = acousticProfile
        ? `Feature DSP estratte: SampleRate=${acousticProfile.sampleRate}Hz, Centroide Spettrale=${Math.round(
            acousticProfile.spectralCentroidHz
          )}Hz, ZCR=${acousticProfile.zeroCrossingRate.toFixed(3)}, RMS=${acousticProfile.rmsDb.toFixed(
            1
          )}dB, Picchi Costellazione STFT=${acousticProfile.constellationPeaks}, Durata=${acousticProfile.durationSec.toFixed(
            1
          )}s.`
        : 'Analisi su testo/dialogo senza spettro microfonico allegato.';

      const identificationPrompt = [
        'Sei Cinescan, un motore di riconoscimento istantaneo per film, serie TV, documentari e contenuti video (stile Shazam per il cinema).',
        'Analizza il dialogo/audio fornito e identifica con la massima precisione possibile:',
        '- Il titolo dell’opera (Film, Serie TV, Anime, Documentario o Video)',
        '- La stagione e l’episodio se è una serie TV',
        '- La scena specifica e il timecode stimato (HH:MM:SS)',
        '- I personaggi che parlano nella scena',
        '',
        `Trascrizione / Input rilevato:\n"${transcript || '(nessun dialogo verbale rilevato)'}"`,
        '',
        acousticSummary,
        '',
        'Top 5 candidati dal database vettoriale locale (cerca prima se corrisponde chiaramente a uno di questi, altrimenti usa la tua conoscenza cinematografica globale per identificare qualsiasi film o serie TV al mondo):',
        candidateSummary || '(nessun candidato disponibile)',
        '',
        'Regole importanti:',
        '- Se riconosci chiaramente il film o la serie (anche se NON è tra i 5 candidati locali), imposta matched=true e lascia catalogMatchId="".',
        '- Se corrisponde a uno dei 5 candidati locali sopra, imposta catalogMatchId esattamente al suo id (es. "scn-...").',
        '- Se l’audio è solo rumore ambientale incomprensibile o una frase generica quotidiana non riconducibile ad alcun film/serie, imposta matched=false, confidence basso (<35), e spiega chiaramente in sceneContext che non è stato trovato un riscontro cinematografico certo.',
        '- Rispondi sempre in italiano nei campi descrittivi.',
      ].join('\n');

      const idParts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
      if (audioBase64 && mimeType) {
        idParts.push({
          inlineData: {
            mimeType,
            data: audioBase64,
          },
        });
      }
      idParts.push({ text: identificationPrompt });

      const idResponse = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: { parts: idParts },
        config: {
          responseMimeType: 'application/json',
          responseSchema: RECOGNITION_SCHEMA,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const identificationMs = Math.round(performance.now() - tIdStart);
      const parsed = JSON.parse((idResponse.text ?? '{}').trim());

      const validMediaTypes = new Set(['Film', 'Serie TV', 'Documentario', 'Anime', 'Video']);
      const mediaType = validMediaTypes.has(parsed.mediaType) ? parsed.mediaType : 'Film';

      const result: RecognitionResult = {
        id: `rec-${Date.now()}`,
        timestamp: new Date().toISOString(),
        inputMode,
        matched: Boolean(parsed.matched),
        title: parsed.title || 'Nessuna corrispondenza trovata',
        originalTitle: parsed.originalTitle || parsed.title || '',
        mediaType,
        year: Number(parsed.year) || 0,
        directorOrCreator: parsed.directorOrCreator || 'Non rilevato',
        seasonEpisode: parsed.seasonEpisode || '',
        sceneTitle: parsed.sceneTitle || 'Scena non identificata',
        estimatedTimecode: parsed.estimatedTimecode || '00:00:00',
        runtimeTotal: parsed.runtimeTotal || '00:00:00',
        progressPercent: Math.max(0, Math.min(100, Number(parsed.progressPercent) || 0)),
        characters: Array.isArray(parsed.characters) ? parsed.characters : [],
        transcribedDialogue: parsed.transcribedDialogue || transcript,
        originalQuote: parsed.originalQuote || '',
        languageDetected: parsed.languageDetected || 'Italiano',
        confidence: Math.max(0, Math.min(100, Number(parsed.confidence) || 0)),
        sceneContext: parsed.sceneContext || '',
        acousticNotes: parsed.acousticNotes || '',
        catalogMatchId: parsed.catalogMatchId ? String(parsed.catalogMatchId) : null,
        vectorMatches,
        acousticSignature: acousticProfile ?? null,
        processingMs: {
          transcription: transcriptionMs,
          embedding: embeddingMs,
          vectorSearch: vectorSearchMs,
          identification: identificationMs,
          total: Math.round(performance.now() - totalStart),
        },
        vectorDimensionCount: queryVector.length,
        queryVectorPreview: queryVector.slice(0, 8).map((v) => Number(v.toFixed(4))),
      };

      res.json(result);
    } catch (err) {
      const { status, message } = sanitizeError(err);
      res.status(status).json({ error: message });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (isProd) {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`Cinescan server listening on http://0.0.0.0:${port}`);
  });
}

startServer();

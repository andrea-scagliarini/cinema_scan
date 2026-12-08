export type MediaFormat = 'Film' | 'Serie TV' | 'Documentario' | 'Anime' | 'Video';

export interface AcousticProfile {
  sampleRate: number;
  spectralCentroidHz: number;
  zeroCrossingRate: number;
  rmsDb: number;
  dominantBands: number[]; // 16-band log-mel energy signature (0..1)
  constellationPeaks: number;
  durationSec: number;
}

export type ScenePreviewMotif =
  | 'orbital'
  | 'noir_rain'
  | 'interior_drama'
  | 'epic_arena'
  | 'city_terrace'
  | 'retro_radio'
  | 'courtroom'
  | 'cinema_booth';

export interface SceneVisualPreview {
  motif: ScenePreviewMotif;
  palette: [string, string, string]; // [backgroundDark, midtone, highlightAccent]
  lightingDirection: 'left' | 'right' | 'top' | 'center';
  atmosphere: 'none' | 'rain' | 'stars' | 'mist' | 'dust';
  silhouetteCount: 1 | 2 | 3;
  cameraFraming: string;
  lightingMood: string;
  visualDescription: string;
  generatedAt: string;
}

export interface CatalogScene {
  id: string;
  title: string;
  originalTitle: string;
  mediaType: MediaFormat;
  year: number;
  directorOrCreator: string;
  seasonEpisode: string;
  sceneTitle: string;
  timecode: string;
  runtimeTotal: string;
  progressPercent: number;
  characters: string[];
  dialogueIt: string;
  dialogueOrig: string;
  language: string;
  genre: string;
  tags: string[];
  previewImageUrl?: string;
  visualPreview?: SceneVisualPreview;
  acousticProfile: AcousticProfile;
  vectorDims: number;
  vectorPreview: number[]; // First 8 normalized vector dimensions for inspection
  isCustom?: boolean;
  indexedAt?: string;
}

export interface VectorNeighbor {
  sceneId: string;
  title: string;
  sceneTitle: string;
  mediaType: MediaFormat;
  year: number;
  timecode: string;
  seasonEpisode: string;
  cosineSimilarity: number;
  acousticDistance: number;
  hybridScore: number;
}

export interface RecognitionResult {
  id: string;
  timestamp: string;
  inputMode: 'microphone' | 'upload' | 'dialogue' | 'probe';
  matched: boolean;
  title: string;
  originalTitle: string;
  mediaType: MediaFormat;
  year: number;
  directorOrCreator: string;
  seasonEpisode: string;
  sceneTitle: string;
  estimatedTimecode: string;
  runtimeTotal: string;
  progressPercent: number;
  characters: string[];
  transcribedDialogue: string;
  originalQuote: string;
  languageDetected: string;
  confidence: number;
  sceneContext: string;
  acousticNotes: string;
  catalogMatchId: string | null;
  vectorMatches: VectorNeighbor[];
  acousticSignature: AcousticProfile | null;
  processingMs: {
    transcription: number;
    embedding: number;
    vectorSearch: number;
    identification: number;
    total: number;
  };
  vectorDimensionCount: number;
  queryVectorPreview: number[];
}

export interface IndexScenePayload {
  title: string;
  originalTitle?: string;
  mediaType: MediaFormat;
  year: number;
  directorOrCreator: string;
  seasonEpisode?: string;
  sceneTitle: string;
  timecode: string;
  runtimeTotal: string;
  characters: string[];
  dialogueIt: string;
  dialogueOrig?: string;
  language: string;
  genre: string;
  tags?: string[];
  previewImageUrl?: string;
  audioBase64?: string;
  mimeType?: string;
  acousticProfile?: AcousticProfile;
}

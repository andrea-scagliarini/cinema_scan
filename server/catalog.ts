import type { AcousticProfile, CatalogScene } from '../src/types.ts';

export interface IndexedSceneRecord extends CatalogScene {
  embedding: number[] | null;
}

function makeBands(seed: number): number[] {
  const bands: number[] = [];
  for (let i = 0; i < 16; i++) {
    const val = 0.2 + 0.65 * Math.abs(Math.sin(seed * 1.73 + i * 0.61) * Math.cos(seed * 0.47 - i * 0.29));
    bands.push(Number(val.toFixed(3)));
  }
  return bands;
}

function makeAcoustic(seed: number, centroid: number, zcr: number, rms: number, peaks: number, dur: number): AcousticProfile {
  return {
    sampleRate: 22050,
    spectralCentroidHz: centroid,
    zeroCrossingRate: zcr,
    rmsDb: rms,
    dominantBands: makeBands(seed),
    constellationPeaks: peaks,
    durationSec: dur,
  };
}

const RAW_INITIAL_SCENES: Array<Omit<CatalogScene, 'tags'>> = [
  {
    id: 'scn-interstellar-docking',
    title: 'Interstellar',
    originalTitle: 'Interstellar',
    mediaType: 'Film',
    year: 2014,
    directorOrCreator: 'Christopher Nolan',
    seasonEpisode: '',
    sceneTitle: 'Attracco orbitale sulla Endurance',
    timecode: '01:58:14',
    runtimeTotal: '02:49:00',
    progressPercent: 70,
    characters: ['Cooper', 'Amelia Brand', 'CASE'],
    dialogueIt: 'Scambio concitato in cabina durante la manovra di attracco sincronizzato alla rotazione della stazione spaziale con organo in crescendo.',
    dialogueOrig: 'Tense cockpit dialogue coordinating spin-matched orbital docking with pipe organ score.',
    language: 'Italiano / Inglese',
    genre: 'Fantascienza',
    previewImageUrl: '/src/assets/images/scene_scifi_orbit_1796740834549.jpg',
    acousticProfile: makeAcoustic(11, 1480, 0.068, -14.2, 412, 8.4),
    vectorDims: 3072,
    vectorPreview: [],
  },
  {
    id: 'scn-padrino-ufficio',
    title: 'Il Padrino',
    originalTitle: 'The Godfather',
    mediaType: 'Film',
    year: 1972,
    directorOrCreator: 'Francis Ford Coppola',
    seasonEpisode: '',
    sceneTitle: 'Udienza nello studio durante il matrimonio',
    timecode: '00:04:12',
    runtimeTotal: '02:55:00',
    progressPercent: 2,
    characters: ['Vito Corleone', 'Amerigo Bonasera'],
    dialogueIt: 'Colloquio sommesso in studio tra Vito Corleone e Bonasera sul valore dell’amicizia, del rispetto e dei favori nel giorno delle nozze della figlia.',
    dialogueOrig: 'Quiet opening office conversation about respect, friendship, and loyalty during the wedding.',
    language: 'Italiano / Inglese',
    genre: 'Drammatico / Crime',
    acousticProfile: makeAcoustic(23, 980, 0.041, -22.6, 238, 7.2),
    vectorDims: 3072,
    vectorPreview: [],
  },
  {
    id: 'scn-blade-runner-pioggia',
    title: 'Blade Runner',
    originalTitle: 'Blade Runner',
    mediaType: 'Film',
    year: 1982,
    directorOrCreator: 'Ridley Scott',
    seasonEpisode: '',
    sceneTitle: 'Monologo finale sul tetto sotto la pioggia',
    timecode: '01:46:35',
    runtimeTotal: '01:57:00',
    progressPercent: 91,
    characters: ['Roy Batty', 'Rick Deckard'],
    dialogueIt: 'Monologo malinconico del replicante sotto la pioggia battente su memorie stellari destinate a svanire nel tempo.',
    dialogueOrig: 'Melancholic rooftop monologue in heavy rain reflecting on fleeting memories across deep space.',
    language: 'Italiano / Inglese',
    genre: 'Fantascienza / Noir',
    previewImageUrl: '/src/assets/images/scene_noir_rain_1796740834792.jpg',
    acousticProfile: makeAcoustic(37, 1920, 0.094, -18.4, 386, 9.1),
    vectorDims: 3072,
    vectorPreview: [],
  },
  {
    id: 'scn-breaking-bad-porta',
    title: 'Breaking Bad',
    originalTitle: 'Breaking Bad',
    mediaType: 'Serie TV',
    year: 2011,
    directorOrCreator: 'Vince Gilligan',
    seasonEpisode: 'S04E06 — Cornered',
    sceneTitle: 'Confronto in camera da letto sul pericolo',
    timecode: '00:34:22',
    runtimeTotal: '00:47:00',
    progressPercent: 73,
    characters: ['Walter White', 'Skyler White'],
    dialogueIt: 'Sfogo intenso in cucina e camera da letto in cui Walter rivendica il proprio ruolo di protagonista del pericolo e non di vittima.',
    dialogueOrig: 'Intense domestic confrontation where Walter asserts he is the danger rather than a victim.',
    language: 'Italiano / Inglese',
    genre: 'Crime / Thriller',
    acousticProfile: makeAcoustic(49, 1310, 0.055, -16.8, 314, 6.8),
    vectorDims: 3072,
    vectorPreview: [],
  },
  {
    id: 'scn-grande-bellezza-terrazza',
    title: 'La Grande Bellezza',
    originalTitle: 'La Grande Bellezza',
    mediaType: 'Film',
    year: 2013,
    directorOrCreator: 'Paolo Sorrentino',
    seasonEpisode: '',
    sceneTitle: 'Riflessione notturna sulla terrazza romana',
    timecode: '00:41:08',
    runtimeTotal: '02:22:00',
    progressPercent: 29,
    characters: ['Jep Gambardella', 'Romano'],
    dialogueIt: 'Conversazione ironica e disincantata tra scrittori romani sul senso della mondanità, della giovinezza perduta e dei ricordi d’estate.',
    dialogueOrig: 'Wry nocturnal conversation on a Roman terrace about high society, lost youth, and literary ambition.',
    language: 'Italiano',
    genre: 'Drammatico / Autore',
    acousticProfile: makeAcoustic(58, 1140, 0.049, -19.5, 275, 7.6),
    vectorDims: 3072,
    vectorPreview: [],
  },
  {
    id: 'scn-gladiatore-arena',
    title: 'Il Gladiatore',
    originalTitle: 'Gladiator',
    mediaType: 'Film',
    year: 2000,
    directorOrCreator: 'Ridley Scott',
    seasonEpisode: '',
    sceneTitle: 'Rivelazione dell’identità nel Colosseo',
    timecode: '01:28:40',
    runtimeTotal: '02:35:00',
    progressPercent: 57,
    characters: ['Massimo Decimo Meridio', 'Commodo'],
    dialogueIt: 'Il gladiatore si toglie l’elmo al centro dell’arena davanti all’imperatore e proclama il proprio nome, grado militare e promessa di giustizia.',
    dialogueOrig: 'The gladiator removes his helmet in the Colosseum and reveals his name and vow of vengeance.',
    language: 'Italiano / Inglese',
    genre: 'Storico / Epico',
    acousticProfile: makeAcoustic(64, 1690, 0.072, -13.1, 449, 8.0),
    vectorDims: 3072,
    vectorPreview: [],
  },
  {
    id: 'scn-cinema-paradiso-cabina',
    title: 'Nuovo Cinema Paradiso',
    originalTitle: 'Nuovo Cinema Paradiso',
    mediaType: 'Film',
    year: 1988,
    directorOrCreator: 'Giuseppe Tornatore',
    seasonEpisode: '',
    sceneTitle: 'Addio di Alfredo alla stazione',
    timecode: '01:36:15',
    runtimeTotal: '02:04:00',
    progressPercent: 78,
    characters: ['Alfredo', 'Salvatore Di Vita'],
    dialogueIt: 'Consiglio accorato del vecchio proiezionista al giovane Salvatore prima della partenza per Roma: partire senza voltarsi indietro e amare il proprio mestiere.',
    dialogueOrig: 'Heartfelt farewell from the projectionist urging young Salvatore to leave town and pursue cinema.',
    language: 'Italiano',
    genre: 'Drammatico',
    acousticProfile: makeAcoustic(72, 1080, 0.046, -20.1, 261, 7.4),
    vectorDims: 3072,
    vectorPreview: [],
  },
  {
    id: 'scn-dark-knight-interrogatorio',
    title: 'Il Cavaliere Oscuro',
    originalTitle: 'The Dark Knight',
    mediaType: 'Film',
    year: 2008,
    directorOrCreator: 'Christopher Nolan',
    seasonEpisode: '',
    sceneTitle: 'Interrogatorio nella stazione di polizia',
    timecode: '01:27:05',
    runtimeTotal: '02:32:00',
    progressPercent: 57,
    characters: ['Batman', 'Joker'],
    dialogueIt: 'Scontro psicologico in una stanza spoglia tra giustizia e caos, con voce roca e risata provocatoria sul destino di Gotham.',
    dialogueOrig: 'Psychological clash in a stark interrogation room debating chaos, rules, and moral limits.',
    language: 'Italiano / Inglese',
    genre: 'Azione / Thriller',
    acousticProfile: makeAcoustic(81, 1550, 0.078, -15.0, 392, 6.9),
    vectorDims: 3072,
    vectorPreview: [],
  },
  {
    id: 'scn-chernobyl-processo',
    title: 'Chernobyl',
    originalTitle: 'Chernobyl',
    mediaType: 'Serie TV',
    year: 2019,
    directorOrCreator: 'Craig Mazin',
    seasonEpisode: 'S01E05 — Vichnaya Pamyat',
    sceneTitle: 'Spiegazione tecnica del reattore RBMK in tribunale',
    timecode: '00:44:10',
    runtimeTotal: '01:12:00',
    progressPercent: 61,
    characters: ['Valery Legasov', 'Boris Shcherbina'],
    dialogueIt: 'Testimonianza scientifica con lavagna blu e rossa sul costo delle menzogne e sul difetto strutturale delle barre di controllo del reattore.',
    dialogueOrig: 'Courtroom scientific testimony using color-coded placards to explain the cost of institutional lies.',
    language: 'Italiano / Inglese',
    genre: 'Storico / Drammatico',
    acousticProfile: makeAcoustic(93, 1210, 0.051, -18.9, 298, 8.2),
    vectorDims: 3072,
    vectorPreview: [],
  },
  {
    id: 'scn-succession-consiglio',
    title: 'Succession',
    originalTitle: 'Succession',
    mediaType: 'Serie TV',
    year: 2023,
    directorOrCreator: 'Jesse Armstrong',
    seasonEpisode: 'S04E02 — Rehearsal',
    sceneTitle: 'Confronto familiare al karaoke',
    timecode: '00:46:50',
    runtimeTotal: '01:02:00',
    progressPercent: 75,
    characters: ['Logan Roy', 'Kendall Roy', 'Shiv Roy', 'Roman Roy'],
    dialogueIt: 'Scontro verbale serrato tra il patriarca e i figli sul futuro dell’impero mediatico e sul significato della serietà negli affari.',
    dialogueOrig: 'Sharp family argument in a private karaoke room over the corporate sale and seriousness.',
    language: 'Italiano / Inglese',
    genre: 'Drammatico / Satira',
    acousticProfile: makeAcoustic(105, 1390, 0.062, -16.2, 332, 6.5),
    vectorDims: 3072,
    vectorPreview: [],
  },
  {
    id: 'scn-inception-sogno',
    title: 'Inception',
    originalTitle: 'Inception',
    mediaType: 'Film',
    year: 2010,
    directorOrCreator: 'Christopher Nolan',
    seasonEpisode: '',
    sceneTitle: 'Spiegazione dell’architettura dei sogni al caffè di Parigi',
    timecode: '00:31:45',
    runtimeTotal: '02:28:00',
    progressPercent: 21,
    characters: ['Dom Cobb', 'Ariadne'],
    dialogueIt: 'Dialogo al tavolino di un bistrot mentre gli oggetti intorno iniziano a fluttuare, spiegando come la mente costruisce e percepisce un sogno.',
    dialogueOrig: 'Parisian cafe dialogue introducing shared dream architecture as surrounding scenery bends.',
    language: 'Italiano / Inglese',
    genre: 'Fantascienza / Thriller',
    acousticProfile: makeAcoustic(117, 1610, 0.071, -15.8, 378, 7.9),
    vectorDims: 3072,
    vectorPreview: [],
  },
  {
    id: 'scn-gomorra-scampia',
    title: 'Gomorra — La serie',
    originalTitle: 'Gomorra',
    mediaType: 'Serie TV',
    year: 2014,
    directorOrCreator: 'Stefano Sollima / Roberto Saviano',
    seasonEpisode: 'S01E01 — Il clan dei Savastano',
    sceneTitle: 'Dialogo notturno prima della spedizione',
    timecode: '00:11:30',
    runtimeTotal: '00:54:00',
    progressPercent: 21,
    characters: ['Ciro Di Marzio', 'Attilio'],
    dialogueIt: 'Dialogo in dialetto napoletano tra Ciro e il suo mentore sulle regole spietate della strada e sul passaggio generazionale.',
    dialogueOrig: 'Neapolitan nocturnal exchange before an operation reflecting on loyalty and street hierarchy.',
    language: 'Italiano / Napoletano',
    genre: 'Crime / Drammatico',
    acousticProfile: makeAcoustic(129, 1260, 0.058, -17.4, 305, 6.3),
    vectorDims: 3072,
    vectorPreview: [],
  },
  {
    id: 'scn-charade-parigi',
    title: 'Sciarada',
    originalTitle: 'Charade',
    mediaType: 'Film',
    year: 1963,
    directorOrCreator: 'Stanley Donen',
    seasonEpisode: '',
    sceneTitle: 'Incontro elegante lungo la Senna',
    timecode: '00:26:10',
    runtimeTotal: '01:53:00',
    progressPercent: 23,
    characters: ['Regina Lampert', 'Peter Joshua'],
    dialogueIt: 'Scambio brillante e ironico tra una vedova misteriosa e uno sconosciuto affascinante sulle identità nascoste a Parigi.',
    dialogueOrig: 'Witty romantic mystery banter along the Seine questioning aliases and hidden motives.',
    language: 'Italiano / Inglese',
    genre: 'Commedia / Giallo',
    acousticProfile: makeAcoustic(141, 1420, 0.064, -19.0, 290, 6.7),
    vectorDims: 3072,
    vectorPreview: [],
  },
  {
    id: 'scn-stranger-things-walkie',
    title: 'Stranger Things',
    originalTitle: 'Stranger Things',
    mediaType: 'Serie TV',
    year: 2016,
    directorOrCreator: 'Matt e Ross Duffer',
    seasonEpisode: 'S01E04 — The Body',
    sceneTitle: 'Trasmissione radio dal Sottosopra',
    timecode: '00:29:40',
    runtimeTotal: '00:50:00',
    progressPercent: 59,
    characters: ['Mike Wheeler', 'Eleven', 'Dustin Henderson'],
    dialogueIt: 'Voci giovanili distorte tra scariche statiche di ricetrasmittente e sintetizzatori anni Ottanta alla ricerca di un amico scomparso.',
    dialogueOrig: 'Static-laced walkie-talkie transmission with 1980s synth undertones searching for a missing friend.',
    language: 'Italiano / Inglese',
    genre: 'Fantascienza / Mystery',
    acousticProfile: makeAcoustic(153, 2140, 0.112, -16.9, 430, 7.1),
    vectorDims: 3072,
    vectorPreview: [],
  },
];

export function normalizeTag(raw: string): string {
  const trimmed = raw.trim().replace(/^#+/, '').replace(/\s+/g, ' ');
  if (!trimmed) return '';
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

/**
 * Automatically categorizes a scene into normalized Italian tags based on
 * media format, genre tokens, dialogue cues, language, era, and acoustic profile.
 */
export function autoCategorizeScene(
  scene: Pick<
    CatalogScene,
    'mediaType' | 'genre' | 'language' | 'dialogueIt' | 'sceneTitle' | 'year' | 'acousticProfile'
  >,
  extraTags: string[] = []
): string[] {
  const tags = new Set<string>();

  // 1. Content type tag
  if (scene.mediaType) {
    tags.add(normalizeTag(scene.mediaType));
  }

  // 2. Genre tokens split on / or ,
  for (const part of (scene.genre || '').split(/[/,|]/)) {
    const clean = normalizeTag(part);
    if (clean) tags.add(clean);
  }

  // 3. Semantic & narrative cues from scene title and dialogue
  const haystack = `${scene.sceneTitle} ${scene.dialogueIt}`.toLowerCase();
  if (/monologo|riflession|soliloquio/.test(haystack)) tags.add('Monologo');
  if (/confronto|scontro|interrogatorio|sfogo|processo|tribunale/.test(haystack)) tags.add('Confronto');
  if (/pioggia|notturn|notte|mezzanotte|buio/.test(haystack)) tags.add('Atmosfera notturna');
  if (/spazio|orbita|navicella|stazione spaziale|stell|sottosopra|sogno/.test(haystack)) tags.add('Sci-Fi');
  if (/arena|colosseo|reattore|storico|guerra/.test(haystack)) tags.add('Epico / Storico');
  if (/radio|statica|organo|sintetizzator/.test(haystack)) tags.add('Sound design distintivo');

  // 4. Era & language markers
  if (scene.year > 0 && scene.year < 1990) tags.add('Classico');
  if (/^italiano$/i.test(scene.language.trim()) || /napoletano/i.test(scene.language)) {
    tags.add('Cinema italiano');
  }

  // 5. Acoustic dynamics cue
  if (scene.acousticProfile) {
    if (scene.acousticProfile.rmsDb >= -15.2) {
      tags.add('Alta intensità');
    } else if (scene.acousticProfile.rmsDb <= -20) {
      tags.add('Dialogo intimo');
    }
  }

  // 6. Merge any extra AI or manual tags
  for (const t of extraTags) {
    const clean = normalizeTag(t);
    if (clean) tags.add(clean);
  }

  return Array.from(tags).slice(0, 6);
}

export const INITIAL_SCENES: CatalogScene[] = RAW_INITIAL_SCENES.map((scene) => ({
  ...scene,
  tags: autoCategorizeScene(scene),
}));

export function cosineSimilarity(a: number[], b: number[]): number {
  if (!a.length || !b.length || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (denom === 0) return 0;
  return dot / denom;
}

export function acousticBandSimilarity(a: AcousticProfile | null | undefined, b: AcousticProfile): number {
  if (!a || !a.dominantBands || a.dominantBands.length !== b.dominantBands.length) {
    return 0.5;
  }
  const bandSim = cosineSimilarity(a.dominantBands, b.dominantBands);
  const centroidDiff = Math.min(1, Math.abs(a.spectralCentroidHz - b.spectralCentroidHz) / 2500);
  const centroidSim = 1 - centroidDiff;
  return Math.max(0, Math.min(1, 0.7 * bandSim + 0.3 * centroidSim));
}

export function sceneToEmbeddingText(scene: CatalogScene): string {
  return [
    `${scene.title} (${scene.originalTitle}, ${scene.year})`,
    scene.seasonEpisode ? `Episodio: ${scene.seasonEpisode}` : `Formato: ${scene.mediaType}`,
    `Scena: ${scene.sceneTitle} [${scene.timecode}]`,
    `Personaggi: ${scene.characters.join(', ')}`,
    `Dialogo IT: ${scene.dialogueIt}`,
    `Dialogo Orig: ${scene.dialogueOrig}`,
    `Genere: ${scene.genre}`,
    scene.tags.length > 0 ? `Tag: ${scene.tags.join(', ')}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

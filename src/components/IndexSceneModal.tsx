import { useState, type ChangeEvent, type FormEvent } from 'react';
import { Upload, X, Loader2, Image as ImageIcon } from 'lucide-react';
import { analyzeAudioBlob, blobToBase64 } from '../lib/audioDsp';
import type { AcousticProfile, CatalogScene, MediaFormat } from '../types';

interface IndexSceneModalProps {
  isOpen: boolean;
  onClose: () => void;
  onIndexed: (scene: CatalogScene) => void;
}

export function IndexSceneModal({ isOpen, onClose, onIndexed }: IndexSceneModalProps) {
  const [title, setTitle] = useState('');
  const [originalTitle, setOriginalTitle] = useState('');
  const [mediaType, setMediaType] = useState<MediaFormat>('Film');
  const [year, setYear] = useState('2024');
  const [directorOrCreator, setDirectorOrCreator] = useState('');
  const [seasonEpisode, setSeasonEpisode] = useState('');
  const [sceneTitle, setSceneTitle] = useState('');
  const [timecode, setTimecode] = useState('00:42:10');
  const [runtimeTotal, setRuntimeTotal] = useState('02:05:00');
  const [characters, setCharacters] = useState('');
  const [dialogueIt, setDialogueIt] = useState('');
  const [language, setLanguage] = useState('Italiano');
  const [genre, setGenre] = useState('Drammatico');
  const [extraTags, setExtraTags] = useState('');

  const [previewImageUrl, setPreviewImageUrl] = useState<string | undefined>(undefined);
  const [previewImageName, setPreviewImageName] = useState<string | null>(null);

  const [audioFileName, setAudioFileName] = useState<string | null>(null);
  const [audioBase64, setAudioBase64] = useState<string | undefined>(undefined);
  const [audioMimeType, setAudioMimeType] = useState<string | undefined>(undefined);
  const [acousticProfile, setAcousticProfile] = useState<AcousticProfile | undefined>(undefined);
  const [analyzingFile, setAnalyzingFile] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleImageSelect = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      setError('Il fotogramma di riferimento supera il limite di 4 MB.');
      return;
    }
    setError(null);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && reader.result.startsWith('data:image/')) {
        setPreviewImageUrl(reader.result);
        setPreviewImageName(file.name);
      } else {
        setError('Formato immagine non supportato. Usa PNG, JPEG o WebP.');
      }
    };
    reader.onerror = () => {
      setError('Impossibile leggere l’immagine selezionata.');
    };
    reader.readAsDataURL(file);
  };

  const handleAudioSelect = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) {
      setError('Il file audio supera il limite di 15 MB per l’indicizzazione diretta.');
      return;
    }
    setError(null);
    setAnalyzingFile(true);
    try {
      const [profile, base64] = await Promise.all([
        analyzeAudioBlob(file).catch(() => undefined),
        blobToBase64(file),
      ]);
      setAudioFileName(file.name);
      setAudioBase64(base64);
      setAudioMimeType(file.type || 'audio/mpeg');
      setAcousticProfile(profile);
    } catch {
      setError('Impossibile decodificare il file audio selezionato.');
    } finally {
      setAnalyzingFile(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !sceneTitle.trim() || !dialogueIt.trim()) {
      setError('Compila almeno Titolo, Nome scena e Dialogo / trascrizione.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/catalog/index', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          originalTitle: originalTitle || title,
          mediaType,
          year: Number(year) || 2024,
          directorOrCreator,
          seasonEpisode: mediaType === 'Serie TV' ? seasonEpisode : '',
          sceneTitle,
          timecode,
          runtimeTotal,
          characters: characters
            .split(',')
            .map((c) => c.trim())
            .filter(Boolean),
          dialogueIt,
          language,
          genre,
          tags: extraTags
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean),
          previewImageUrl,
          audioBase64,
          mimeType: audioMimeType,
          acousticProfile,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Errore durante l’indicizzazione vettoriale.');
      }
      setPreviewImageUrl(undefined);
      setPreviewImageName(null);
      onIndexed(data.scene);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Errore imprevisto.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="index-modal-title"
    >
      <div className="w-full max-w-2xl bg-[#12151C] border border-white/[0.09] rounded-xl overflow-hidden max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/[0.07]">
          <div>
            <h2 id="index-modal-title" className="text-lg font-semibold text-white">
              Indicizza nuova scena nel database vettoriale
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Genera un embedding multimodale e la firma spettrale per renderla riconoscibile istantaneamente.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-white rounded-lg hover:bg-white/[0.05] transition-colors cursor-pointer"
            aria-label="Chiudi"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5 overflow-y-auto">
          {error && (
            <div className="px-4 py-3 text-sm text-red-200 bg-red-950/50 border border-red-500/30 rounded-lg">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Titolo opera *
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="es. Dune: Parte Due"
                className="w-full px-3.5 py-2 text-sm bg-[#0B0D11] border border-white/[0.1] rounded-lg text-white placeholder-slate-500 focus:outline-none focus:border-[#E55A2B]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Formato
              </label>
              <select
                value={mediaType}
                onChange={(e) => setMediaType(e.target.value as MediaFormat)}
                className="w-full px-3.5 py-2 text-sm bg-[#0B0D11] border border-white/[0.1] rounded-lg text-white focus:outline-none focus:border-[#E55A2B]"
              >
                <option value="Film">Film</option>
                <option value="Serie TV">Serie TV</option>
                <option value="Documentario">Documentario</option>
                <option value="Anime">Anime</option>
                <option value="Video">Video</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Titolo originale
              </label>
              <input
                type="text"
                value={originalTitle}
                onChange={(e) => setOriginalTitle(e.target.value)}
                placeholder="Opzionale"
                className="w-full px-3.5 py-2 text-sm bg-[#0B0D11] border border-white/[0.1] rounded-lg text-white placeholder-slate-500 focus:outline-none focus:border-[#E55A2B]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Anno</label>
              <input
                type="number"
                value={year}
                onChange={(e) => setYear(e.target.value)}
                className="w-full px-3.5 py-2 text-sm font-mono tabular-nums bg-[#0B0D11] border border-white/[0.1] rounded-lg text-white focus:outline-none focus:border-[#E55A2B]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Regista / Creatore
              </label>
              <input
                type="text"
                value={directorOrCreator}
                onChange={(e) => setDirectorOrCreator(e.target.value)}
                placeholder="es. Denis Villeneuve"
                className="w-full px-3.5 py-2 text-sm bg-[#0B0D11] border border-white/[0.1] rounded-lg text-white placeholder-slate-500 focus:outline-none focus:border-[#E55A2B]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-1">
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Nome scena *
              </label>
              <input
                type="text"
                required
                value={sceneTitle}
                onChange={(e) => setSceneTitle(e.target.value)}
                placeholder="es. Discorso nel Sietch"
                className="w-full px-3.5 py-2 text-sm bg-[#0B0D11] border border-white/[0.1] rounded-lg text-white placeholder-slate-500 focus:outline-none focus:border-[#E55A2B]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Timecode scena
              </label>
              <input
                type="text"
                value={timecode}
                onChange={(e) => setTimecode(e.target.value)}
                placeholder="01:14:20"
                className="w-full px-3.5 py-2 text-sm font-mono tabular-nums bg-[#0B0D11] border border-white/[0.1] rounded-lg text-white focus:outline-none focus:border-[#E55A2B]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Durata totale
              </label>
              <input
                type="text"
                value={runtimeTotal}
                onChange={(e) => setRuntimeTotal(e.target.value)}
                placeholder="02:46:00"
                className="w-full px-3.5 py-2 text-sm font-mono tabular-nums bg-[#0B0D11] border border-white/[0.1] rounded-lg text-white focus:outline-none focus:border-[#E55A2B]"
              />
            </div>
          </div>

          {mediaType === 'Serie TV' && (
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Stagione ed episodio
              </label>
              <input
                type="text"
                value={seasonEpisode}
                onChange={(e) => setSeasonEpisode(e.target.value)}
                placeholder="es. S02E08 — Titolo episodio"
                className="w-full px-3.5 py-2 text-sm bg-[#0B0D11] border border-white/[0.1] rounded-lg text-white placeholder-slate-500 focus:outline-none focus:border-[#E55A2B]"
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Personaggi (separati da virgola)
              </label>
              <input
                type="text"
                value={characters}
                onChange={(e) => setCharacters(e.target.value)}
                placeholder="es. Paul Atreides, Stilgar"
                className="w-full px-3.5 py-2 text-sm bg-[#0B0D11] border border-white/[0.1] rounded-lg text-white placeholder-slate-500 focus:outline-none focus:border-[#E55A2B]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Genere / Lingua
              </label>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={genre}
                  onChange={(e) => setGenre(e.target.value)}
                  className="w-full px-2.5 py-2 text-sm bg-[#0B0D11] border border-white/[0.1] rounded-lg text-white focus:outline-none focus:border-[#E55A2B]"
                />
                <input
                  type="text"
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  className="w-full px-2.5 py-2 text-sm bg-[#0B0D11] border border-white/[0.1] rounded-lg text-white focus:outline-none focus:border-[#E55A2B]"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Dialogo o contesto vocale della scena *
            </label>
            <textarea
              required
              rows={3}
              value={dialogueIt}
              onChange={(e) => setDialogueIt(e.target.value)}
              placeholder="Inserisci la battuta o la trascrizione della scena da trasformare in vettore..."
              className="w-full px-3.5 py-2.5 text-sm bg-[#0B0D11] border border-white/[0.1] rounded-lg text-white placeholder-slate-500 focus:outline-none focus:border-[#E55A2B]"
            />
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label className="text-xs font-medium text-slate-300">
                Tag aggiuntivi (opzionale)
              </label>
              <span className="text-[11px] text-slate-500">
                Categorizzazione automatica attiva al salvataggio
              </span>
            </div>
            <input
              type="text"
              value={extraTags}
              onChange={(e) => setExtraTags(e.target.value)}
              placeholder="es. Epico, Deserto, Monologo (separati da virgola)"
              className="w-full px-3.5 py-2 text-sm bg-[#0B0D11] border border-white/[0.1] rounded-lg text-white placeholder-slate-500 focus:outline-none focus:border-[#E55A2B]"
            />
          </div>

          <div className="pt-2 border-t border-white/[0.07] space-y-4">
            <div>
              <div className="flex items-center justify-between gap-2 mb-2">
                <label className="text-xs font-medium text-slate-300">
                  Fotogramma di riferimento (opzionale)
                </label>
                <span className="text-[11px] text-slate-500">
                  Se omesso, l’IA genera un’anteprima descrittiva
                </span>
              </div>
              {previewImageUrl ? (
                <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-[#0B0D11] border border-white/[0.1] rounded-lg">
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={previewImageUrl}
                      alt="Anteprima fotogramma caricato"
                      className="w-16 h-9 object-cover rounded border border-white/[0.1] shrink-0"
                    />
                    <span className="text-sm text-slate-200 truncate">
                      {previewImageName ?? 'Fotogramma selezionato'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setPreviewImageUrl(undefined);
                      setPreviewImageName(null);
                    }}
                    className="text-xs font-medium text-slate-400 hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Rimuovi
                  </button>
                </div>
              ) : (
                <label className="flex items-center justify-between gap-4 px-4 py-3 bg-[#0B0D11] border border-dashed border-white/[0.16] hover:border-[#E55A2B]/60 rounded-lg cursor-pointer transition-colors">
                  <div className="flex items-center gap-3 min-w-0">
                    <ImageIcon className="w-4 h-4 text-slate-400 shrink-0" />
                    <span className="truncate text-sm text-slate-300">
                      Carica un fotogramma .jpg, .png o .webp (max 4 MB)
                    </span>
                  </div>
                  <span className="text-xs font-medium text-[#E55A2B] whitespace-nowrap shrink-0">
                    Scegli immagine
                  </span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleImageSelect}
                    className="hidden"
                  />
                </label>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-2">
                Clip audio di riferimento (opzionale — estrae firma spettrale + embedding audio)
              </label>
              <label className="flex items-center justify-between gap-4 px-4 py-3 bg-[#0B0D11] border border-dashed border-white/[0.16] hover:border-[#E55A2B]/60 rounded-lg cursor-pointer transition-colors">
                <div className="flex items-center gap-3 min-w-0">
                  {analyzingFile ? (
                    <Loader2 className="w-4 h-4 text-[#E55A2B] animate-spin shrink-0" />
                  ) : (
                    <Upload className="w-4 h-4 text-slate-400 shrink-0" />
                  )}
                  <div className="truncate text-sm text-slate-300">
                    {audioFileName
                      ? `${audioFileName}${
                          acousticProfile
                            ? ` · ${acousticProfile.spectralCentroidHz} Hz · ${acousticProfile.constellationPeaks} picchi`
                            : ''
                        }`
                      : 'Carica un estratto .mp3, .wav, .m4a o .webm'}
                  </div>
                </div>
                <span className="text-xs font-medium text-[#E55A2B] whitespace-nowrap shrink-0">
                  Scegli file
                </span>
                <input
                  type="file"
                  accept="audio/*,video/mp4,video/webm"
                  onChange={handleAudioSelect}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-white/[0.07]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Annulla
            </button>
            <button
              type="submit"
              disabled={submitting || analyzingFile}
              className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-[#E55A2B] hover:bg-[#F06A3B] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              {submitting ? 'Generazione vettore...' : 'Indicizza scena'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

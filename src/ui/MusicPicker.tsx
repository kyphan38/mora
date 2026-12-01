import { useEffect, useRef } from 'react';
import { useStore } from '../store/useStore';
import { MUSIC_STYLES } from '../data/sound';
import { getAudioEngine } from '../platform/audio';
import { useAuth } from '../platform/auth';
import { Words } from './Words';

const TRACK = 'track:';
const ACCEPTED_EXTENSIONS = /\.(mp3|wav|m4a|ogg|aac)$/i;
const MAX_BYTES = 50 * 1024 * 1024;

/** Music styles plus your own tracks, stored in the cloud so every device has them. */
export function MusicPicker() {
  const sound = useStore((s) => s.sound);
  const userTracks = useStore((s) => s.userTracks);
  const upload = useStore((s) => s.musicUpload);
  const error = useStore((s) => s.musicUploadError);
  const setMusicStyle = useStore((s) => s.setMusicStyle);
  const selectCustomTrack = useStore((s) => s.selectCustomTrack);
  const setMusicUpload = useStore((s) => s.setMusicUpload);
  const setMusicUploadProgress = useStore((s) => s.setMusicUploadProgress);
  const setMusicUploadError = useStore((s) => s.setMusicUploadError);
  const ownerUid = useAuth((s) => s.user?.uid ?? null);

  const fileRef = useRef<HTMLInputElement>(null);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  const preview = () => getAudioEngine().play();

  const selected = userTracks.find((t) => t.id === sound.customTrackId);
  const options = [
    ...MUSIC_STYLES.map((m) => ({ value: m, label: m })),
    ...userTracks.map((t) => ({ value: TRACK + t.id, label: t.name })),
  ];

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !ownerUid || useStore.getState().musicUpload) return;
    if (!file.type.startsWith('audio/') && !ACCEPTED_EXTENSIONS.test(file.name)) {
      setMusicUploadError('Choose an MP3, WAV, M4A or OGG file.');
      return;
    }
    if (file.size > MAX_BYTES) {
      setMusicUploadError('File too large (max 50MB).');
      return;
    }
    setMusicUploadError(null);
    const { uploadTrack } = await import('../store/trackUpload');
    const h = uploadTrack(ownerUid, file, (p) => setMusicUploadProgress(p));
    const entry = { name: file.name.replace(/\.[^./]+$/, ''), progress: 0, cancel: h.cancel };
    setMusicUpload(entry);
    try {
      const t = await h.done;
      selectCustomTrack(t.id);
      if (mountedRef.current) preview();
    } catch (err) {
      if ((err as { code?: string }).code !== 'storage/canceled') setMusicUploadError('Upload failed. Try again.');
    } finally {
      if (useStore.getState().musicUpload === entry) setMusicUpload(null);
    }
  };

  const removeSelected = async () => {
    if (!selected || !ownerUid) return;
    setMusicStyle(sound.musicStyle);
    const { deleteTrack } = await import('../store/trackUpload');
    await deleteTrack(ownerUid, selected).catch(() => setMusicUploadError('Could not delete. Try again.'));
  };

  return (
    <>
      <Words
        label="Music"
        options={options}
        value={selected ? TRACK + selected.id : sound.musicStyle}
        onChange={(m) => {
          if (m.startsWith(TRACK)) selectCustomTrack(m.slice(TRACK.length));
          else setMusicStyle(m);
          preview();
        }}
      />
      <div className="mt-2 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-[12px] text-faint">
        {!upload && (
          <button type="button" className="hover:text-ink" onClick={() => fileRef.current?.click()}>
            add your track
          </button>
        )}
        {selected && !upload && (
          <button type="button" className="hover:text-ink" onClick={() => void removeSelected()} aria-label={`Remove ${selected.name}`}>
            remove
          </button>
        )}
        {upload && (
          <span className="font-mono" data-testid="track-upload">
            {upload.name} · {Math.round(upload.progress * 100)}%{' '}
            <button type="button" className="hover:text-ink" onClick={upload.cancel}>
              cancel
            </button>
          </span>
        )}
        {error && <span className="text-ink">{error}</span>}
      </div>
      <input ref={fileRef} type="file" accept="audio/*" className="hidden" onChange={onFile} data-testid="custom-track-input" />
    </>
  );
}

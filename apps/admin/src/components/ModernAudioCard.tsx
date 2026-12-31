import { useEffect, useRef, useState } from 'react';
import { Download, Mic, Pause, Play } from 'lucide-react';

interface ModernAudioCardProps {
  src?: string | null;
  name?: string | null;
  isAgent: boolean;
}

const WAVE_BARS = [
  28, 52, 38, 78, 62, 46, 90, 68, 36, 58, 84, 50, 72, 42, 94, 60, 44, 76, 56, 34, 78, 48, 66, 40,
  62, 46, 80, 38,
];

function fmtTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function ModernAudioCard({ src, name, isAgent }: ModernAudioCardProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [rate, setRate] = useState<1 | 1.5 | 2>(1);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !src) return;

    const updateDur = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration);
      } else if (audio.duration === Infinity) {
        // Chrome/Edge WebM duration workaround
        const fix = () => {
          audio.removeEventListener('timeupdate', fix);
          if (Number.isFinite(audio.duration) && audio.duration > 0) {
            setDuration(audio.duration);
          }
          audio.currentTime = 0;
        };
        audio.addEventListener('timeupdate', fix);
        audio.currentTime = 1e10;
      }
    };

    const onTime = () => setCurrentTime(audio.currentTime || 0);
    const onEnd = () => {
      setPlaying(false);
      setCurrentTime(0);
    };

    audio.addEventListener('timeupdate', onTime);
    audio.addEventListener('loadedmetadata', updateDur);
    audio.addEventListener('durationchange', updateDur);
    audio.addEventListener('ended', onEnd);
    return () => {
      audio.removeEventListener('timeupdate', onTime);
      audio.removeEventListener('loadedmetadata', updateDur);
      audio.removeEventListener('durationchange', updateDur);
      audio.removeEventListener('ended', onEnd);
    };
  }, [src]);

  function togglePlay() {
    const audio = audioRef.current;
    if (!audio || !src) return;
    if (playing) {
      audio.pause();
      setPlaying(false);
    } else {
      void audio.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
    }
  }

  function cycleRate() {
    const next: 1 | 1.5 | 2 = rate === 1 ? 1.5 : rate === 1.5 ? 2 : 1;
    setRate(next);
    if (audioRef.current) audioRef.current.playbackRate = next;
  }

  function seekToBar(index: number) {
    const audio = audioRef.current;
    if (!audio || !duration || !Number.isFinite(duration)) return;
    const ratio = (index + 0.5) / WAVE_BARS.length;
    audio.currentTime = ratio * duration;
    setCurrentTime(audio.currentTime);
  }

  const progress = duration > 0 && Number.isFinite(duration) ? Math.min(1, currentTime / duration) : 0;

  if (!src) {
    return (
      <div
        className="w-[260px] sm:w-[300px] rounded-3xl border px-3.5 py-3 flex items-center gap-3 shadow-sm"
        style={{
          borderColor: 'var(--border-subtle)',
          backgroundColor: 'var(--bg-surface)',
          color: 'var(--text-primary)',
        }}
      >
        <span
          className="w-10 h-10 rounded-full flex items-center justify-center shrink-0"
          style={{
            backgroundColor: 'var(--md3-accent-container)',
            color: 'var(--brand-accent)',
          }}
        >
          <Mic className="w-4 h-4" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-xs font-semibold truncate">Nota de voz</div>
          <div className="text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
            Audio no disponible
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="w-[275px] sm:w-[315px] rounded-3xl border px-3 py-2.5 flex items-center gap-3 shadow-sm transition-colors"
      style={{
        borderColor: isAgent
          ? 'color-mix(in srgb, var(--brand-accent) 32%, transparent)'
          : 'var(--border-subtle)',
        backgroundColor: 'var(--bg-surface)',
        boxShadow: 'var(--md3-elevation-1)',
      }}
    >
      <audio ref={audioRef} src={src} preload="metadata" className="hidden" />

      <button
        type="button"
        onClick={togglePlay}
        aria-label={playing ? 'Pausar audio' : 'Reproducir audio'}
        className="w-11 h-11 rounded-full flex items-center justify-center shrink-0 cursor-pointer transition-transform active:scale-90 shadow-sm"
        style={{
          backgroundColor: isAgent ? 'var(--brand-primary)' : 'var(--brand-accent)',
          color: isAgent ? 'var(--brand-primary-foreground)' : '#FFFFFF',
        }}
      >
        {playing ? (
          <Pause className="w-4 h-4 fill-current" />
        ) : (
          <Play className="w-4 h-4 fill-current ml-0.5" />
        )}
      </button>

      <div className="flex-1 min-w-0 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span
            className="text-[10px] font-semibold inline-flex items-center gap-1 truncate"
            style={{ color: 'var(--text-muted)' }}
          >
            <Mic className="w-3 h-3 shrink-0" style={{ color: 'var(--brand-accent)' }} />
            <span className="truncate">{name || 'Nota de voz'}</span>
          </span>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={cycleRate}
              className="px-1.5 py-0.5 rounded-full text-[9.5px] font-semibold border cursor-pointer hover:border-[var(--brand-accent)] transition-colors tabular-nums"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-canvas)',
                color: 'var(--text-primary)',
              }}
            >
              {rate}x
            </button>
            <a
              href={src}
              download={name || 'audio.ogg'}
              title="Descargar audio"
              aria-label="Descargar audio"
              className="w-5 h-5 rounded-full flex items-center justify-center hover:bg-[var(--bg-subtle)] transition-colors"
              style={{ color: 'var(--text-muted)' }}
            >
              <Download className="w-3 h-3" />
            </a>
          </div>
        </div>

        <div className="flex items-center gap-[2.5px] h-7 cursor-pointer">
          {WAVE_BARS.map((height, i) => {
            const barRatio = i / WAVE_BARS.length;
            const active = barRatio <= progress;
            return (
              <button
                key={i}
                type="button"
                onClick={() => seekToBar(i)}
                aria-label={`Ir al segundo ${Math.round(barRatio * duration)}`}
                className={`flex-1 rounded-full transition-all duration-150 cursor-pointer ${
                  playing && Math.abs(barRatio - progress) < 0.08 ? 'scale-y-110' : ''
                }`}
                style={{
                  height: `${height}%`,
                  backgroundColor: active
                    ? 'var(--brand-accent)'
                    : 'color-mix(in srgb, var(--text-muted) 26%, transparent)',
                }}
              />
            );
          })}
        </div>

        <div
          className="flex items-center justify-between text-[10px] font-mono tabular-nums"
          style={{ color: 'var(--text-muted)' }}
        >
          <span>{fmtTime(playing || currentTime > 0 ? currentTime : 0)}</span>
          <span>{fmtTime(duration)}</span>
        </div>
      </div>
    </div>
  );
}

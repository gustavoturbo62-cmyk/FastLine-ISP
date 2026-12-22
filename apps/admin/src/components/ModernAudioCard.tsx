import { useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';

interface ModernAudioCardProps {
  src: string;
  isAgent: boolean;
}

const WAVE_BARS = [
  32, 56, 40, 82, 64, 48, 92, 70, 38, 60, 86, 52, 74, 44, 96, 62, 46, 78, 58, 36, 80, 50, 68, 42,
];

function fmtTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function ModernAudioCard({ src, isAgent }: ModernAudioCardProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [rate, setRate] = useState<1 | 1.5 | 2>(1);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const onTime = () => setCurrentTime(audio.currentTime || 0);
    const onMeta = () => setDuration(audio.duration || 0);
    const onEnd = () => {
      setPlaying(false);
      setCurrentTime(0);
    };

    audio.addEventListener('timeupdate', onTime);
    audio.addEventListener('loadedmetadata', onMeta);
    audio.addEventListener('durationchange', onMeta);
    audio.addEventListener('ended', onEnd);
    return () => {
      audio.removeEventListener('timeupdate', onTime);
      audio.removeEventListener('loadedmetadata', onMeta);
      audio.removeEventListener('durationchange', onMeta);
      audio.removeEventListener('ended', onEnd);
    };
  }, []);

  function togglePlay() {
    const audio = audioRef.current;
    if (!audio) return;
    if (playing) {
      audio.pause();
      setPlaying(false);
    } else {
      void audio.play();
      setPlaying(true);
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

  const progress = duration > 0 && Number.isFinite(duration) ? currentTime / duration : 0;

  return (
    <div
      className="w-[260px] sm:w-[290px] rounded-3xl border px-3 py-2.5 flex items-center gap-3 shadow-sm"
      style={{
        borderColor: isAgent
          ? 'color-mix(in srgb, var(--brand-accent) 30%, transparent)'
          : 'var(--border-subtle)',
        backgroundColor: 'var(--bg-surface)',
      }}
    >
      <audio ref={audioRef} src={src} preload="metadata" className="hidden" />

      <button
        type="button"
        onClick={togglePlay}
        aria-label={playing ? 'Pausar audio' : 'Reproducir audio'}
        className="w-10 h-10 rounded-full flex items-center justify-center shrink-0 cursor-pointer transition-transform active:scale-90"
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
        <div className="flex items-center gap-[3px] h-7 cursor-pointer">
          {WAVE_BARS.map((height, i) => {
            const barRatio = i / WAVE_BARS.length;
            const active = barRatio <= progress;
            return (
              <button
                key={i}
                type="button"
                onClick={() => seekToBar(i)}
                aria-label={`Ir al segundo ${Math.round(barRatio * duration)}`}
                className="flex-1 rounded-full transition-colors cursor-pointer"
                style={{
                  height: `${height}%`,
                  backgroundColor: active
                    ? 'var(--brand-accent)'
                    : 'color-mix(in srgb, var(--text-muted) 28%, transparent)',
                }}
              />
            );
          })}
        </div>

        <div className="flex items-center justify-between text-[10px] font-mono tabular-nums" style={{ color: 'var(--text-muted)' }}>
          <span>{fmtTime(playing || currentTime > 0 ? currentTime : duration)}</span>
          <button
            type="button"
            onClick={cycleRate}
            className="px-1.5 py-0.5 rounded-full text-[9.5px] font-semibold border cursor-pointer hover:border-[var(--brand-accent)] transition-colors"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-canvas)',
              color: 'var(--text-primary)',
            }}
          >
            {rate}x
          </button>
        </div>
      </div>
    </div>
  );
}

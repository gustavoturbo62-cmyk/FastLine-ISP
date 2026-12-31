import { useState } from 'react';
import {
  Check,
  ChevronDown,
  Copy,
  CornerUpLeft,
  Download,
  ExternalLink,
  FileArchive,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Film,
  List,
  MapPin,
  Play,
  Sparkles,
  Sticker as StickerIcon,
} from 'lucide-react';
import type { MessageLocationData, MessageMetadata } from '@fastline/shared';

function formatBytesCompact(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getDocMeta(name?: string | null, mime?: string | null) {
  const lowerName = (name || '').toLowerCase();
  const lowerMime = (mime || '').toLowerCase();
  const extMatch = lowerName.match(/\.([a-z0-9]{1,6})$/);
  const ext = extMatch ? extMatch[1].toUpperCase() : '';

  if (ext === 'PDF' || lowerMime.includes('pdf')) {
    return { label: 'PDF', color: '#DC2626', Icon: FileText };
  }
  if (['XLS', 'XLSX', 'CSV', 'ODS'].includes(ext) || lowerMime.includes('spreadsheet') || lowerMime.includes('csv')) {
    return { label: ext || 'XLS', color: '#059669', Icon: FileSpreadsheet };
  }
  if (['DOC', 'DOCX', 'ODT', 'RTF'].includes(ext) || lowerMime.includes('word')) {
    return { label: ext || 'DOC', color: '#2563EB', Icon: FileText };
  }
  if (['ZIP', 'RAR', '7Z', 'TAR', 'GZ'].includes(ext) || lowerMime.includes('zip')) {
    return { label: ext || 'ZIP', color: '#D97706', Icon: FileArchive };
  }
  if (['JSON', 'XML', 'HTML', 'JS', 'TS'].includes(ext)) {
    return { label: ext, color: '#7C3AED', Icon: FileCode2 };
  }
  return { label: ext || 'ARCHIVO', color: '#0070F3', Icon: FileText };
}

/* ─────────────────────────── Location Map Card ─────────────────────────── */

export function ModernLocationCard({
  location,
  fallbackBody,
  onCopy,
}: {
  location?: MessageLocationData | null;
  fallbackBody?: string;
  onCopy?: (text: string) => void;
}) {
  const [copied, setCopied] = useState(false);

  // Also parse raw "lat, lng" strings from fallbackBody when metadata is missing
  let lat = location?.lat;
  let lng = location?.lng;
  if ((lat === undefined || lng === undefined) && fallbackBody) {
    const m = fallbackBody.match(/(-?\d{1,2}\.\d{3,})\s*,\s*(-?\d{1,3}\.\d{3,})/);
    if (m) {
      lat = Number(m[1]);
      lng = Number(m[2]);
    }
  }

  const hasCoords = typeof lat === 'number' && Number.isFinite(lat) && typeof lng === 'number' && Number.isFinite(lng);
  const deltaLat = 0.0045;
  const deltaLng = 0.0065;
  const embedUrl = hasCoords
    ? `https://www.openstreetmap.org/export/embed.html?bbox=${lng! - deltaLng},${lat! - deltaLat},${lng! + deltaLng},${lat! + deltaLat}&layer=mapnik&marker=${lat},${lng}`
    : '';
  const mapsUrl =
    location?.url || (hasCoords ? `https://www.google.com/maps?q=${lat},${lng}` : '');
  const coordsText = hasCoords ? `${lat!.toFixed(5)}, ${lng!.toFixed(5)}` : fallbackBody || 'Ubicación';

  function handleCopy() {
    const toCopy = hasCoords ? `${lat!.toFixed(5)}, ${lng!.toFixed(5)}` : coordsText;
    if (onCopy) onCopy(toCopy);
    else void navigator.clipboard?.writeText(toCopy);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  }

  return (
    <div
      className="w-[275px] sm:w-[315px] rounded-3xl border overflow-hidden shadow-sm"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-subtle)',
        boxShadow: 'var(--md3-elevation-1)',
      }}
    >
      {hasCoords ? (
        <div className="relative h-40 w-full overflow-hidden" style={{ backgroundColor: 'var(--bg-subtle)' }}>
          <iframe
            title={`Mapa ${coordsText}`}
            src={embedUrl}
            loading="lazy"
            className="w-full h-full border-0 pointer-events-none"
          />
          <a
            href={mapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Abrir ubicación en Google Maps"
            className="absolute inset-0 flex items-end justify-end p-2.5 bg-gradient-to-t from-black/30 via-transparent to-transparent hover:from-black/40 transition-colors"
          >
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10.5px] font-semibold bg-white/95 text-zinc-900 shadow-sm">
              <ExternalLink className="w-3 h-3" />
              Abrir mapa
            </span>
          </a>
        </div>
      ) : (
        <div
          className="h-24 flex items-center justify-center gap-2"
          style={{ backgroundColor: 'var(--md3-accent-container)', color: 'var(--brand-accent)' }}
        >
          <MapPin className="w-6 h-6" />
          <span className="text-xs font-semibold">Ubicación compartida</span>
        </div>
      )}

      <div className="p-3 space-y-2.5">
        <div className="flex items-start gap-2.5">
          <span
            className="w-8 h-8 rounded-2xl flex items-center justify-center shrink-0 mt-0.5"
            style={{
              backgroundColor: 'color-mix(in srgb, #ef4444 14%, transparent)',
              color: '#dc2626',
            }}
          >
            <MapPin className="w-4 h-4" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
              {location?.name || 'Ubicación'}
            </div>
            {location?.address && (
              <div className="text-[11px] line-clamp-2" style={{ color: 'var(--text-muted)' }}>
                {location.address}
              </div>
            )}
            <div
              className="text-[10.5px] font-mono tabular-nums mt-0.5 truncate"
              style={{ color: 'var(--text-muted)' }}
            >
              {coordsText}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {mapsUrl && (
            <a
              href={mapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-semibold transition-transform active:scale-[0.98]"
              style={{
                backgroundColor: 'var(--brand-primary)',
                color: 'var(--brand-primary-foreground)',
              }}
            >
              <ExternalLink className="w-3 h-3" />
              Google Maps
            </a>
          )}
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center justify-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-medium cursor-pointer transition-colors hover:border-[var(--brand-accent)]"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-canvas)',
              color: 'var(--text-primary)',
            }}
          >
            {copied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
            {copied ? 'Copiado' : 'Copiar'}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ─────────────────────────── Document Card ─────────────────────────── */

export function ModernDocumentCard({
  url,
  name,
  mime,
  size,
}: {
  url?: string | null;
  name?: string | null;
  mime?: string | null;
  size?: number | null;
}) {
  const { label, color, Icon } = getDocMeta(name, mime);
  const formattedSize = formatBytesCompact(size);

  return (
    <div
      className="w-[275px] sm:w-[315px] rounded-3xl border p-3 shadow-sm space-y-2.5"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-subtle)',
        boxShadow: 'var(--md3-elevation-1)',
      }}
    >
      <div className="flex items-center gap-3">
        <div
          className="w-11 h-11 rounded-2xl flex flex-col items-center justify-center shrink-0 relative"
          style={{
            backgroundColor: `color-mix(in srgb, ${color} 14%, transparent)`,
            color,
          }}
        >
          <Icon className="w-5 h-5" />
          <span
            className="text-[8px] font-extrabold tracking-tight leading-none mt-0.5 uppercase"
            style={{ color }}
          >
            {label.slice(0, 4)}
          </span>
        </div>

        <div className="min-w-0 flex-1">
          <div
            className="text-xs font-semibold truncate"
            style={{ color: 'var(--text-primary)' }}
            title={name ?? 'Documento'}
          >
            {name ?? 'Documento adjunto'}
          </div>
          <div className="flex items-center gap-1.5 mt-0.5 text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
            <span
              className="px-1.5 py-0.2 rounded-full font-semibold text-[9.5px] uppercase"
              style={{
                backgroundColor: `color-mix(in srgb, ${color} 12%, transparent)`,
                color,
              }}
            >
              {label}
            </span>
            {formattedSize && <span className="tabular-nums">{formattedSize}</span>}
          </div>
        </div>
      </div>

      {url ? (
        <div className="flex items-center gap-2 pt-0.5">
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-medium transition-colors hover:border-[var(--brand-accent)]"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-canvas)',
              color: 'var(--text-primary)',
            }}
          >
            <ExternalLink className="w-3 h-3" />
            Abrir
          </a>
          <a
            href={url}
            download={name ?? 'documento'}
            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-semibold transition-transform active:scale-[0.98]"
            style={{
              backgroundColor: 'var(--brand-primary)',
              color: 'var(--brand-primary-foreground)',
            }}
          >
            <Download className="w-3 h-3" />
            Descargar
          </a>
        </div>
      ) : (
        <div className="text-[10.5px] px-1" style={{ color: 'var(--text-muted)' }}>
          Enlace de archivo no disponible.
        </div>
      )}
    </div>
  );
}

/* ─────────────────────────── Video Card ─────────────────────────── */

export function ModernVideoCard({
  url,
  name,
  size,
}: {
  url?: string | null;
  name?: string | null;
  size?: number | null;
}) {
  const [started, setStarted] = useState(false);

  if (!url) {
    return (
      <div
        className="w-[275px] sm:w-[315px] rounded-3xl border px-3.5 py-3 flex items-center gap-3 shadow-sm"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <span
          className="w-10 h-10 rounded-2xl flex items-center justify-center shrink-0"
          style={{ backgroundColor: 'var(--md3-accent-container)', color: 'var(--brand-accent)' }}
        >
          <Film className="w-5 h-5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-xs font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
            {name || 'Video'}
          </div>
          <div className="text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
            Video no disponible
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="w-[275px] sm:w-[320px] rounded-3xl border overflow-hidden shadow-sm bg-black"
      style={{
        borderColor: 'var(--border-subtle)',
        boxShadow: 'var(--md3-elevation-1)',
      }}
    >
      <div className="relative">
        <video
          src={url}
          controls={started}
          playsInline
          preload="metadata"
          onPlay={() => setStarted(true)}
          className="w-full max-h-64 block object-cover bg-black"
        />
        {!started && (
          <button
            type="button"
            onClick={(e) => {
              const video = e.currentTarget.parentElement?.querySelector('video');
              setStarted(true);
              if (video) void video.play().catch(() => {});
            }}
            aria-label="Reproducir video"
            className="absolute inset-0 flex items-center justify-center bg-black/30 hover:bg-black/40 transition-colors cursor-pointer"
          >
            <span className="w-12 h-12 rounded-full bg-white/95 text-zinc-900 flex items-center justify-center shadow-lg transition-transform hover:scale-105 active:scale-95">
              <Play className="w-5 h-5 fill-current ml-0.5" />
            </span>
          </button>
        )}
      </div>
      <div
        className="flex items-center justify-between gap-2 px-3 py-2 border-t"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="min-w-0 flex items-center gap-1.5">
          <Film className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--brand-accent)' }} />
          <span className="text-[11px] font-medium truncate" style={{ color: 'var(--text-primary)' }}>
            {name || 'Video'}
          </span>
          {size ? (
            <span className="text-[10px] shrink-0 tabular-nums" style={{ color: 'var(--text-muted)' }}>
              · {formatBytesCompact(size)}
            </span>
          ) : null}
        </div>
        <a
          href={url}
          download={name || 'video.mp4'}
          title="Descargar video"
          aria-label="Descargar video"
          className="w-6 h-6 rounded-full flex items-center justify-center hover:bg-[var(--bg-subtle)] transition-colors shrink-0"
          style={{ color: 'var(--text-muted)' }}
        >
          <Download className="w-3.5 h-3.5" />
        </a>
      </div>
    </div>
  );
}

/* ─────────────────────────── Sticker Card ─────────────────────────── */

export function ModernStickerCard({
  url,
  name,
}: {
  url?: string | null;
  name?: string | null;
}) {
  const [failed, setFailed] = useState(false);

  if (!url || failed) {
    return (
      <div
        className="inline-flex items-center gap-2 rounded-3xl border px-3.5 py-2.5 shadow-sm"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
          color: 'var(--text-muted)',
        }}
      >
        <StickerIcon className="w-5 h-5" style={{ color: 'var(--brand-accent)' }} />
        <span className="text-xs font-medium">{name || 'Sticker'}</span>
      </div>
    );
  }

  return (
    <div className="p-1 select-none">
      <img
        src={url}
        alt={name ?? 'Sticker'}
        loading="lazy"
        onError={() => setFailed(true)}
        className="w-36 h-36 sm:w-40 sm:h-40 object-contain drop-shadow-md select-none transition-transform duration-200 hover:scale-105"
      />
    </div>
  );
}

/* ─────────────────────────── Interactive Buttons / List / CTA ─────────────────────────── */

export function InteractiveReplyBadge({
  reply,
  isAgent,
}: {
  reply?: MessageMetadata['interactiveReply'];
  isAgent: boolean;
}) {
  if (!reply) return null;
  const label = reply.type === 'list_reply' ? 'Seleccionó una opción' : 'Seleccionó un botón';
  return (
    <div className="mb-1.5 space-y-1">
      {reply.contextMessageBody && (
        <div
          className="rounded-xl px-2.5 py-1.5 text-[11px] border-l-2 line-clamp-2"
          style={
            isAgent
              ? { backgroundColor: 'rgba(255,255,255,0.14)', borderColor: 'rgba(255,255,255,0.6)' }
              : { backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--brand-accent)', color: 'var(--text-muted)' }
          }
        >
          {reply.contextMessageBody}
        </div>
      )}
      <div
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold"
        style={
          isAgent
            ? { backgroundColor: 'rgba(255,255,255,0.16)' }
            : { backgroundColor: 'var(--md3-accent-container)', color: 'var(--brand-accent)' }
        }
      >
        <Sparkles className="w-3 h-3 shrink-0" />
        <span>{label}</span>
      </div>
    </div>
  );
}

export function InteractiveMessageAddon({
  interactive,
  isAgent,
}: {
  interactive?: MessageMetadata['interactive'];
  isAgent: boolean;
}) {
  const [listOpen, setListOpen] = useState(false);

  if (!interactive) return null;

  return (
    <div
      className={`w-full max-w-[270px] sm:max-w-[300px] mt-1.5 flex flex-col gap-1.5 ${
        isAgent ? 'items-end' : 'items-start'
      }`}
    >
      {interactive.footer && (
        <div className="text-[10px] px-2 opacity-70" style={{ color: 'var(--text-muted)' }}>
          {interactive.footer}
        </div>
      )}

      {/* WhatsApp Reply Buttons (MD3 Expressive tonal pills) */}
      {interactive.type === 'buttons' && interactive.buttons && interactive.buttons.length > 0 && (
        <div className="w-full flex flex-col gap-1.5">
          {interactive.buttons.map((btn, idx) => (
            <div
              key={btn.id || idx}
              className="w-full min-h-[40px] rounded-full border px-4 py-2 text-xs font-semibold flex items-center justify-center gap-2 select-none transition-colors"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'color-mix(in srgb, var(--brand-accent) 26%, var(--border-subtle))',
                color: 'var(--brand-accent)',
                boxShadow: 'var(--md3-elevation-1)',
              }}
            >
              <CornerUpLeft className="w-3.5 h-3.5 shrink-0 opacity-85" />
              <span className="truncate">{btn.title}</span>
            </div>
          ))}
        </div>
      )}

      {/* WhatsApp Interactive List (MD3 Expressive pill + tonal sheet) */}
      {interactive.type === 'list' && interactive.listOptions && interactive.listOptions.length > 0 && (
        <div className="w-full space-y-1.5">
          <button
            type="button"
            onClick={() => setListOpen((v) => !v)}
            className="w-full min-h-[40px] rounded-full border px-4 py-2 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-[0.98] hover:border-[var(--brand-accent)]"
            style={{
              backgroundColor: listOpen ? 'var(--md3-accent-container)' : 'var(--bg-surface)',
              borderColor: 'color-mix(in srgb, var(--brand-accent) 28%, var(--border-subtle))',
              color: 'var(--brand-accent)',
              boxShadow: 'var(--md3-elevation-1)',
            }}
          >
            <List className="w-3.5 h-3.5 shrink-0" />
            <span>{interactive.listButtonText || 'Ver opciones'}</span>
            <ChevronDown
              className={`w-3.5 h-3.5 shrink-0 transition-transform ${listOpen ? 'rotate-180' : ''}`}
            />
          </button>
          {listOpen && (
            <div
              className="w-full rounded-3xl border divide-y overflow-hidden"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
                boxShadow: 'var(--md3-elevation-1)',
              }}
            >
              {interactive.listOptions.map((opt, idx) => (
                <div
                  key={opt.id || idx}
                  className="px-4 py-2.5 text-left"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <div className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                    {opt.title}
                  </div>
                  {opt.description && (
                    <div className="text-[10.5px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                      {opt.description}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* WhatsApp CTA URL Button */}
      {interactive.type === 'cta_url' && interactive.cta && (
        <a
          href={interactive.cta.url}
          target="_blank"
          rel="noopener noreferrer"
          className="w-full min-h-[40px] rounded-full border px-4 py-2 text-xs font-semibold flex items-center justify-center gap-2 transition-all active:scale-[0.98] hover:border-[var(--brand-accent)]"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'color-mix(in srgb, var(--brand-accent) 28%, var(--border-subtle))',
            color: 'var(--brand-accent)',
            boxShadow: 'var(--md3-elevation-1)',
          }}
        >
          <ExternalLink className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{interactive.cta.label}</span>
        </a>
      )}

      {/* Template pill */}
      {interactive.type === 'template' && interactive.template?.id && (
        <div
          className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-medium"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-muted)',
          }}
        >
          <Sparkles className="w-3 h-3" style={{ color: 'var(--brand-accent)' }} />
          Plantilla: {interactive.template.id}
        </div>
      )}
    </div>
  );
}

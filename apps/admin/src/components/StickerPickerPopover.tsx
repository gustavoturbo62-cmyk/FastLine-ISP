import { useRef, useState } from 'react';
import { Upload, X } from 'lucide-react';

interface StickerItem {
  id: string;
  label: string;
  emoji: string;
  bg: string;
  accent: string;
}

const STICKER_PACKS: { id: string; label: string; items: StickerItem[] }[] = [
  {
    id: 'isp',
    label: 'FASTLINE',
    items: [
      { id: 's-ok', label: '¡Listo!', emoji: '🚀', bg: '#EFF6FF', accent: '#0070F3' },
      { id: 's-wifi', label: 'Full Señal', emoji: '📶', bg: '#ECFDF5', accent: '#059669' },
      { id: 's-tech', label: 'En camino', emoji: '🛠️', bg: '#FFFBEB', accent: '#D97706' },
      { id: 's-check', label: 'Confirmado', emoji: '✅', bg: '#ECFDF5', accent: '#059669' },
      { id: 's-fast', label: 'Velocidad', emoji: '⚡', bg: '#FEF3C7', accent: '#D97706' },
      { id: 's-thx', label: 'Gracias', emoji: '🙌', bg: '#F5F3FF', accent: '#7C3AED' },
      { id: 's-hi', label: '¡Hola!', emoji: '👋', bg: '#EFF6FF', accent: '#0070F3' },
      { id: 's-pay', label: 'Pagado', emoji: '💳', bg: '#ECFDF5', accent: '#059669' },
    ],
  },
  {
    id: 'mood',
    label: 'Expresiones',
    items: [
      { id: 'm-1', label: 'Genial', emoji: '😎', bg: '#EFF6FF', accent: '#2563EB' },
      { id: 'm-2', label: 'Love', emoji: '🥰', bg: '#FDF2F8', accent: '#DB2777' },
      { id: 'm-3', label: 'Jaja', emoji: '🤣', bg: '#FEF9C3', accent: '#CA8A04' },
      { id: 'm-4', label: 'Top', emoji: '🔥', bg: '#FFF7ED', accent: '#EA580C' },
      { id: 'm-5', label: 'Bravo', emoji: '👏', bg: '#F0FDF4', accent: '#16A34A' },
      { id: 'm-6', label: 'Perfecto', emoji: '💯', bg: '#FEF2F2', accent: '#DC2626' },
      { id: 'm-7', label: 'Fuerza', emoji: '💪', bg: '#EFF6FF', accent: '#1D4ED8' },
      { id: 'm-8', label: 'Celebrar', emoji: '🎉', bg: '#F5F3FF', accent: '#7C3AED' },
    ],
  },
];

function buildSvgStickerDataUrl(item: StickerItem): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="220" height="220" viewBox="0 0 220 220">
    <defs>
      <filter id="sh" x="-15%" y="-15%" width="130%" height="130%">
        <feDropShadow dx="0" dy="6" stdDeviation="6" flood-color="#000000" flood-opacity="0.14"/>
      </filter>
    </defs>
    <g filter="url(#sh)">
      <rect x="20" y="20" width="180" height="180" rx="52" fill="${item.bg}" stroke="#ffffff" stroke-width="10"/>
      <text x="110" y="114" font-size="78" text-anchor="middle" dominant-baseline="central">${item.emoji}</text>
      <rect x="44" y="152" width="132" height="32" rx="16" fill="${item.accent}"/>
      <text x="110" y="169" font-family="Arial,Helvetica,sans-serif" font-size="16" font-weight="700" fill="#ffffff" text-anchor="middle" dominant-baseline="central">${item.label}</text>
    </g>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

async function convertToWhatsAppStickerWebp(
  srcUrl: string,
): Promise<{ dataUrl: string; size: number } | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 512;
      const ctx = canvas.getContext('2d');
      if (!ctx) return resolve(null);
      ctx.clearRect(0, 0, 512, 512);

      // Fit image inside 512x512 preserving aspect ratio with subtle padding
      const maxDim = 480;
      const scale = Math.min(maxDim / (img.naturalWidth || 512), maxDim / (img.naturalHeight || 512));
      const drawW = Math.round((img.naturalWidth || 512) * scale);
      const drawH = Math.round((img.naturalHeight || 512) * scale);
      const dx = Math.round((512 - drawW) / 2);
      const dy = Math.round((512 - drawH) / 2);
      ctx.drawImage(img, dx, dy, drawW, drawH);

      let dataUrl = canvas.toDataURL('image/webp', 0.86);
      // WhatsApp stickers must be under 100 KB
      if (dataUrl.length > 120_000) {
        dataUrl = canvas.toDataURL('image/webp', 0.62);
      }
      const approxBytes = Math.round((dataUrl.length - dataUrl.indexOf(',') - 1) * 0.75);
      resolve({ dataUrl, size: approxBytes });
    };
    img.onerror = () => resolve(null);
    img.src = srcUrl;
  });
}

interface StickerPickerPopoverProps {
  onSendSticker: (dataUrl: string, name: string, mime: string, size: number) => void;
  onClose: () => void;
}

export function StickerPickerPopover({ onSendSticker, onClose }: StickerPickerPopoverProps) {
  const [packId, setPackId] = useState(STICKER_PACKS[0].id);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const pack = STICKER_PACKS.find((p) => p.id === packId) ?? STICKER_PACKS[0];

  function handleUpload(file?: File | null) {
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) return;
    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result === 'string') {
        const converted = await convertToWhatsAppStickerWebp(reader.result);
        const safeName = file.name.replace(/\.[^.]+$/, '') + '.webp';
        if (converted) {
          onSendSticker(converted.dataUrl, safeName, 'image/webp', converted.size);
        } else {
          onSendSticker(reader.result, file.name, file.type || 'image/webp', file.size);
        }
        onClose();
      }
    };
    reader.readAsDataURL(file);
  }

  return (
    <div
      className="border-b p-2.5 space-y-2.5"
      style={{
        borderColor: 'var(--border-subtle)',
        backgroundColor: 'var(--bg-canvas)',
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          {STICKER_PACKS.map((p) => {
            const active = p.id === packId;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setPackId(p.id)}
                className="h-7 px-3 rounded-full text-[11px] font-semibold cursor-pointer transition-colors"
                style={{
                  backgroundColor: active ? 'var(--md3-accent-container)' : 'transparent',
                  color: active ? 'var(--brand-accent)' : 'var(--text-muted)',
                }}
              >
                {p.label}
              </button>
            );
          })}
        </div>
        <div className="flex items-center gap-1">
          <input
            ref={fileRef}
            type="file"
            accept="image/webp,image/png,image/gif"
            className="hidden"
            onChange={(e) => {
              handleUpload(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            title="Subir sticker (.webp / .png)"
            className="h-7 px-2.5 rounded-full border text-[10.5px] font-semibold inline-flex items-center gap-1 cursor-pointer"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-surface)',
              color: 'var(--brand-accent)',
            }}
          >
            <Upload className="w-3 h-3" />
            <span>Subir</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar stickers"
            className="w-7 h-7 rounded-full border inline-flex items-center justify-center cursor-pointer"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-4 sm:grid-cols-6 gap-2 max-h-44 overflow-y-auto p-0.5">
        {pack.items.map((item) => {
          const url = buildSvgStickerDataUrl(item);
          return (
            <button
              key={item.id}
              type="button"
              onClick={async () => {
                const converted = await convertToWhatsAppStickerWebp(url);
                if (converted) {
                  onSendSticker(converted.dataUrl, `${item.label}.webp`, 'image/webp', converted.size);
                } else {
                  onSendSticker(url, `${item.label}.svg`, 'image/svg+xml', url.length);
                }
                onClose();
              }}
              className="aspect-square rounded-2xl p-1 hover:bg-[var(--bg-surface)] cursor-pointer transition-transform hover:scale-105 active:scale-95 flex items-center justify-center"
              title={item.label}
            >
              <img src={url} alt={item.label} className="w-full h-full object-contain" />
            </button>
          );
        })}
      </div>
    </div>
  );
}

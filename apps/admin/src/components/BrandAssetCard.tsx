import { useRef, useState, type DragEvent } from 'react';
import { Globe, ImagePlus, Link2, Moon, Smartphone, Sun, Trash2, Upload } from 'lucide-react';
import { NO_AUTOFILL_INPUT_PROPS } from '../lib/noAutofill.js';

interface BrandAssetCardProps {
  variant: 'logo-light' | 'logo-dark' | 'favicon-pwa';
  title: string;
  description: string;
  value: string;
  onChange: (value: string) => void;
  brandName?: string;
}

const MAX_FILE_BYTES = 512 * 1024; // 512 KB

export function BrandAssetCard({
  variant,
  title,
  description,
  value,
  onChange,
  brandName = 'FASTLINE',
}: BrandAssetCardProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [showUrl, setShowUrl] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isDarkStage = variant === 'logo-dark';
  const isFavicon = variant === 'favicon-pwa';
  const accept = isFavicon
    ? 'image/png,image/svg+xml,image/webp,image/x-icon,.ico'
    : 'image/png,image/svg+xml,image/webp,image/jpeg';

  function processFile(file: File) {
    setError(null);
    if (!file.type.startsWith('image/') && !file.name.endsWith('.ico')) {
      setError('Selecciona una imagen válida (PNG, SVG, WebP o ICO).');
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setError('La imagen supera el límite de 512 KB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onChange(reader.result);
        setShowUrl(false);
      }
    };
    reader.onerror = () => setError('No se pudo leer el archivo.');
    reader.readAsDataURL(file);
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) processFile(file);
  }

  return (
    <div
      className="min-w-0 rounded-xl border p-4 flex flex-col gap-3.5 transition-colors overflow-hidden"
      style={{
        backgroundColor: 'var(--bg-canvas)',
        borderColor: dragging ? 'var(--brand-accent)' : 'var(--border-subtle)',
      }}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="w-7 h-7 rounded-lg border flex items-center justify-center shrink-0"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--brand-accent)',
            }}
          >
            {variant === 'logo-light' ? (
              <Sun className="w-3.5 h-3.5" />
            ) : variant === 'logo-dark' ? (
              <Moon className="w-3.5 h-3.5" />
            ) : (
              <Smartphone className="w-3.5 h-3.5" />
            )}
          </span>
          <div className="min-w-0">
            <h4 className="text-xs font-semibold truncate">{title}</h4>
            <p className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
              {description}
            </p>
          </div>
        </div>
        {isFavicon && (
          <span
            className="text-[9px] font-mono font-semibold px-1.5 py-0.5 rounded-md border shrink-0"
            style={{
              borderColor: 'color-mix(in srgb, var(--brand-accent) 40%, transparent)',
              backgroundColor: 'color-mix(in srgb, var(--brand-accent) 10%, transparent)',
              color: 'var(--brand-accent)',
            }}
          >
            PWA
          </span>
        )}
      </div>

      {/* Drop / Preview Stage */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        onClick={() => inputRef.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        className="relative h-28 rounded-xl border border-dashed flex items-center justify-center cursor-pointer overflow-hidden transition-all duration-150 hover:border-[var(--brand-accent)]"
        style={{
          backgroundColor: isDarkStage ? '#09090B' : isFavicon ? 'var(--bg-surface)' : '#FAFAFA',
          borderColor: dragging
            ? 'var(--brand-accent)'
            : isDarkStage
              ? 'rgba(255,255,255,0.18)'
              : 'var(--border-strong)',
        }}
      >
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          className="sr-only"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) processFile(file);
            e.target.value = '';
          }}
        />

        {isFavicon ? (
          <div className="flex items-center justify-center gap-3 px-2 min-w-0">
            {/* Browser tab mockup */}
            <div className="flex flex-col items-center gap-1.5 min-w-0">
              <div
                className="flex items-center gap-1.5 px-2 py-1.5 rounded-lg border shadow-xs max-w-[100px]"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                {value ? (
                  <img src={value} alt="Favicon" className="w-4 h-4 object-contain rounded-xs shrink-0" />
                ) : (
                  <Globe className="w-3.5 h-3.5 opacity-50 shrink-0" />
                )}
                <span className="text-[10px] font-medium truncate">{brandName}</span>
              </div>
              <span className="text-[9px] font-mono opacity-60">Pestaña</span>
            </div>

            {/* PWA Home Screen Icon mockup */}
            <div className="flex flex-col items-center gap-1.5">
              <div
                className="w-12 h-12 rounded-2xl border shadow-sm flex items-center justify-center overflow-hidden p-1.5"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                {value ? (
                  <img src={value} alt="Icono PWA" className="w-full h-full object-contain rounded-lg" />
                ) : (
                  <ImagePlus className="w-5 h-5 opacity-45" />
                )}
              </div>
              <span className="text-[9px] font-mono opacity-60">App / PWA</span>
            </div>
          </div>
        ) : value ? (
          <img
            src={value}
            alt={title}
            className="max-h-16 max-w-[82%] object-contain"
          />
        ) : (
          <div
            className="flex flex-col items-center gap-1.5 text-center px-3"
            style={{ color: isDarkStage ? 'rgba(255,255,255,0.55)' : '#71717A' }}
          >
            <Upload className="w-5 h-5 opacity-75" />
            <span className="text-[11px] font-medium">Arrastra o haz clic para subir</span>
            <span className="text-[10px] opacity-75">SVG, PNG o WebP · máx 512 KB</span>
          </div>
        )}
      </div>

      {error && (
        <p className="text-[11px]" style={{ color: 'var(--brand-danger)' }}>
          {error}
        </p>
      )}

      {/* Optional URL input */}
      {showUrl && (
        <input
          type="url"
          value={value.startsWith('data:') ? '' : value}
          onChange={(e) => {
            setError(null);
            onChange(e.target.value);
          }}
          placeholder="https://cdn.tuempresa.com/logo.svg"
          {...NO_AUTOFILL_INPUT_PROPS}
          className="w-full h-8 px-2.5 text-[11px] font-mono rounded-lg border outline-none focus:border-[var(--brand-accent)]"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-primary)',
          }}
        />
      )}

      {/* Action buttons */}
      <div className="flex items-center gap-1.5 mt-auto">
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="flex-1 h-8 px-2.5 rounded-lg border text-[11px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer hover:border-[var(--border-strong)] transition-colors"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <Upload className="w-3 h-3" />
          <span>{value ? 'Cambiar' : 'Subir'}</span>
        </button>

        <button
          type="button"
          onClick={() => setShowUrl((v) => !v)}
          className="h-8 px-2.5 rounded-lg border text-[11px] inline-flex items-center justify-center gap-1 cursor-pointer hover:border-[var(--border-strong)] transition-colors"
          style={{
            backgroundColor: showUrl ? 'var(--bg-subtle)' : 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
          title="Pegar URL de imagen"
        >
          <Link2 className="w-3 h-3" />
          <span className="hidden sm:inline">URL</span>
        </button>

        {value && (
          <button
            type="button"
            onClick={() => {
              setError(null);
              onChange('');
            }}
            className="h-8 w-8 rounded-lg border inline-flex items-center justify-center cursor-pointer hover:border-[var(--brand-danger)] hover:text-[var(--brand-danger)] transition-colors shrink-0"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
            aria-label={`Quitar ${title}`}
            title="Quitar imagen"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}

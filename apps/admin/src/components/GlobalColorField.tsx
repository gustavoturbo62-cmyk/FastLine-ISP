import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { Check, Copy, Pipette, X } from 'lucide-react';
import { getAccessibleForeground, getContrastRatio } from '@fastline/shared';
import { NO_AUTOFILL_INPUT_PROPS } from '../lib/noAutofill.js';

interface GlobalColorFieldProps {
  label: string;
  value: string;
  onChange: (hex: string) => void;
  /** Optional background color to compute and display WCAG contrast ratio badge */
  contrastAgainst?: string;
  /** Optional hint displayed under label */
  hint?: string;
  /** Custom palette swatches shown inside the picker */
  swatches?: readonly string[];
}

const DEFAULT_SWATCHES = [
  '#000000',
  '#09090B',
  '#18181B',
  '#52525B',
  '#E4E4E7',
  '#FAFAFA',
  '#FFFFFF',
  '#0070F3',
  '#2563EB',
  '#3291FF',
  '#6366F1',
  '#8B5CF6',
  '#10B981',
  '#F59E0B',
  '#EE0000',
  '#FF4545',
] as const;

interface Hsv {
  h: number; // 0..360
  s: number; // 0..100
  v: number; // 0..100
}

function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n));
}

function normalizeHex(raw: string): string | null {
  const clean = raw.trim().replace(/^#/, '').toUpperCase();
  if (/^[0-9A-F]{6}$/.test(clean)) return `#${clean}`;
  if (/^[0-9A-F]{3}$/.test(clean)) {
    return `#${clean[0]}${clean[0]}${clean[1]}${clean[1]}${clean[2]}${clean[2]}`;
  }
  return null;
}

function hexToRgb(hex: string): [number, number, number] {
  const norm = normalizeHex(hex) ?? '#000000';
  const r = parseInt(norm.slice(1, 3), 16);
  const g = parseInt(norm.slice(3, 5), 16);
  const b = parseInt(norm.slice(5, 7), 16);
  return [r, g, b];
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0').toUpperCase();
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function hexToHsv(hex: string): Hsv {
  const [rRaw, gRaw, bRaw] = hexToRgb(hex);
  const r = rRaw / 255;
  const g = gRaw / 255;
  const b = bRaw / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;

  let h = 0;
  if (d !== 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }

  const s = max === 0 ? 0 : (d / max) * 100;
  const v = max * 100;
  return { h, s, v };
}

function hsvToHex({ h, s, v }: Hsv): string {
  const sNorm = clamp(s, 0, 100) / 100;
  const vNorm = clamp(v, 0, 100) / 100;
  const c = vNorm * sNorm;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = vNorm - c;

  let r = 0;
  let g = 0;
  let b = 0;
  if (h >= 0 && h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];

  return rgbToHex((r + m) * 255, (g + m) * 255, (b + m) * 255);
}

interface EyeDropperResult {
  sRGBHex: string;
}

interface EyeDropperCtor {
  new (): { open: () => Promise<EyeDropperResult> };
}

function getEyeDropper(): EyeDropperCtor | null {
  if (typeof window === 'undefined') return null;
  const maybe = (window as unknown as { EyeDropper?: EyeDropperCtor }).EyeDropper;
  return typeof maybe === 'function' ? maybe : null;
}

export function GlobalColorField({
  label,
  value,
  onChange,
  contrastAgainst,
  hint,
  swatches = DEFAULT_SWATCHES,
}: GlobalColorFieldProps) {
  const id = useId();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const svRef = useRef<HTMLDivElement | null>(null);
  const hueRef = useRef<HTMLDivElement | null>(null);
  const nativeColorRef = useRef<HTMLInputElement | null>(null);

  const normalizedValue = normalizeHex(value) ?? '#000000';
  const [open, setOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false,
  );
  const [alignRight, setAlignRight] = useState(false);
  const [openUp, setOpenUp] = useState(false);
  const [hsv, setHsv] = useState<Hsv>(() => hexToHsv(normalizedValue));
  const hsvRef = useRef<Hsv>(hsv);
  const [hexDraft, setHexDraft] = useState(normalizedValue);
  const [copied, setCopied] = useState(false);
  const [invalidHex, setInvalidHex] = useState(false);
  const [isDragging, setIsDragging] = useState<'sv' | 'hue' | null>(null);

  useEffect(() => {
    hsvRef.current = hsv;
  }, [hsv]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 767px)');
    const onChange = () => setIsMobile(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Sync local draft when external value changes (and not actively dragging)
  useEffect(() => {
    setHexDraft(value.toUpperCase());
    setInvalidHex(normalizeHex(value) === null);
    if (!isDragging) {
      const nextNorm = normalizeHex(value);
      if (nextNorm) {
        const nextHsv = hexToHsv(nextNorm);
        setHsv((prev) => ({
          h: nextHsv.s === 0 ? prev.h : nextHsv.h,
          s: nextHsv.s,
          v: nextHsv.v,
        }));
      }
    }
  }, [value, isDragging]);

  // Smart desktop popover alignment so it never clips off viewport
  useEffect(() => {
    if (!open || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const popoverW = 280;
    const popoverH = 340;
    setAlignRight(rect.left + popoverW > window.innerWidth - 16);
    setOpenUp(rect.bottom + popoverH > window.innerHeight - 16 && rect.top > popoverH);
  }, [open]);

  // Close on Escape or outside click (desktop)
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onDown = (e: MouseEvent) => {
      if (window.innerWidth < 768) return; // mobile uses backdrop click
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onDown);
    };
  }, [open]);

  const updateSvFromPointer = useCallback(
    (target: HTMLDivElement, clientX: number, clientY: number) => {
      const rect = target.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const s = clamp(((clientX - rect.left) / rect.width) * 100, 0, 100);
      const v = clamp((1 - (clientY - rect.top) / rect.height) * 100, 0, 100);
      const next = { ...hsvRef.current, s, v };
      hsvRef.current = next;
      const hex = hsvToHex(next);
      setHsv(next);
      setHexDraft(hex);
      setInvalidHex(false);
      onChange(hex);
    },
    [onChange],
  );

  const updateHueFromPointer = useCallback(
    (target: HTMLDivElement, clientX: number) => {
      const rect = target.getBoundingClientRect();
      if (rect.width <= 0) return;
      const h = clamp(((clientX - rect.left) / rect.width) * 360, 0, 360);
      const prev = hsvRef.current;
      const next = { ...prev, h };
      hsvRef.current = next;
      const hex = hsvToHex(next);
      setHsv(next);
      setHexDraft(hex);
      setInvalidHex(false);
      onChange(hex);
    },
    [onChange],
  );

  const onSvPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging('sv');
    updateSvFromPointer(e.currentTarget, e.clientX, e.clientY);
  };

  const onSvPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (isDragging !== 'sv') return;
    updateSvFromPointer(e.currentTarget, e.clientX, e.clientY);
  };

  const onHuePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging('hue');
    updateHueFromPointer(e.currentTarget, e.clientX);
  };

  const onHuePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (isDragging !== 'hue') return;
    updateHueFromPointer(e.currentTarget, e.clientX);
  };

  const endDrag = () => setIsDragging(null);

  const handleHexChange = (raw: string) => {
    const cleaned = raw.startsWith('#') ? raw : `#${raw}`;
    setHexDraft(cleaned.toUpperCase().slice(0, 7));
    const norm = normalizeHex(cleaned);
    if (norm && cleaned.length === 7) {
      setInvalidHex(false);
      setHsv(hexToHsv(norm));
      onChange(norm);
    } else if (norm && cleaned.length === 4) {
      setInvalidHex(false);
    } else {
      setInvalidHex(true);
    }
  };

  const handleHexBlur = () => {
    const norm = normalizeHex(hexDraft);
    if (norm) {
      setHexDraft(norm);
      setInvalidHex(false);
      setHsv(hexToHsv(norm));
      onChange(norm);
    } else {
      setHexDraft(normalizedValue);
      setInvalidHex(false);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(normalizedValue);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleEyeDropper = async () => {
    const ED = getEyeDropper();
    if (!ED) {
      nativeColorRef.current?.click();
      return;
    }
    try {
      const result = await new ED().open();
      const norm = normalizeHex(result.sRGBHex);
      if (norm) {
        setHsv(hexToHsv(norm));
        setHexDraft(norm);
        setInvalidHex(false);
        onChange(norm);
      }
    } catch {
      // user cancelled eyedropper
    }
  };

  const contrastRatio = contrastAgainst
    ? getContrastRatio(normalizedValue, contrastAgainst)
    : null;
  const contrastLabel =
    contrastRatio === null
      ? null
      : contrastRatio >= 7
        ? `${contrastRatio.toFixed(1)}:1 AAA`
        : contrastRatio >= 4.5
          ? `${contrastRatio.toFixed(1)}:1 AA`
          : `${contrastRatio.toFixed(1)}:1 Bajo`;
  const contrastGood = contrastRatio !== null && contrastRatio >= 4.5;

  const pickerBody = (
    <div className="space-y-3.5 select-none">
      {/* Header (mobile / popover) */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-semibold truncate">{label}</p>
          <p className="text-[11px] font-mono" style={{ color: 'var(--text-muted)' }}>
            {normalizedValue}
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void handleEyeDropper()}
            className="h-7 px-2 rounded-md border inline-flex items-center gap-1 text-[11px] cursor-pointer hover:border-[var(--border-strong)] transition-colors"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-canvas)',
            }}
            title={getEyeDropper() ? 'Tomar color de la pantalla' : 'Selector del sistema'}
          >
            <Pipette className="w-3 h-3" />
            <span className="hidden sm:inline">{getEyeDropper() ? 'Gotero' : 'Sistema'}</span>
          </button>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="h-7 w-7 rounded-md inline-flex items-center justify-center opacity-70 hover:opacity-100 cursor-pointer"
            aria-label="Cerrar selector de color"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Hidden native input fallback */}
      <input
        ref={nativeColorRef}
        type="color"
        value={normalizedValue}
        onChange={(e) => {
          const norm = normalizeHex(e.target.value);
          if (norm) {
            setHsv(hexToHsv(norm));
            setHexDraft(norm);
            setInvalidHex(false);
            onChange(norm);
          }
        }}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
      />

      {/* Saturation / Value 2D Canvas */}
      <div
        ref={svRef}
        onPointerDown={onSvPointerDown}
        onPointerMove={onSvPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        className="relative w-full h-40 md:h-36 rounded-xl overflow-hidden cursor-crosshair border"
        style={{
          touchAction: 'none',
          borderColor: 'var(--border-subtle)',
          backgroundColor: `hsl(${hsv.h}, 100%, 50%)`,
          backgroundImage:
            'linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, transparent)',
        }}
      >
        <div
          className="absolute w-4 h-4 -translate-x-1/2 -translate-y-1/2 rounded-full pointer-events-none"
          style={{
            left: `${hsv.s}%`,
            top: `${100 - hsv.v}%`,
            backgroundColor: normalizedValue,
            border: '2px solid #FFFFFF',
            boxShadow: '0 0 0 1px rgba(0,0,0,0.45), 0 2px 6px rgba(0,0,0,0.35)',
          }}
        />
      </div>

      {/* Hue Slider */}
      <div
        ref={hueRef}
        onPointerDown={onHuePointerDown}
        onPointerMove={onHuePointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        className="relative w-full h-5 md:h-3.5 rounded-full cursor-pointer border"
        style={{
          touchAction: 'none',
          borderColor: 'var(--border-subtle)',
          backgroundImage:
            'linear-gradient(to right, #ff0000 0%, #ffff00 17%, #00ff00 33%, #00ffff 50%, #0000ff 67%, #ff00ff 83%, #ff0000 100%)',
        }}
        role="slider"
        aria-label="Matiz (Hue)"
        aria-valuemin={0}
        aria-valuemax={360}
        aria-valuenow={Math.round(hsv.h)}
      >
        <div
          className="absolute top-1/2 w-4 h-4 md:w-3.5 md:h-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full pointer-events-none"
          style={{
            left: `${(hsv.h / 360) * 100}%`,
            backgroundColor: `hsl(${hsv.h}, 100%, 50%)`,
            border: '2px solid #FFFFFF',
            boxShadow: '0 0 0 1px rgba(0,0,0,0.4), 0 1px 4px rgba(0,0,0,0.35)',
          }}
        />
      </div>

      {/* Swatches */}
      <div className="space-y-1.5">
        <p className="text-[10px] font-medium uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
          Paleta rápida
        </p>
        <div className="grid grid-cols-8 gap-1.5">
          {swatches.map((hex) => {
            const active = hex.toUpperCase() === normalizedValue;
            const checkColor = getAccessibleForeground(hex);
            return (
              <button
                key={hex}
                type="button"
                onClick={() => {
                  const norm = normalizeHex(hex)!;
                  setHsv(hexToHsv(norm));
                  setHexDraft(norm);
                  setInvalidHex(false);
                  onChange(norm);
                }}
                aria-label={`Seleccionar ${hex}`}
                title={hex}
                className="aspect-square rounded-md border flex items-center justify-center cursor-pointer transition-transform active:scale-90 hover:scale-105"
                style={{
                  backgroundColor: hex,
                  borderColor: active ? 'var(--brand-accent)' : 'var(--border-subtle)',
                  boxShadow: active ? '0 0 0 1px var(--brand-accent)' : undefined,
                }}
              >
                {active && <Check className="w-3 h-3" style={{ color: checkColor }} />}
              </button>
            );
          })}
        </div>
      </div>

      {/* HEX input + mobile done */}
      <div className="flex items-center gap-2 pt-1">
        <input
          type="text"
          value={hexDraft}
          onChange={(e) => handleHexChange(e.target.value)}
          onBlur={handleHexBlur}
          spellCheck={false}
          maxLength={7}
          {...NO_AUTOFILL_INPUT_PROPS}
          className="flex-1 h-9 px-2.5 font-mono text-xs rounded-lg border outline-none transition-colors focus:border-[var(--brand-accent)]"
          style={{
            backgroundColor: 'var(--bg-canvas)',
            borderColor: invalidHex ? 'var(--brand-danger)' : 'var(--border-subtle)',
            color: 'var(--text-primary)',
          }}
        />
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="h-9 px-2.5 rounded-lg border inline-flex items-center gap-1 text-xs cursor-pointer hover:border-[var(--border-strong)] transition-colors shrink-0"
          style={{
            backgroundColor: 'var(--bg-canvas)',
            borderColor: 'var(--border-subtle)',
          }}
          aria-label="Copiar código hexadecimal"
        >
          {copied ? (
            <Check className="w-3.5 h-3.5 text-emerald-500" />
          ) : (
            <Copy className="w-3.5 h-3.5 opacity-70" />
          )}
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="md:hidden h-9 px-4 rounded-lg text-xs font-medium cursor-pointer shrink-0"
          style={{
            backgroundColor: 'var(--brand-primary)',
            color: 'var(--brand-primary-foreground)',
          }}
        >
          Listo
        </button>
      </div>
    </div>
  );

  return (
    <div ref={containerRef} className="relative space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="text-xs font-medium truncate" style={{ color: 'var(--text-muted)' }}>
          {label}
        </label>
        {contrastLabel && (
          <span
            className="text-[10px] font-mono px-1.5 py-0.5 rounded-md border shrink-0 leading-none"
            style={{
              borderColor: contrastGood
                ? 'color-mix(in srgb, #10b981 35%, transparent)'
                : 'color-mix(in srgb, var(--brand-danger) 40%, transparent)',
              backgroundColor: contrastGood
                ? 'color-mix(in srgb, #10b981 10%, transparent)'
                : 'color-mix(in srgb, var(--brand-danger) 10%, transparent)',
              color: contrastGood ? '#10b981' : 'var(--brand-danger)',
            }}
          >
            {contrastLabel}
          </span>
        )}
      </div>

      {/* Trigger Row */}
      <div
        className="flex items-center h-10 rounded-lg border overflow-hidden transition-colors focus-within:border-[var(--brand-accent)] focus-within:ring-2 focus-within:ring-[color-mix(in_srgb,var(--brand-accent)_22%,transparent)]"
        style={{
          backgroundColor: 'var(--bg-canvas)',
          borderColor: invalidHex ? 'var(--brand-danger)' : open ? 'var(--brand-accent)' : 'var(--border-subtle)',
        }}
      >
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-label={`Abrir selector de color para ${label}`}
          className="h-full w-10 shrink-0 flex items-center justify-center border-r cursor-pointer hover:bg-[var(--bg-subtle)] transition-colors"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <span
            className="w-5 h-5 rounded-md border shadow-xs"
            style={{
              backgroundColor: normalizedValue,
              borderColor: 'rgba(128,128,128,0.3)',
            }}
          />
        </button>

        <input
          id={id}
          type="text"
          value={hexDraft}
          onChange={(e) => handleHexChange(e.target.value)}
          onBlur={handleHexBlur}
          onFocus={() => {
            if (invalidHex) setInvalidHex(false);
          }}
          spellCheck={false}
          maxLength={7}
          {...NO_AUTOFILL_INPUT_PROPS}
          className="flex-1 min-w-0 h-full px-2.5 bg-transparent font-mono text-xs outline-none tracking-wide"
          style={{ color: 'var(--text-primary)' }}
          aria-invalid={invalidHex}
        />

        <button
          type="button"
          onClick={() => void handleCopy()}
          title="Copiar HEX"
          aria-label={`Copiar ${normalizedValue}`}
          className="h-full px-2.5 flex items-center justify-center opacity-60 hover:opacity-100 cursor-pointer transition-opacity shrink-0"
        >
          {copied ? (
            <Check className="w-3.5 h-3.5 text-emerald-500" />
          ) : (
            <Copy className="w-3.5 h-3.5" />
          )}
        </button>
      </div>

      {hint && (
        <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
          {hint}
        </p>
      )}

      {/* Render ONLY ONE picker instance so refs and pointer events never target a hidden copy */}
      {open && !isMobile && (
        <div
          className={`absolute z-50 w-[280px] p-4 rounded-xl border shadow-xl ${
            alignRight ? 'right-0' : 'left-0'
          } ${openUp ? 'bottom-full mb-2' : 'top-full mt-2'}`}
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-strong)',
          }}
        >
          {pickerBody}
        </div>
      )}

      {open && isMobile && (
        <div
          className="fixed inset-0 z-50 flex items-end bg-black/50 backdrop-blur-[2px]"
          onClick={() => setOpen(false)}
        >
          <div
            className="w-full rounded-t-3xl border-t px-5 pt-3 shadow-2xl"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
              paddingBottom: 'calc(1.25rem + env(safe-area-inset-bottom, 0px))',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 rounded-full mx-auto mb-3.5 opacity-30" style={{ backgroundColor: 'var(--text-muted)' }} />
            {pickerBody}
          </div>
        </div>
      )}
    </div>
  );
}

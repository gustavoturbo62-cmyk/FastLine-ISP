import { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import type { OffCanvasStyle } from '@fastline/shared';
import { useSystemConfig } from '../providers/SystemConfigProvider.js';

interface GlobalOffCanvasProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  styleOverride?: OffCanvasStyle;
  wide?: boolean;
}

export function GlobalOffCanvas({
  open,
  onClose,
  title,
  children,
  footer,
  styleOverride,
  wide = false,
}: GlobalOffCanvasProps) {
  const { appearance } = useSystemConfig();
  const activeStyle = styleOverride ?? appearance.offCanvasStyle;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const isFloating = activeStyle === 'FLOATING_DETACHED';
  const isGlass = activeStyle === 'GLASS_BLUR';
  const isAccentBorder = activeStyle === 'ACCENT_BORDER';
  const isTonalHeader = activeStyle === 'HEADER_TONAL';
  const isCompact = activeStyle === 'COMPACT_NARROW';

  return createPortal(
    <div
      className="fixed inset-0 z-[998] bg-black/45 backdrop-blur-[3px] flex justify-end animate-md3-backdrop"
      onClick={onClose}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className={`flex flex-col shadow-2xl overflow-hidden animate-md3-drawer ${
          isCompact ? 'w-full max-w-xs' : wide ? 'w-full max-w-lg' : 'w-full max-w-md'
        } ${
          isFloating
            ? 'm-3 rounded-3xl border h-[calc(100%-1.5rem)]'
            : `h-full rounded-l-3xl ${isAccentBorder ? 'border-l-4' : 'border-l'}`
        } ${isGlass ? 'backdrop-blur-xl' : ''}`}
        style={{
          borderColor: isAccentBorder ? 'var(--brand-accent)' : 'var(--border-subtle)',
          backgroundColor: isGlass
            ? 'color-mix(in srgb, var(--bg-surface) 84%, transparent)'
            : 'var(--bg-surface)',
          boxShadow: 'var(--md3-elevation-3)',
        }}
      >
        <div
          className="px-5 py-4 border-b flex items-center justify-between gap-3 shrink-0"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: isTonalHeader ? 'var(--bg-subtle)' : 'transparent',
          }}
        >
          <h3 className="text-sm font-semibold tracking-tight truncate">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar panel"
            className="h-8 w-8 inline-flex items-center justify-center rounded-full border cursor-pointer opacity-75 hover:opacity-100 active:scale-90 transition-all"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-canvas)',
            }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 p-5 overflow-y-auto">{children}</div>

        {footer && (
          <div
            className="px-5 py-3.5 border-t flex items-center justify-end gap-2 shrink-0"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-canvas)',
              paddingBottom: 'max(0.875rem, env(safe-area-inset-bottom, 0px))',
            }}
          >
            {footer}
          </div>
        )}
      </aside>
    </div>,
    document.body,
  );
}

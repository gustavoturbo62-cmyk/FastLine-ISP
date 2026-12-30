import { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import type { ContentModalStyle, ModalPosition } from '@fastline/shared';
import { useSystemConfig } from '../providers/SystemConfigProvider.js';

interface GlobalContentModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  styleOverride?: ContentModalStyle;
  positionOverride?: ModalPosition;
  maxWidthClass?: string;
}

const DESKTOP_POS_CLASSES: Record<ModalPosition, string> = {
  CENTER: 'sm:items-center sm:justify-center sm:p-4',
  TOP_CENTER: 'sm:items-start sm:justify-center sm:p-4 sm:pt-12',
  BOTTOM_CENTER: 'sm:items-end sm:justify-center sm:p-4 sm:pb-8',
  TOP_RIGHT: 'sm:items-start sm:justify-end sm:p-6',
  BOTTOM_RIGHT: 'sm:items-end sm:justify-end sm:p-6',
};

const ALL_POS_CLASSES: Record<ModalPosition, string> = {
  CENTER: 'items-center justify-center p-4',
  TOP_CENTER: 'items-start justify-center p-4 pt-6 sm:pt-12',
  BOTTOM_CENTER: 'items-end justify-center p-4 pb-[max(1rem,env(safe-area-inset-bottom,0px))] sm:pb-8',
  TOP_RIGHT: 'items-start justify-end p-4 pt-6 sm:p-6',
  BOTTOM_RIGHT: 'items-end justify-end p-4 pb-[max(1rem,env(safe-area-inset-bottom,0px))] sm:p-6',
};

export function GlobalContentModal({
  open,
  onClose,
  title,
  children,
  footer,
  styleOverride,
  positionOverride,
  maxWidthClass = 'max-w-lg',
}: GlobalContentModalProps) {
  const { appearance } = useSystemConfig();
  const activeStyle = styleOverride ?? appearance.contentModalStyle;
  const activePosition: ModalPosition = positionOverride ?? appearance.modalPosition ?? 'CENTER';

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const isSheet = activeStyle === 'FULL_MOBILE_SHEET';
  const isGlass = activeStyle === 'GLASS_MODERN';
  const isTonalHeader = activeStyle === 'ELEVATED_HEADER';
  const isTopAccent = activeStyle === 'TOP_ACCENT_BAR';
  const isFramed = activeStyle === 'MINIMAL_FRAMED';

  return createPortal(
    <div
      className={`fixed inset-0 z-[999] flex ${
        isSheet ? `items-end justify-center ${DESKTOP_POS_CLASSES[activePosition]}` : ALL_POS_CLASSES[activePosition]
      } bg-black/50 backdrop-blur-sm animate-md3-backdrop`}
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className={`w-full ${maxWidthClass} overflow-hidden border shadow-2xl animate-md3-dialog transition-[max-width] duration-200 ${
          isSheet
            ? 'rounded-t-3xl sm:rounded-2xl'
            : isFramed
              ? 'rounded-lg border-2'
              : 'rounded-2xl'
        } ${isGlass ? 'backdrop-blur-xl' : ''}`}
        style={{
          borderColor: isFramed ? 'var(--text-primary)' : 'var(--border-subtle)',
          backgroundColor: isGlass
            ? 'color-mix(in srgb, var(--bg-surface) 84%, transparent)'
            : 'var(--bg-surface)',
        }}
      >
        {isTopAccent && (
          <div
            className="h-1.5 w-full"
            style={{ backgroundColor: 'var(--brand-accent)' }}
          />
        )}

        <div
          className="px-5 py-4 border-b flex items-center justify-between gap-3"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: isTonalHeader ? 'var(--bg-subtle)' : 'transparent',
          }}
        >
          <h3 className="text-sm font-semibold tracking-tight truncate">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar modal"
            className="h-8 w-8 inline-flex items-center justify-center rounded-full border cursor-pointer opacity-75 hover:opacity-100"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 max-h-[78vh] overflow-y-auto">{children}</div>

        {footer && (
          <div
            className="px-5 py-3.5 border-t flex items-center justify-end gap-2"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-canvas)',
            }}
          >
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}

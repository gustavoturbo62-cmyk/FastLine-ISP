import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';
import { DEFAULT_APPEARANCE_VERCEL, type ToastPosition, type ToastStyle } from '@fastline/shared';
import { useSystemConfig } from './SystemConfigProvider.js';

type ToastVariant = 'success' | 'error' | 'info';

interface ToastItem {
  id: string;
  variant: ToastVariant;
  title: string;
  description?: string;
  styleOverride?: ToastStyle;
}

interface ToastContextValue {
  showToast: (input: {
    variant: ToastVariant;
    title: string;
    description?: string;
    styleOverride?: ToastStyle;
  }) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const POSITION_CLASSES: Record<ToastPosition, string> = {
  TOP_RIGHT: 'top-4 right-4 items-end',
  TOP_CENTER: 'top-4 left-1/2 -translate-x-1/2 items-center',
  BOTTOM_RIGHT: 'bottom-4 right-4 items-end',
  BOTTOM_CENTER: 'bottom-4 left-1/2 -translate-x-1/2 items-center',
};

function getToastClasses(style: ToastStyle, variant: ToastVariant): string {
  const base = 'relative overflow-hidden w-[340px] max-w-[calc(100vw-2rem)] transition-all';
  if (style === 'FILLED') {
    if (variant === 'success') return `${base} rounded-lg p-3.5 bg-emerald-600 text-white`;
    if (variant === 'error') return `${base} rounded-lg p-3.5 bg-red-600 text-white`;
    return `${base} rounded-lg p-3.5 bg-[var(--brand-primary)] text-[var(--brand-primary-foreground)]`;
  }
  if (style === 'GLASS') {
    return `${base} rounded-xl p-3.5 border border-[var(--border-subtle)] backdrop-blur-md bg-[var(--bg-surface)]/80 text-[var(--text-primary)]`;
  }
  if (style === 'BORDERED') {
    const color =
      variant === 'success'
        ? 'border-emerald-500'
        : variant === 'error'
          ? 'border-red-500'
          : 'border-[var(--brand-accent)]';
    return `${base} rounded-lg p-3.5 border-2 ${color} bg-[var(--bg-surface)] text-[var(--text-primary)]`;
  }
  if (style === 'PILL_FLOATING') {
    return `${base} rounded-full px-5 py-3 border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-md`;
  }
  if (style === 'ACCENT_BAR') {
    const bar =
      variant === 'success'
        ? 'border-l-4 border-l-emerald-500'
        : variant === 'error'
          ? 'border-l-4 border-l-red-500'
          : 'border-l-4 border-l-[var(--brand-accent)]';
    return `${base} rounded-md p-3.5 border border-[var(--border-subtle)] ${bar} bg-[var(--bg-surface)] text-[var(--text-primary)]`;
  }
  // MINIMAL
  return `${base} rounded-lg p-3.5 border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm`;
}

export function GlobalToastProvider({ children }: { children: ReactNode }) {
  const { appearance: rawAppearance } = useSystemConfig();
  const appearance = rawAppearance ?? DEFAULT_APPEARANCE_VERCEL;
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (input: Omit<ToastItem, 'id'>) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, ...input }]);
      window.setTimeout(() => dismiss(id), appearance.toastDurationMs || 4000);
    },
    [appearance.toastDurationMs, dismiss],
  );

  const posClass = POSITION_CLASSES[appearance.toastPosition] ?? POSITION_CLASSES.TOP_RIGHT;
  const toastContextValue = useMemo(() => ({ showToast }), [showToast]);

  return (
    <ToastContext.Provider value={toastContextValue}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="true"
        className={`fixed z-[1300] flex flex-col gap-2.5 pointer-events-none ${posClass}`}
      >
        {toasts.map((t) => {
          const style = t.styleOverride ?? appearance.toastStyle;
          const Icon =
            t.variant === 'success'
              ? CheckCircle2
              : t.variant === 'error'
                ? AlertCircle
                : Info;
          const iconColor =
            style === 'FILLED'
              ? 'text-current'
              : t.variant === 'success'
                ? 'text-emerald-500'
                : t.variant === 'error'
                  ? 'text-red-500'
                  : 'text-[var(--brand-accent)]';
          return (
            <div
              key={t.id}
              role={t.variant === 'error' ? 'alert' : 'status'}
              className={`pointer-events-auto flex items-start gap-2.5 ${getToastClasses(style, t.variant)}`}
            >
              <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${iconColor}`} aria-hidden="true" />
              <div className="flex-1 min-w-0">
                <p className="text-xs font-medium">{t.title}</p>
                {t.description && (
                  <p className="text-[11px] opacity-80 mt-0.5 leading-snug">{t.description}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => dismiss(t.id)}
                className="p-2 -m-1.5 opacity-60 hover:opacity-100 cursor-pointer rounded-lg"
                aria-label="Cerrar notificación"
              >
                <X className="w-3.5 h-3.5" />
              </button>
              {appearance.toastShowProgress && style !== 'PILL_FLOATING' && (
                <div
                  className="absolute bottom-0 left-0 h-[2px] w-full origin-left bg-current opacity-20"
                  style={{
                    animation: `toast-shrink ${appearance.toastDurationMs || 4000}ms linear forwards`,
                  }}
                />
              )}
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within GlobalToastProvider');
  return ctx;
}

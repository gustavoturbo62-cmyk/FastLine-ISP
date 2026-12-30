import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, HelpCircle, X } from 'lucide-react';
import type { ModalPosition, ModalStyle } from '@fastline/shared';
import { useSystemConfig } from './SystemConfigProvider.js';

interface ConfirmOptions {
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  styleOverride?: ModalStyle;
  positionOverride?: ModalPosition;
}

const MODAL_POSITION_CLASSES: Record<ModalPosition, string> = {
  CENTER: 'items-center justify-center p-4',
  TOP_CENTER: 'items-start justify-center p-4 pt-6 sm:pt-12',
  BOTTOM_CENTER: 'items-end justify-center p-4 pb-[max(1rem,env(safe-area-inset-bottom,0px))] sm:pb-8',
  TOP_RIGHT: 'items-start justify-end p-4 pt-6 sm:p-6',
  BOTTOM_RIGHT: 'items-end justify-end p-4 pb-[max(1rem,env(safe-area-inset-bottom,0px))] sm:p-6',
};

interface ConfirmState extends ConfirmOptions {
  resolve: (value: boolean) => void;
}

const ConfirmContext = createContext<{
  confirm: (opts: ConfirmOptions) => Promise<boolean>;
} | null>(null);

export function ConfirmModalProvider({ children }: { children: ReactNode }) {
  const { appearance } = useSystemConfig();
  const [state, setState] = useState<ConfirmState | null>(null);

  const confirm = useCallback((opts: ConfirmOptions) => {
    return new Promise<boolean>((resolve) => {
      setState({ ...opts, resolve });
    });
  }, []);

  const close = useCallback((result: boolean) => {
    setState((prev) => {
      prev?.resolve(result);
      return null;
    });
  }, []);

  useEffect(() => {
    if (!state) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [state, close]);

  const activeStyle = state?.styleOverride ?? appearance.modalStyle;
  const activePosition: ModalPosition = state?.positionOverride ?? 'BOTTOM_CENTER';

  const panelClasses = (() => {
    const base = 'w-full max-w-md relative overflow-hidden rounded-[1.75rem] shadow-2xl';
    if (activeStyle === 'GLASS') {
      return `${base} border border-[var(--border-subtle)] backdrop-blur-xl bg-[var(--bg-surface)]/92 p-6`;
    }
    if (activeStyle === 'MINIMAL_BORDER') {
      return `${base} border-2 border-[var(--text-primary)] bg-[var(--bg-surface)] p-6`;
    }
    if (activeStyle === 'DESTRUCTIVE_BANNER') {
      return `${base} border border-[var(--border-subtle)] bg-[var(--bg-surface)]`;
    }
    return `${base} border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6`;
  })();

  const confirmContextValue = useMemo(() => ({ confirm }), [confirm]);

  return (
    <ConfirmContext.Provider value={confirmContextValue}>
      {children}
      {state &&
        createPortal(
          <div
            className={`fixed inset-0 z-[1000] flex ${MODAL_POSITION_CLASSES[activePosition]} ${
              appearance.modalBackdrop === 'blur' ? 'bg-black/50 backdrop-blur-sm' : 'bg-black/60'
            } animate-md3-backdrop`}
            onClick={() => close(false)}
          >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={state.title}
            className={`${panelClasses} animate-md3-sheet-up`}
            style={{ boxShadow: 'var(--md3-elevation-3)' }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Subtle drag handle indicator */}
            <div className="flex justify-center -mt-2 mb-4" aria-hidden="true">
              <span
                className="w-10 h-1 rounded-full opacity-25"
                style={{ backgroundColor: 'var(--text-primary)' }}
              />
            </div>
            {activeStyle === 'DESTRUCTIVE_BANNER' && (
              <div
                className="px-6 py-3 flex items-center gap-2 text-xs font-medium text-white"
                style={{
                  backgroundColor: state.destructive ? 'var(--brand-danger)' : 'var(--brand-accent)',
                }}
              >
                <AlertTriangle className="w-4 h-4" />
                Acción de confirmación requerida
              </div>
            )}

            <div className={activeStyle === 'DESTRUCTIVE_BANNER' ? 'p-6' : ''}>
              <button
                type="button"
                onClick={() => close(false)}
                className="absolute top-3.5 right-3.5 p-1 rounded-md opacity-60 hover:opacity-100 cursor-pointer"
                aria-label="Cerrar"
              >
                <X className="w-4 h-4" />
              </button>

              {activeStyle === 'CENTERED_ICON' ? (
                <div className="flex flex-col items-center text-center">
                  <div
                    className="w-11 h-11 rounded-full border flex items-center justify-center mb-3"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    {state.destructive ? (
                      <AlertTriangle className="w-5 h-5 text-red-500" />
                    ) : (
                      <HelpCircle className="w-5 h-5" />
                    )}
                  </div>
                  <h3 className="text-base font-semibold">{state.title}</h3>
                  <p className="mt-1.5 text-sm" style={{ color: 'var(--text-muted)' }}>
                    {state.description}
                  </p>
                </div>
              ) : (
                <div>
                  <h3 className="text-base font-semibold pr-6">{state.title}</h3>
                  <p className="mt-1.5 text-sm" style={{ color: 'var(--text-muted)' }}>
                    {state.description}
                  </p>
                </div>
              )}

              <div
                className={`mt-6 flex gap-2.5 ${
                  activeStyle === 'SPLIT_ACTION'
                    ? 'grid grid-cols-2'
                    : activeStyle === 'CENTERED_ICON'
                      ? 'justify-center'
                      : 'justify-end'
                }`}
              >
                <button
                  type="button"
                  onClick={() => close(false)}
                  className="h-10 px-4 rounded-full text-xs font-semibold border cursor-pointer transition-all active:scale-[0.98]"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-canvas)',
                  }}
                >
                  {state.cancelLabel ?? 'Cancelar'}
                </button>
                <button
                  type="button"
                  onClick={() => close(true)}
                  className="h-10 px-4 rounded-full text-xs font-semibold cursor-pointer transition-all active:scale-[0.98]"
                  style={{
                    backgroundColor: state.destructive
                      ? 'var(--brand-danger)'
                      : 'var(--brand-primary)',
                    color: state.destructive ? '#FFFFFF' : 'var(--brand-primary-foreground)',
                  }}
                >
                  {state.confirmLabel ?? 'Confirmar'}
                </button>
              </div>
            </div>
          </div>
          </div>,
          document.body,
        )}
    </ConfirmContext.Provider>
  );
}

export function useConfirm() {
  const ctx = useContext(ConfirmContext);
  if (!ctx) throw new Error('useConfirm must be used within ConfirmModalProvider');
  return ctx;
}

import { RotateCcw } from 'lucide-react';
import { useBranding } from '../providers/BrandingProvider.js';

const ACCENTS = [
  { hex: '#2563eb', name: 'Cobalt' },
  { hex: '#6366f1', name: 'Indigo' },
  { hex: '#0ea5e9', name: 'Sky' },
  { hex: '#10b981', name: 'Emerald' },
  { hex: '#f59e0b', name: 'Amber' },
  { hex: '#ec4899', name: 'Rose' },
];

export function AccentDock() {
  const { accentOverride, setAccentOverride } = useBranding();

  return (
    <div
      className="fixed bottom-5 left-1/2 -translate-x-1/2 z-30 hidden sm:flex items-center gap-1.5 px-2.5 py-2 rounded-full border glass-panel"
      style={{
        boxShadow: 'var(--md3-elevation-2)',
        marginBottom: 'env(safe-area-inset-bottom, 0px)',
      }}
      role="group"
      aria-label="Vista previa de color de acento"
    >
      {ACCENTS.map((item) => {
        const active = accentOverride === item.hex;
        return (
          <button
            key={item.hex}
            type="button"
            onClick={() => setAccentOverride(active ? null : item.hex)}
            title={`Acento: ${item.name}`}
            aria-label={`Cambiar acento a ${item.name}`}
            aria-pressed={active}
            className="w-6 h-6 rounded-full transition-transform hover:scale-115 active:scale-95 cursor-pointer flex items-center justify-center"
            style={{
              backgroundColor: item.hex,
              boxShadow: active ? `0 0 0 2px var(--bg-surface), 0 0 0 4px ${item.hex}` : 'none',
            }}
          />
        );
      })}
      {accentOverride && (
        <button
          type="button"
          onClick={() => setAccentOverride(null)}
          title="Restaurar color de la marca"
          aria-label="Restaurar color de la marca"
          className="ml-1 w-6 h-6 rounded-full border inline-flex items-center justify-center hover:bg-[var(--bg-subtle)] cursor-pointer transition-colors"
          style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
        >
          <RotateCcw className="w-3 h-3" />
        </button>
      )}
    </div>
  );
}

import { Sparkles, Send } from 'lucide-react';
import type { FormEvent, KeyboardEvent } from 'react';

interface AgenticThinkingLoaderProps {
  label?: string;
}

export function AgenticThinkingLoader({
  label = 'Procesando flujo…',
}: AgenticThinkingLoaderProps) {
  return (
    <div
      className="bui-agent-band inline-flex items-center gap-2 rounded-2xl border px-3.5 py-2 text-xs font-medium"
      style={{
        borderColor: 'color-mix(in srgb, var(--bui-accent) 28%, var(--bui-border))',
        backgroundColor: 'var(--bui-surface)',
        color: 'var(--bui-text)',
      }}
      role="status"
      aria-live="polite"
    >
      <Sparkles className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--bui-accent)' }} />
      <span>{label}</span>
    </div>
  );
}

interface AgenticComposerProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  placeholder?: string;
  disabled?: boolean;
  hint?: string;
}

export function AgenticComposer({
  value,
  onChange,
  onSubmit,
  placeholder = 'Escribe un mensaje de prueba…',
  disabled = false,
  hint = 'Enter para enviar',
}: AgenticComposerProps) {
  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!disabled && value.trim()) {
      onSubmit();
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!disabled && value.trim()) {
        onSubmit();
      }
    }
  };

  return (
    <form
      onSubmit={handleFormSubmit}
      className="rounded-3xl border p-2.5 transition-all focus-within:ring-2"
      style={{
        backgroundColor: 'var(--bui-surface)',
        borderColor: 'var(--bui-border-strong)',
        boxShadow: 'var(--bui-elevation)',
        ['--tw-ring-color' as string]: 'var(--bui-accent-soft)',
      }}
    >
      <textarea
        rows={2}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        disabled={disabled}
        className="w-full resize-none bg-transparent px-2 py-1 text-sm outline-none min-w-0"
        style={{ color: 'var(--bui-text)' }}
      />
      <div className="flex items-center justify-between gap-2 px-1 pt-1">
        <span className="text-[11px]" style={{ color: 'var(--bui-text-muted)' }}>
          {hint}
        </span>
        <button
          type="submit"
          disabled={disabled || !value.trim()}
          className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-transform active:scale-[0.97] disabled:opacity-45 disabled:cursor-not-allowed"
          style={{
            backgroundColor: 'var(--brand-primary)',
            color: 'var(--brand-primary-foreground)',
          }}
        >
          <span>Enviar</span>
          <Send className="w-3.5 h-3.5" />
        </button>
      </div>
    </form>
  );
}

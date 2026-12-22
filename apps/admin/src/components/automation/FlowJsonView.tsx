import { useEffect, useState } from 'react';
import { Check, Copy, Sparkles } from 'lucide-react';
import type { FlowDefinition } from '../../lib/automationTypes.js';

interface FlowJsonViewProps {
  flow: FlowDefinition;
  onApply: (updated: FlowDefinition) => void;
}

export function FlowJsonView({ flow, onApply }: FlowJsonViewProps) {
  const [text, setText] = useState(() => JSON.stringify(flow, null, 2));
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setText(JSON.stringify(flow, null, 2));
    setError(null);
  }, [flow]);

  function handleFormat() {
    try {
      const parsed = JSON.parse(text);
      setText(JSON.stringify(parsed, null, 2));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'JSON inválido');
    }
  }

  function handleApply() {
    try {
      const parsed = JSON.parse(text) as Partial<FlowDefinition>;
      if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.nodes)) {
        setError('El JSON debe ser un objeto con la propiedad "nodes" (arreglo).');
        return;
      }
      onApply({
        ...flow,
        ...parsed,
        id: flow.id,
        keywords: Array.isArray(parsed.keywords) ? parsed.keywords : flow.keywords,
        nodes: parsed.nodes,
      });
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'JSON inválido');
    }
  }

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // ignore
    }
  }

  return (
    <div
      className="rounded-3xl border overflow-hidden flex flex-col h-[calc(100vh-19rem)] min-h-[420px]"
      style={{
        borderColor: 'var(--border-subtle)',
        backgroundColor: 'var(--bg-surface)',
      }}
    >
      <div
        className="px-4 py-2.5 border-b flex items-center justify-between gap-2 flex-wrap"
        style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
      >
        <div className="text-xs font-semibold">
          Esquema JSON · <span style={{ color: 'var(--text-muted)' }}>{flow.name}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleFormat}
            className="h-8 px-3 rounded-full border text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:border-[var(--brand-accent)]"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
          >
            <Sparkles className="w-3 h-3" />
            <span>Formatear</span>
          </button>
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="h-8 px-3 rounded-full border text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:border-[var(--brand-accent)]"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
          >
            {copied ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
            <span>{copied ? 'Copiado' : 'Copiar'}</span>
          </button>
          <button
            type="button"
            onClick={handleApply}
            className="h-8 px-3.5 rounded-full text-[11px] font-semibold cursor-pointer"
            style={{
              backgroundColor: 'var(--brand-primary)',
              color: 'var(--brand-primary-foreground)',
            }}
          >
            Aplicar cambios
          </button>
        </div>
      </div>

      {error && (
        <div
          className="px-4 py-2 text-xs font-medium border-b"
          style={{
            borderColor: 'color-mix(in srgb, #ef4444 35%, transparent)',
            backgroundColor: 'color-mix(in srgb, #ef4444 10%, transparent)',
            color: '#dc2626',
          }}
        >
          {error}
        </div>
      )}

      <textarea
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          if (error) setError(null);
        }}
        spellCheck={false}
        className="flex-1 w-full p-4 font-mono text-xs leading-relaxed outline-none resize-none"
        style={{
          backgroundColor: 'var(--bg-canvas)',
          color: 'var(--text-primary)',
        }}
      />
    </div>
  );
}

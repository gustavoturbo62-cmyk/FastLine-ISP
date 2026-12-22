import { useId } from 'react';
import { Calendar } from 'lucide-react';
import type { DateStyle } from '@fastline/shared';
import { useSystemConfig } from '../providers/SystemConfigProvider.js';
import { NO_AUTOFILL_INPUT_PROPS } from '../lib/noAutofill.js';

interface GlobalDateFieldProps {
  label?: string;
  value: string;
  onChange: (value: string) => void;
  styleOverride?: DateStyle;
}

const FOCUS_WITHIN =
  'focus-within:border-[var(--brand-accent)] focus-within:ring-2 focus-within:ring-[color-mix(in_srgb,var(--brand-accent)_22%,transparent)]';

export function GlobalDateField({
  label = 'Fecha de facturación',
  value,
  onChange,
  styleOverride,
}: GlobalDateFieldProps) {
  const id = useId();
  const { appearance } = useSystemConfig();
  const activeStyle = styleOverride ?? appearance.dateStyle;

  if (activeStyle === 'FLOATING_LABEL') {
    return (
      <div className="relative pt-2">
        <label
          htmlFor={id}
          className="absolute left-3 top-0 px-1.5 text-[10px] font-medium z-10 rounded leading-4"
          style={{
            backgroundColor: 'var(--bg-surface)',
            color: 'var(--brand-accent)',
          }}
        >
          {label}
        </label>
        <input
          id={id}
          type="date"
          value={value}
          {...NO_AUTOFILL_INPUT_PROPS}
          onChange={(e) => onChange(e.target.value)}
          className="w-full min-w-0 h-10 px-3.5 text-sm tabular-nums rounded-xl border outline-none transition-all duration-150 focus:border-[var(--brand-accent)] focus:ring-2 focus:ring-[color-mix(in_srgb,var(--brand-accent)_22%,transparent)]"
          style={{
            backgroundColor: 'var(--bg-canvas)',
            borderColor: 'var(--border-strong)',
            color: 'var(--text-primary)',
          }}
        />
      </div>
    );
  }

  if (activeStyle === 'UNDERLINE_CLEAN') {
    return (
      <div className="space-y-1">
        <label htmlFor={id} className="block text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
          {label}
        </label>
        <div
          className="flex items-center gap-2 border-b-2 pb-1.5 transition-colors focus-within:border-[var(--brand-accent)]"
          style={{ borderColor: 'var(--border-strong)' }}
        >
          <Calendar className="w-4 h-4 shrink-0 opacity-60" />
          <input
            id={id}
            type="date"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className="w-full min-w-0 bg-transparent text-sm tabular-nums outline-none"
            style={{ color: 'var(--text-primary)' }}
          />
        </div>
      </div>
    );
  }

  if (activeStyle === 'PILL_SOFT') {
    return (
      <div className="space-y-1.5">
        <label htmlFor={id} className="block text-xs font-medium pl-1">
          {label}
        </label>
        <div
          className={`flex items-center gap-2.5 h-10 px-4 rounded-full border transition-all duration-150 ${FOCUS_WITHIN}`}
          style={{
            backgroundColor: 'var(--bg-subtle)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <Calendar
            className="w-4 h-4 shrink-0"
            style={{ color: 'var(--brand-accent)' }}
          />
          <input
            id={id}
            type="date"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className="w-full min-w-0 bg-transparent text-sm tabular-nums font-medium outline-none"
            style={{ color: 'var(--text-primary)' }}
          />
        </div>
      </div>
    );
  }

  if (activeStyle === 'SPLIT_BADGE') {
    return (
      <div className="space-y-1.5">
        <label htmlFor={id} className="block text-xs font-medium">
          {label}
        </label>
        <div
          className={`flex items-stretch h-10 rounded-xl border overflow-hidden transition-all duration-150 hover:border-[var(--border-strong)] ${FOCUS_WITHIN}`}
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
        >
          <span
            className="px-3 flex items-center gap-1.5 text-[11px] font-medium border-r shrink-0"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-muted)',
            }}
          >
            <Calendar className="w-3.5 h-3.5" style={{ color: 'var(--brand-accent)' }} />
            Fecha
          </span>
          <input
            id={id}
            type="date"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className="flex-1 min-w-0 px-3 bg-transparent text-sm tabular-nums outline-none"
            style={{ color: 'var(--text-primary)' }}
          />
        </div>
      </div>
    );
  }

  if (activeStyle === 'MONO_COMPACT') {
    return (
      <div className="space-y-1">
        <label
          htmlFor={id}
          className="block text-[11px] font-mono"
          style={{ color: 'var(--text-muted)' }}
        >
          {label}
        </label>
        <input
          id={id}
          type="date"
          value={value}
          {...NO_AUTOFILL_INPUT_PROPS}
          onChange={(e) => onChange(e.target.value)}
          className="w-full h-9 px-2.5 font-mono text-xs tabular-nums rounded-md border outline-none transition-all duration-150 focus:border-[var(--brand-accent)] focus:ring-2 focus:ring-[color-mix(in_srgb,var(--brand-accent)_22%,transparent)]"
          style={{
            backgroundColor: 'var(--bg-canvas)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-primary)',
          }}
        />
      </div>
    );
  }

  // Default: INPUT_ICON
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-xs font-medium">
        {label}
      </label>
      <div
        className={`flex items-center gap-2.5 h-10 px-3 rounded-lg border transition-all duration-150 hover:border-[var(--border-strong)] ${FOCUS_WITHIN}`}
        style={{
          backgroundColor: 'var(--bg-canvas)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <Calendar className="w-4 h-4 shrink-0 opacity-60" />
        <input
          id={id}
          type="date"
          value={value}
          {...NO_AUTOFILL_INPUT_PROPS}
          onChange={(e) => onChange(e.target.value)}
          className="w-full min-w-0 bg-transparent text-sm tabular-nums outline-none"
          style={{ color: 'var(--text-primary)' }}
        />
      </div>
    </div>
  );
}

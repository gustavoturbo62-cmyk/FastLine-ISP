import { useId } from 'react';
import { ChevronDown, ChevronUp, Minus, Plus } from 'lucide-react';
import type { NumberInputStyle } from '@fastline/shared';
import { useSystemConfig } from '../providers/SystemConfigProvider.js';
import { NO_AUTOFILL_INPUT_PROPS } from '../lib/noAutofill.js';

interface GlobalNumberFieldProps {
  label?: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  styleOverride?: NumberInputStyle;
}

const FOCUS_WITHIN =
  'focus-within:border-[var(--brand-accent)] focus-within:ring-2 focus-within:ring-[color-mix(in_srgb,var(--brand-accent)_22%,transparent)]';

export function GlobalNumberField({
  label = 'Límite de usuarios',
  value,
  onChange,
  min = 0,
  max = 99999,
  step = 1,
  unit = 'u.',
  styleOverride,
}: GlobalNumberFieldProps) {
  const id = useId();
  const { appearance } = useSystemConfig();
  const activeStyle = styleOverride ?? appearance.numberInputStyle;

  const clamp = (next: number) => {
    const rounded = Math.round(next * 1e6) / 1e6;
    return Math.min(max, Math.max(min, rounded));
  };
  const dec = () => onChange(clamp(value - step));
  const inc = () => onChange(clamp(value + step));

  const parseAndSet = (raw: string) => {
    const num = Number(raw);
    if (!Number.isNaN(num)) {
      onChange(clamp(num));
    }
  };

  if (activeStyle === 'STEPPER_SIDE') {
    return (
      <div className="space-y-1.5">
        <label htmlFor={id} className="block text-xs font-medium">
          {label}
        </label>
        <div
          className={`flex items-center h-10 rounded-lg border overflow-hidden transition-all duration-150 hover:border-[var(--border-strong)] ${FOCUS_WITHIN}`}
          style={{
            backgroundColor: 'var(--bg-canvas)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <button
            type="button"
            onClick={dec}
            disabled={value <= min}
            className="h-full px-3 border-r cursor-pointer hover:bg-[var(--bg-subtle)] active:scale-95 disabled:opacity-35 disabled:cursor-not-allowed transition-all"
            style={{ borderColor: 'var(--border-subtle)' }}
            aria-label="Disminuir"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <input
            id={id}
            type="number"
            value={value}
            min={min}
            max={max}
            step={step}
            {...NO_AUTOFILL_INPUT_PROPS}
            onChange={(e) => parseAndSet(e.target.value)}
            className="flex-1 min-w-0 text-center text-sm font-mono tabular-nums bg-transparent outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
            style={{ color: 'var(--text-primary)' }}
          />
          <button
            type="button"
            onClick={inc}
            disabled={value >= max}
            className="h-full px-3 border-l cursor-pointer hover:bg-[var(--bg-subtle)] active:scale-95 disabled:opacity-35 disabled:cursor-not-allowed transition-all"
            style={{ borderColor: 'var(--border-subtle)' }}
            aria-label="Aumentar"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    );
  }

  if (activeStyle === 'STEPPER_INLINE') {
    return (
      <div className="space-y-1.5">
        <label htmlFor={id} className="block text-xs font-medium">
          {label}
        </label>
        <div
          className={`flex items-center h-10 rounded-lg border overflow-hidden pl-3 transition-all duration-150 hover:border-[var(--border-strong)] ${FOCUS_WITHIN}`}
          style={{
            backgroundColor: 'var(--bg-canvas)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <input
            id={id}
            type="number"
            value={value}
            min={min}
            max={max}
            step={step}
            {...NO_AUTOFILL_INPUT_PROPS}
            onChange={(e) => parseAndSet(e.target.value)}
            className="flex-1 min-w-0 text-sm font-mono tabular-nums bg-transparent outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
            style={{ color: 'var(--text-primary)' }}
          />
          <div
            className="flex flex-col border-l h-full"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <button
              type="button"
              onClick={inc}
              disabled={value >= max}
              className="flex-1 px-2.5 border-b flex items-center justify-center cursor-pointer hover:bg-[var(--bg-subtle)] disabled:opacity-35 transition-colors"
              style={{ borderColor: 'var(--border-subtle)' }}
              aria-label="Aumentar"
            >
              <ChevronUp className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={dec}
              disabled={value <= min}
              className="flex-1 px-2.5 flex items-center justify-center cursor-pointer hover:bg-[var(--bg-subtle)] disabled:opacity-35 transition-colors"
              aria-label="Disminuir"
            >
              <ChevronDown className="w-3 h-3" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (activeStyle === 'PILL_COUNTER') {
    return (
      <div className="space-y-1.5">
        <label htmlFor={id} className="block text-xs font-medium pl-1">
          {label}
        </label>
        <div
          className={`inline-flex items-center gap-2 h-11 p-1 rounded-full border w-full max-w-[240px] transition-all duration-150 ${FOCUS_WITHIN}`}
          style={{
            backgroundColor: 'var(--bg-subtle)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <button
            type="button"
            onClick={dec}
            disabled={value <= min}
            className="w-9 h-9 rounded-full flex items-center justify-center cursor-pointer border active:scale-90 disabled:opacity-35 transition-all shrink-0"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
            aria-label="Disminuir"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <input
            id={id}
            type="number"
            value={value}
            min={min}
            max={max}
            step={step}
            {...NO_AUTOFILL_INPUT_PROPS}
            onChange={(e) => parseAndSet(e.target.value)}
            className="flex-1 min-w-0 text-center text-sm font-semibold font-mono tabular-nums bg-transparent outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
            style={{ color: 'var(--text-primary)' }}
          />
          <button
            type="button"
            onClick={inc}
            disabled={value >= max}
            className="w-9 h-9 rounded-full flex items-center justify-center cursor-pointer active:scale-90 disabled:opacity-35 transition-all shrink-0"
            style={{
              backgroundColor: 'var(--brand-primary)',
              color: 'var(--brand-primary-foreground)',
            }}
            aria-label="Aumentar"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    );
  }

  if (activeStyle === 'BORDERED_UNIT') {
    return (
      <div className="space-y-1.5">
        <label htmlFor={id} className="block text-xs font-medium">
          {label}
        </label>
        <div
          className={`flex items-stretch h-10 rounded-lg border overflow-hidden transition-all duration-150 hover:border-[var(--border-strong)] ${FOCUS_WITHIN}`}
          style={{
            backgroundColor: 'var(--bg-canvas)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <input
            id={id}
            type="number"
            value={value}
            min={min}
            max={max}
            step={step}
            {...NO_AUTOFILL_INPUT_PROPS}
            onChange={(e) => parseAndSet(e.target.value)}
            className="flex-1 min-w-0 px-3 text-sm font-mono tabular-nums bg-transparent outline-none"
            style={{ color: 'var(--text-primary)' }}
          />
          <span
            className="px-3 flex items-center text-xs font-mono border-l shrink-0"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-muted)',
            }}
          >
            {unit}
          </span>
        </div>
      </div>
    );
  }

  if (activeStyle === 'MINIMAL_UNDERLINE') {
    return (
      <div className="space-y-1">
        <label htmlFor={id} className="block text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
          {label}
        </label>
        <div
          className="flex items-center gap-2 border-b-2 pb-1.5 transition-colors focus-within:border-[var(--brand-accent)]"
          style={{ borderColor: 'var(--border-strong)' }}
        >
          <input
            id={id}
            type="number"
            value={value}
            min={min}
            max={max}
            step={step}
            {...NO_AUTOFILL_INPUT_PROPS}
            onChange={(e) => parseAndSet(e.target.value)}
            className="w-full bg-transparent text-sm font-mono tabular-nums outline-none"
            style={{ color: 'var(--text-primary)' }}
          />
          <span className="text-xs font-mono shrink-0" style={{ color: 'var(--text-muted)' }}>
            {unit}
          </span>
        </div>
      </div>
    );
  }

  // Default: STANDARD_CLEAN
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-xs font-medium">
        {label}
      </label>
      <input
        id={id}
        type="number"
        value={value}
        min={min}
        max={max}
        step={step}
        {...NO_AUTOFILL_INPUT_PROPS}
        onChange={(e) => parseAndSet(e.target.value)}
        className="w-full h-10 px-3 text-sm font-mono tabular-nums rounded-lg border outline-none transition-all duration-150 hover:border-[var(--border-strong)] focus:border-[var(--brand-accent)] focus:ring-2 focus:ring-[color-mix(in_srgb,var(--brand-accent)_22%,transparent)]"
        style={{
          backgroundColor: 'var(--bg-canvas)',
          borderColor: 'var(--border-subtle)',
          color: 'var(--text-primary)',
        }}
      />
    </div>
  );
}

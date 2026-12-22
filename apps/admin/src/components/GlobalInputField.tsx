import { useId, type ReactNode } from 'react';
import type { InputStyle } from '@fastline/shared';
import { useSystemConfig } from '../providers/SystemConfigProvider.js';
import { NO_AUTOFILL_INPUT_PROPS, NO_AUTOFILL_SECRET_PROPS } from '../lib/noAutofill.js';

interface GlobalInputFieldProps {
  label?: string;
  placeholder?: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  styleOverride?: InputStyle;
  hint?: string;
  error?: string;
  required?: boolean;
  disabled?: boolean;
  leadingIcon?: ReactNode;
  autoComplete?: string;
}

const FOCUS_RING =
  'focus:border-[var(--brand-accent)] focus:ring-2 focus:ring-[color-mix(in_srgb,var(--brand-accent)_22%,transparent)]';

export function GlobalInputField({
  label = 'Nombre del plan / servicio',
  placeholder = 'Ej. Fibra Hogar 300 Mbps',
  value,
  onChange,
  type = 'text',
  styleOverride,
  hint,
  error,
  required,
  disabled,
  leadingIcon,
  autoComplete,
}: GlobalInputFieldProps) {
  const id = useId();
  const { appearance } = useSystemConfig();
  const activeStyle = styleOverride ?? appearance.inputStyle;
  const borderColor = error ? 'var(--brand-danger)' : undefined;
  const autofillProps =
    type === 'password'
      ? { ...NO_AUTOFILL_SECRET_PROPS, autoComplete: autoComplete ?? 'new-password' }
      : { ...NO_AUTOFILL_INPUT_PROPS, autoComplete: autoComplete ?? 'off' };

  const helper = error ? (
    <p className="text-[11px]" style={{ color: 'var(--brand-danger)' }}>
      {error}
    </p>
  ) : hint ? (
    <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
      {hint}
    </p>
  ) : null;

  const inputPadLeft = leadingIcon ? 'pl-9' : '';

  const iconSlot = leadingIcon ? (
    <span
      className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none opacity-60 flex items-center"
      style={{ color: 'var(--text-muted)' }}
    >
      {leadingIcon}
    </span>
  ) : null;

  if (activeStyle === 'FILLED_TONAL') {
    return (
      <div className="space-y-1.5">
        <label htmlFor={id} className="block text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
          {label}
          {required && <span style={{ color: 'var(--brand-danger)' }}> *</span>}
        </label>
        <div className="relative">
          {iconSlot}
          <input
            id={id}
            type={type}
            value={value}
            required={required}
            disabled={disabled}
            {...autofillProps}
            onChange={(e) => onChange(e.target.value)}
            placeholder={placeholder}
            className={`w-full h-10 px-3.5 ${inputPadLeft} text-sm rounded-t-xl border-b-2 outline-none transition-all duration-150 focus:border-[var(--brand-accent)] disabled:opacity-50 ${
              error ? 'border-[var(--brand-danger)]' : ''
            }`}
            style={{
              backgroundColor: 'var(--bg-subtle)',
              borderColor: borderColor ?? 'var(--border-strong)',
              color: 'var(--text-primary)',
            }}
          />
        </div>
        {helper}
      </div>
    );
  }

  if (activeStyle === 'UNDERLINE_MINIMAL') {
    return (
      <div className="space-y-1">
        <label htmlFor={id} className="block text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
          {label}
          {required && <span style={{ color: 'var(--brand-danger)' }}> *</span>}
        </label>
        <div className="relative">
          {iconSlot && (
            <span
              className="absolute left-0 top-1/2 -translate-y-1/2 pointer-events-none opacity-60 flex items-center"
              style={{ color: 'var(--text-muted)' }}
            >
              {leadingIcon}
            </span>
          )}
          <input
            id={id}
            type={type}
            value={value}
            required={required}
            disabled={disabled}
            {...autofillProps}
            onChange={(e) => onChange(e.target.value)}
            placeholder={placeholder}
            className={`w-full h-9 ${leadingIcon ? 'pl-6' : 'px-0'} bg-transparent text-sm border-b-2 outline-none transition-colors duration-150 focus:border-[var(--brand-accent)] disabled:opacity-50`}
            style={{
              borderColor: borderColor ?? 'var(--border-strong)',
              color: 'var(--text-primary)',
            }}
          />
        </div>
        {helper}
      </div>
    );
  }

  if (activeStyle === 'PILL_SOFT') {
    return (
      <div className="space-y-1.5">
        <label htmlFor={id} className="block text-xs font-medium pl-2" style={{ color: 'var(--text-primary)' }}>
          {label}
          {required && <span style={{ color: 'var(--brand-danger)' }}> *</span>}
        </label>
        <div className="relative">
          {iconSlot}
          <input
            id={id}
            type={type}
            value={value}
            required={required}
            disabled={disabled}
            {...autofillProps}
            onChange={(e) => onChange(e.target.value)}
            placeholder={placeholder}
            className={`w-full h-10 px-4 ${inputPadLeft} text-sm rounded-full border outline-none transition-all duration-150 disabled:opacity-50 ${FOCUS_RING}`}
            style={{
              backgroundColor: 'var(--bg-subtle)',
              borderColor: borderColor ?? 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          />
        </div>
        {helper}
      </div>
    );
  }

  if (activeStyle === 'FLOATING_LABEL') {
    return (
      <div className="space-y-1">
        <div className="relative pt-2">
          <label
            htmlFor={id}
            className="absolute left-3 top-0 px-1.5 text-[10px] font-medium z-10 rounded leading-4"
            style={{
              backgroundColor: 'var(--bg-surface)',
              color: error ? 'var(--brand-danger)' : 'var(--brand-accent)',
            }}
          >
            {label}
            {required && ' *'}
          </label>
          <div className="relative">
            {iconSlot}
            <input
              id={id}
              type={type}
              value={value}
              required={required}
              disabled={disabled}
              {...autofillProps}
              onChange={(e) => onChange(e.target.value)}
              placeholder={placeholder}
              className={`w-full h-10 px-3.5 ${inputPadLeft} text-sm rounded-xl border outline-none transition-all duration-150 disabled:opacity-50 ${FOCUS_RING}`}
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: borderColor ?? 'var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            />
          </div>
        </div>
        {helper}
      </div>
    );
  }

  if (activeStyle === 'SHADOW_CARD') {
    return (
      <div className="space-y-1.5">
        <label htmlFor={id} className="block text-xs font-medium">
          {label}
          {required && <span style={{ color: 'var(--brand-danger)' }}> *</span>}
        </label>
        <div className="relative">
          {iconSlot}
          <input
            id={id}
            type={type}
            value={value}
            required={required}
            disabled={disabled}
            {...autofillProps}
            onChange={(e) => onChange(e.target.value)}
            placeholder={placeholder}
            className={`w-full h-10 px-3.5 ${inputPadLeft} text-sm rounded-xl border shadow-xs outline-none transition-all duration-150 focus:shadow-md disabled:opacity-50 ${FOCUS_RING}`}
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: borderColor ?? 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          />
        </div>
        {helper}
      </div>
    );
  }

  // Default: OUTLINED_CLEAN
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-xs font-medium">
        {label}
        {required && <span style={{ color: 'var(--brand-danger)' }}> *</span>}
      </label>
      <div className="relative">
        {iconSlot}
        <input
          id={id}
          type={type}
          value={value}
          required={required}
          disabled={disabled}
          {...autofillProps}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className={`w-full h-10 px-3 ${inputPadLeft} text-sm rounded-lg border outline-none transition-all duration-150 hover:border-[var(--border-strong)] disabled:opacity-50 ${FOCUS_RING}`}
          style={{
            backgroundColor: 'var(--bg-canvas)',
            borderColor: borderColor ?? 'var(--border-subtle)',
            color: 'var(--text-primary)',
          }}
        />
      </div>
      {helper}
    </div>
  );
}

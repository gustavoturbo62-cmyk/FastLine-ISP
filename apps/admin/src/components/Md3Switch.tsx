import { Check } from 'lucide-react';

interface Md3SwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
}

export function Md3Switch({
  checked,
  onChange,
  label,
  description,
  disabled = false,
}: Md3SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-2xl border text-left cursor-pointer transition-all duration-150 hover:border-[var(--border-strong)] disabled:opacity-50"
      style={{
        borderColor: checked
          ? 'color-mix(in srgb, var(--brand-accent) 32%, transparent)'
          : 'var(--border-subtle)',
        backgroundColor: checked ? 'var(--md3-accent-container)' : 'var(--bg-canvas)',
      }}
    >
      <div className="min-w-0">
        <div className="text-xs font-medium leading-snug">{label}</div>
        {description && (
          <div className="text-[11px] leading-snug mt-0.5" style={{ color: 'var(--text-muted)' }}>
            {description}
          </div>
        )}
      </div>

      {/* MD3 Track + Animated Thumb */}
      <span
        aria-hidden="true"
        className="relative w-12 h-7 rounded-full border shrink-0 transition-colors duration-200 flex items-center"
        style={{
          backgroundColor: checked ? 'var(--brand-accent)' : 'var(--bg-subtle)',
          borderColor: checked ? 'var(--brand-accent)' : 'var(--border-strong)',
        }}
      >
        <span
          className="w-5 h-5 rounded-full shadow-xs flex items-center justify-center transition-transform duration-200"
          style={{
            backgroundColor: checked ? '#FFFFFF' : 'var(--text-muted)',
            transform: checked ? 'translateX(23px) scale(1)' : 'translateX(3px) scale(0.85)',
            color: 'var(--brand-accent)',
          }}
        >
          {checked && <Check className="w-3 h-3 stroke-[3]" />}
        </span>
      </span>
    </button>
  );
}

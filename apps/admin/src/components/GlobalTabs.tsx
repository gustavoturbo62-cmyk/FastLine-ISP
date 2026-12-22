import type { LucideIcon } from 'lucide-react';

export interface GlobalTabItem<T extends string = string> {
  id: T;
  label: string;
  icon?: LucideIcon;
  badge?: string | number;
}

interface GlobalTabsProps<T extends string> {
  tabs: ReadonlyArray<GlobalTabItem<T>>;
  activeTab: T;
  onChange: (id: T) => void;
  ariaLabel?: string;
}

export function GlobalTabs<T extends string>({
  tabs,
  activeTab,
  onChange,
  ariaLabel = 'Secciones',
}: GlobalTabsProps<T>) {
  return (
    <div className="relative w-full">
      <div className="w-full overflow-x-auto scrollbar-none scroll-smooth py-0.5">
        <div
          role="tablist"
          aria-label={ariaLabel}
          className="inline-flex items-center gap-1 p-1 rounded-full border min-w-max"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--bg-surface)',
            boxShadow: 'var(--md3-elevation-1)',
          }}
        >
          {tabs.map((tab) => {
            const isActive = tab.id === activeTab;
            const Icon = tab.icon;

            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => onChange(tab.id)}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs transition-all duration-150 cursor-pointer whitespace-nowrap border ${
                  isActive ? 'font-semibold' : 'font-medium border-transparent hover:bg-[var(--bg-subtle)]'
                }`}
                style={{
                  backgroundColor: isActive ? 'var(--md3-accent-container)' : 'transparent',
                  borderColor: isActive
                    ? 'color-mix(in srgb, var(--brand-accent) 26%, transparent)'
                    : 'transparent',
                  color: isActive ? 'var(--brand-accent)' : 'var(--text-muted)',
                }}
              >
                {Icon && <Icon className="w-3.5 h-3.5 shrink-0" />}
                <span>{tab.label}</span>
                {tab.badge !== undefined && (
                  <span
                    className="text-[10px] font-mono px-1.5 py-0.5 rounded-full leading-none"
                    style={{
                      backgroundColor: isActive ? 'var(--bg-surface)' : 'var(--bg-subtle)',
                      color: isActive ? 'var(--brand-accent)' : 'var(--text-muted)',
                    }}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Subtle right-edge fade hint on mobile when tabs overflow */}
      <div
        aria-hidden="true"
        className="pointer-events-none md:hidden absolute top-0 right-0 bottom-0 w-8"
        style={{
          background:
            'linear-gradient(to left, var(--bg-canvas), transparent)',
        }}
      />
    </div>
  );
}

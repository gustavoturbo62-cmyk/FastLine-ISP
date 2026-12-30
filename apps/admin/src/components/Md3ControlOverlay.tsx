import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Search } from 'lucide-react';
import { GlobalCalendar } from './GlobalCalendar.js';

interface SelectOptionItem {
  value: string;
  label: string;
  disabled: boolean;
  group?: string;
}

interface ActiveSelectState {
  el: HTMLSelectElement;
  rect: DOMRect;
  options: SelectOptionItem[];
  selectedValue: string;
}

interface ActiveDateState {
  el: HTMLInputElement;
  rect: DOMRect;
  value: Date | undefined;
}

function setNativeValueAndDispatch(
  el: HTMLSelectElement | HTMLInputElement,
  nextValue: string,
) {
  const isSelect = el instanceof HTMLSelectElement;
  const proto = isSelect
    ? HTMLSelectElement.prototype
    : HTMLInputElement.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
  if (descriptor?.set) {
    descriptor.set.call(el, nextValue);
  } else {
    el.value = nextValue;
  }
  // For <select>, only dispatch 'change' so React's _valueTracker never swallows onChange
  if (!isSelect) {
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

function parseIsoDate(raw: string): Date | undefined {
  if (!raw || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) return undefined;
  const [y, m, d] = raw.split('-').map(Number);
  if (!y || !m || !d) return undefined;
  return new Date(y, m - 1, d);
}

function formatIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function extractSelectOptions(select: HTMLSelectElement): SelectOptionItem[] {
  const out: SelectOptionItem[] = [];
  for (const child of Array.from(select.children)) {
    if (child instanceof HTMLOptGroupElement) {
      const groupLabel = child.label || undefined;
      for (const opt of Array.from(child.children)) {
        if (opt instanceof HTMLOptionElement) {
          out.push({
            value: opt.value,
            label: opt.textContent?.trim() || opt.label || opt.value,
            disabled: opt.disabled || child.disabled,
            group: groupLabel,
          });
        }
      }
    } else if (child instanceof HTMLOptionElement) {
      out.push({
        value: child.value,
        label: child.textContent?.trim() || child.label || child.value,
        disabled: child.disabled,
      });
    }
  }
  return out;
}

function computeFloatingPosition(rect: DOMRect, estimatedWidth: number, estimatedHeight: number) {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const margin = 8;

  const width = Math.min(Math.max(rect.width, estimatedWidth), vw - margin * 2);
  let left = rect.left;
  if (left + width > vw - margin) {
    left = Math.max(margin, vw - width - margin);
  }

  const spaceBelow = vh - rect.bottom - margin;
  const spaceAbove = rect.top - margin;
  const openAbove = spaceBelow < estimatedHeight && spaceAbove > spaceBelow;

  const top = openAbove
    ? Math.max(margin, rect.top - Math.min(estimatedHeight, spaceAbove) - 6)
    : Math.min(vh - margin - 120, rect.bottom + 6);

  const maxHeight = Math.max(160, Math.min(320, (openAbove ? spaceAbove : spaceBelow) - 10));

  return { top, left, width, maxHeight };
}

/**
 * Global interceptor that replaces browser-native <select> popups and <input type="date">
 * calendar popups with Material Design 3 floating menus & GlobalCalendar across all modules,
 * automatically honoring Configuración -> Personalización tokens.
 */
export function Md3ControlOverlay() {
  const [activeSelect, setActiveSelect] = useState<ActiveSelectState | null>(null);
  const [activeDate, setActiveDate] = useState<ActiveDateState | null>(null);
  const [searchText, setSearchText] = useState('');
  const [highlightIdx, setHighlightIdx] = useState(0);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handlePointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      const target = e.target as HTMLElement | null;
      if (!target) return;

      // Ignore clicks inside our own floating overlay
      if (target.closest('[data-md3-overlay="true"]')) return;

      const selectEl = target.closest('select:not([multiple])') as HTMLSelectElement | null;
      if (selectEl && !selectEl.disabled && selectEl.dataset.nativeSelect !== 'true') {
        e.preventDefault();
        e.stopPropagation();
        selectEl.focus({ preventScroll: true });
        const rect = selectEl.getBoundingClientRect();
        const options = extractSelectOptions(selectEl);
        const currentIdx = options.findIndex((o) => o.value === selectEl.value);
        setActiveDate(null);
        setSearchText('');
        setHighlightIdx(Math.max(0, currentIdx));
        setActiveSelect({
          el: selectEl,
          rect,
          options,
          selectedValue: selectEl.value,
        });
        return;
      }

      const dateEl = target.closest('input[type="date"]') as HTMLInputElement | null;
      if (dateEl && !dateEl.disabled && !dateEl.readOnly && dateEl.dataset.nativeDate !== 'true') {
        e.preventDefault();
        e.stopPropagation();
        dateEl.focus({ preventScroll: true });
        const rect = dateEl.getBoundingClientRect();
        setActiveSelect(null);
        setActiveDate({
          el: dateEl,
          rect,
          value: parseIsoDate(dateEl.value),
        });
        return;
      }

      setActiveSelect(null);
      setActiveDate(null);
    };

    const handleNativeSuppress = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target || target.closest('[data-md3-overlay="true"]')) return;
      const selectEl = target.closest('select:not([multiple])') as HTMLSelectElement | null;
      if (selectEl && !selectEl.disabled && selectEl.dataset.nativeSelect !== 'true') {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      const dateEl = target.closest('input[type="date"]') as HTMLInputElement | null;
      if (dateEl && !dateEl.disabled && !dateEl.readOnly && dateEl.dataset.nativeDate !== 'true') {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveSelect(null);
        setActiveDate(null);
      }
    };

    const handleViewportChange = (e: Event) => {
      const target = e.target as HTMLElement | null;
      if (target && target.closest?.('[data-md3-overlay="true"]')) return;
      setActiveSelect(null);
      setActiveDate(null);
    };

    // Capture phase on pointerdown + mousedown + click ensures native OS dropdown / calendar popup never opens
    document.addEventListener('pointerdown', handlePointerDown, true);
    document.addEventListener('mousedown', handleNativeSuppress, true);
    document.addEventListener('click', handleNativeSuppress, true);
    document.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('resize', handleViewportChange);
    window.addEventListener('scroll', handleViewportChange, true);

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true);
      document.removeEventListener('mousedown', handleNativeSuppress, true);
      document.removeEventListener('click', handleNativeSuppress, true);
      document.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('resize', handleViewportChange);
      window.removeEventListener('scroll', handleViewportChange, true);
    };
  }, []);

  const filteredOptions = useMemo(() => {
    if (!activeSelect) return [];
    const q = searchText.trim().toLowerCase();
    if (!q) return activeSelect.options;
    return activeSelect.options.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        (o.group?.toLowerCase().includes(q) ?? false),
    );
  }, [activeSelect, searchText]);

  // Keyboard navigation while select menu is open
  useEffect(() => {
    if (!activeSelect) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setHighlightIdx((i) => (filteredOptions.length > 0 ? (i + 1) % filteredOptions.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setHighlightIdx((i) =>
          filteredOptions.length > 0 ? (i - 1 + filteredOptions.length) % filteredOptions.length : 0,
        );
      } else if (e.key === 'Enter' && filteredOptions[highlightIdx]) {
        const opt = filteredOptions[highlightIdx];
        if (!opt.disabled) {
          e.preventDefault();
          setNativeValueAndDispatch(activeSelect.el, opt.value);
          setActiveSelect(null);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeSelect, filteredOptions, highlightIdx]);

  if (!activeSelect && !activeDate) return null;

  return createPortal(
    <>
      {activeSelect && (() => {
        const showSearch = activeSelect.options.length > 8;
        const estimatedHeight = Math.min(
          320,
          activeSelect.options.length * 38 + (showSearch ? 52 : 16),
        );
        const pos = computeFloatingPosition(activeSelect.rect, 200, estimatedHeight);
        let lastGroup: string | undefined;

        return (
          <div
            ref={menuRef}
            data-md3-overlay="true"
            role="listbox"
            className="fixed z-[1400] rounded-2xl border overflow-hidden flex flex-col animate-md3-dialog"
            style={{
              top: pos.top,
              left: pos.left,
              width: pos.width,
              maxHeight: pos.maxHeight,
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
              boxShadow: 'var(--md3-elevation-3)',
            }}
            onPointerDown={(e) => e.stopPropagation()}
          >
            {showSearch && (
              <div
                className="p-2 border-b shrink-0"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <div className="relative">
                  <Search
                    className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    style={{ color: 'var(--text-muted)' }}
                  />
                  <input
                    autoFocus
                    type="text"
                    value={searchText}
                    onChange={(e) => {
                      setSearchText(e.target.value);
                      setHighlightIdx(0);
                    }}
                    placeholder="Buscar opción..."
                    className="w-full h-8 pl-8 pr-2.5 text-xs rounded-xl border outline-none"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>
              </div>
            )}

            <div className="p-1.5 overflow-y-auto space-y-0.5">
              {filteredOptions.length === 0 ? (
                <div
                  className="py-4 px-3 text-center text-xs"
                  style={{ color: 'var(--text-muted)' }}
                >
                  Sin coincidencias
                </div>
              ) : (
                filteredOptions.map((opt, idx) => {
                  const isSelected = opt.value === activeSelect.selectedValue;
                  const isHighlighted = idx === highlightIdx;
                  const showGroup = opt.group && opt.group !== lastGroup;
                  lastGroup = opt.group;

                  return (
                    <div key={`${opt.group ?? ''}-${opt.value}-${idx}`}>
                      {showGroup && (
                        <div
                          className="px-3 pt-2 pb-1 text-[10px] font-bold uppercase tracking-wider"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {opt.group}
                        </div>
                      )}
                      <button
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        disabled={opt.disabled}
                        onMouseEnter={() => setHighlightIdx(idx)}
                        onClick={() => {
                          if (opt.disabled) return;
                          setNativeValueAndDispatch(activeSelect.el, opt.value);
                          setActiveSelect(null);
                        }}
                        className="w-full px-3 py-2 rounded-xl text-xs text-left flex items-center justify-between gap-2 cursor-pointer transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
                        style={{
                          backgroundColor: isSelected
                            ? 'var(--md3-accent-container)'
                            : isHighlighted
                              ? 'var(--bg-subtle)'
                              : 'transparent',
                          color: isSelected ? 'var(--brand-accent)' : 'var(--text-primary)',
                          fontWeight: isSelected ? 600 : 500,
                        }}
                      >
                        <span className="truncate">{opt.label}</span>
                        {isSelected && <Check className="w-3.5 h-3.5 shrink-0" />}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        );
      })()}

      {activeDate && (() => {
        const pos = computeFloatingPosition(activeDate.rect, 310, 340);
        return (
          <div
            data-md3-overlay="true"
            role="dialog"
            aria-label="Seleccionar fecha"
            className="fixed z-[1400] animate-md3-dialog"
            style={{
              top: pos.top,
              left: pos.left,
              width: Math.min(310, window.innerWidth - 16),
              boxShadow: 'var(--md3-elevation-3)',
              borderRadius: '1.25rem',
            }}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <GlobalCalendar
              value={activeDate.value}
              onChange={(date) => {
                setNativeValueAndDispatch(activeDate.el, formatIsoDate(date));
                setActiveDate(null);
              }}
            />
          </div>
        );
      })()}
    </>,
    document.body,
  );
}

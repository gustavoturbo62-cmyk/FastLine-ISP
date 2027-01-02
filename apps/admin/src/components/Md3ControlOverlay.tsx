import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Search, X } from 'lucide-react';
import { GlobalCalendar } from './GlobalCalendar.js';
import { isNativeApp } from '../lib/nativeBridge.js';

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
  title: string;
  sheetMode: boolean;
  openedAt: number;
}

interface ActiveDateState {
  el: HTMLInputElement;
  rect: DOMRect;
  value: Date | undefined;
  title: string;
  sheetMode: boolean;
  openedAt: number;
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

function resolveFieldTitle(el: HTMLElement, fallback: string): string {
  const aria = el.getAttribute('aria-label')?.trim();
  if (aria) return aria;
  if (el.id) {
    const label = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
    const text = label?.textContent?.replace(/\*/g, '').trim();
    if (text) return text;
  }
  const wrappingLabel = el.closest('label');
  if (wrappingLabel) {
    const clone = wrappingLabel.cloneNode(true) as HTMLElement;
    clone.querySelectorAll('select, input, textarea').forEach((n) => n.remove());
    const text = clone.textContent?.replace(/\*/g, '').trim();
    if (text && text.length <= 60) return text;
  }
  return fallback;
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

function shouldUseSheetMode(pointerType?: string): boolean {
  if (isNativeApp()) return true;
  if (pointerType === 'touch' || pointerType === 'pen') return true;
  return window.innerWidth < 768;
}

/**
 * Global interceptor that replaces browser-native <select> popups and <input type="date">
 * calendar popups with Material Design 3 floating menus (desktop) or bottom sheets (mobile/APK)
 * across all modules, automatically honoring Configuración -> Personalización tokens.
 */
export function Md3ControlOverlay() {
  const [activeSelect, setActiveSelect] = useState<ActiveSelectState | null>(null);
  const [activeDate, setActiveDate] = useState<ActiveDateState | null>(null);
  const [searchText, setSearchText] = useState('');
  const [highlightIdx, setHighlightIdx] = useState(0);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const activeStateRef = useRef<{ sheetMode: boolean; openedAt: number } | null>(null);
  const touchStartRef = useRef<{ x: number; y: number; target: EventTarget | null } | null>(null);

  useEffect(() => {
    if (activeSelect) {
      activeStateRef.current = { sheetMode: activeSelect.sheetMode, openedAt: activeSelect.openedAt };
    } else if (activeDate) {
      activeStateRef.current = { sheetMode: activeDate.sheetMode, openedAt: activeDate.openedAt };
    } else {
      activeStateRef.current = null;
    }
  }, [activeSelect, activeDate]);

  useEffect(() => {
    const openSelectOverlay = (selectEl: HTMLSelectElement, pointerType?: string) => {
      const sheetMode = shouldUseSheetMode(pointerType);
      if (!sheetMode) {
        selectEl.focus({ preventScroll: true });
      } else {
        // On mobile/APK, blur so Android WebView never opens its native spinner or keyboard
        selectEl.blur();
      }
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
        title: resolveFieldTitle(selectEl, 'Seleccionar opción'),
        sheetMode,
        openedAt: Date.now(),
      });
    };

    const openDateOverlay = (dateEl: HTMLInputElement, pointerType?: string) => {
      const sheetMode = shouldUseSheetMode(pointerType);
      if (!sheetMode) {
        dateEl.focus({ preventScroll: true });
      } else {
        dateEl.blur();
      }
      const rect = dateEl.getBoundingClientRect();
      setActiveSelect(null);
      setActiveDate({
        el: dateEl,
        rect,
        value: parseIsoDate(dateEl.value),
        title: resolveFieldTitle(dateEl, 'Seleccionar fecha'),
        sheetMode,
        openedAt: Date.now(),
      });
    };

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;

      // Ignore interactions inside our own floating overlay / sheet
      if (target.closest('[data-md3-overlay="true"]')) return;

      // On touch/pen, don't open immediately on pointerdown (allows smooth vertical scrolling over selects)
      if (e.pointerType !== 'mouse') {
        touchStartRef.current = { x: e.clientX, y: e.clientY, target: e.target };
        return;
      }

      if (e.button !== 0) return;

      const selectEl = target.closest('select:not([multiple])') as HTMLSelectElement | null;
      if (selectEl && !selectEl.disabled && selectEl.dataset.nativeSelect !== 'true') {
        e.preventDefault();
        e.stopPropagation();
        openSelectOverlay(selectEl, 'mouse');
        return;
      }

      const dateEl = target.closest('input[type="date"]') as HTMLInputElement | null;
      if (dateEl && !dateEl.disabled && !dateEl.readOnly && dateEl.dataset.nativeDate !== 'true') {
        e.preventDefault();
        e.stopPropagation();
        openDateOverlay(dateEl, 'mouse');
        return;
      }

      setActiveSelect(null);
      setActiveDate(null);
    };

    const handleMouseDown = (e: MouseEvent) => {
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

    const handleClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target || target.closest('[data-md3-overlay="true"]')) return;

      const selectEl = target.closest('select:not([multiple])') as HTMLSelectElement | null;
      if (selectEl && !selectEl.disabled && selectEl.dataset.nativeSelect !== 'true') {
        e.preventDefault();
        e.stopPropagation();
        // Touch/APK tap opens on click (mouse already opened on pointerdown)
        const ts = touchStartRef.current;
        if (ts) {
          const moved = Math.hypot(e.clientX - ts.x, e.clientY - ts.y);
          touchStartRef.current = null;
          if (moved <= 14) {
            openSelectOverlay(selectEl, 'touch');
          }
        } else if (shouldUseSheetMode()) {
          openSelectOverlay(selectEl, 'touch');
        }
        return;
      }

      const dateEl = target.closest('input[type="date"]') as HTMLInputElement | null;
      if (dateEl && !dateEl.disabled && !dateEl.readOnly && dateEl.dataset.nativeDate !== 'true') {
        e.preventDefault();
        e.stopPropagation();
        const ts = touchStartRef.current;
        if (ts) {
          const moved = Math.hypot(e.clientX - ts.x, e.clientY - ts.y);
          touchStartRef.current = null;
          if (moved <= 14) {
            openDateOverlay(dateEl, 'touch');
          }
        } else if (shouldUseSheetMode()) {
          openDateOverlay(dateEl, 'touch');
        }
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveSelect(null);
        setActiveDate(null);
      }
    };

    const handleViewportChange = (e: Event) => {
      const current = activeStateRef.current;
      if (!current) return;
      // Never auto-close bottom sheet on mobile/APK due to virtual keyboard resize or scroll bounce
      if (current.sheetMode) return;
      // Ignore immediate viewport jitter right after opening
      if (Date.now() - current.openedAt < 180) return;

      const target = e.target as HTMLElement | null;
      if (target && target.closest?.('[data-md3-overlay="true"]')) return;
      if (
        e.type === 'resize' &&
        document.activeElement instanceof HTMLElement &&
        document.activeElement.closest('[data-md3-overlay="true"]')
      ) {
        return;
      }
      setActiveSelect(null);
      setActiveDate(null);
    };

    document.addEventListener('pointerdown', handlePointerDown, true);
    document.addEventListener('mousedown', handleMouseDown, true);
    document.addEventListener('click', handleClick, true);
    document.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('resize', handleViewportChange);
    window.addEventListener('scroll', handleViewportChange, true);

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true);
      document.removeEventListener('mousedown', handleMouseDown, true);
      document.removeEventListener('click', handleClick, true);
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
        let lastGroup: string | undefined;

        const renderOptionsList = (isSheet: boolean) => (
          <>
            {showSearch && (
              <div
                className="p-2.5 border-b shrink-0"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <div className="relative">
                  <Search
                    className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    style={{ color: 'var(--text-muted)' }}
                  />
                  <input
                    autoFocus={!isSheet}
                    type="text"
                    value={searchText}
                    onChange={(e) => {
                      setSearchText(e.target.value);
                      setHighlightIdx(0);
                    }}
                    placeholder="Buscar opción..."
                    className={`w-full pl-8.5 pr-3 rounded-xl border outline-none ${
                      isSheet ? 'h-10 text-sm' : 'h-8 text-xs'
                    }`}
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>
              </div>
            )}

            <div className="p-1.5 overflow-y-auto overscroll-contain space-y-0.5 flex-1 min-h-0">
              {filteredOptions.length === 0 ? (
                <div
                  className="py-6 px-3 text-center text-xs"
                  style={{ color: 'var(--text-muted)' }}
                >
                  Sin coincidencias
                </div>
              ) : (
                filteredOptions.map((opt, idx) => {
                  const isSelected = opt.value === activeSelect.selectedValue;
                  const isHighlighted = !isSheet && idx === highlightIdx;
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
                        onMouseEnter={() => {
                          if (!isSheet) setHighlightIdx(idx);
                        }}
                        onClick={() => {
                          if (opt.disabled) return;
                          setNativeValueAndDispatch(activeSelect.el, opt.value);
                          setActiveSelect(null);
                        }}
                        className={`w-full px-3 rounded-xl text-left flex items-center justify-between gap-2 cursor-pointer transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${
                          isSheet ? 'py-3 text-sm min-h-[44px]' : 'py-2 text-xs'
                        }`}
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
                        {isSelected && <Check className="w-4 h-4 shrink-0" />}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </>
        );

        if (activeSelect.sheetMode) {
          return (
            <div
              data-md3-overlay="true"
              className="fixed inset-0 z-[1500] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-[2px] animate-md3-backdrop p-0 sm:p-4"
              onClick={() => setActiveSelect(null)}
            >
              <div
                ref={menuRef}
                role="listbox"
                aria-label={activeSelect.title}
                className="w-full sm:max-w-md max-h-[75dvh] rounded-t-3xl sm:rounded-3xl border overflow-hidden flex flex-col animate-md3-sheet-up pb-[env(safe-area-inset-bottom,0px)]"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                  boxShadow: 'var(--md3-elevation-3)',
                }}
                onClick={(e) => e.stopPropagation()}
                onPointerDown={(e) => e.stopPropagation()}
              >
                <div className="flex justify-center pt-2.5 pb-1 sm:hidden shrink-0">
                  <div
                    className="w-10 h-1 rounded-full opacity-35"
                    style={{ backgroundColor: 'var(--text-muted)' }}
                  />
                </div>
                <div
                  className="px-4 py-2.5 border-b flex items-center justify-between gap-2 shrink-0"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <span
                    className="text-sm font-semibold truncate"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {activeSelect.title}
                  </span>
                  <button
                    type="button"
                    onClick={() => setActiveSelect(null)}
                    aria-label="Cerrar selector"
                    className="w-8 h-8 rounded-full flex items-center justify-center shrink-0"
                    style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                {renderOptionsList(true)}
              </div>
            </div>
          );
        }

        const estimatedHeight = Math.min(
          320,
          activeSelect.options.length * 38 + (showSearch ? 52 : 16),
        );
        const pos = computeFloatingPosition(activeSelect.rect, 200, estimatedHeight);

        return (
          <div
            ref={menuRef}
            data-md3-overlay="true"
            role="listbox"
            className="fixed z-[1500] rounded-2xl border overflow-hidden flex flex-col animate-md3-dialog"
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
            {renderOptionsList(false)}
          </div>
        );
      })()}

      {activeDate && (() => {
        if (activeDate.sheetMode) {
          return (
            <div
              data-md3-overlay="true"
              className="fixed inset-0 z-[1500] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-[2px] animate-md3-backdrop p-0 sm:p-4"
              onClick={() => setActiveDate(null)}
            >
              <div
                role="dialog"
                aria-label={activeDate.title}
                className="w-full sm:max-w-[340px] rounded-t-3xl sm:rounded-3xl border overflow-hidden animate-md3-sheet-up pb-[env(safe-area-inset-bottom,0px)]"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                  boxShadow: 'var(--md3-elevation-3)',
                }}
                onClick={(e) => e.stopPropagation()}
                onPointerDown={(e) => e.stopPropagation()}
              >
                <div
                  className="px-4 py-2.5 border-b flex items-center justify-between gap-2"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <span
                    className="text-sm font-semibold truncate"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {activeDate.title}
                  </span>
                  <button
                    type="button"
                    onClick={() => setActiveDate(null)}
                    aria-label="Cerrar calendario"
                    className="w-8 h-8 rounded-full flex items-center justify-center shrink-0"
                    style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="p-2 flex justify-center">
                  <GlobalCalendar
                    value={activeDate.value}
                    onChange={(date) => {
                      setNativeValueAndDispatch(activeDate.el, formatIsoDate(date));
                      setActiveDate(null);
                    }}
                  />
                </div>
              </div>
            </div>
          );
        }

        const pos = computeFloatingPosition(activeDate.rect, 310, 340);
        return (
          <div
            data-md3-overlay="true"
            role="dialog"
            aria-label={activeDate.title}
            className="fixed z-[1500] animate-md3-dialog"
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

import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import {
  Search,
  Download,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  ArrowUpDown,
  Columns3,
  Layers,
  Check,
  X,
} from 'lucide-react';
import type { TableStyle } from '@fastline/shared';
import { useSystemConfig } from '../providers/SystemConfigProvider.js';
import { NO_AUTOFILL_INPUT_PROPS } from '../lib/noAutofill.js';

export interface TableColumn<T> {
  key: string;
  label: string;
  sortable?: boolean;
  align?: 'left' | 'right' | 'center';
  render?: (row: T) => ReactNode;
  csvValue?: (row: T) => string;
  /** Whether column is visible initially when column picker is enabled (default: true) */
  defaultVisible?: boolean;
  /** Prevent hiding this column in column picker */
  locked?: boolean;
}

export interface TableGroupOption<T> {
  id: string;
  label: string;
  getValue: (row: T) => string;
}

interface GlobalDataTableProps<T extends { id: string }> {
  rows: T[];
  columns: TableColumn<T>[];
  loading?: boolean;
  emptyMessage?: string;
  searchPlaceholder?: string;
  styleOverride?: TableStyle;
  csvFilename?: string;
  pageSize?: number;
  pageSizeOptions?: number[];
  /** Optional inline filters rendered next to the search bar (e.g. Role/Status selects) */
  toolbarFilters?: ReactNode;
  /** Optional primary action rendered at the right end of the toolbar */
  toolbarAction?: ReactNode;
  /** Show or hide CSV export button (default: true) */
  showCsv?: boolean;
  /** Enable interactive column show/hide popover */
  enableColumnPicker?: boolean;
  /** LocalStorage key for persisting visible columns */
  columnStorageKey?: string;
  /** Optional grouping options (e.g. by Status, Zone, Service) */
  groupByOptions?: TableGroupOption<T>[];
  /** Enable row checkboxes and bulk action bar */
  selectable?: boolean;
  /** Render actions in floating bar when rows are selected */
  renderBulkActions?: (selectedRows: T[], clearSelection: () => void) => ReactNode;
  /** Optional expandable sub-panel below each desktop row */
  renderExpandedRow?: (row: T) => ReactNode;
  /** Optional summary footer rendered above pagination */
  summaryFooter?: (filteredRows: T[]) => ReactNode;
  /** How many fields stay visible before collapsing extra info on mobile cards (default: 3) */
  mobileVisibleFields?: number;
  /** Automatically collapse cards on mobile when they have many columns or long text (default: true) */
  mobileAutoCollapse?: boolean;
  /** Override mobile layout mode ('stacked-cards' | 'collapsible-rows') */
  mobileLayoutOverride?: 'stacked-cards' | 'collapsible-rows';
}

function getRawCellText<T>(row: T, col: TableColumn<T>): string {
  if (col.csvValue) return col.csvValue(row);
  const raw = (row as Record<string, unknown>)[col.key];
  if (raw === null || raw === undefined) return '';
  return String(raw);
}

/** Builds compact numbered pagination list like [1, 2, 3, '...', 8] */
function buildPageNumbers(current: number, total: number): Array<number | 'ellipsis'> {
  if (total <= 5) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const pages: Array<number | 'ellipsis'> = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);

  if (start > 2) pages.push('ellipsis');
  for (let i = start; i <= end; i++) pages.push(i);
  if (end < total - 1) pages.push('ellipsis');
  pages.push(total);
  return pages;
}

export function GlobalDataTable<T extends { id: string }>({
  rows,
  columns,
  loading = false,
  emptyMessage = 'No hay registros para mostrar.',
  searchPlaceholder = 'Buscar...',
  styleOverride,
  csvFilename = 'export.csv',
  pageSize: initialPageSize = 8,
  pageSizeOptions,
  toolbarFilters,
  toolbarAction,
  showCsv = true,
  enableColumnPicker = false,
  columnStorageKey,
  groupByOptions,
  selectable = false,
  renderBulkActions,
  renderExpandedRow,
  summaryFooter,
  mobileVisibleFields = 3,
  mobileAutoCollapse = true,
  mobileLayoutOverride,
}: GlobalDataTableProps<T>) {
  const { appearance } = useSystemConfig();
  const activeStyle = styleOverride ?? appearance.tableStyle;
  const mobileLayout = mobileLayoutOverride ?? appearance.tableMobileLayout;

  const [query, setQuery] = useState('');
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(initialPageSize);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [colPickerOpen, setColPickerOpen] = useState(false);
  const [colPickerPos, setColPickerPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const colBtnRef = useRef<HTMLButtonElement | null>(null);
  const [groupById, setGroupById] = useState<string>('');
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  const defaultHiddenKeys = useMemo(
    () =>
      columns
        .filter((c) => c.defaultVisible === false && !c.locked)
        .map((c) => c.key),
    [columns],
  );

  const [hiddenCols, setHiddenCols] = useState<string[]>(() => {
    if (columnStorageKey) {
      try {
        const raw = localStorage.getItem(columnStorageKey);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) return parsed.filter((x): x is string => typeof x === 'string');
        }
      } catch {
        // ignore
      }
    }
    return defaultHiddenKeys;
  });

  useEffect(() => {
    if (!columnStorageKey) return;
    try {
      localStorage.setItem(columnStorageKey, JSON.stringify(hiddenCols));
    } catch {
      // ignore
    }
  }, [hiddenCols, columnStorageKey]);

  const tableScrollRef = useRef<HTMLDivElement>(null);
  const [tableViewportWidth, setTableViewportWidth] = useState<number>(0);

  useEffect(() => {
    const el = tableScrollRef.current;
    if (!el) return;
    const update = () => setTableViewportWidth(el.clientWidth);
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => update());
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const visibleColumns = useMemo(
    () =>
      enableColumnPicker
        ? columns.filter((c) => c.locked || !hiddenCols.includes(c.key))
        : columns,
    [columns, enableColumnPicker, hiddenCols],
  );

  function toggleColumn(key: string) {
    setHiddenCols((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    );
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = rows;
    if (q) {
      list = rows.filter((r) =>
        columns.some((col) => getRawCellText(r, col).toLowerCase().includes(q)),
      );
    }
    if (sortKey) {
      list = [...list].sort((a, b) => {
        const av = String((a as Record<string, unknown>)[sortKey] ?? '');
        const bv = String((b as Record<string, unknown>)[sortKey] ?? '');
        return sortDir === 'asc' ? av.localeCompare(bv) : bv.localeCompare(av);
      });
    }
    return list;
  }, [rows, columns, query, sortKey, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * pageSize;
  const paged = filtered.slice(startIdx, startIdx + pageSize);
  const rangeStart = filtered.length === 0 ? 0 : startIdx + 1;
  const rangeEnd = Math.min(filtered.length, startIdx + paged.length);
  const pageNumbers = useMemo(() => buildPageNumbers(safePage, totalPages), [safePage, totalPages]);

  function exportCsv() {
    const header = columns.map((c) => `"${c.label.replace(/"/g, '""')}"`).join(',');
    const body = filtered.map((r) =>
      columns
        .map((c) => `"${getRawCellText(r, c).replace(/"/g, '""')}"`)
        .join(','),
    );
    const blob = new Blob([[header, ...body].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = csvFilename;
    link.click();
    URL.revokeObjectURL(url);
  }

  function toggleSort(key: string) {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  }

  function toggleRowExpand(id: string) {
    setExpandedIds((p) => ({ ...p, [id]: !p[id] }));
  }

  const isBordered = activeStyle === 'BORDERED_GRID';
  const isAccentHeader = activeStyle === 'ACCENT_HEADER';
  const isGlass = activeStyle === 'MODERN_GLASS';
  const isCompact = activeStyle === 'COMPACT_DENSE';

  const cellPad = isCompact ? 'px-3.5 py-2.5 text-xs' : 'px-5 py-3.5 text-sm';

  const renderCell = (row: T, col: TableColumn<T>) =>
    col.render ? col.render(row) : String((row as Record<string, unknown>)[col.key] ?? '—');

  const getAlignClass = (col: TableColumn<T>) =>
    col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : 'text-left';

  const selectedRows = useMemo(
    () => rows.filter((r) => selectedIds[r.id]),
    [rows, selectedIds],
  );
  const allPageSelected = paged.length > 0 && paged.every((r) => selectedIds[r.id]);

  function toggleAllPage() {
    if (allPageSelected) {
      setSelectedIds((prev) => {
        const next = { ...prev };
        for (const r of paged) delete next[r.id];
        return next;
      });
    } else {
      setSelectedIds((prev) => {
        const next = { ...prev };
        for (const r of paged) next[r.id] = true;
        return next;
      });
    }
  }

  function toggleSelectRow(id: string) {
    setSelectedIds((prev) => {
      const next = { ...prev };
      if (next[id]) delete next[id];
      else next[id] = true;
      return next;
    });
  }

  function clearSelection() {
    setSelectedIds({});
  }

  const activeGroupOption = useMemo(
    () => groupByOptions?.find((g) => g.id === groupById) ?? null,
    [groupByOptions, groupById],
  );

  const groupedPage = useMemo(() => {
    if (!activeGroupOption) return null;
    const groups = new Map<string, T[]>();
    for (const row of paged) {
      const key = activeGroupOption.getValue(row) || 'Sin asignar';
      const arr = groups.get(key) ?? [];
      arr.push(row);
      groups.set(key, arr);
    }
    return Array.from(groups.entries());
  }, [activeGroupOption, paged]);

  const totalColSpan =
    visibleColumns.length + (selectable ? 1 : 0) + (renderExpandedRow ? 1 : 0);

  return (
    <div
      className={`rounded-3xl border overflow-hidden transition-shadow relative ${
        isGlass ? 'backdrop-blur-md' : ''
      }`}
      style={{
        borderColor: 'var(--border-subtle)',
        backgroundColor: isGlass
          ? 'color-mix(in srgb, var(--bg-surface) 76%, transparent)'
          : 'var(--bg-surface)',
        boxShadow:
          activeStyle === 'ELEVATED_MODERN' ? 'var(--md3-elevation-2)' : 'var(--md3-elevation-1)',
      }}
    >
      {/* Clean Modern Toolbar */}
      <div className="flex flex-wrap items-center gap-2.5 p-4 sm:px-5 sm:pt-5 sm:pb-3 min-w-0">
        <div className="relative flex-1 min-w-[200px]">
          <Search
            className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            style={{ color: 'var(--text-muted)' }}
          />
          <input
            type="text"
            value={query}
            {...NO_AUTOFILL_INPUT_PROPS}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
            placeholder={searchPlaceholder}
            className="w-full min-w-0 h-10 pl-10 pr-3.5 text-sm rounded-xl border outline-none transition-all duration-150 hover:border-[var(--border-strong)] focus:border-[var(--brand-accent)] focus:ring-2 focus:ring-[color-mix(in_srgb,var(--brand-accent)_20%,transparent)]"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          />
        </div>

        {toolbarFilters && (
          <div className="flex flex-wrap items-center gap-2 min-w-0">{toolbarFilters}</div>
        )}

        {groupByOptions && groupByOptions.length > 0 && (
          <div className="relative shrink-0">
            <Layers
              className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              style={{ color: groupById ? 'var(--brand-accent)' : 'var(--text-muted)' }}
            />
            <select
              value={groupById}
              onChange={(e) => {
                setGroupById(e.target.value);
                setCollapsedGroups({});
              }}
              aria-label="Agrupar filas"
              className="ui-select h-10 pl-8 pr-7 text-xs font-medium rounded-xl border cursor-pointer"
              style={{
                borderColor: groupById ? 'var(--brand-accent)' : 'var(--border-subtle)',
                backgroundColor: groupById ? 'var(--md3-accent-container)' : 'var(--bg-canvas)',
                color: groupById ? 'var(--brand-accent)' : 'var(--text-primary)',
              }}
            >
              <option value="">Sin agrupar</option>
              {groupByOptions.map((g) => (
                <option key={g.id} value={g.id}>
                  Agrupar: {g.label}
                </option>
              ))}
            </select>
          </div>
        )}

        {enableColumnPicker && (
          <div className="relative shrink-0">
            <button
              ref={colBtnRef}
              type="button"
              onClick={() => {
                if (!colPickerOpen && colBtnRef.current) {
                  const rect = colBtnRef.current.getBoundingClientRect();
                  const popW = 240;
                  const left = Math.max(8, Math.min(rect.right - popW, window.innerWidth - popW - 8));
                  const top = Math.min(rect.bottom + 8, Math.max(8, window.innerHeight - 320));
                  setColPickerPos({ top, left });
                }
                setColPickerOpen((v) => !v);
              }}
              className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-xl text-xs font-medium border cursor-pointer hover:border-[var(--border-strong)] transition-colors"
              style={{
                borderColor: colPickerOpen ? 'var(--brand-accent)' : 'var(--border-subtle)',
                backgroundColor: colPickerOpen ? 'var(--md3-accent-container)' : 'var(--bg-canvas)',
                color: colPickerOpen ? 'var(--brand-accent)' : 'var(--text-primary)',
              }}
            >
              <Columns3 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Columnas</span>
              <span
                className="px-1.5 py-0.2 rounded-full text-[10px] font-semibold tabular-nums"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--text-muted)',
                }}
              >
                {visibleColumns.length}
              </span>
            </button>

            {colPickerOpen &&
              typeof document !== 'undefined' &&
              createPortal(
                <>
                  <div className="fixed inset-0 z-[9990]" onClick={() => setColPickerOpen(false)} />
                  <div
                    className="fixed z-[9995] w-60 rounded-2xl border p-2 shadow-xl space-y-1"
                    style={{
                      top: colPickerPos.top,
                      left: colPickerPos.left,
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-surface)',
                      boxShadow: 'var(--md3-elevation-3)',
                    }}
                  >
                    <div className="flex items-center justify-between px-2 py-1">
                      <span className="text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>
                        Columnas visibles
                      </span>
                      <button
                        type="button"
                        onClick={() => setHiddenCols(defaultHiddenKeys)}
                        className="text-[10.5px] font-semibold cursor-pointer hover:underline"
                        style={{ color: 'var(--brand-accent)' }}
                      >
                        Restaurar
                      </button>
                    </div>
                    <div className="max-h-64 overflow-y-auto space-y-0.5">
                      {columns.map((c) => {
                        const visible = c.locked || !hiddenCols.includes(c.key);
                        return (
                          <button
                            key={c.key}
                            type="button"
                            disabled={c.locked}
                            onClick={() => !c.locked && toggleColumn(c.key)}
                            className="w-full px-2.5 py-1.5 rounded-xl text-xs flex items-center justify-between gap-2 hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer disabled:opacity-50"
                          >
                            <span className="truncate font-medium">{c.label}</span>
                            <span
                              className="w-4 h-4 rounded-md border flex items-center justify-center shrink-0"
                              style={{
                                borderColor: visible ? 'var(--brand-accent)' : 'var(--border-strong)',
                                backgroundColor: visible ? 'var(--brand-accent)' : 'transparent',
                                color: '#FFFFFF',
                              }}
                            >
                              {visible && <Check className="w-3 h-3" />}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </>,
                document.body,
              )}
          </div>
        )}

        {showCsv && (
          <button
            type="button"
            onClick={exportCsv}
            title="Exportar a CSV"
            className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-xl text-xs font-medium border cursor-pointer hover:border-[var(--border-strong)] transition-colors shrink-0"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-canvas)',
              color: 'var(--text-muted)',
            }}
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">CSV</span>
          </button>
        )}

        {toolbarAction && <div className="shrink-0">{toolbarAction}</div>}
      </div>

      {/* Desktop table with safe horizontal scroll fallback on medium viewports */}
      <div ref={tableScrollRef} className="hidden md:block w-full overflow-x-auto">
        {loading ? (
          <div className="px-5 py-4 space-y-2.5">
            {[1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="h-14 rounded-xl animate-pulse"
                style={{ backgroundColor: 'var(--bg-subtle)' }}
              />
            ))}
          </div>
        ) : paged.length === 0 ? (
          <div className="py-14 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
            {emptyMessage}
          </div>
        ) : (
          <table className={`w-full text-left ${isBordered ? 'border-collapse' : ''}`}>
            <thead>
              <tr
                style={{
                  backgroundColor: isAccentHeader ? 'var(--brand-accent)' : 'transparent',
                }}
              >
                {selectable && (
                  <th className="w-10 pl-4 pr-1 py-3 align-middle">
                    <button
                      type="button"
                      onClick={toggleAllPage}
                      aria-label="Seleccionar todos en esta página"
                      className="w-4 h-4 rounded-md border flex items-center justify-center cursor-pointer transition-colors"
                      style={{
                        borderColor: allPageSelected ? 'var(--brand-accent)' : 'var(--border-strong)',
                        backgroundColor: allPageSelected ? 'var(--brand-accent)' : 'transparent',
                        color: '#FFFFFF',
                      }}
                    >
                      {allPageSelected && <Check className="w-3 h-3" />}
                    </button>
                  </th>
                )}
                {renderExpandedRow && <th className="w-9 px-1 py-3" />}
                {visibleColumns.map((col) => (
                  <th
                    key={col.key}
                    aria-sort={
                      col.sortable
                        ? sortKey === col.key
                          ? sortDir === 'asc'
                            ? 'ascending'
                            : 'descending'
                          : 'none'
                        : undefined
                    }
                    className={`${isCompact ? 'px-3.5 py-2' : 'px-4 py-3'} text-xs font-medium select-none whitespace-nowrap ${getAlignClass(col)} ${
                      isBordered
                        ? 'border-b border-r last:border-r-0 border-[var(--border-subtle)]'
                        : ''
                    }`}
                    style={{
                      color: isAccentHeader ? '#FFFFFF' : 'var(--text-muted)',
                    }}
                  >
                    {col.sortable ? (
                      <button
                        type="button"
                        onClick={() => toggleSort(col.key)}
                        className={`inline-flex items-center gap-1 cursor-pointer hover:opacity-80 ${
                          col.align === 'right' ? 'flex-row-reverse' : ''
                        }`}
                      >
                        {col.label}
                        <ArrowUpDown className="w-3 h-3 opacity-60" />
                      </button>
                    ) : (
                      col.label
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(groupedPage ?? [['', paged]]).map(([groupLabel, groupRows]) => {
                const isGroupCollapsed = Boolean(groupLabel && collapsedGroups[groupLabel]);
                return (
                  <Fragment key={groupLabel || 'all'}>
                    {groupLabel && (
                      <tr
                        className="border-y"
                        style={{
                          borderColor: 'var(--border-subtle)',
                          backgroundColor: 'var(--bg-canvas)',
                        }}
                      >
                        <td colSpan={totalColSpan} className="px-4 py-2">
                          <button
                            type="button"
                            onClick={() =>
                              setCollapsedGroups((p) => ({ ...p, [groupLabel]: !p[groupLabel] }))
                            }
                            className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            {isGroupCollapsed ? (
                              <ChevronRight className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" />
                            )}
                            <span>{groupLabel}</span>
                            <span
                              className="px-2 py-0.5 rounded-full text-[10px] font-semibold tabular-nums"
                              style={{
                                backgroundColor: 'var(--md3-accent-container)',
                                color: 'var(--brand-accent)',
                              }}
                            >
                              {groupRows.length}
                            </span>
                          </button>
                        </td>
                      </tr>
                    )}
                    {!isGroupCollapsed &&
                      groupRows.map((row, idx) => {
                        const isZebra = idx % 2 === 1;
                        const isRowExpanded = Boolean(expandedIds[row.id]);
                        const isSelected = Boolean(selectedIds[row.id]);
                        return (
                          <Fragment key={row.id}>
                            <tr
                              className={`transition-colors duration-150 hover:bg-[color-mix(in_srgb,var(--brand-accent)_6%,var(--bg-subtle))] ${
                                isBordered ? 'border-b border-[var(--border-subtle)]' : ''
                              }`}
                              style={{
                                backgroundColor: isSelected
                                  ? 'color-mix(in srgb, var(--brand-accent) 9%, var(--bg-surface))'
                                  : isZebra
                                    ? 'color-mix(in srgb, var(--bg-subtle) 68%, transparent)'
                                    : 'transparent',
                              }}
                            >
                              {selectable && (
                                <td className="w-10 pl-4 pr-1 py-3 align-middle">
                                  <button
                                    type="button"
                                    onClick={() => toggleSelectRow(row.id)}
                                    aria-label="Seleccionar fila"
                                    className="w-4 h-4 rounded-md border flex items-center justify-center cursor-pointer transition-colors"
                                    style={{
                                      borderColor: isSelected
                                        ? 'var(--brand-accent)'
                                        : 'var(--border-strong)',
                                      backgroundColor: isSelected
                                        ? 'var(--brand-accent)'
                                        : 'transparent',
                                      color: '#FFFFFF',
                                    }}
                                  >
                                    {isSelected && <Check className="w-3 h-3" />}
                                  </button>
                                </td>
                              )}
                              {renderExpandedRow && (
                                <td className="w-9 px-1 py-3 align-middle">
                                  <button
                                    type="button"
                                    onClick={() => toggleRowExpand(row.id)}
                                    aria-label={isRowExpanded ? 'Contraer detalles' : 'Expandir detalles'}
                                    className="w-7 h-7 rounded-full inline-flex items-center justify-center cursor-pointer hover:bg-[var(--bg-subtle)] transition-colors"
                                    style={{
                                      color: isRowExpanded
                                        ? 'var(--brand-accent)'
                                        : 'var(--text-muted)',
                                    }}
                                  >
                                    {isRowExpanded ? (
                                      <ChevronDown className="w-4 h-4" />
                                    ) : (
                                      <ChevronRight className="w-4 h-4" />
                                    )}
                                  </button>
                                </td>
                              )}
                              {visibleColumns.map((col) => (
                                <td
                                  key={col.key}
                                  className={`${cellPad} break-words align-middle ${getAlignClass(col)} ${
                                    isBordered
                                      ? 'border-r last:border-r-0 border-[var(--border-subtle)]'
                                      : ''
                                  }`}
                                >
                                  {renderCell(row, col)}
                                </td>
                              ))}
                            </tr>
                            {renderExpandedRow && isRowExpanded && (
                              <tr style={{ backgroundColor: 'var(--bg-canvas)' }}>
                                <td
                                  colSpan={totalColSpan}
                                  className="p-0 border-y align-top"
                                  style={{ borderColor: 'var(--border-subtle)' }}
                                >
                                  <div
                                    className="sticky left-0 px-5 py-4 box-border"
                                    style={{
                                      width: tableViewportWidth > 0 ? `${tableViewportWidth}px` : '100%',
                                      maxWidth: tableViewportWidth > 0 ? `${tableViewportWidth}px` : '100%',
                                    }}
                                  >
                                    {renderExpandedRow(row)}
                                  </div>
                                </td>
                              </tr>
                            )}
                          </Fragment>
                        );
                      })}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Mobile / Tablet Material Design 3 Expressive responsive cards */}
      <div className="md:hidden px-3.5 pb-3.5 space-y-3">
        {!loading && paged.length > 0 && (() => {
          const anyExpanded = paged.some((r) => Boolean(expandedIds[r.id]));
          return (
            <div className="flex items-center justify-between gap-2 pt-0.5">
              {selectable ? (
                <button
                  type="button"
                  onClick={toggleAllPage}
                  className="h-9 px-3 rounded-full border text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition-all active:scale-95"
                  style={{
                    borderColor: allPageSelected ? 'var(--brand-accent)' : 'var(--border-subtle)',
                    backgroundColor: allPageSelected
                      ? 'var(--md3-accent-container)'
                      : 'var(--bg-surface)',
                    color: allPageSelected ? 'var(--brand-accent)' : 'var(--text-primary)',
                  }}
                >
                  <span
                    className="w-4 h-4 rounded-md border inline-flex items-center justify-center shrink-0"
                    style={{
                      borderColor: allPageSelected ? 'var(--brand-accent)' : 'var(--border-strong)',
                      backgroundColor: allPageSelected ? 'var(--brand-accent)' : 'transparent',
                      color: '#FFFFFF',
                    }}
                  >
                    {allPageSelected && <Check className="w-3 h-3" />}
                  </span>
                  <span>{allPageSelected ? 'Deseleccionar' : 'Seleccionar página'}</span>
                </button>
              ) : (
                <span className="text-[11px] font-medium px-1" style={{ color: 'var(--text-muted)' }}>
                  {paged.length} registro{paged.length === 1 ? '' : 's'}
                </span>
              )}

              <button
                type="button"
                onClick={() => {
                  if (anyExpanded) {
                    setExpandedIds({});
                  } else {
                    const next: Record<string, boolean> = {};
                    for (const r of paged) next[r.id] = true;
                    setExpandedIds(next);
                  }
                }}
                className="h-9 px-3 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-all active:scale-95"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--text-muted)',
                }}
              >
                {anyExpanded ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
                <span>{anyExpanded ? 'Contraer' : 'Expandir todo'}</span>
              </button>
            </div>
          );
        })()}

        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-28 rounded-[24px] animate-pulse"
                style={{ backgroundColor: 'var(--bg-subtle)' }}
              />
            ))}
          </div>
        ) : paged.length === 0 ? (
          <div
            className="py-12 px-5 rounded-[24px] border border-dashed text-center text-sm"
            style={{ borderColor: 'var(--border-strong)', color: 'var(--text-muted)' }}
          >
            {emptyMessage}
          </div>
        ) : (
          paged.map((row) => {
            const primaryCol = visibleColumns[0];
            const restCols = visibleColumns.slice(1);
            const actionsCol = restCols.find((c) => c.key === 'actions' || c.key === 'acciones');
            const detailCols = restCols.filter((c) => c !== actionsCol);
            const statusCol = detailCols.find((c) =>
              /status|estado/i.test(`${c.key} ${c.label}`),
            );
            const collapsibleCols = detailCols.filter((c) => c !== statusCol);
            const quickPreviewCols = collapsibleCols.slice(0, 2);
            const bodyCols = collapsibleCols.slice(2);
            const hasCollapsible =
              bodyCols.length > 0 || Boolean(renderExpandedRow) || Boolean(actionsCol);
            const isOpen = Boolean(expandedIds[row.id]);
            const isSelected = Boolean(selectedIds[row.id]);

            // Keep unused props referenced cleanly without lint warnings
            void mobileVisibleFields;
            void mobileAutoCollapse;
            void mobileLayout;

            return (
              <article
                key={row.id}
                className="rounded-[24px] border transition-all overflow-hidden"
                style={{
                  backgroundColor: isSelected
                    ? 'color-mix(in srgb, var(--brand-accent) 7%, var(--bg-surface))'
                    : 'var(--bg-surface)',
                  borderColor: isSelected
                    ? 'var(--brand-accent)'
                    : isOpen
                      ? 'color-mix(in srgb, var(--brand-accent) 40%, var(--border-subtle))'
                      : 'var(--border-subtle)',
                  boxShadow: isOpen || isSelected ? 'var(--md3-elevation-2)' : 'var(--md3-elevation-1)',
                }}
              >
                <div className="flex items-stretch">
                  {selectable && (
                    <button
                      type="button"
                      onClick={() => toggleSelectRow(row.id)}
                      aria-label="Seleccionar fila"
                      aria-pressed={isSelected}
                      className="w-12 flex items-center justify-center shrink-0 cursor-pointer transition-colors hover:bg-[var(--bg-subtle)]/60"
                    >
                      <span
                        className="w-5 h-5 rounded-md border-2 flex items-center justify-center transition-all"
                        style={{
                          borderColor: isSelected ? 'var(--brand-accent)' : 'var(--border-strong)',
                          backgroundColor: isSelected ? 'var(--brand-accent)' : 'transparent',
                          color: '#FFFFFF',
                        }}
                      >
                        {isSelected && <Check className="w-3.5 h-3.5" />}
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => hasCollapsible && toggleRowExpand(row.id)}
                    aria-expanded={isOpen}
                    className={`flex-1 min-w-0 ${selectable ? 'pr-4 pl-1' : 'px-4'} py-3.5 flex items-start justify-between gap-3 text-left cursor-pointer transition-colors hover:bg-[var(--bg-subtle)]/35`}
                  >
                    <div className="min-w-0 flex-1 space-y-2">
                      {primaryCol && (
                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className="text-[10px] font-bold uppercase tracking-wider leading-none truncate"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              {primaryCol.label}
                            </span>
                            {statusCol && (
                              <span className="shrink-0 text-[11px]">
                                {renderCell(row, statusCol)}
                              </span>
                            )}
                          </div>
                          <div className="text-[15px] font-semibold break-words leading-snug">
                            {renderCell(row, primaryCol)}
                          </div>
                        </div>
                      )}

                      {/* Quick-glance MD3 tonal summary chips (always visible without expanding) */}
                      {quickPreviewCols.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          {quickPreviewCols.map((col) => (
                            <div
                              key={col.key}
                              className="max-w-full inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] min-w-0"
                              style={{
                                backgroundColor: 'var(--bg-subtle)',
                                color: 'var(--text-primary)',
                              }}
                            >
                              <span
                                className="text-[10px] font-semibold uppercase tracking-wide shrink-0"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                {col.label}:
                              </span>
                              <span className="font-medium truncate">
                                {renderCell(row, col)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {hasCollapsible && (
                      <span
                        className="w-9 h-9 rounded-full inline-flex items-center justify-center shrink-0 mt-0.5 transition-all"
                        style={{
                          backgroundColor: isOpen
                            ? 'var(--md3-accent-container)'
                            : 'var(--bg-subtle)',
                          color: isOpen ? 'var(--brand-accent)' : 'var(--text-muted)',
                        }}
                      >
                        <ChevronDown
                          className={`w-4 h-4 transition-transform duration-200 ${
                            isOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </span>
                    )}
                  </button>
                </div>

                {isOpen && (bodyCols.length > 0 || actionsCol || renderExpandedRow) && (
                  <div
                    className="border-t"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-surface)',
                    }}
                  >
                    {bodyCols.length > 0 && (
                      <div className="p-3.5 grid grid-cols-2 gap-2.5">
                        {bodyCols.map((col) => (
                          <div
                            key={col.key}
                            className="min-w-0 rounded-2xl px-3 py-2"
                            style={{ backgroundColor: 'var(--bg-canvas)' }}
                          >
                            <div
                              className="text-[10px] font-bold uppercase tracking-wider leading-tight mb-0.5 truncate"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              {col.label}
                            </div>
                            <div className="text-xs font-medium break-words leading-snug">
                              {renderCell(row, col)}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {renderExpandedRow && (
                      <div
                        className="px-3.5 py-3 border-t"
                        style={{
                          borderColor: 'var(--border-subtle)',
                          backgroundColor: 'var(--bg-canvas)',
                        }}
                      >
                        {renderExpandedRow(row)}
                      </div>
                    )}

                    {actionsCol && (
                      <div
                        className="px-3.5 py-2.5 border-t flex flex-wrap items-center justify-end gap-2"
                        style={{
                          borderColor: 'var(--border-subtle)',
                          backgroundColor: 'color-mix(in srgb, var(--bg-subtle) 55%, var(--bg-surface))',
                        }}
                      >
                        {renderCell(row, actionsCol)}
                      </div>
                    )}
                  </div>
                )}
              </article>
            );
          })
        )}
      </div>

      {/* Summary Footer (e.g. totals, active counts) */}
      {summaryFooter && !loading && filtered.length > 0 && (
        <div
          className="px-4 sm:px-5 py-2.5 border-t text-xs flex flex-wrap items-center justify-between gap-2"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--bg-canvas)',
            color: 'var(--text-muted)',
          }}
        >
          {summaryFooter(filtered)}
        </div>
      )}

      {/* Floating Bulk Actions Pill Bar */}
      {selectable && selectedRows.length > 0 && renderBulkActions && (
        <div
          className="px-4 py-3 border-t flex flex-wrap items-center justify-between gap-2.5"
          style={{
            borderColor: 'color-mix(in srgb, var(--brand-accent) 28%, var(--border-subtle))',
            backgroundColor: 'var(--md3-accent-container)',
          }}
        >
          <div className="flex items-center gap-2 text-xs font-semibold" style={{ color: 'var(--brand-accent)' }}>
            <span>{selectedRows.length} seleccionado{selectedRows.length === 1 ? '' : 's'}</span>
            <button
              type="button"
              onClick={clearSelection}
              className="w-7 h-7 rounded-full inline-flex items-center justify-center hover:bg-black/10 cursor-pointer"
              title="Limpiar selección"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {renderBulkActions(selectedRows, clearSelection)}
          </div>
        </div>
      )}

      {/* Modern Numbered Pagination Footer */}
      <div
        className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-5 py-3.5 border-t text-xs"
        style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
      >
        <div className="flex items-center gap-3">
          <span className="tabular-nums font-medium">
            {filtered.length === 0
              ? 'Mostrando 0 de 0'
              : `Mostrando ${rangeStart}–${rangeEnd} de ${filtered.length}`}
          </span>
          {pageSizeOptions && pageSizeOptions.length > 0 && (
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              aria-label="Filas por página"
              className="ui-select h-8 px-2.5 text-[11px] rounded-full border cursor-pointer"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-canvas)',
                color: 'var(--text-primary)',
              }}
            >
              {pageSizeOptions.map((n) => (
                <option key={n} value={n}>
                  {n} / pág
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="h-9 w-9 inline-flex items-center justify-center rounded-full disabled:opacity-35 cursor-pointer hover:bg-[var(--bg-subtle)] transition-colors"
            aria-label="Página anterior"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          {pageNumbers.map((item, idx) =>
            item === 'ellipsis' ? (
              <span
                key={`ellipsis-${idx}`}
                className="h-8 min-w-[24px] inline-flex items-center justify-center select-none text-xs"
                style={{ color: 'var(--text-muted)' }}
              >
                …
              </span>
            ) : (
              <button
                key={item}
                type="button"
                onClick={() => setPage(item)}
                aria-current={item === safePage ? 'page' : undefined}
                className="h-8 min-w-[32px] px-2 inline-flex items-center justify-center rounded-xl text-xs font-semibold tabular-nums cursor-pointer transition-all"
                style={
                  item === safePage
                    ? {
                        backgroundColor: 'var(--brand-primary)',
                        color: 'var(--brand-primary-foreground)',
                        boxShadow: 'var(--md3-elevation-1)',
                      }
                    : {
                        color: 'var(--text-primary)',
                      }
                }
              >
                {item}
              </button>
            ),
          )}

          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="h-8 w-8 inline-flex items-center justify-center rounded-xl disabled:opacity-35 cursor-pointer hover:bg-[var(--bg-subtle)] transition-colors"
            aria-label="Página siguiente"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

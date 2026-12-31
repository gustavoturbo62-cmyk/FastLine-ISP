import { useEffect, useMemo, useRef, useState, type ComponentType } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Boxes,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Loader2,
  Receipt,
  Search,
  Users,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api.js';

interface NavEntry {
  to: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
}

interface SearchResultGroup {
  key: string;
  label: string;
  items: Array<{
    id: string;
    title: string;
    subtitle?: string;
    to: string;
    icon: ComponentType<{ className?: string }>;
  }>;
}

export function MobileAjaxSearchDock({ navItems }: { navItems: NavEntry[] }) {
  const navigate = useNavigate();
  const location = useLocation();
  const inputRef = useRef<HTMLInputElement>(null);

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [remoteGroups, setRemoteGroups] = useState<SearchResultGroup[]>([]);

  // Collapse search drawer whenever route changes
  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  // Focus input when opened & support Escape to close
  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => inputRef.current?.focus(), 60);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  // Instant module matches
  const moduleMatches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return navItems.slice(0, 6);
    return navItems.filter((item) => item.label.toLowerCase().includes(q)).slice(0, 6);
  }, [navItems, query]);

  // Debounced AJAX search across core modules
  useEffect(() => {
    if (!open) return;
    const q = query.trim();
    if (q.length < 2) {
      setRemoteGroups([]);
      setLoading(false);
      return;
    }

    let cancelled = false;
    const controller = new AbortController();
    setLoading(true);

    const timer = window.setTimeout(() => {
      const encoded = encodeURIComponent(q);
      void Promise.allSettled([
        apiFetch<{ items?: Array<{ id: string; fullName?: string; documentNumber?: string; code?: string }> }>(
          `/admin/api/v1/customers?q=${encoded}&pageSize=4`,
          { signal: controller.signal },
        ),
        apiFetch<{ items?: Array<{ id: string; name?: string; code?: string; stock?: number; unit?: string }> }>(
          `/admin/api/v1/inventory/products?q=${encoded}&pageSize=4`,
          { signal: controller.signal },
        ),
        apiFetch<{ items?: Array<{ id: string; code?: string; clientName?: string; status?: string }> }>(
          `/admin/api/v1/installations?q=${encoded}&pageSize=4`,
          { signal: controller.signal },
        ),
        apiFetch<{ items?: Array<{ id: string; number?: string; customerName?: string; total?: number }> }>(
          `/admin/api/v1/receipts?q=${encoded}&pageSize=4`,
          { signal: controller.signal },
        ),
      ])
        .then(([custRes, prodRes, instRes, recRes]) => {
          if (cancelled) return;
          const groups: SearchResultGroup[] = [];

          if (custRes.status === 'fulfilled' && custRes.value.ok) {
            const items = custRes.value.data?.items ?? [];
            if (items.length > 0) {
              groups.push({
                key: 'customers',
                label: 'Clientes',
                items: items.map((c) => ({
                  id: c.id,
                  title: c.fullName || 'Cliente',
                  subtitle: [c.documentNumber, c.code].filter(Boolean).join(' · ') || undefined,
                  to: '/customers',
                  icon: Users,
                })),
              });
            }
          }

          if (prodRes.status === 'fulfilled' && prodRes.value.ok) {
            const items = prodRes.value.data?.items ?? [];
            if (items.length > 0) {
              groups.push({
                key: 'inventory',
                label: 'Inventario',
                items: items.map((p) => ({
                  id: p.id,
                  title: p.name || 'Producto',
                  subtitle: [p.code, p.stock !== undefined ? `${p.stock} ${p.unit || ''}`.trim() : '']
                    .filter(Boolean)
                    .join(' · '),
                  to: '/inventory',
                  icon: Boxes,
                })),
              });
            }
          }

          if (instRes.status === 'fulfilled' && instRes.value.ok) {
            const items = instRes.value.data?.items ?? [];
            if (items.length > 0) {
              groups.push({
                key: 'installations',
                label: 'Actas de instalación',
                items: items.map((a) => ({
                  id: a.id,
                  title: a.code || 'Acta',
                  subtitle: [a.clientName, a.status].filter(Boolean).join(' · ') || undefined,
                  to: `/installations/${a.id}`,
                  icon: ClipboardCheck,
                })),
              });
            }
          }

          if (recRes.status === 'fulfilled' && recRes.value.ok) {
            const items = recRes.value.data?.items ?? [];
            if (items.length > 0) {
              groups.push({
                key: 'receipts',
                label: 'Recibos',
                items: items.map((r) => ({
                  id: r.id,
                  title: r.number || 'Recibo',
                  subtitle: r.customerName || undefined,
                  to: '/receipts',
                  icon: Receipt,
                })),
              });
            }
          }

          setRemoteGroups(groups);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [open, query]);

  const handleGo = (to: string) => {
    setOpen(false);
    setQuery('');
    navigate(to);
  };

  return (
    <div className="md:hidden">
      {/* Backdrop when expanded */}
      {open && (
        <div
          aria-hidden="true"
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-30 bg-black/25 backdrop-blur-[2px] transition-opacity"
        />
      )}

      {/* Docked Collapsible Upward Search Panel */}
      <div
        className={`fixed inset-x-0 px-3 pointer-events-none ${open ? 'z-50' : 'z-30'}`}
        style={{
          bottom: open
            ? 'calc(16px + env(safe-area-inset-bottom, 0px))'
            : 'calc(84px + env(safe-area-inset-bottom, 0px))',
        }}
      >
        <div
          className="pointer-events-auto mx-auto w-full max-w-lg rounded-[24px] border overflow-hidden transition-all duration-200"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'color-mix(in srgb, var(--bg-surface) 96%, transparent)',
            backdropFilter: 'blur(16px)',
            boxShadow: open
              ? '0 -12px 36px -12px rgba(15, 23, 42, 0.25)'
              : '0 4px 16px -6px rgba(15, 23, 42, 0.14)',
          }}
        >
          {/* Expandable Results Area (opens upward above the input) */}
          {open && (
            <div
              className="max-h-[48dvh] overflow-y-auto px-3 pt-3 pb-2 space-y-3 border-b"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              {/* Module Quick-Jump */}
              {moduleMatches.length > 0 && (
                <div className="space-y-1.5">
                  <div
                    className="px-2 text-[10px] font-semibold uppercase tracking-wider"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    Módulos
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {moduleMatches.map((item) => {
                      const Icon = item.icon;
                      return (
                        <button
                          key={item.to}
                          type="button"
                          onClick={() => handleGo(item.to)}
                          className="h-10 px-3 rounded-2xl border flex items-center gap-2 text-xs font-medium text-left cursor-pointer active:scale-[0.98] transition-all"
                          style={{
                            borderColor: 'var(--border-subtle)',
                            backgroundColor: 'var(--bg-canvas)',
                            color: 'var(--text-primary)',
                          }}
                        >
                          <Icon className="w-3.5 h-3.5 shrink-0 opacity-75" />
                          <span className="truncate">{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* AJAX Search Loading */}
              {loading && (
                <div
                  className="py-4 flex items-center justify-center gap-2 text-xs"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Buscando...</span>
                </div>
              )}

              {/* AJAX Results */}
              {!loading &&
                remoteGroups.map((group) => (
                  <div key={group.key} className="space-y-1">
                    <div
                      className="px-2 text-[10px] font-semibold uppercase tracking-wider"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {group.label}
                    </div>
                    <div className="space-y-1">
                      {group.items.map((item) => {
                        const Icon = item.icon;
                        return (
                          <button
                            key={`${group.key}-${item.id}`}
                            type="button"
                            onClick={() => handleGo(item.to)}
                            className="w-full px-3 py-2.5 rounded-2xl flex items-center gap-2.5 text-left cursor-pointer transition-colors hover:bg-[var(--bg-subtle)]"
                          >
                            <span
                              className="w-8 h-8 rounded-xl inline-flex items-center justify-center shrink-0"
                              style={{
                                backgroundColor: 'var(--md3-accent-container)',
                                color: 'var(--brand-accent)',
                              }}
                            >
                              <Icon className="w-3.5 h-3.5" />
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-semibold truncate">{item.title}</div>
                              {item.subtitle && (
                                <div
                                  className="text-[10px] truncate"
                                  style={{ color: 'var(--text-muted)' }}
                                >
                                  {item.subtitle}
                                </div>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}

              {!loading && query.trim().length >= 2 && remoteGroups.length === 0 && moduleMatches.length === 0 && (
                <div className="py-5 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                  Sin resultados para «{query.trim()}».
                </div>
              )}
            </div>
          )}

          {/* Compact Search Bar / Toggle Trigger */}
          <div className="px-3 py-2 flex items-center gap-2">
            {open ? (
              <div className="relative flex-1 min-w-0 flex items-center">
                <Search
                  className="w-4 h-4 absolute left-3 pointer-events-none"
                  style={{ color: 'var(--brand-accent)' }}
                />
                <input
                  ref={inputRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Buscar clientes, productos, actas..."
                  className="w-full h-9 pl-9 pr-8 rounded-full text-xs outline-none"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    color: 'var(--text-primary)',
                  }}
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    aria-label="Limpiar búsqueda"
                    className="w-7 h-7 rounded-full inline-flex items-center justify-center absolute right-1 cursor-pointer"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setOpen(true)}
                className="flex-1 h-9 px-3.5 rounded-full flex items-center gap-2 text-xs cursor-pointer transition-colors"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  color: 'var(--text-muted)',
                }}
              >
                <Search className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Buscar en FASTLINE...</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setOpen((prev) => !prev)}
              aria-label={open ? 'Colapsar buscador' : 'Expandir buscador'}
              className="w-9 h-9 rounded-full inline-flex items-center justify-center shrink-0 cursor-pointer"
              style={{
                backgroundColor: open ? 'var(--md3-accent-container)' : 'var(--bg-subtle)',
                color: open ? 'var(--brand-accent)' : 'var(--text-primary)',
              }}
            >
              {open ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

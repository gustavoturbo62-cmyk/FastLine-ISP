import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowLeftRight,
  Box,
  Layers,
  Package,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { apiFetch, getAccessToken, isSseSupported } from '../lib/api.js';
import { useAuth } from '../providers/AuthProvider.js';
import { useToast } from '../providers/GlobalToastProvider.js';
import { GlobalInputField } from '../components/GlobalInputField.js';
import { GlobalNumberField } from '../components/GlobalNumberField.js';
import { GlobalContentModal } from '../components/GlobalContentModal.js';

interface BackpackAlert {
  severity: 'danger' | 'warning';
  label: string;
}

interface BackpackEntry {
  key: string;
  productId: string;
  code: string;
  barcode: string;
  name: string;
  productType: 'SIMPLE' | 'BULK' | 'EPP';
  category: string;
  unit: string;
  currency: string;
  unitCost: number;
  variantName: string;
  serialMac: string;
  quantity: number;
  totalValue: number;
  photo: string | null;
  assignedAt: string;
  alerts: BackpackAlert[];
}

interface BackpackUserSummary {
  userId: string;
  name: string;
  email: string;
  role: string;
  avatarUrl: string | null;
  isActive: boolean;
  totalItems: number;
  totalUnits: number;
  totalValue: number;
  alertsCount: number;
  dangerAlertsCount: number;
  countsByType: { SIMPLE: number; BULK: number; EPP: number };
  items: BackpackEntry[];
}

function formatMoney(v: number | null | undefined) {
  const num = Number(v);
  const safe = Number.isFinite(num) ? num : 0;
  return `S/ ${safe.toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function getInitials(name: string) {
  const parts = (name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'US';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

const TYPE_META = {
  SIMPLE: {
    label: 'Simple',
    subtitle: 'Routers, ONUs, switches y equipos unitarios',
    color: 'var(--brand-accent)',
    bg: 'var(--md3-accent-container)',
    icon: Box,
  },
  BULK: {
    label: 'A Granel',
    subtitle: 'Cables, conectores, precintos y consumibles por metro o unidad',
    color: '#7c3aed',
    bg: 'color-mix(in srgb, #7c3aed 12%, transparent)',
    icon: Layers,
  },
  EPP: {
    label: 'EPP / Seg.',
    subtitle: 'Equipos de protección personal y seguridad con control de vida útil',
    color: '#d97706',
    bg: 'color-mix(in srgb, #d97706 14%, transparent)',
    icon: ShieldCheck,
  },
} as const;

export function BackpackPage() {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [backpacks, setBackpacks] = useState<BackpackUserSummary[]>([]);
  const [canViewAll, setCanViewAll] = useState(false);
  const [canAssign, setCanAssign] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState<string>('');
  const [userSearch, setUserSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'SIMPLE' | 'BULK' | 'EPP'>('ALL');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Action modal (return / unassign / transfer / request more)
  const [actionModal, setActionModal] = useState<{
    mode: 'return_request' | 'unassign' | 'transfer' | 'request_more';
    owner: BackpackUserSummary;
    item: BackpackEntry;
  } | null>(null);
  const [actionQty, setActionQty] = useState(1);
  const [actionCondition, setActionCondition] = useState<'BUENO' | 'DANADO' | 'EXTRAVIADO'>('BUENO');
  const [actionToUserId, setActionToUserId] = useState('');
  const [actionNotes, setActionNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadBackpacks = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await apiFetch<{
        canViewAll: boolean;
        canAssign: boolean;
        backpacks: BackpackUserSummary[];
      }>('/admin/api/v1/inventory/backpack');
      if (res.ok) {
        setCanViewAll(res.data.canViewAll);
        setCanAssign(res.data.canAssign);
        setBackpacks(res.data.backpacks);
        setSelectedUserId((prev) => {
          if (prev && res.data.backpacks.some((b) => b.userId === prev)) return prev;
          return res.data.canViewAll ? '' : res.data.backpacks[0]?.userId || '';
        });
      } else if (!silent && res.error.code !== 'ABORTED') {
        showToast({
          variant: 'error',
          title: 'No se pudo cargar mochilas',
          description: res.error.message,
        });
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadBackpacks();
  }, [loadBackpacks]);

  // Real-time SSE updates on VPS; skipped on cPanel/LiteSpeed HTTP/1.1 to avoid connection exhaustion
  useEffect(() => {
    let closed = false;
    let sseEnabled = false;
    let es: EventSource | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    let attempt = 0;

    const cleanupStream = () => {
      if (retryTimer) {
        clearTimeout(retryTimer);
        retryTimer = null;
      }
      if (es) {
        es.removeEventListener('backpack-updated', onUpdate);
        es.close();
        es = null;
      }
    };

    const onUpdate = () => void loadBackpacks(true);

    const connect = () => {
      if (!sseEnabled || closed || document.visibilityState === 'hidden') return;
      const token = getAccessToken();
      if (!token) return;
      cleanupStream();
      es = new EventSource(`/admin/api/v1/inventory/backpack/stream?token=${encodeURIComponent(token)}`);
      es.addEventListener('connected', () => {
        attempt = 0;
      });
      es.addEventListener('backpack-updated', onUpdate);
      es.onerror = () => {
        const permanentlyClosed = es?.readyState === EventSource.CLOSED;
        cleanupStream();
        if (permanentlyClosed || closed || attempt >= 5) return;
        const delay = Math.min(30_000, 3_000 * 2 ** attempt);
        attempt += 1;
        retryTimer = setTimeout(connect, delay);
      };
    };

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') cleanupStream();
      else {
        attempt = 0;
        connect();
      }
    };

    void isSseSupported().then((supported) => {
      if (closed) return;
      sseEnabled = supported;
      if (supported) {
        connect();
      } else {
        pollTimer = setInterval(() => {
          if (document.visibilityState !== 'hidden') void loadBackpacks(true);
        }, 60_000);
      }
    });

    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      closed = true;
      if (pollTimer) clearInterval(pollTimer);
      document.removeEventListener('visibilitychange', onVisibility);
      cleanupStream();
    };
  }, [loadBackpacks]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return backpacks;
    return backpacks.filter(
      (b) =>
        b.name.toLowerCase().includes(q) ||
        b.role.toLowerCase().includes(q) ||
        b.email.toLowerCase().includes(q),
    );
  }, [backpacks, userSearch]);

  const activeBackpack = useMemo(() => {
    if (!selectedUserId) return canViewAll ? null : backpacks[0] || null;
    return backpacks.find((b) => b.userId === selectedUserId) || null;
  }, [backpacks, selectedUserId, canViewAll]);

  const filteredItems = useMemo(() => {
    if (!activeBackpack) return [];
    const q = search.trim().toLowerCase();
    return activeBackpack.items.filter((i) => {
      if (typeFilter !== 'ALL' && i.productType !== typeFilter) return false;
      if (!q) return true;
      return (
        i.name.toLowerCase().includes(q) ||
        i.code.toLowerCase().includes(q) ||
        i.serialMac.toLowerCase().includes(q) ||
        i.category.toLowerCase().includes(q)
      );
    });
  }, [activeBackpack, search, typeFilter]);

  const groupedSections = useMemo(() => {
    const order: Array<'SIMPLE' | 'BULK' | 'EPP'> = ['SIMPLE', 'BULK', 'EPP'];
    return order
      .map((type) => ({
        type,
        meta: TYPE_META[type],
        items: filteredItems.filter((i) => i.productType === type),
      }))
      .filter((section) => section.items.length > 0);
  }, [filteredItems]);

  async function handleManualRefresh() {
    setRefreshing(true);
    try {
      await loadBackpacks(true);
    } finally {
      setRefreshing(false);
    }
  }

  function openAction(
    mode: 'return_request' | 'unassign' | 'transfer' | 'request_more',
    owner: BackpackUserSummary,
    item: BackpackEntry,
  ) {
    setActionModal({ mode, owner, item });
    setActionQty(1);
    setActionCondition('BUENO');
    setActionToUserId(backpacks.find((b) => b.userId !== owner.userId)?.userId || '');
    setActionNotes('');
  }

  async function handleActionSubmit(e: FormEvent) {
    e.preventDefault();
    if (!actionModal) return;
    setSubmitting(true);
    try {
      const { mode, owner, item } = actionModal;
      let res;
      if (mode === 'unassign') {
        res = await apiFetch('/admin/api/v1/inventory/unassign', {
          method: 'POST',
          body: JSON.stringify({
            userId: owner.userId,
            productId: item.productId,
            quantity: actionQty,
            serialMac: item.serialMac,
            variantName: item.variantName,
            condition: actionCondition,
            notes: actionNotes,
          }),
        });
      } else if (mode === 'transfer') {
        res = await apiFetch('/admin/api/v1/inventory/transfer', {
          method: 'POST',
          body: JSON.stringify({
            fromUserId: owner.userId,
            toUserId: actionToUserId,
            productId: item.productId,
            quantity: actionQty,
            serialMac: item.serialMac,
            variantName: item.variantName,
            notes: actionNotes,
          }),
        });
      } else {
        res = await apiFetch('/admin/api/v1/inventory-requests', {
          method: 'POST',
          body: JSON.stringify({
            kind: mode === 'request_more' ? 'REQUEST_MORE' : 'RETURN_REQUEST',
            productId: item.productId,
            quantity: actionQty,
            serialMac: item.serialMac,
            variantName: item.variantName,
            condition: mode === 'return_request' ? actionCondition : undefined,
            notes: actionNotes,
          }),
        });
      }

      if (res.ok) {
        showToast({ variant: 'success', title: 'Operación registrada correctamente' });
        setActionModal(null);
        void loadBackpacks();
      } else {
        showToast({ variant: 'error', title: 'Error', description: res.error.message });
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className={`min-w-0 grid gap-5 items-start ${
        canViewAll ? 'grid-cols-1 lg:grid-cols-[296px_minmax(0,1fr)]' : 'grid-cols-1'
      }`}
    >
      {/* ==================== LEFT: USER LIST SIDEBAR (MD3) ==================== */}
      {canViewAll && (
        <aside
          className="rounded-[28px] border overflow-hidden lg:sticky lg:top-4 flex flex-col"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--bg-surface)',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          {/* Search + Refresh Header */}
          <div
            className="p-3.5 border-b flex items-center gap-2"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <div className="relative flex-1 min-w-0">
              <Search
                className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                style={{ color: 'var(--text-muted)' }}
              />
              <input
                type="text"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Buscar usuario o rol..."
                className="w-full h-10 pl-9 pr-3 rounded-full border text-xs outline-none transition-colors focus:border-[var(--brand-primary)]"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-canvas)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>
            <button
              type="button"
              onClick={() => void handleManualRefresh()}
              disabled={refreshing}
              title="Actualizar mochilas"
              aria-label="Actualizar mochilas"
              className="relative w-10 h-10 rounded-full border inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors hover:bg-[var(--bg-subtle)] disabled:opacity-60"
              style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
              <span
                aria-hidden="true"
                className="w-2.5 h-2.5 rounded-full absolute -top-0.5 -right-0.5 ring-2"
                style={{
                  backgroundColor: '#10b981',
                  boxShadow: '0 0 0 2px var(--bg-surface)',
                }}
              />
            </button>
          </div>

          {/* Scrollable Users List */}
          <div className="p-2 space-y-1 max-h-[calc(100dvh-210px)] overflow-y-auto">
            {loading ? (
              <div className="py-10 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                Cargando usuarios...
              </div>
            ) : filteredUsers.length === 0 ? (
              <div className="py-8 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                No se encontraron usuarios.
              </div>
            ) : (
              filteredUsers.map((b) => {
                const isSelected = activeBackpack?.userId === b.userId;
                return (
                  <button
                    key={b.userId}
                    type="button"
                    onClick={() => {
                      setSelectedUserId(b.userId);
                      setTypeFilter('ALL');
                    }}
                    className="w-full p-2.5 rounded-2xl flex items-center gap-3 text-left cursor-pointer transition-all"
                    style={{
                      backgroundColor: isSelected ? 'var(--md3-accent-container)' : 'transparent',
                      color: 'var(--text-primary)',
                    }}
                  >
                    {b.avatarUrl ? (
                      <img
                        src={b.avatarUrl}
                        alt=""
                        className="w-10 h-10 rounded-full object-cover shrink-0 border"
                        style={{ borderColor: 'var(--border-subtle)' }}
                      />
                    ) : (
                      <span
                        className="w-10 h-10 rounded-full inline-flex items-center justify-center text-xs font-bold shrink-0"
                        style={{
                          backgroundColor: isSelected ? 'var(--brand-primary)' : 'var(--bg-subtle)',
                          color: isSelected ? 'var(--brand-primary-foreground)' : 'var(--text-primary)',
                        }}
                      >
                        {getInitials(b.name)}
                      </span>
                    )}

                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold truncate">{b.name}</div>
                      <div
                        className="text-[10px] font-medium uppercase tracking-wide truncate mt-0.5 flex items-center gap-1"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        <span className="truncate">{b.role}</span>
                        <span>·</span>
                        <span className="tabular-nums shrink-0">{b.totalItems} ítem(s)</span>
                      </div>
                    </div>

                    <div className="text-right shrink-0 space-y-0.5">
                      <div
                        className="text-xs font-bold tabular-nums"
                        style={{ color: isSelected ? 'var(--brand-accent)' : 'var(--text-primary)' }}
                      >
                        {formatMoney(b.totalValue)}
                      </div>
                      {b.alertsCount > 0 && (
                        <span
                          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[9px] font-bold tabular-nums"
                          style={{
                            backgroundColor:
                              b.dangerAlertsCount > 0
                                ? 'var(--md3-danger-container)'
                                : 'color-mix(in srgb, #d97706 14%, transparent)',
                            color: b.dangerAlertsCount > 0 ? 'var(--brand-danger)' : '#d97706',
                          }}
                        >
                          <AlertTriangle className="w-2.5 h-2.5" />
                          {b.alertsCount}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>
      )}

      {/* ==================== RIGHT: KPIs + FILTERS + GROUPED ITEMS (MD3) ==================== */}
      <div className="min-w-0 space-y-4">
        {!activeBackpack && !loading ? (
          <div
            className="rounded-[28px] border min-h-[340px] p-10 flex flex-col items-center justify-center text-center gap-3"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-surface)',
              color: 'var(--text-muted)',
              boxShadow: 'var(--shadow-sm)',
            }}
          >
            <span
              className="w-16 h-16 rounded-3xl inline-flex items-center justify-center"
              style={{ backgroundColor: 'var(--md3-accent-container)', color: 'var(--brand-accent)' }}
            >
              <Package className="w-7 h-7" />
            </span>
            <div className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
              Selecciona un usuario
            </div>
            <p className="text-xs max-w-xs">
              Elige un colaborador de la lista para visualizar sus materiales, equipos y EPP en custodia.
            </p>
          </div>
        ) : (
          <>
            {/* KPI Strip — 4 modern MD3 horizontal informative cards */}
            <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {[
                {
                  label: 'Total ítems',
                  value: String(activeBackpack?.totalItems ?? 0),
                  color: 'var(--text-primary)',
                  bg: 'var(--bg-subtle)',
                  icon: Package,
                },
                {
                  label: 'Simple',
                  value: String(activeBackpack?.countsByType?.SIMPLE ?? 0),
                  color: 'var(--brand-accent)',
                  bg: 'var(--md3-accent-container)',
                  icon: Box,
                },
                {
                  label: 'A Granel',
                  value: String(activeBackpack?.countsByType?.BULK ?? 0),
                  color: '#7c3aed',
                  bg: 'color-mix(in srgb, #7c3aed 12%, transparent)',
                  icon: Layers,
                },
                {
                  label: 'EPP / Seg.',
                  value: String(activeBackpack?.countsByType?.EPP ?? 0),
                  color: '#d97706',
                  bg: 'color-mix(in srgb, #d97706 14%, transparent)',
                  icon: ShieldCheck,
                },
              ].map((kpi) => {
                const KpiIcon = kpi.icon;
                return (
                  <div
                    key={kpi.label}
                    className="rounded-[24px] border p-4 flex items-center gap-3.5 transition-shadow"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-surface)',
                      boxShadow: 'var(--shadow-xs)',
                    }}
                  >
                    <span
                      className="w-11 h-11 rounded-2xl inline-flex items-center justify-center shrink-0"
                      style={{ backgroundColor: kpi.bg, color: kpi.color }}
                    >
                      <KpiIcon className="w-5 h-5" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold truncate" style={{ color: 'var(--text-muted)' }}>
                        {kpi.label}
                      </div>
                      <div
                        className="text-2xl font-extrabold tabular-nums leading-tight"
                        style={{ color: kpi.color }}
                      >
                        {kpi.value}
                      </div>
                    </div>
                  </div>
                );
              })}
            </section>

        {/* Filter Chips + Item Search */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'ALL', label: `Todos (${activeBackpack?.totalItems ?? 0})` },
                { id: 'SIMPLE', label: `Simple (${activeBackpack?.countsByType?.SIMPLE ?? 0})` },
                { id: 'BULK', label: `A Granel (${activeBackpack?.countsByType?.BULK ?? 0})` },
                { id: 'EPP', label: `EPP / Seg. (${activeBackpack?.countsByType?.EPP ?? 0})` },
              ] as const
            ).map((chip) => {
              const active = typeFilter === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setTypeFilter(chip.id)}
                  className="h-9 px-4 rounded-full text-xs font-semibold border cursor-pointer transition-all active:scale-[0.98]"
                  style={
                    active
                      ? {
                          backgroundColor: 'var(--brand-primary)',
                          borderColor: 'var(--brand-primary)',
                          color: 'var(--brand-primary-foreground)',
                        }
                      : {
                          backgroundColor: 'var(--bg-surface)',
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--text-primary)',
                        }
                  }
                >
                  {chip.label}
                </button>
              );
            })}
          </div>

          <div className="relative md:w-72 shrink-0">
            <Search
              className="w-3.5 h-3.5 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              style={{ color: 'var(--text-muted)' }}
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar material, SKU o serie..."
              className="w-full h-9 pl-9 pr-3 rounded-full border text-xs outline-none transition-colors focus:border-[var(--brand-primary)]"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-surface)',
                color: 'var(--text-primary)',
              }}
            />
          </div>
        </div>

        {/* Grouped Items Content */}
        {loading ? (
          <div
            className="rounded-[28px] border py-16 text-center text-sm"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-surface)',
              color: 'var(--text-muted)',
            }}
          >
            Cargando mochilas...
          </div>
        ) : !activeBackpack || groupedSections.length === 0 ? (
          <div
            className="rounded-[28px] border p-12 flex flex-col items-center justify-center text-center gap-2.5"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-surface)',
              color: 'var(--text-muted)',
            }}
          >
            <span
              className="w-12 h-12 rounded-2xl inline-flex items-center justify-center"
              style={{ backgroundColor: 'var(--bg-subtle)' }}
            >
              <Package className="w-5 h-5" />
            </span>
            <div className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
              {search || typeFilter !== 'ALL'
                ? 'Sin resultados con este filtro'
                : 'No hay materiales asignados en esta mochila'}
            </div>
            <p className="text-xs max-w-sm">
              {search || typeFilter !== 'ALL'
                ? 'Prueba limpiar la búsqueda o cambiar la categoría.'
                : 'Asigna equipos, materiales o EPP desde Inventario → Asignar / Desasignar.'}
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {groupedSections.map((section) => {
              const SectionIcon = section.meta.icon;
              return (
                <section
                  key={section.type}
                  className="rounded-[28px] border overflow-hidden"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-surface)',
                    boxShadow: 'var(--shadow-sm)',
                  }}
                >
                  {/* Section Header */}
                  <div
                    className="px-5 py-3.5 border-b flex items-center gap-3"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-subtle)',
                    }}
                  >
                    <span
                      className="w-10 h-10 rounded-2xl inline-flex items-center justify-center shrink-0"
                      style={{ backgroundColor: section.meta.bg, color: section.meta.color }}
                    >
                      <SectionIcon className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <h2 className="text-sm font-bold leading-tight">
                        {section.meta.label}{' '}
                        <span style={{ color: 'var(--text-muted)' }}>({section.items.length})</span>
                      </h2>
                      <p className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                        {section.meta.subtitle}
                      </p>
                    </div>
                  </div>

                  {/* Section Rows */}
                  <div className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
                    {section.items.map((item) => (
                      <div
                        key={item.key}
                        className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors hover:bg-[color-mix(in_srgb,var(--bg-subtle)_50%,transparent)]"
                        style={{ borderColor: 'var(--border-subtle)' }}
                      >
                        <div className="flex items-center gap-3.5 min-w-0 flex-1">
                          {item.photo ? (
                            <img
                              src={item.photo}
                              alt=""
                              className="w-12 h-12 rounded-2xl object-cover border shrink-0"
                              style={{ borderColor: 'var(--border-subtle)' }}
                            />
                          ) : (
                            <div
                              className="w-12 h-12 rounded-2xl flex items-center justify-center shrink-0"
                              style={{ backgroundColor: section.meta.bg, color: section.meta.color }}
                            >
                              <Package className="w-5 h-5" />
                            </div>
                          )}

                          <div className="min-w-0 flex-1">
                            <div className="text-sm font-bold truncate">{item.name}</div>
                            <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                              <span
                                className="text-[10px] font-mono px-1.5 py-0.5 rounded-md"
                                style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
                              >
                                {item.code}
                              </span>
                              {item.serialMac && (
                                <span
                                  className="text-[10px] font-mono px-1.5 py-0.5 rounded-md"
                                  style={{ backgroundColor: 'var(--md3-accent-container)', color: 'var(--brand-accent)' }}
                                >
                                  SN: {item.serialMac}
                                </span>
                              )}
                              {item.variantName && (
                                <span
                                  className="text-[10px] px-1.5 py-0.5 rounded-md"
                                  style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
                                >
                                  Talla: {item.variantName}
                                </span>
                              )}
                              {item.alerts.map((a, idx) => (
                                <span
                                  key={idx}
                                  className="px-2 py-0.5 rounded-full text-[10px] font-semibold"
                                  style={{
                                    backgroundColor:
                                      a.severity === 'danger'
                                        ? 'var(--md3-danger-container)'
                                        : 'color-mix(in srgb, #d97706 14%, transparent)',
                                    color: a.severity === 'danger' ? 'var(--brand-danger)' : '#d97706',
                                  }}
                                >
                                  {a.label}
                                </span>
                              ))}
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between sm:justify-end gap-3 shrink-0">
                          <div className="text-left sm:text-right min-w-[92px]">
                            <div className="text-sm font-extrabold tabular-nums">
                              {item.quantity} {item.unit}
                            </div>
                            <div className="text-[11px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
                              {formatMoney(item.totalValue)}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            {activeBackpack.userId === user?.id && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openAction('request_more', activeBackpack, item)}
                                  className="h-9 px-3.5 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors hover:bg-[var(--bg-subtle)]"
                                  style={{ borderColor: 'var(--border-subtle)' }}
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                  Pedir más
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openAction('return_request', activeBackpack, item)}
                                  className="h-9 px-3.5 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors hover:bg-[var(--bg-subtle)]"
                                  style={{ borderColor: 'var(--border-subtle)' }}
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                  Devolver
                                </button>
                              </>
                            )}
                            {canAssign && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openAction('unassign', activeBackpack, item)}
                                  className="h-9 px-3.5 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors hover:bg-[var(--bg-subtle)]"
                                  style={{ borderColor: 'var(--border-subtle)' }}
                                >
                                  <ArrowDownLeft className="w-3.5 h-3.5" />
                                  Devolver
                                </button>
                                {backpacks.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => openAction('transfer', activeBackpack, item)}
                                    className="h-9 px-3.5 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors hover:bg-[var(--bg-subtle)]"
                                    style={{ borderColor: 'var(--border-subtle)' }}
                                  >
                                    <ArrowLeftRight className="w-3.5 h-3.5" />
                                    Transferir
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        )}
          </>
        )}
      </div>

      {/* Action Modal */}
      <GlobalContentModal
        open={Boolean(actionModal)}
        onClose={() => setActionModal(null)}
        title={
          actionModal?.mode === 'unassign'
            ? 'Retirar material al almacén'
            : actionModal?.mode === 'transfer'
            ? 'Transferir a otro técnico'
            : actionModal?.mode === 'request_more'
            ? 'Solicitar reposición'
            : 'Solicitar devolución / baja'
        }
      >
        {actionModal && (
          <form onSubmit={handleActionSubmit} autoComplete="off" className="space-y-3">
            <div
              className="rounded-xl border p-3 text-xs"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
            >
              <div className="font-semibold">{actionModal.item.name}</div>
              <div style={{ color: 'var(--text-muted)' }}>
                Disponible en mochila: {actionModal.item.quantity} {actionModal.item.unit}
              </div>
            </div>

            <GlobalNumberField
              label="Cantidad"
              value={actionQty}
              onChange={setActionQty}
              min={0.1}
              max={actionModal.mode === 'request_more' ? undefined : actionModal.item.quantity}
              step={actionModal.item.productType === 'BULK' ? 0.5 : 1}
            />

            {(actionModal.mode === 'unassign' || actionModal.mode === 'return_request') && (
              <div>
                <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-muted)' }}>
                  Estado del material
                </label>
                <select
                  value={actionCondition}
                  onChange={(e) => setActionCondition(e.target.value as any)}
                  className="ui-select w-full h-10 px-3 rounded-xl border text-sm"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-surface)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <option value="BUENO">Buen estado (regresa a stock)</option>
                  <option value="DANADO">Dañado / merma</option>
                  <option value="EXTRAVIADO">Extraviado</option>
                </select>
              </div>
            )}

            {actionModal.mode === 'transfer' && (
              <div>
                <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-muted)' }}>
                  Técnico destino
                </label>
                <select
                  required
                  value={actionToUserId}
                  onChange={(e) => setActionToUserId(e.target.value)}
                  className="ui-select w-full h-10 px-3 rounded-xl border text-sm"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-surface)',
                    color: 'var(--text-primary)',
                  }}
                >
                  {backpacks
                    .filter((b) => b.userId !== actionModal.owner.userId)
                    .map((b) => (
                      <option key={b.userId} value={b.userId}>
                        {b.name}
                      </option>
                    ))}
                </select>
              </div>
            )}

            <GlobalInputField
              label="Notas / motivo"
              value={actionNotes}
              onChange={setActionNotes}
            />

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setActionModal(null)}
                className="h-10 px-4 rounded-full border text-xs font-semibold cursor-pointer"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="h-10 px-5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                style={{
                  backgroundColor: 'var(--brand-primary)',
                  color: 'var(--brand-primary-foreground)',
                }}
              >
                <Send className="w-3.5 h-3.5" />
                {submitting ? 'Procesando...' : 'Confirmar'}
              </button>
            </div>
          </form>
        )}
      </GlobalContentModal>
    </div>
  );
}

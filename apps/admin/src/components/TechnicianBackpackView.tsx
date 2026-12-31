import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Box,
  Layers,
  Loader2,
  Package,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api.js';
import { useAuth } from '../providers/AuthProvider.js';
import { useToast } from '../providers/GlobalToastProvider.js';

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

const TYPE_META = {
  SIMPLE: {
    label: 'Simple',
    color: 'var(--brand-accent)',
    bg: 'var(--md3-accent-container)',
    icon: Box,
  },
  BULK: {
    label: 'A Granel',
    color: '#7c3aed',
    bg: 'color-mix(in srgb, #7c3aed 14%, transparent)',
    icon: Layers,
  },
  EPP: {
    label: 'EPP / Seg.',
    color: '#d97706',
    bg: 'color-mix(in srgb, #d97706 14%, transparent)',
    icon: ShieldCheck,
  },
} as const;

export function TechnicianBackpackView() {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [backpack, setBackpack] = useState<BackpackUserSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');

  const [actionModal, setActionModal] = useState<{
    mode: 'return_request' | 'request_more';
    item: BackpackEntry;
  } | null>(null);
  const [actionQty, setActionQty] = useState(1);
  const [actionCondition, setActionCondition] = useState<'BUENO' | 'DANADO' | 'EXTRAVIADO'>('BUENO');
  const [actionNotes, setActionNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadMyBackpack = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const res = await apiFetch<{
          canViewAll: boolean;
          canAssign: boolean;
          backpacks: BackpackUserSummary[];
        }>('/admin/api/v1/inventory/backpack');
        if (res.ok) {
          setLoadError(null);
          const mine =
            res.data.backpacks.find((b) => b.userId === user?.id) ??
            res.data.backpacks[0] ??
            null;
          setBackpack(mine);
        } else if (res.error.code !== 'ABORTED') {
          setLoadError(res.error.message || 'No se pudo cargar tu mochila.');
          if (!silent) {
            showToast({
              variant: 'error',
              title: 'No se pudo cargar tu mochila',
              description: res.error.message,
            });
          }
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [showToast, user?.id],
  );

  useEffect(() => {
    void loadMyBackpack();
  }, [loadMyBackpack]);

  const items = backpack?.items ?? [];

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.code.toLowerCase().includes(q) ||
        item.serialMac.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [items, search]);

  async function handleRefresh() {
    setRefreshing(true);
    try {
      await loadMyBackpack(true);
    } finally {
      setRefreshing(false);
    }
  }

  function openAction(mode: 'return_request' | 'request_more', item: BackpackEntry) {
    setActionModal({ mode, item });
    setActionQty(1);
    setActionCondition('BUENO');
    setActionNotes('');
  }

  async function handleSubmitAction(e: FormEvent) {
    e.preventDefault();
    if (!actionModal) return;
    setSubmitting(true);
    try {
      const res = await apiFetch('/admin/api/v1/inventory-requests', {
        method: 'POST',
        body: JSON.stringify({
          kind: actionModal.mode === 'request_more' ? 'REQUEST_MORE' : 'RETURN_REQUEST',
          productId: actionModal.item.productId,
          quantity: Math.max(1, actionQty),
          serialMac: actionModal.item.serialMac,
          variantName: actionModal.item.variantName,
          condition: actionModal.mode === 'return_request' ? actionCondition : undefined,
          notes: actionNotes.trim(),
        }),
      });
      if (res.ok) {
        showToast({
          variant: 'success',
          title:
            actionModal.mode === 'request_more'
              ? 'Solicitud de material enviada'
              : 'Solicitud de devolución enviada',
        });
        setActionModal(null);
        void loadMyBackpack(true);
      } else {
        showToast({ variant: 'error', title: 'Error', description: res.error.message });
      }
    } finally {
      setSubmitting(false);
    }
  }

  const totalItems = backpack?.totalItems ?? 0;
  const counts = backpack?.countsByType ?? { SIMPLE: 0, BULK: 0, EPP: 0 };
  const alertsCount = backpack?.alertsCount ?? 0;

  return (
    <div className="space-y-4">
      {/* Header Summary Card (MD3) */}
      <div
        className="rounded-[28px] p-4 sm:p-5 flex items-center justify-between gap-3"
        style={{
          backgroundColor: 'var(--md3-primary-container)',
          color: 'var(--md3-on-primary-container)',
        }}
      >
        <div className="min-w-0">
          <div className="text-xs font-medium opacity-80">Mi mochila</div>
          <div className="flex items-baseline gap-2 mt-0.5">
            <span className="text-3xl font-bold tabular-nums leading-none tracking-tight">
              {totalItems}
            </span>
            <span className="text-xs font-medium opacity-80">
              {totalItems === 1 ? 'material' : 'materiales'}
            </span>
          </div>
          {alertsCount > 0 && (
            <div className="inline-flex items-center gap-1 mt-2 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-500/20 text-amber-700 dark:text-amber-300">
              <AlertTriangle className="w-3 h-3 shrink-0" />
              <span>
                {alertsCount} {alertsCount === 1 ? 'alerta' : 'alertas'}
              </span>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => void handleRefresh()}
          disabled={refreshing}
          aria-label="Actualizar mochila"
          className="w-11 h-11 rounded-full flex items-center justify-center shrink-0 cursor-pointer transition-all active:scale-95 disabled:opacity-60"
          style={{
            backgroundColor: 'color-mix(in srgb, var(--md3-on-primary-container) 12%, transparent)',
            color: 'var(--md3-on-primary-container)',
          }}
        >
          <RefreshCw className={`w-[18px] h-[18px] ${refreshing ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* 4 Informative KPI Cards (MD3) */}
      <div className="grid grid-cols-4 gap-2">
        {(
          [
            {
              key: 'TOTAL',
              label: 'Total',
              value: totalItems,
              bg: 'var(--md3-primary-container)',
              color: 'var(--md3-on-primary-container)',
              icon: Package,
            },
            {
              key: 'SIMPLE',
              label: 'Simple',
              value: counts.SIMPLE,
              bg: TYPE_META.SIMPLE.bg,
              color: TYPE_META.SIMPLE.color,
              icon: TYPE_META.SIMPLE.icon,
            },
            {
              key: 'BULK',
              label: 'Granel',
              value: counts.BULK,
              bg: TYPE_META.BULK.bg,
              color: TYPE_META.BULK.color,
              icon: TYPE_META.BULK.icon,
            },
            {
              key: 'EPP',
              label: 'EPP',
              value: counts.EPP,
              bg: TYPE_META.EPP.bg,
              color: TYPE_META.EPP.color,
              icon: TYPE_META.EPP.icon,
            },
          ] as const
        ).map((entry) => {
          const Icon = entry.icon;
          return (
            <div
              key={entry.key}
              className="rounded-[22px] border p-3 flex flex-col items-center text-center gap-1.5 min-w-0"
              style={{
                backgroundColor: 'var(--md3-surface-low)',
                borderColor: 'var(--md3-outline-variant)',
              }}
            >
              <span
                className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
                style={{ backgroundColor: entry.bg, color: entry.color }}
              >
                <Icon className="w-4 h-4" />
              </span>
              <span className="text-base font-bold tabular-nums leading-none">{entry.value}</span>
              <span
                className="text-[10px] font-medium truncate max-w-full"
                style={{ color: 'var(--text-muted)' }}
              >
                {entry.label}
              </span>
            </div>
          );
        })}
      </div>

      {/* MD3 Search Bar */}
      <div
        className="h-[50px] pl-4 pr-2 rounded-full flex items-center gap-2.5"
        style={{ backgroundColor: 'var(--md3-surface-high)' }}
      >
        <Search className="w-4 h-4 shrink-0" style={{ color: 'var(--text-muted)' }} />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar material, SKU o serie..."
          className="flex-1 min-w-0 bg-transparent text-sm outline-none"
        />
        {search && (
          <button
            type="button"
            onClick={() => setSearch('')}
            aria-label="Limpiar búsqueda"
            className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 cursor-pointer"
            style={{ color: 'var(--text-muted)' }}
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Item List */}
      {loading ? (
        <div className="py-12 flex items-center justify-center">
          <Loader2 className="w-5 h-5 animate-spin opacity-60" />
        </div>
      ) : loadError ? (
        <div
          className="rounded-[28px] border p-8 flex flex-col items-center text-center gap-3"
          style={{
            backgroundColor: 'var(--md3-danger-container)',
            borderColor: 'color-mix(in srgb, var(--brand-danger) 25%, transparent)',
            color: 'var(--brand-danger)',
          }}
        >
          <AlertTriangle className="w-6 h-6" />
          <div className="space-y-1">
            <div className="text-sm font-semibold">Error al cargar tu mochila</div>
            <p className="text-xs opacity-90">{loadError}</p>
          </div>
          <button
            type="button"
            onClick={() => void loadMyBackpack()}
            className="h-9 px-4 rounded-full text-xs font-semibold cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-surface)',
              color: 'var(--text-primary)',
            }}
          >
            Reintentar
          </button>
        </div>
      ) : filteredItems.length === 0 ? (
        <div
          className="rounded-[28px] border p-8 flex flex-col items-center text-center gap-3"
          style={{
            backgroundColor: 'var(--md3-surface-low)',
            borderColor: 'var(--md3-outline-variant)',
          }}
        >
          <div
            className="w-12 h-12 rounded-2xl flex items-center justify-center"
            style={{ backgroundColor: 'var(--md3-surface-high)', color: 'var(--text-muted)' }}
          >
            <Package className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <div className="text-sm font-semibold">
              {items.length === 0 ? 'Tu mochila está vacía' : 'Sin resultados'}
            </div>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              {items.length === 0
                ? 'Cuando almacén te asigne equipos o materiales aparecerán aquí.'
                : 'Prueba otro término de búsqueda.'}
            </p>
          </div>
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              className="h-9 px-4 rounded-full text-xs font-semibold cursor-pointer"
              style={{
                backgroundColor: 'var(--md3-secondary-container)',
                color: 'var(--md3-on-secondary-container)',
              }}
            >
              Limpiar búsqueda
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredItems.map((item) => {
            const meta = TYPE_META[item.productType];
            const Icon = meta.icon;
            return (
              <div
                key={item.key}
                className="rounded-[24px] border p-4 space-y-3"
                style={{
                  backgroundColor: 'var(--md3-surface-low)',
                  borderColor: 'var(--md3-outline-variant)',
                }}
              >
                <div className="flex items-start gap-3">
                  {item.photo ? (
                    <img
                      src={item.photo}
                      alt={item.name}
                      className="w-12 h-12 rounded-2xl object-cover shrink-0 border"
                      style={{ borderColor: 'var(--md3-outline-variant)' }}
                    />
                  ) : (
                    <span
                      className="w-12 h-12 rounded-2xl flex items-center justify-center shrink-0"
                      style={{ backgroundColor: meta.bg, color: meta.color }}
                    >
                      <Icon className="w-5 h-5" />
                    </span>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-sm font-semibold leading-snug truncate">{item.name}</div>
                      <span
                        className="px-2.5 py-0.5 rounded-full text-xs font-bold tabular-nums shrink-0"
                        style={{
                          backgroundColor: 'var(--md3-secondary-container)',
                          color: 'var(--md3-on-secondary-container)',
                        }}
                      >
                        {item.quantity} {item.unit || 'und'}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 mt-1">
                      {item.code && (
                        <span
                          className="px-2 py-0.5 rounded-md text-[10px] font-mono font-medium"
                          style={{
                            backgroundColor: 'var(--md3-surface-high)',
                            color: 'var(--text-muted)',
                          }}
                        >
                          {item.code}
                        </span>
                      )}
                      {item.serialMac && (
                        <span
                          className="px-2 py-0.5 rounded-md text-[10px] font-mono font-medium"
                          style={{
                            backgroundColor: 'var(--md3-surface-high)',
                            color: 'var(--text-primary)',
                          }}
                        >
                          SN: {item.serialMac}
                        </span>
                      )}
                      <span
                        className="text-[10px] font-semibold px-2 py-0.5 rounded-md"
                        style={{ backgroundColor: meta.bg, color: meta.color }}
                      >
                        {meta.label}
                      </span>
                    </div>
                  </div>
                </div>

                {item.alerts.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {item.alerts.map((alert, idx) => (
                      <span
                        key={idx}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-semibold"
                        style={{
                          backgroundColor:
                            alert.severity === 'danger'
                              ? 'var(--md3-danger-container)'
                              : 'color-mix(in srgb, #d97706 14%, transparent)',
                          color: alert.severity === 'danger' ? 'var(--brand-danger)' : '#d97706',
                        }}
                      >
                        <AlertTriangle className="w-3 h-3 shrink-0" />
                        <span>{alert.label}</span>
                      </span>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => openAction('return_request', item)}
                    className="h-10 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-all active:scale-95"
                    style={{
                      backgroundColor: 'var(--md3-surface-high)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Devolver</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openAction('request_more', item)}
                    className="h-10 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-all active:scale-95"
                    style={{
                      backgroundColor: 'var(--md3-secondary-container)',
                      color: 'var(--md3-on-secondary-container)',
                    }}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Pedir más</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* MD3 Bottom Sheet Modal for Return / Request More */}
      {actionModal &&
        createPortal(
          <div
            className="md3-field-app fixed inset-0 z-[1000] flex items-end justify-center p-4 pb-[max(1rem,env(safe-area-inset-bottom,0px))] sm:pb-6 bg-black/50 backdrop-blur-sm animate-md3-backdrop"
            role="dialog"
            aria-modal="true"
            onClick={() => !submitting && setActionModal(null)}
          >
            <div
              className="w-full max-w-md rounded-[28px] border p-5 space-y-4 animate-md3-sheet-up"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--md3-outline-variant)',
                boxShadow: 'var(--md3-elevation-3)',
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex justify-center -mt-1" aria-hidden="true">
                <span
                  className="w-10 h-1 rounded-full opacity-25"
                  style={{ backgroundColor: 'var(--text-primary)' }}
                />
              </div>

              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="text-base font-semibold">
                    {actionModal.mode === 'request_more'
                      ? 'Solicitar más material'
                      : 'Solicitar devolución'}
                  </h3>
                  <p className="text-xs truncate mt-0.5" style={{ color: 'var(--text-muted)' }}>
                    {actionModal.item.name}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setActionModal(null)}
                  className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer"
                  style={{ backgroundColor: 'var(--md3-surface-high)' }}
                  aria-label="Cerrar"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleSubmitAction} className="space-y-3.5" autoComplete="off">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                    Cantidad ({actionModal.item.unit || 'und'})
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={actionModal.mode === 'return_request' ? actionModal.item.quantity : undefined}
                    value={actionQty}
                    onChange={(e) => setActionQty(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full h-11 px-4 rounded-2xl border text-sm font-semibold tabular-nums outline-none focus:border-[var(--brand-accent)]"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--md3-outline-variant)',
                    }}
                  />
                </div>

                {actionModal.mode === 'return_request' && (
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                      Estado del material
                    </label>
                    <div className="grid grid-cols-3 gap-2">
                      {(
                        [
                          { id: 'BUENO', label: 'Bueno' },
                          { id: 'DANADO', label: 'Dañado' },
                          { id: 'EXTRAVIADO', label: 'Extraviado' },
                        ] as const
                      ).map((opt) => {
                        const active = actionCondition === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setActionCondition(opt.id)}
                            className="h-10 rounded-full text-xs font-semibold border cursor-pointer transition-all"
                            style={{
                              backgroundColor: active
                                ? 'var(--md3-secondary-container)'
                                : 'var(--bg-canvas)',
                              borderColor: active ? 'transparent' : 'var(--md3-outline-variant)',
                              color: active
                                ? 'var(--md3-on-secondary-container)'
                                : 'var(--text-primary)',
                            }}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="space-y-1.5">
                  <label className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                    Nota (opcional)
                  </label>
                  <textarea
                    rows={3}
                    value={actionNotes}
                    onChange={(e) => setActionNotes(e.target.value)}
                    placeholder="Motivo u observación..."
                    className="w-full p-3.5 rounded-2xl border text-sm outline-none resize-none focus:border-[var(--brand-accent)]"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--md3-outline-variant)',
                    }}
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5 pt-1">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => setActionModal(null)}
                    className="h-11 rounded-full text-xs font-semibold cursor-pointer"
                    style={{
                      backgroundColor: 'var(--md3-surface-high)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="h-11 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                    style={{
                      backgroundColor: 'var(--brand-primary)',
                      color: 'var(--brand-primary-foreground)',
                    }}
                  >
                    {submitting ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Send className="w-4 h-4" />
                    )}
                    <span>{submitting ? 'Enviando...' : 'Enviar'}</span>
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}

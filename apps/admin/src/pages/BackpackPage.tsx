import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Backpack,
  DollarSign,
  Package,
  Plus,
  RotateCcw,
  Search,
  Send,
  Users,
} from 'lucide-react';
import { apiFetch, getAccessToken } from '../lib/api.js';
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

function formatMoney(v: number) {
  return `S/ ${v.toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function BackpackPage() {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [backpacks, setBackpacks] = useState<BackpackUserSummary[]>([]);
  const [canViewAll, setCanViewAll] = useState(false);
  const [canAssign, setCanAssign] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState<string>('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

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

  const loadBackpacks = useCallback(async () => {
    setLoading(true);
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
        const withItems = res.data.backpacks.find((b) => b.totalItems > 0);
        return withItems?.userId || res.data.backpacks[0]?.userId || '';
      });
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadBackpacks();
  }, [loadBackpacks]);

  // Real-time SSE updates
  useEffect(() => {
    const token = getAccessToken();
    if (!token) return;
    const es = new EventSource(`/admin/api/v1/inventory/backpack/stream?token=${encodeURIComponent(token)}`);
    const onUpdate = () => void loadBackpacks();
    es.addEventListener('backpack-updated', onUpdate);
    return () => {
      es.removeEventListener('backpack-updated', onUpdate);
      es.close();
    };
  }, [loadBackpacks]);

  const activeBackpack = useMemo(
    () => backpacks.find((b) => b.userId === selectedUserId) || backpacks[0] || null,
    [backpacks, selectedUserId],
  );

  const filteredItems = useMemo(() => {
    if (!activeBackpack) return [];
    const q = search.trim().toLowerCase();
    if (!q) return activeBackpack.items;
    return activeBackpack.items.filter(
      (i) =>
        i.name.toLowerCase().includes(q) ||
        i.code.toLowerCase().includes(q) ||
        i.serialMac.toLowerCase().includes(q) ||
        i.category.toLowerCase().includes(q),
    );
  }, [activeBackpack, search]);

  const totals = useMemo(() => {
    return backpacks.reduce(
      (acc, b) => {
        if (b.totalItems > 0) acc.activeTechs += 1;
        acc.totalItems += b.totalItems;
        acc.totalUnits += b.totalUnits;
        acc.totalValue += b.totalValue;
        acc.alerts += b.alertsCount;
        return acc;
      },
      { activeTechs: 0, totalItems: 0, totalUnits: 0, totalValue: 0, alerts: 0 },
    );
  }, [backpacks]);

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
    <div className="space-y-5 min-w-0">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          {
            label: 'Personal con equipo',
            value: String(totals.activeTechs),
            sub: `de ${backpacks.length} usuarios`,
            icon: Users,
            color: 'var(--brand-accent)',
          },
          {
            label: 'Ítems en custodia',
            value: String(totals.totalItems),
            sub: `${Math.round(totals.totalUnits * 100) / 100} unidades`,
            icon: Backpack,
            color: '#7c3aed',
          },
          {
            label: 'Valor en campo',
            value: formatMoney(totals.totalValue),
            sub: 'Equipamiento asignado',
            icon: DollarSign,
            color: '#059669',
          },
          {
            label: 'Alertas EPP / Vida útil',
            value: String(totals.alerts),
            sub: 'Inspección o vencimiento',
            icon: AlertTriangle,
            color: totals.alerts > 0 ? 'var(--brand-danger)' : '#d97706',
          },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="rounded-2xl border p-4 flex items-start justify-between gap-3 min-w-0"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
          >
            <div className="min-w-0">
              <div className="text-xs font-medium truncate" style={{ color: 'var(--text-muted)' }}>
                {kpi.label}
              </div>
              <div className="text-xl font-bold tabular-nums mt-1 truncate">{kpi.value}</div>
              <div className="text-[11px] truncate mt-0.5" style={{ color: 'var(--text-muted)' }}>
                {kpi.sub}
              </div>
            </div>
            <div
              className="w-10 h-10 rounded-2xl flex items-center justify-center shrink-0"
              style={{
                backgroundColor: `color-mix(in srgb, ${kpi.color} 14%, transparent)`,
                color: kpi.color,
              }}
            >
              <kpi.icon className="w-5 h-5" />
            </div>
          </div>
        ))}
      </div>

      {/* Filter Row */}
      <div className="flex flex-col sm:flex-row gap-3">
        {canViewAll && backpacks.length > 1 && (
          <select
            value={selectedUserId}
            onChange={(e) => setSelectedUserId(e.target.value)}
            className="ui-select h-10 px-3 rounded-xl border text-sm sm:w-72"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-surface)',
              color: 'var(--text-primary)',
            }}
          >
            {backpacks.map((b) => (
              <option key={b.userId} value={b.userId}>
                {b.name} — {b.totalItems} ítem(s)
              </option>
            ))}
          </select>
        )}
        <div className="flex-1 min-w-0">
          <GlobalInputField
            label=""
            value={search}
            onChange={setSearch}
            placeholder="Buscar material, SKU o serie en mochila..."
            leadingIcon={<Search className="w-4 h-4" />}
          />
        </div>
      </div>

      {/* Items Grid */}
      {loading ? (
        <div className="text-sm py-10 text-center" style={{ color: 'var(--text-muted)' }}>
          Cargando mochilas...
        </div>
      ) : !activeBackpack || filteredItems.length === 0 ? (
        <div
          className="rounded-3xl border p-10 text-center text-sm"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--bg-surface)',
            color: 'var(--text-muted)',
          }}
        >
          No hay materiales asignados en esta mochila.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {filteredItems.map((item) => (
            <div
              key={item.key}
              className="rounded-2xl border p-4 flex flex-col justify-between gap-3"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
            >
              <div className="flex items-start gap-3 min-w-0">
                {item.photo ? (
                  <img
                    src={item.photo}
                    alt=""
                    className="w-12 h-12 rounded-xl object-cover border shrink-0"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  />
                ) : (
                  <div
                    className="w-12 h-12 rounded-xl flex items-center justify-center shrink-0"
                    style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
                  >
                    <Package className="w-5 h-5" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold truncate">{item.name}</div>
                  <div className="text-[11px] font-mono truncate" style={{ color: 'var(--text-muted)' }}>
                    {item.code}
                    {item.serialMac ? ` · SN: ${item.serialMac}` : ''}
                    {item.variantName ? ` · Talla: ${item.variantName}` : ''}
                  </div>
                  <div className="mt-1.5 flex items-center gap-2">
                    <span
                      className="px-2.5 py-0.5 rounded-full text-xs font-bold tabular-nums"
                      style={{ backgroundColor: 'var(--md3-accent-container)', color: 'var(--brand-accent)' }}
                    >
                      {item.quantity} {item.unit}
                    </span>
                    <span className="text-xs tabular-nums" style={{ color: 'var(--text-muted)' }}>
                      {formatMoney(item.totalValue)}
                    </span>
                  </div>
                </div>
              </div>

              {item.alerts.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {item.alerts.map((a, idx) => (
                    <span
                      key={idx}
                      className="px-2 py-0.5 rounded-full text-[11px] font-semibold"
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
              )}

              <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                {activeBackpack.userId === user?.id && (
                  <>
                    <button
                      type="button"
                      onClick={() => openAction('request_more', activeBackpack, item)}
                      className="h-8 px-3 rounded-full border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                      style={{ borderColor: 'var(--border-subtle)' }}
                    >
                      <Plus className="w-3 h-3" />
                      Pedir más
                    </button>
                    <button
                      type="button"
                      onClick={() => openAction('return_request', activeBackpack, item)}
                      className="h-8 px-3 rounded-full border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                      style={{ borderColor: 'var(--border-subtle)' }}
                    >
                      <RotateCcw className="w-3 h-3" />
                      Devolver
                    </button>
                  </>
                )}
                {canAssign && (
                  <>
                    <button
                      type="button"
                      onClick={() => openAction('unassign', activeBackpack, item)}
                      className="h-8 px-3 rounded-full border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                      style={{ borderColor: 'var(--border-subtle)' }}
                    >
                      <RotateCcw className="w-3 h-3" />
                      Retirar a almacén
                    </button>
                    {backpacks.length > 1 && (
                      <button
                        type="button"
                        onClick={() => openAction('transfer', activeBackpack, item)}
                        className="h-8 px-3 rounded-full border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                        style={{ borderColor: 'var(--border-subtle)' }}
                      >
                        <ArrowLeftRight className="w-3 h-3" />
                        Transferir
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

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

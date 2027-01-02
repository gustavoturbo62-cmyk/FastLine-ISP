import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  Copy,
  ExternalLink,
  Eye,
  Loader2,
  Plus,
  Receipt,
  Trash2,
  X,
} from 'lucide-react';
import type { CustomerItem } from '@fastline/shared';
import { apiFetch } from '../lib/api.js';
import { useConfirm } from '../providers/ConfirmModalProvider.js';
import { useToast } from '../providers/GlobalToastProvider.js';
import { useSystemConfig } from '../providers/SystemConfigProvider.js';
import {
  ReceiptDocumentView,
  formatReceiptDate,
  formatReceiptMoney,
  type ReceiptBranding,
  type ReceiptRecord,
} from './ReceiptDocumentView.js';

interface DraftLine {
  description: string;
  quantity: number;
  unitPriceSoles: string;
}

type ReceiptStatus = 'PENDING' | 'PAID' | 'OVERDUE' | 'VOID';

const STATUS_META: Record<ReceiptStatus, { label: string; color: string; bg: string; border: string }> = {
  PENDING: {
    label: 'Pendiente',
    color: '#b45309',
    bg: 'color-mix(in srgb, #d97706 14%, transparent)',
    border: 'color-mix(in srgb, #d97706 40%, transparent)',
  },
  PAID: {
    label: 'Pagado',
    color: '#059669',
    bg: 'color-mix(in srgb, #059669 14%, transparent)',
    border: 'color-mix(in srgb, #059669 40%, transparent)',
  },
  OVERDUE: {
    label: 'Vencido',
    color: '#dc2626',
    bg: 'color-mix(in srgb, #dc2626 14%, transparent)',
    border: 'color-mix(in srgb, #dc2626 40%, transparent)',
  },
  VOID: {
    label: 'Anulado',
    color: '#4b5563',
    bg: 'color-mix(in srgb, #6b7280 14%, transparent)',
    border: 'color-mix(in srgb, #6b7280 38%, transparent)',
  },
};

const RECEIPT_STATUS_ORDER: ReceiptStatus[] = ['PENDING', 'PAID', 'OVERDUE', 'VOID'];

function monthOffsetLabel(offsetMonths: number) {
  try {
    const d = new Date();
    d.setMonth(d.getMonth() + offsetMonths);
    const label = new Intl.DateTimeFormat('es-PE', { month: 'long', year: 'numeric' }).format(d);
    return label.charAt(0).toUpperCase() + label.slice(1);
  } catch {
    return 'Periodo actual';
  }
}

function defaultPeriodLabel() {
  return monthOffsetLabel(0);
}

function defaultDueDate() {
  const d = new Date();
  d.setDate(d.getDate() + 15);
  return d.toISOString().slice(0, 10);
}

export function CustomerReceiptsSection({ customer }: { customer: CustomerItem }) {
  const { showToast } = useToast();
  const { confirm } = useConfirm();
  const { company, appearance } = useSystemConfig();

  const [receipts, setReceipts] = useState<ReceiptRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [builderOpen, setBuilderOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [viewing, setViewing] = useState<ReceiptRecord | null>(null);

  const defaultAmount = customer.service?.priceCents
    ? (customer.service.priceCents / 100).toFixed(2)
    : '0.00';

  const [periodLabel, setPeriodLabel] = useState(defaultPeriodLabel);
  const [dueDate, setDueDate] = useState(defaultDueDate);
  const [igvRate, setIgvRate] = useState(18);
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<DraftLine[]>([
    {
      description: customer.service
        ? `Servicio Internet Fijo — Plan ${customer.service.name}`
        : 'Servicio Internet Fijo FTTH',
      quantity: 1,
      unitPriceSoles: defaultAmount,
    },
  ]);

  const branding = useMemo<ReceiptBranding>(
    () => ({
      tradeName: company.tradeName || 'FASTLINE',
      legalName: company.legalName || company.tradeName || 'FASTLINE',
      supportEmail: company.supportEmail ?? null,
      logoLightUrl: company.logoLightUrl ?? null,
      logoDarkUrl: company.logoDarkUrl ?? null,
      faviconUrl: company.faviconUrl ?? null,
      accentColor: appearance.lightPrimaryColor || '#094F98',
    }),
    [company, appearance.lightPrimaryColor],
  );

  const loadReceipts = useCallback(async () => {
    setLoading(true);
    const res = await apiFetch<ReceiptRecord[]>(
      `/admin/api/v1/receipts?customerId=${encodeURIComponent(customer.id)}`,
    );
    setLoading(false);
    if (res.ok && Array.isArray(res.data)) {
      setReceipts(res.data);
    }
  }, [customer.id]);

  useEffect(() => {
    void loadReceipts();
  }, [loadReceipts]);

  const previewTotals = useMemo(() => {
    const totalCents = lines.reduce((acc, l) => {
      const unit = Math.round((Number.parseFloat(l.unitPriceSoles) || 0) * 100);
      return acc + Math.round(Math.max(1, l.quantity) * Math.max(0, unit));
    }, 0);
    const subtotalCents =
      igvRate > 0 ? Math.round(totalCents / (1 + igvRate / 100)) : totalCents;
    const igvCents = totalCents - subtotalCents;
    return { totalCents, subtotalCents, igvCents };
  }, [lines, igvRate]);

  async function handleEmit(e: FormEvent) {
    e.preventDefault();
    const validItems = lines
      .map((l) => ({
        description: l.description.trim(),
        quantity: Math.max(1, Number(l.quantity) || 1),
        unitPriceCents: Math.max(0, Math.round((Number.parseFloat(l.unitPriceSoles) || 0) * 100)),
      }))
      .filter((l) => l.description.length > 0);

    if (validItems.length === 0) {
      showToast({ variant: 'error', title: 'Agrega al menos un concepto al recibo.' });
      return;
    }

    setCreating(true);
    try {
      const res = await apiFetch<ReceiptRecord>('/admin/api/v1/receipts', {
        method: 'POST',
        body: JSON.stringify({
          customerId: customer.id,
          serviceId: customer.service?.id ?? null,
          periodLabel: periodLabel.trim(),
          dueDate,
          currency: customer.service?.currency || 'PEN',
          igvRate,
          items: validItems,
          downloadMaxMbps: customer.service?.downloadMbps ?? null,
          uploadMaxMbps: customer.service?.uploadMbps ?? null,
          notes: notes.trim() || null,
        }),
      });
      if (res.ok) {
        setReceipts((prev) => [res.data, ...prev]);
        setBuilderOpen(false);
        setViewing(res.data);
        showToast({ variant: 'success', title: `Recibo ${res.data.code} emitido` });
      } else {
        showToast({ variant: 'error', title: 'No se pudo emitir', description: res.error.message });
      }
    } finally {
      setCreating(false);
    }
  }

  async function handleStatusChange(r: ReceiptRecord, nextStatus: ReceiptStatus) {
    if (r.status === nextStatus) return;
    setUpdatingId(r.id);
    try {
      const res = await apiFetch<ReceiptRecord>(`/admin/api/v1/receipts/${r.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      if (res.ok) {
        setReceipts((prev) =>
          prev.map((row) =>
            row.id === r.id ? { ...row, status: nextStatus, paidAt: res.data.paidAt } : row,
          ),
        );
        showToast({
          variant: 'success',
          title: `${r.code} → ${STATUS_META[nextStatus].label}`,
        });
      } else {
        showToast({ variant: 'error', title: 'Error', description: res.error.message });
      }
    } finally {
      setUpdatingId(null);
    }
  }

  async function handleDelete(r: ReceiptRecord) {
    const ok = await confirm({
      title: `¿Eliminar recibo ${r.code}?`,
      description: 'Esta acción eliminará el recibo del historial del cliente.',
      confirmLabel: 'Eliminar',
      cancelLabel: 'Cancelar',
      destructive: true,
    });
    if (!ok) return;
    const res = await apiFetch(`/admin/api/v1/receipts/${r.id}`, { method: 'DELETE' });
    if (res.ok) {
      setReceipts((prev) => prev.filter((row) => row.id !== r.id));
      showToast({ variant: 'success', title: 'Recibo eliminado' });
    } else {
      showToast({ variant: 'error', title: 'Error', description: res.error.message });
    }
  }

  function copyPublicUrl(shareToken: string) {
    const url = `${window.location.origin}/admin/recibos/${shareToken}`;
    void navigator.clipboard.writeText(url);
    showToast({ variant: 'success', title: 'Enlace público copiado' });
  }

  return (
    <div className="space-y-3 pt-4 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
            style={{
              backgroundColor: 'var(--md3-accent-container)',
              color: 'var(--brand-accent)',
            }}
          >
            <Receipt className="w-4 h-4" />
          </span>
          <div>
            <div className="text-xs font-semibold">Recibos emitidos ({receipts.length})</div>
            <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Constructor con IGV, velocidad garantizada (70%) y vista pública.
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setBuilderOpen((v) => !v)}
          className="h-9 px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-all active:scale-95"
          style={{
            backgroundColor: builderOpen ? 'var(--bg-canvas)' : 'var(--brand-primary)',
            color: builderOpen ? 'var(--text-primary)' : 'var(--brand-primary-foreground)',
            border: builderOpen ? '1px solid var(--border-subtle)' : 'none',
          }}
        >
          {builderOpen ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
          <span>{builderOpen ? 'Cerrar' : 'Emitir recibo'}</span>
        </button>
      </div>

      {builderOpen && (
        <form
          onSubmit={handleEmit}
          className="rounded-3xl border p-4 space-y-4"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--bg-canvas)',
          }}
        >
          <div className="space-y-3">
            {/* Periodo: full-width so month name never clips */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>
                  Periodo de facturación
                </label>
                <div className="flex items-center gap-1">
                  {[
                    { label: 'Mes actual', offset: 0 },
                    { label: 'Próximo mes', offset: 1 },
                  ].map((opt) => {
                    const val = monthOffsetLabel(opt.offset);
                    const active = periodLabel === val;
                    return (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() => setPeriodLabel(val)}
                        className="px-2 py-0.5 rounded-full text-[10px] font-semibold border cursor-pointer transition-colors"
                        style={{
                          borderColor: active ? 'var(--brand-accent)' : 'var(--border-subtle)',
                          backgroundColor: active ? 'var(--md3-accent-container)' : 'var(--bg-surface)',
                          color: active ? 'var(--brand-accent)' : 'var(--text-muted)',
                        }}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
              <input
                type="text"
                required
                value={periodLabel}
                onChange={(e) => setPeriodLabel(e.target.value)}
                placeholder="Ej: Diciembre de 2026"
                className="w-full h-10 px-4 rounded-2xl border text-xs font-medium outline-none focus:border-[var(--brand-accent)]"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                }}
              />
            </div>

            {/* Vencimiento & IGV side by side with plenty of room */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold block" style={{ color: 'var(--text-muted)' }}>
                  Fecha de vencimiento
                </label>
                <input
                  type="date"
                  required
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full h-10 px-3.5 rounded-2xl border text-xs font-medium outline-none focus:border-[var(--brand-accent)]"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                  }}
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold block" style={{ color: 'var(--text-muted)' }}>
                  IGV (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={30}
                  value={igvRate}
                  onChange={(e) => setIgvRate(Math.max(0, Math.min(30, Number(e.target.value) || 0)))}
                  className="w-full h-10 px-3.5 rounded-2xl border text-xs font-mono font-semibold tabular-nums outline-none focus:border-[var(--brand-accent)]"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                  }}
                />
              </div>
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>
                Conceptos (precio con IGV incluido)
              </span>
              <button
                type="button"
                onClick={() =>
                  setLines((prev) => [...prev, { description: '', quantity: 1, unitPriceSoles: '0.00' }])
                }
                className="text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer hover:underline"
                style={{ color: 'var(--brand-accent)' }}
              >
                <Plus className="w-3 h-3" />
                <span>Agregar concepto</span>
              </button>
            </div>

            {lines.map((line, idx) => (
              <div
                key={idx}
                className="rounded-2xl border p-2.5 space-y-2"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-surface)',
                }}
              >
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    placeholder="Descripción del cargo o plan"
                    value={line.description}
                    onChange={(e) =>
                      setLines((prev) =>
                        prev.map((row, i) => (i === idx ? { ...row, description: e.target.value } : row)),
                      )
                    }
                    className="flex-1 h-9 px-3 rounded-xl border text-xs font-medium outline-none focus:border-[var(--brand-accent)]"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  />
                  {lines.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                      className="w-8 h-8 rounded-full inline-flex items-center justify-center cursor-pointer shrink-0"
                      style={{
                        backgroundColor: 'color-mix(in srgb, var(--brand-danger) 10%, transparent)',
                        color: 'var(--brand-danger)',
                      }}
                      aria-label="Quitar línea"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-[10.5px] shrink-0" style={{ color: 'var(--text-muted)' }}>
                      Cant.
                    </span>
                    <input
                      type="number"
                      min={1}
                      value={line.quantity}
                      onChange={(e) =>
                        setLines((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, quantity: Math.max(1, Number(e.target.value) || 1) } : row,
                          ),
                        )
                      }
                      className="w-full h-8 px-2.5 rounded-xl border text-xs font-mono text-center tabular-nums outline-none"
                      style={{
                        backgroundColor: 'var(--bg-canvas)',
                        borderColor: 'var(--border-subtle)',
                      }}
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10.5px] shrink-0" style={{ color: 'var(--text-muted)' }}>
                      Monto
                    </span>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={line.unitPriceSoles}
                      onChange={(e) =>
                        setLines((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, unitPriceSoles: e.target.value } : row)),
                        )
                      }
                      className="w-full h-8 px-2.5 rounded-xl border text-xs font-mono font-semibold text-right tabular-nums outline-none"
                      style={{
                        backgroundColor: 'var(--bg-canvas)',
                        borderColor: 'var(--border-subtle)',
                      }}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>

          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Observaciones opcionales..."
            className="w-full h-10 px-4 rounded-2xl border text-xs outline-none focus:border-[var(--brand-accent)]"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          />

          <div
            className="rounded-2xl border p-3 flex flex-wrap items-center justify-between gap-3"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-surface)',
            }}
          >
            <div className="space-y-0.5 tabular-nums">
              <div className="text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
                Base: <strong>{formatReceiptMoney(previewTotals.subtotalCents, customer.service?.currency || 'PEN')}</strong>
                {' · '}
                IGV ({igvRate}%): <strong>{formatReceiptMoney(previewTotals.igvCents, customer.service?.currency || 'PEN')}</strong>
              </div>
              <div className="text-sm font-bold">
                Total: {formatReceiptMoney(previewTotals.totalCents, customer.service?.currency || 'PEN')}
              </div>
            </div>

            <button
              type="submit"
              disabled={creating}
              className="h-10 px-5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 transition-all active:scale-95"
              style={{
                backgroundColor: 'var(--brand-primary)',
                color: 'var(--brand-primary-foreground)',
              }}
            >
              {creating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{creating ? 'Emitiendo...' : 'Guardar y emitir'}</span>
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="py-6 flex items-center justify-center">
          <Loader2 className="w-4 h-4 animate-spin opacity-60" />
        </div>
      ) : receipts.length === 0 ? (
        <div
          className="rounded-2xl border p-4 text-center text-xs"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--bg-canvas)',
            color: 'var(--text-muted)',
          }}
        >
          Aún no se han emitido recibos para este cliente.
        </div>
      ) : (
        <div className="space-y-2.5">
          {receipts.map((r) => {
            const meta = STATUS_META[r.status as ReceiptStatus] ?? STATUS_META.PENDING;
            const isUpdating = updatingId === r.id;
            return (
              <div
                key={r.id}
                className="rounded-3xl border p-3.5 space-y-3"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-canvas)',
                }}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-bold font-mono">{r.code}</span>
                      <span
                        className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold"
                        style={{ backgroundColor: meta.bg, color: meta.color }}
                      >
                        {meta.label}
                      </span>
                    </div>
                    <div className="text-[11px] mt-0.5 tabular-nums" style={{ color: 'var(--text-muted)' }}>
                      {r.periodLabel} · Vence {formatReceiptDate(r.dueDate)}
                    </div>
                  </div>
                  <div className="text-sm font-bold tabular-nums shrink-0">
                    {formatReceiptMoney(r.totalCents, r.currency)}
                  </div>
                </div>

                {/* Direct 1-click Manual Status Switcher */}
                <div className="space-y-1.5">
                  <div
                    className="text-[10px] font-semibold uppercase tracking-wider"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    Cambiar estado
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {RECEIPT_STATUS_ORDER.map((st) => {
                      const sm = STATUS_META[st];
                      const active = r.status === st;
                      return (
                        <button
                          key={st}
                          type="button"
                          disabled={isUpdating}
                          onClick={() => void handleStatusChange(r, st)}
                          className="h-7 px-3 rounded-full border text-[11px] font-semibold cursor-pointer transition-all disabled:opacity-50"
                          style={{
                            borderColor: active ? sm.border : 'var(--border-subtle)',
                            backgroundColor: active ? sm.bg : 'var(--bg-surface)',
                            color: active ? sm.color : 'var(--text-muted)',
                          }}
                        >
                          {sm.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Actions Row */}
                <div
                  className="pt-2.5 border-t flex items-center justify-between gap-2"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setViewing(r)}
                      title="Ver recibo"
                      className="h-8 px-3 rounded-full border text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:border-[var(--brand-accent)]"
                      style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Ver recibo</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => copyPublicUrl(r.shareToken)}
                      title="Copiar enlace público"
                      className="h-8 px-2.5 rounded-full border text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer hover:border-[var(--brand-accent)]"
                      style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
                    >
                      <Copy className="w-3 h-3" />
                      <span>Link</span>
                    </button>
                    <a
                      href={`/admin/recibos/${r.shareToken}`}
                      target="_blank"
                      rel="noreferrer"
                      title="Abrir vista pública"
                      className="h-8 w-8 rounded-full border inline-flex items-center justify-center hover:border-[var(--brand-accent)]"
                      style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
                    >
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleDelete(r)}
                    title="Eliminar recibo"
                    className="h-8 w-8 rounded-full border inline-flex items-center justify-center cursor-pointer"
                    style={{
                      borderColor: 'color-mix(in srgb, var(--brand-danger) 25%, transparent)',
                      backgroundColor: 'var(--bg-surface)',
                    }}
                  >
                    <Trash2 className="w-3.5 h-3.5" style={{ color: 'var(--brand-danger)' }} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {viewing &&
        createPortal(
          <div
            className="fixed inset-0 z-[1010] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm overflow-y-auto animate-md3-backdrop"
            onClick={() => setViewing(null)}
          >
            <div
              className="w-full max-w-3xl my-auto relative animate-md3-sheet-up"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => setViewing(null)}
                aria-label="Cerrar"
                className="fixed sm:absolute top-4 right-4 z-10 w-9 h-9 rounded-full bg-zinc-900/80 text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
              <ReceiptDocumentView receipt={viewing} branding={branding} />
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}

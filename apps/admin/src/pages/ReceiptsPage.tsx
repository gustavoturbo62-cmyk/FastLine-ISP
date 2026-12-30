import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  CalendarClock,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  MessageCircle,
  Receipt as ReceiptIcon,
  Send,
} from 'lucide-react';
import { apiFetch } from '../lib/api.js';
import { useAuth } from '../providers/AuthProvider.js';
import { useToast } from '../providers/GlobalToastProvider.js';
import { GlobalDataTable, type TableColumn } from '../components/GlobalDataTable.js';
import { GlobalTabs } from '../components/GlobalTabs.js';
import {
  ReceiptScheduleModal,
  type ReceiptScheduleSample,
} from '../components/ReceiptScheduleModal.js';

type ReceiptStatus = 'PENDING' | 'PAID' | 'OVERDUE' | 'VOID';

interface ReceiptRow {
  id: string;
  code: string;
  periodLabel: string;
  dueDate: string;
  issuedAt: string;
  status: ReceiptStatus;
  totalCents: number;
  currency: string;
  publicToken: string;
  customer: {
    id: string;
    fullName: string;
    documentType: string;
    documentNumber: string | null;
    email: string | null;
    phone: string | null;
  };
  service: {
    id: string;
    name: string;
    downloadMbps: number | null;
    uploadMbps: number | null;
  } | null;
}

type StatusTab = 'ALL' | 'PENDING' | 'PAID' | 'OVERDUE';
type SortMode = 'dueDate_asc' | 'dueDate_desc' | 'dni_asc' | 'plan_asc';

const STATUS_BADGE: Record<ReceiptStatus, { label: string; color: string; bg: string }> = {
  PAID: { label: 'Pagado', color: '#059669', bg: 'rgba(16, 185, 129, 0.14)' },
  PENDING: { label: 'Pendiente', color: '#d97706', bg: 'rgba(245, 158, 11, 0.15)' },
  OVERDUE: { label: 'Vencido', color: '#dc2626', bg: 'rgba(239, 68, 68, 0.14)' },
  VOID: { label: 'Anulado', color: '#6b7280', bg: 'rgba(107, 114, 128, 0.15)' },
};

function formatMoney(cents: number, currency = 'PEN') {
  const symbol = currency === 'USD' ? '$' : currency === 'EUR' ? '€' : 'S/';
  return `${symbol} ${(cents / 100).toFixed(2)}`;
}

export function ReceiptsPage() {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [rows, setRows] = useState<ReceiptRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusTab, setStatusTab] = useState<StatusTab>('ALL');
  const [sortMode, setSortMode] = useState<SortMode>('dueDate_asc');
  const [scheduleOpen, setScheduleOpen] = useState(false);

  const loadReceipts = useCallback(async () => {
    setLoading(true);
    const res = await apiFetch<ReceiptRow[] | { items: ReceiptRow[] }>('/admin/api/v1/receipts');
    setLoading(false);
    if (res.ok && res.data) {
      const list = Array.isArray(res.data) ? res.data : res.data.items ?? [];
      setRows(list);
    } else if (res.ok || res.error.code !== 'ABORTED') {
      showToast({
        variant: 'error',
        title: 'Error al cargar recibos',
        description: !res.ok ? res.error.message : undefined,
      });
    }
  }, [showToast]);

  useEffect(() => {
    void loadReceipts();
  }, [loadReceipts]);

  const counts = useMemo(() => {
    return {
      ALL: rows.length,
      PENDING: rows.filter((r) => r.status === 'PENDING').length,
      PAID: rows.filter((r) => r.status === 'PAID').length,
      OVERDUE: rows.filter((r) => r.status === 'OVERDUE').length,
    };
  }, [rows]);

  const tabs = useMemo(
    () => [
      { id: 'ALL' as const, label: 'Todos', icon: ReceiptIcon, badge: counts.ALL },
      { id: 'PENDING' as const, label: 'Pendientes', icon: Clock, badge: counts.PENDING },
      { id: 'PAID' as const, label: 'Pagados', icon: CheckCircle2, badge: counts.PAID },
      { id: 'OVERDUE' as const, label: 'Vencidos', icon: AlertTriangle, badge: counts.OVERDUE },
    ],
    [counts],
  );

  const sortedRows = useMemo(() => {
    const filtered = statusTab === 'ALL' ? rows : rows.filter((r) => r.status === statusTab);
    return [...filtered].sort((a, b) => {
      if (sortMode === 'dueDate_asc') {
        return new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime();
      }
      if (sortMode === 'dueDate_desc') {
        return new Date(b.dueDate).getTime() - new Date(a.dueDate).getTime();
      }
      if (sortMode === 'dni_asc') {
        return (a.customer.documentNumber || '').localeCompare(b.customer.documentNumber || '');
      }
      // plan_asc
      return (a.service?.name || '').localeCompare(b.service?.name || '');
    });
  }, [rows, statusTab, sortMode]);

  const samples: ReceiptScheduleSample[] = useMemo(
    () =>
      rows.slice(0, 25).map((r) => ({
        id: r.id,
        code: r.code,
        customerName: r.customer.fullName,
        dni: r.customer.documentNumber || '—',
        phone: r.customer.phone || '',
        email: r.customer.email || '',
        planName: r.service?.name || 'Internet FTTH',
        speedLabel:
          r.service?.downloadMbps || r.service?.uploadMbps
            ? `${r.service.downloadMbps ?? 0} / ${r.service.uploadMbps ?? 0} Mbps`
            : 'Ilimitado',
        amountLabel: formatMoney(r.totalCents, r.currency),
        dueDateLabel: new Date(r.dueDate).toLocaleDateString('es-PE'),
        receiptUrl: `${window.location.origin}/admin/recibos/${r.publicToken}`,
      })),
    [rows],
  );

  async function handleMarkPaid(row: ReceiptRow) {
    const res = await apiFetch(`/admin/api/v1/receipts/${row.id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'PAID' }),
    });
    if (res.ok) {
      showToast({ variant: 'success', title: `Recibo ${row.code} marcado como pagado` });
      void loadReceipts();
    } else {
      showToast({ variant: 'error', title: 'Error', description: res.error.message });
    }
  }

  function handleCopyUrl(row: ReceiptRow) {
    const url = `${window.location.origin}/admin/recibos/${row.publicToken}`;
    void navigator.clipboard.writeText(url).then(() => {
      showToast({ variant: 'success', title: 'Enlace del recibo copiado' });
    });
  }

  function handleOpenWhatsapp(row: ReceiptRow) {
    const url = `${window.location.origin}/admin/recibos/${row.publicToken}`;
    const phone = (row.customer.phone || '').replace(/\D+/g, '');
    const msg = `Hola ${row.customer.fullName}, te compartimos tu recibo ${row.code} por ${formatMoney(row.totalCents, row.currency)} (vence el ${new Date(row.dueDate).toLocaleDateString('es-PE')}): ${url}`;
    window.open(
      phone
        ? `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`
        : `https://wa.me/?text=${encodeURIComponent(msg)}`,
      '_blank',
      'noopener,noreferrer',
    );
  }

  const columns: TableColumn<ReceiptRow>[] = [
    {
      key: 'code',
      label: 'Recibo',
      sortable: true,
      csvValue: (r) => r.code,
      render: (r) => (
        <div className="min-w-0">
          <div className="font-mono font-semibold text-xs">{r.code}</div>
          <div className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
            {r.periodLabel}
          </div>
        </div>
      ),
    },
    {
      key: 'customer',
      label: 'Cliente / DNI',
      csvValue: (r) => `${r.customer.fullName} (${r.customer.documentNumber || ''})`,
      render: (r) => (
        <div className="min-w-0">
          <div className="text-xs font-semibold truncate">{r.customer.fullName}</div>
          <div className="text-[11px] font-mono" style={{ color: 'var(--text-muted)' }}>
            {r.customer.documentType}: {r.customer.documentNumber || '—'}
          </div>
        </div>
      ),
    },
    {
      key: 'plan',
      label: 'Plan',
      csvValue: (r) => r.service?.name || 'Sin plan',
      render: (r) => (
        <div className="min-w-0">
          <div className="text-xs font-medium truncate">{r.service?.name || 'Sin plan'}</div>
          {(r.service?.downloadMbps || r.service?.uploadMbps) && (
            <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              {r.service.downloadMbps ?? 0} / {r.service.uploadMbps ?? 0} Mbps
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'dueDate',
      label: 'Vencimiento',
      sortable: true,
      csvValue: (r) => new Date(r.dueDate).toLocaleDateString('es-PE'),
      render: (r) => (
        <span className="inline-flex items-center gap-1.5 text-xs tabular-nums">
          <CalendarClock className="w-3.5 h-3.5 opacity-60" />
          {new Date(r.dueDate).toLocaleDateString('es-PE')}
        </span>
      ),
    },
    {
      key: 'totalCents',
      label: 'Monto',
      sortable: true,
      csvValue: (r) => formatMoney(r.totalCents, r.currency),
      render: (r) => (
        <span className="text-xs font-semibold tabular-nums">
          {formatMoney(r.totalCents, r.currency)}
        </span>
      ),
    },
    {
      key: 'status',
      label: 'Estado',
      csvValue: (r) => STATUS_BADGE[r.status]?.label || r.status,
      render: (r) => {
        const meta = STATUS_BADGE[r.status];
        return (
          <span
            className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold"
            style={{ backgroundColor: meta.bg, color: meta.color }}
          >
            {meta.label}
          </span>
        );
      },
    },
    {
      key: 'actions',
      label: 'Acciones',
      align: 'right',
      render: (r) => (
        <div className="inline-flex items-center gap-1">
          <a
            href={`/admin/recibos/${r.publicToken}`}
            target="_blank"
            rel="noreferrer"
            title="Abrir recibo público"
            className="w-8 h-8 rounded-full border inline-flex items-center justify-center hover:border-[var(--brand-accent)]"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
          <button
            type="button"
            onClick={() => handleCopyUrl(r)}
            title="Copiar URL del recibo"
            className="w-8 h-8 rounded-full border inline-flex items-center justify-center cursor-pointer hover:border-[var(--brand-accent)]"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
          >
            <Copy className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => handleOpenWhatsapp(r)}
            title="Enviar recibo por WhatsApp"
            className="w-8 h-8 rounded-full border inline-flex items-center justify-center cursor-pointer hover:border-emerald-500"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-canvas)',
              color: '#059669',
            }}
          >
            <MessageCircle className="w-3.5 h-3.5" />
          </button>
          {r.status !== 'PAID' && r.status !== 'VOID' && (
            <button
              type="button"
              onClick={() => void handleMarkPaid(r)}
              title="Marcar como pagado"
              className="h-8 px-2.5 rounded-full border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer hover:border-emerald-500"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-canvas)',
                color: '#059669',
              }}
            >
              <CheckCircle2 className="w-3 h-3" />
              <span className="hidden xl:inline">Pagado</span>
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4 min-w-0">
      {/* Single-line Tabs + Schedule Sends Button */}
      <div className="flex items-center gap-3 min-w-0">
        <div className="min-w-0 flex-1">
          <GlobalTabs
            tabs={tabs}
            activeTab={statusTab}
            onChange={setStatusTab}
            ariaLabel="Filtrar recibos por estado"
          />
        </div>

        <button
          type="button"
          onClick={() => setScheduleOpen(true)}
          className="h-10 px-4 rounded-full text-xs font-semibold inline-flex items-center gap-2 cursor-pointer shrink-0 transition-all hover:brightness-95 active:scale-[0.98]"
          style={{
            backgroundColor: 'var(--brand-primary)',
            color: 'var(--brand-primary-foreground)',
          }}
        >
          <Send className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Programar envíos</span>
          <span className="sm:hidden">Envíos</span>
        </button>
      </div>

      {/* Receipts Data Table */}
      <GlobalDataTable
        rows={sortedRows}
        columns={columns}
        loading={loading}
        searchPlaceholder="Buscar por recibo, cliente, DNI o plan..."
        emptyMessage="No hay recibos registrados."
        csvFilename="recibos.csv"
        toolbarFilters={
          <div className="inline-flex items-center gap-1.5">
            <ArrowUpDown className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
            <select
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as SortMode)}
              aria-label="Organizar recibos por"
              className="h-10 px-3 rounded-xl border text-xs font-medium outline-none"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-canvas)',
                color: 'var(--text-primary)',
              }}
            >
              <option value="dueDate_asc">Vencimiento (próximos)</option>
              <option value="dueDate_desc">Vencimiento (lejanos)</option>
              <option value="dni_asc">DNI (A–Z)</option>
              <option value="plan_asc">Plan (A–Z)</option>
            </select>
          </div>
        }
      />

      {/* Schedule & Template Preview Modal */}
      <ReceiptScheduleModal
        open={scheduleOpen}
        onClose={() => setScheduleOpen(false)}
        tenantId={user?.activeTenant?.id}
        samples={samples}
      />
    </div>
  );
}

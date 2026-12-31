import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Banknote,
  BarChart3,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  RefreshCw,
  Search,
  TrendingUp,
  Wallet,
  XCircle,
} from 'lucide-react';
import { GlobalTabs, type GlobalTabItem } from '../components/GlobalTabs.js';
import {
  BoardAreaChart,
  BoardBarChart,
  BoardChartCard,
  BoardMeterBar,
} from '../components/boardui/BoardCharts.js';
import { apiFetch } from '../lib/api.js';
import { useAuth } from '../providers/AuthProvider.js';

type ReportTab = 'financial' | 'installations';
type PeriodMode = 'month' | 'year' | 'range';

const REPORT_TABS: ReadonlyArray<GlobalTabItem<ReportTab>> = [
  { id: 'financial', label: 'Reporte financiero', icon: Banknote },
  { id: 'installations', label: 'Reporte de instalaciones', icon: ClipboardCheck },
];

const PERIOD_MODES: ReadonlyArray<GlobalTabItem<PeriodMode>> = [
  { id: 'month', label: 'Por mes' },
  { id: 'year', label: 'Por año' },
  { id: 'range', label: 'Período / Rango' },
];

const MONTHS = [
  { value: 1, label: 'Enero' },
  { value: 2, label: 'Febrero' },
  { value: 3, label: 'Marzo' },
  { value: 4, label: 'Abril' },
  { value: 5, label: 'Mayo' },
  { value: 6, label: 'Junio' },
  { value: 7, label: 'Julio' },
  { value: 8, label: 'Agosto' },
  { value: 9, label: 'Septiembre' },
  { value: 10, label: 'Octubre' },
  { value: 11, label: 'Noviembre' },
  { value: 12, label: 'Diciembre' },
];

interface FinancialReportData {
  currency: string;
  period: { mode: PeriodMode; year: number; month: number; startDate: string; endDate: string; label: string };
  summary: {
    totalCents: number;
    paidCents: number;
    pendingCents: number;
    overdueCents: number;
    voidCents: number;
    receiptsCount: number;
    paidCount: number;
    pendingCount: number;
    overdueCount: number;
    voidCount: number;
    collectionRate: number;
  };
  series: Array<{ dateKey: string; label: string; paidCents: number; pendingCents: number; overdueCents: number }>;
  byService: Array<{ name: string; paidCents: number; pendingCents: number; count: number }>;
  receipts: Array<{
    id: string;
    code: string;
    periodLabel: string;
    status: string;
    currency: string;
    totalCents: number;
    issuedAt: string;
    dueDate: string;
    paidAt: string | null;
    customerName: string;
    customerDoc: string | null;
    billingDay: number | null;
    serviceName: string;
  }>;
}

interface InstallationsReportData {
  period: { mode: PeriodMode; year: number; month: number; startDate: string; endDate: string; label: string };
  summary: {
    total: number;
    completed: number;
    inProgress: number;
    scheduled: number;
    cancelled: number;
    completionRate: number;
  };
  series: Array<{ dateKey: string; label: string; completed: number; inProgress: number; scheduled: number }>;
  items: Array<{
    id: string;
    code: string;
    customerName: string;
    technicianName: string;
    address: string;
    status: string;
    createdAt: string;
    scheduledAt: string | null;
  }>;
}

const RECEIPT_STATUS_META: Record<string, { label: string; bg: string; color: string }> = {
  PAID: { label: 'Cobrado', bg: 'color-mix(in srgb, #10b981 14%, transparent)', color: '#059669' },
  PENDING: { label: 'Pendiente', bg: 'color-mix(in srgb, #f59e0b 15%, transparent)', color: '#d97706' },
  OVERDUE: { label: 'Vencido', bg: 'color-mix(in srgb, #dc2626 14%, transparent)', color: '#dc2626' },
  VOID: { label: 'Anulado', bg: 'var(--bg-subtle)', color: 'var(--text-muted)' },
};

const INST_STATUS_META: Record<string, { label: string; bg: string; color: string }> = {
  COMPLETED: { label: 'Completada', bg: 'color-mix(in srgb, #10b981 14%, transparent)', color: '#059669' },
  INSTALLED: { label: 'Instalada', bg: 'color-mix(in srgb, #10b981 14%, transparent)', color: '#059669' },
  IN_PROGRESS: { label: 'En progreso', bg: 'color-mix(in srgb, #2563eb 14%, transparent)', color: '#2563eb' },
  SCHEDULED: { label: 'Programada', bg: 'color-mix(in srgb, #f59e0b 15%, transparent)', color: '#d97706' },
  DRAFT: { label: 'Borrador', bg: 'var(--bg-subtle)', color: 'var(--text-muted)' },
  CANCELLED: { label: 'Cancelada', bg: 'color-mix(in srgb, #dc2626 14%, transparent)', color: '#dc2626' },
};

function formatCurrency(cents: number, currency: string): string {
  const amount = cents / 100;
  try {
    return new Intl.NumberFormat('es-PE', {
      style: 'currency',
      currency: currency || 'PEN',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

function downloadCsv(filename: string, headers: string[], rows: string[][]) {
  const escape = (v: string) => `"${v.replace(/"/g, '""')}"`;
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function ReportsPage() {
  const { user } = useAuth();
  const activeTenantId = user?.activeTenant?.id ?? null;

  const now = new Date();
  const defaultYear = now.getFullYear();
  const defaultMonth = now.getMonth() + 1;
  const defaultStart = `${defaultYear}-${String(defaultMonth).padStart(2, '0')}-01`;
  const defaultEnd = now.toISOString().slice(0, 10);

  const [tab, setTab] = useState<ReportTab>('financial');
  const [mode, setMode] = useState<PeriodMode>('month');
  const [year, setYear] = useState(defaultYear);
  const [month, setMonth] = useState(defaultMonth);
  const [startDate, setStartDate] = useState(defaultStart);
  const [endDate, setEndDate] = useState(defaultEnd);
  const [status, setStatus] = useState('ALL');
  const [billingDay, setBillingDay] = useState('');
  const [search, setSearch] = useState('');

  const [financial, setFinancial] = useState<FinancialReportData | null>(null);
  const [installations, setInstallations] = useState<InstallationsReportData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const yearOptions = useMemo(() => {
    const arr: number[] = [];
    for (let y = defaultYear - 3; y <= defaultYear + 1; y += 1) arr.push(y);
    return arr;
  }, [defaultYear]);

  const loadReport = useCallback(async () => {
    setLoading(true);
    setError(null);

    const params = new URLSearchParams();
    params.set('mode', mode);
    if (mode === 'year') {
      params.set('year', String(year));
    } else if (mode === 'month') {
      params.set('year', String(year));
      params.set('month', String(month));
    } else {
      params.set('startDate', startDate);
      params.set('endDate', endDate);
    }
    if (status && status !== 'ALL') params.set('status', status);
    if (search.trim()) params.set('search', search.trim());
    if (tab === 'financial' && billingDay) params.set('billingDay', billingDay);

    if (tab === 'financial') {
      const res = await apiFetch<FinancialReportData>(
        `/admin/api/v1/reports/financial?${params.toString()}`,
      );
      if (res.ok) setFinancial(res.data);
      else setError(res.error.message || 'No se pudo cargar el reporte financiero.');
    } else {
      const res = await apiFetch<InstallationsReportData>(
        `/admin/api/v1/reports/installations?${params.toString()}`,
      );
      if (res.ok) setInstallations(res.data);
      else setError(res.error.message || 'No se pudo cargar el reporte de instalaciones.');
    }
    setLoading(false);
  }, [tab, mode, year, month, startDate, endDate, status, billingDay, search]);

  useEffect(() => {
    void loadReport();
  }, [loadReport, activeTenantId]);

  const currency = financial?.currency ?? 'PEN';

  function handleExportCsv() {
    if (tab === 'financial' && financial) {
      downloadCsv(
        `reporte-financiero-${financial.period.mode}-${financial.period.startDate}.csv`,
        ['Código', 'Cliente', 'Documento', 'Plan', 'Período', 'Estado', 'Monto', 'Emisión', 'Vencimiento'],
        financial.receipts.map((r) => [
          r.code,
          r.customerName,
          r.customerDoc ?? '',
          r.serviceName,
          r.periodLabel,
          RECEIPT_STATUS_META[r.status]?.label ?? r.status,
          formatCurrency(r.totalCents, r.currency),
          new Date(r.issuedAt).toLocaleDateString('es-PE'),
          new Date(r.dueDate).toLocaleDateString('es-PE'),
        ]),
      );
    } else if (tab === 'installations' && installations) {
      downloadCsv(
        `reporte-instalaciones-${installations.period.mode}-${installations.period.startDate}.csv`,
        ['Código', 'Cliente', 'Técnico', 'Dirección', 'Estado', 'Fecha creación'],
        installations.items.map((r) => [
          r.code,
          r.customerName,
          r.technicianName,
          r.address,
          INST_STATUS_META[r.status]?.label ?? r.status,
          new Date(r.createdAt).toLocaleDateString('es-PE'),
        ]),
      );
    }
  }

  return (
    <div className="space-y-5 min-w-0">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0">
        <div className="min-w-0">
          <h1
            className="text-xl font-semibold tracking-tight flex items-center gap-2"
            style={{ color: 'var(--text-primary)' }}
          >
            <BarChart3 className="w-5 h-5 shrink-0" style={{ color: 'var(--brand-accent)' }} />
            Reportes y Finanzas
          </h1>
          <p className="text-xs mt-0.5 truncate" style={{ color: 'var(--text-muted)' }}>
            Análisis dinámico de cobranza e instalaciones ·{' '}
            {tab === 'financial' ? financial?.period.label : installations?.period.label}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={loading}
            className="h-9 px-3.5 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:border-[var(--brand-accent)] disabled:opacity-50"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-surface)',
              color: 'var(--text-primary)',
            }}
          >
            <Download className="w-3.5 h-3.5" />
            Exportar CSV
          </button>
          <button
            type="button"
            onClick={() => void loadReport()}
            disabled={loading}
            title="Actualizar reporte"
            className="h-9 w-9 rounded-full border inline-flex items-center justify-center cursor-pointer hover:border-[var(--brand-accent)] disabled:opacity-50"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-surface)',
              color: 'var(--text-primary)',
            }}
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Main Module Tabs */}
      <div className="overflow-x-auto">
        <GlobalTabs
          tabs={REPORT_TABS}
          activeTab={tab}
          onChange={(next) => {
            setTab(next);
            setStatus('ALL');
          }}
          ariaLabel="Tipo de reporte"
        />
      </div>

      {/* Dynamic Filters Bar */}
      <div
        className="rounded-3xl border p-4 space-y-3"
        style={{
          borderColor: 'var(--border-subtle)',
          backgroundColor: 'var(--bg-surface)',
          boxShadow: 'var(--md3-elevation-1)',
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="overflow-x-auto">
            <GlobalTabs
              tabs={PERIOD_MODES}
              activeTab={mode}
              onChange={(next) => setMode(next)}
              ariaLabel="Granularidad del período"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {mode === 'month' && (
              <>
                <select
                  value={month}
                  onChange={(e) => setMonth(Number(e.target.value))}
                  aria-label="Mes"
                  className="h-9 rounded-full border px-3.5 text-xs font-medium outline-none"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-canvas)',
                  }}
                >
                  {MONTHS.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
                <select
                  value={year}
                  onChange={(e) => setYear(Number(e.target.value))}
                  aria-label="Año"
                  className="h-9 rounded-full border px-3.5 text-xs font-medium outline-none tabular-nums"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-canvas)',
                  }}
                >
                  {yearOptions.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </>
            )}

            {mode === 'year' && (
              <select
                value={year}
                onChange={(e) => setYear(Number(e.target.value))}
                aria-label="Año"
                className="h-9 rounded-full border px-3.5 text-xs font-medium outline-none tabular-nums"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-canvas)',
                }}
              >
                {yearOptions.map((y) => (
                  <option key={y} value={y}>
                    Año {y}
                  </option>
                ))}
              </select>
            )}

            {mode === 'range' && (
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 text-xs">
                  <Calendar className="w-3.5 h-3.5" style={{ color: 'var(--text-muted)' }} />
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="h-9 rounded-full border px-3 text-xs outline-none"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-canvas)',
                    }}
                  />
                </label>
                <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  a
                </span>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="h-9 rounded-full border px-3 text-xs outline-none"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-canvas)',
                  }}
                />
              </div>
            )}
          </div>
        </div>

        {/* Secondary Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div className="relative sm:col-span-1">
            <Search
              className="w-3.5 h-3.5 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              style={{ color: 'var(--text-muted)' }}
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                tab === 'financial'
                  ? 'Buscar cliente, DNI o código...'
                  : 'Buscar cliente, técnico o código...'
              }
              className="w-full h-9 pl-9 pr-3 rounded-full border text-xs outline-none"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-canvas)',
              }}
            />
          </div>

          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            aria-label="Filtrar por estado"
            className="h-9 rounded-full border px-3.5 text-xs outline-none"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-canvas)',
            }}
          >
            <option value="ALL">Todos los estados</option>
            {tab === 'financial' ? (
              <>
                <option value="PAID">Cobrado</option>
                <option value="PENDING">Pendiente</option>
                <option value="OVERDUE">Vencido</option>
                <option value="VOID">Anulado</option>
              </>
            ) : (
              <>
                <option value="COMPLETED">Completadas</option>
                <option value="IN_PROGRESS">En progreso</option>
                <option value="SCHEDULED">Programadas</option>
                <option value="CANCELLED">Canceladas</option>
              </>
            )}
          </select>

          {tab === 'financial' ? (
            <select
              value={billingDay}
              onChange={(e) => setBillingDay(e.target.value)}
              aria-label="Día de facturación"
              className="h-9 rounded-full border px-3.5 text-xs outline-none"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-canvas)',
              }}
            >
              <option value="">Todos los días de pago</option>
              {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                <option key={d} value={String(d)}>
                  Día de pago {d}
                </option>
              ))}
            </select>
          ) : (
            <div />
          )}
        </div>
      </div>

      {/* Error */}
      {error && (
        <div
          className="rounded-2xl border p-3.5 flex items-center gap-2 text-xs"
          style={{
            borderColor: 'color-mix(in srgb, var(--brand-danger) 35%, transparent)',
            backgroundColor: 'var(--md3-danger-container)',
            color: 'var(--brand-danger)',
          }}
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {tab === 'financial' ? (
        <>
          {/* Hero Banner + 3 Vivid KPI Cards */}
          <div className="space-y-3">
            <div
              className="relative rounded-3xl overflow-hidden px-6 py-6 sm:py-8 text-white flex flex-col items-center justify-center text-center"
              style={{
                background: 'linear-gradient(135deg, #059669 0%, #16a34a 55%, #0d9488 100%)',
                boxShadow: '0 12px 28px -12px rgba(5, 150, 105, 0.45)',
              }}
            >
              <Banknote
                aria-hidden="true"
                className="pointer-events-none absolute right-6 top-1/2 -translate-y-1/2 w-24 h-24 text-white/[0.14]"
                strokeWidth={1.4}
              />
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px] font-semibold mb-2">
                <TrendingUp className="w-3.5 h-3.5" />
                Efectividad de cobro: {financial?.summary.collectionRate ?? 0}%
              </span>
              <div className="text-3xl sm:text-5xl font-extrabold tracking-tight tabular-nums drop-shadow-sm">
                {loading && !financial ? '—' : formatCurrency(financial?.summary.paidCents ?? 0, currency)}
              </div>
              <div className="text-xs sm:text-sm font-medium text-white/85 mt-1">
                Total cobrado en {financial?.period.label ?? 'el período'} ({financial?.summary.paidCount ?? 0} recibos)
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                {
                  title: 'Saldo vencido en período',
                  value: formatCurrency(financial?.summary.overdueCents ?? 0, currency),
                  meta: `${financial?.summary.overdueCount ?? 0} recibos vencidos`,
                  icon: Wallet,
                  gradient: 'linear-gradient(135deg, #dc2626 0%, #e11d48 100%)',
                  shadow: 'rgba(220, 38, 38, 0.3)',
                },
                {
                  title: 'Total facturado en período',
                  value: formatCurrency(financial?.summary.totalCents ?? 0, currency),
                  meta: `${financial?.summary.receiptsCount ?? 0} recibos emitidos`,
                  icon: Banknote,
                  gradient: 'linear-gradient(135deg, #0284c7 0%, #0891b2 100%)',
                  shadow: 'rgba(2, 132, 199, 0.3)',
                },
                {
                  title: 'Pagos pendientes en período',
                  value: formatCurrency(financial?.summary.pendingCents ?? 0, currency),
                  meta: `${financial?.summary.pendingCount ?? 0} recibos por cobrar`,
                  icon: Clock,
                  gradient: 'linear-gradient(135deg, #d97706 0%, #f59e0b 100%)',
                  shadow: 'rgba(217, 119, 6, 0.3)',
                },
              ].map((card) => {
                const Icon = card.icon;
                return (
                  <div
                    key={card.title}
                    className="relative rounded-2xl overflow-hidden p-4 sm:p-5 text-white"
                    style={{
                      background: card.gradient,
                      boxShadow: `0 8px 20px -10px ${card.shadow}`,
                    }}
                  >
                    <Icon
                      aria-hidden="true"
                      className="pointer-events-none absolute right-3 bottom-2 w-16 h-16 text-white/[0.16]"
                      strokeWidth={1.5}
                    />
                    <div className="relative z-10 text-2xl sm:text-3xl font-extrabold tabular-nums tracking-tight">
                      {loading && !financial ? '—' : card.value}
                    </div>
                    <div className="relative z-10 text-xs font-semibold text-white/90 mt-1">
                      {card.title}
                    </div>
                    <div className="relative z-10 text-[11px] text-white/75 mt-0.5 tabular-nums">
                      {card.meta}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Charts Row */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 min-w-0">
            <div className="lg:col-span-8 min-w-0">
              <BoardChartCard
                title="Evolución de ingresos y cobranza"
                subtitle={`Serie dinámica (${mode === 'year' ? 'mensual' : 'diaria'}) · ${financial?.period.label ?? ''}`}
                highlight={formatCurrency(financial?.summary.paidCents ?? 0, currency)}
              >
                {loading && !financial ? (
                  <div className="h-[230px] rounded-2xl bui-skeleton" />
                ) : (
                  <BoardAreaChart
                    data={financial?.series ?? []}
                    formatValue={(v) => formatCurrency(v, currency)}
                    series={[
                      { key: 'paidCents', label: 'Cobrado', color: 'var(--bui-success)' },
                      { key: 'pendingCents', label: 'Pendiente', color: 'var(--bui-warning)' },
                      { key: 'overdueCents', label: 'Vencido', color: 'var(--bui-danger)' },
                    ]}
                  />
                )}
              </BoardChartCard>
            </div>

            <div className="lg:col-span-4 min-w-0 space-y-4">
              <BoardChartCard title="Distribución de estados" subtitle="Según monto facturado">
                <BoardMeterBar
                  segments={[
                    { key: 'paid', label: 'Cobrado', value: financial?.summary.paidCents ?? 0, color: 'var(--bui-success)' },
                    { key: 'pending', label: 'Pendiente', value: financial?.summary.pendingCents ?? 0, color: 'var(--bui-warning)' },
                    { key: 'overdue', label: 'Vencido', value: financial?.summary.overdueCents ?? 0, color: 'var(--bui-danger)' },
                  ]}
                />
              </BoardChartCard>

              <BoardChartCard title="Ingresos por plan" subtitle="Principales servicios del período">
                <div className="space-y-2">
                  {(financial?.byService ?? []).map((svc) => (
                    <div
                      key={svc.name}
                      className="flex items-center justify-between gap-2 text-xs rounded-xl border px-3 py-2"
                      style={{
                        borderColor: 'var(--border-subtle)',
                        backgroundColor: 'var(--bg-canvas)',
                      }}
                    >
                      <div className="min-w-0">
                        <div className="font-semibold truncate">{svc.name}</div>
                        <div className="text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
                          {svc.count} recibo(s)
                        </div>
                      </div>
                      <div className="text-right tabular-nums shrink-0">
                        <div className="font-bold text-emerald-600">
                          {formatCurrency(svc.paidCents, currency)}
                        </div>
                        {svc.pendingCents > 0 && (
                          <div className="text-[10px] text-amber-600">
                            Pend: {formatCurrency(svc.pendingCents, currency)}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                  {(financial?.byService.length ?? 0) === 0 && (
                    <div className="text-xs py-2" style={{ color: 'var(--text-muted)' }}>
                      Sin movimientos en este período.
                    </div>
                  )}
                </div>
              </BoardChartCard>
            </div>
          </div>

          {/* Detail Table */}
          <div
            className="rounded-3xl border overflow-hidden"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
          >
            <div className="px-5 py-3.5 border-b flex items-center justify-between gap-2" style={{ borderColor: 'var(--border-subtle)' }}>
              <span className="text-xs font-semibold">
                Detalle de recibos ({financial?.receipts.length ?? 0})
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}>
                    <th className="px-4 py-2.5 font-semibold">Código</th>
                    <th className="px-4 py-2.5 font-semibold">Cliente</th>
                    <th className="px-4 py-2.5 font-semibold">Plan</th>
                    <th className="px-4 py-2.5 font-semibold">Período</th>
                    <th className="px-4 py-2.5 font-semibold">Estado</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Monto</th>
                    <th className="px-4 py-2.5 font-semibold">Emisión</th>
                  </tr>
                </thead>
                <tbody>
                  {(financial?.receipts ?? []).map((r) => {
                    const meta = RECEIPT_STATUS_META[r.status] ?? { label: r.status, bg: 'var(--bg-subtle)', color: 'var(--text-muted)' };
                    return (
                      <tr key={r.id} className="border-b last:border-b-0" style={{ borderColor: 'var(--border-subtle)' }}>
                        <td className="px-4 py-2.5 font-mono font-semibold whitespace-nowrap">{r.code}</td>
                        <td className="px-4 py-2.5">
                          <div className="font-semibold truncate max-w-[200px]">{r.customerName}</div>
                          {r.customerDoc && <div className="text-[10.5px] font-mono" style={{ color: 'var(--text-muted)' }}>{r.customerDoc}</div>}
                        </td>
                        <td className="px-4 py-2.5 truncate max-w-[160px]">{r.serviceName}</td>
                        <td className="px-4 py-2.5 whitespace-nowrap">{r.periodLabel}</td>
                        <td className="px-4 py-2.5 whitespace-nowrap">
                          <span className="inline-flex px-2 py-0.5 rounded-full text-[10.5px] font-semibold" style={{ backgroundColor: meta.bg, color: meta.color }}>
                            {meta.label}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono font-bold tabular-nums whitespace-nowrap">
                          {formatCurrency(r.totalCents, r.currency)}
                        </td>
                        <td className="px-4 py-2.5 tabular-nums whitespace-nowrap" style={{ color: 'var(--text-muted)' }}>
                          {new Date(r.issuedAt).toLocaleDateString('es-PE')}
                        </td>
                      </tr>
                    );
                  })}
                  {(financial?.receipts.length ?? 0) === 0 && (
                    <tr>
                      <td colSpan={7} className="px-4 py-10 text-center" style={{ color: 'var(--text-muted)' }}>
                        {loading ? 'Cargando datos...' : 'No hay recibos para el período y filtros seleccionados.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : (
        <>
          {/* Installations Hero Banner + 3 Vivid KPI Cards */}
          <div className="space-y-3">
            <div
              className="relative rounded-3xl overflow-hidden px-6 py-6 sm:py-8 text-white flex flex-col items-center justify-center text-center"
              style={{
                background: 'linear-gradient(135deg, #2563eb 0%, #4f46e5 100%)',
                boxShadow: '0 12px 28px -12px rgba(37, 99, 235, 0.45)',
              }}
            >
              <ClipboardCheck
                aria-hidden="true"
                className="pointer-events-none absolute right-6 top-1/2 -translate-y-1/2 w-24 h-24 text-white/[0.14]"
                strokeWidth={1.4}
              />
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px] font-semibold mb-2">
                Tasa de finalización: {installations?.summary.completionRate ?? 0}%
              </span>
              <div className="text-3xl sm:text-5xl font-extrabold tracking-tight tabular-nums drop-shadow-sm">
                {loading && !installations ? '—' : installations?.summary.total ?? 0}
              </div>
              <div className="text-xs sm:text-sm font-medium text-white/85 mt-1">
                Total de instalaciones en {installations?.period.label ?? 'el período'}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                {
                  title: 'Completadas',
                  value: String(installations?.summary.completed ?? 0),
                  icon: CheckCircle2,
                  gradient: 'linear-gradient(135deg, #059669 0%, #16a34a 100%)',
                  shadow: 'rgba(5, 150, 105, 0.3)',
                },
                {
                  title: 'En progreso / Programadas',
                  value: String((installations?.summary.inProgress ?? 0) + (installations?.summary.scheduled ?? 0)),
                  icon: Clock,
                  gradient: 'linear-gradient(135deg, #d97706 0%, #f59e0b 100%)',
                  shadow: 'rgba(217, 119, 6, 0.3)',
                },
                {
                  title: 'Canceladas',
                  value: String(installations?.summary.cancelled ?? 0),
                  icon: XCircle,
                  gradient: 'linear-gradient(135deg, #dc2626 0%, #e11d48 100%)',
                  shadow: 'rgba(220, 38, 38, 0.3)',
                },
              ].map((card) => {
                const Icon = card.icon;
                return (
                  <div
                    key={card.title}
                    className="relative rounded-2xl overflow-hidden p-4 sm:p-5 text-white"
                    style={{
                      background: card.gradient,
                      boxShadow: `0 8px 20px -10px ${card.shadow}`,
                    }}
                  >
                    <Icon
                      aria-hidden="true"
                      className="pointer-events-none absolute right-3 bottom-2 w-16 h-16 text-white/[0.16]"
                      strokeWidth={1.5}
                    />
                    <div className="relative z-10 text-3xl font-extrabold tabular-nums tracking-tight">
                      {loading && !installations ? '—' : card.value}
                    </div>
                    <div className="relative z-10 text-xs font-semibold text-white/90 mt-1">
                      {card.title}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <BoardChartCard
            title="Evolución de instalaciones"
            subtitle={`Serie dinámica (${mode === 'year' ? 'mensual' : 'diaria'}) · ${installations?.period.label ?? ''}`}
          >
            {loading && !installations ? (
              <div className="h-[230px] rounded-2xl bui-skeleton" />
            ) : (
              <BoardBarChart
                data={installations?.series ?? []}
                series={[
                  { key: 'completed', label: 'Completadas', color: 'var(--bui-success)' },
                  { key: 'inProgress', label: 'En progreso', color: 'var(--bui-accent)' },
                  { key: 'scheduled', label: 'Programadas', color: 'var(--bui-warning)' },
                ]}
              />
            )}
          </BoardChartCard>

          <div
            className="rounded-3xl border overflow-hidden"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
          >
            <div className="px-5 py-3.5 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
              <span className="text-xs font-semibold">
                Detalle de actas ({installations?.items.length ?? 0})
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}>
                    <th className="px-4 py-2.5 font-semibold">Código</th>
                    <th className="px-4 py-2.5 font-semibold">Cliente</th>
                    <th className="px-4 py-2.5 font-semibold">Técnico</th>
                    <th className="px-4 py-2.5 font-semibold">Dirección</th>
                    <th className="px-4 py-2.5 font-semibold">Estado</th>
                    <th className="px-4 py-2.5 font-semibold">Fecha</th>
                  </tr>
                </thead>
                <tbody>
                  {(installations?.items ?? []).map((r) => {
                    const meta = INST_STATUS_META[r.status] ?? { label: r.status, bg: 'var(--bg-subtle)', color: 'var(--text-muted)' };
                    return (
                      <tr key={r.id} className="border-b last:border-b-0" style={{ borderColor: 'var(--border-subtle)' }}>
                        <td className="px-4 py-2.5 font-mono font-semibold whitespace-nowrap">{r.code}</td>
                        <td className="px-4 py-2.5 font-semibold truncate max-w-[200px]">{r.customerName}</td>
                        <td className="px-4 py-2.5 truncate max-w-[160px]">{r.technicianName}</td>
                        <td className="px-4 py-2.5 truncate max-w-[220px]" style={{ color: 'var(--text-muted)' }}>{r.address}</td>
                        <td className="px-4 py-2.5 whitespace-nowrap">
                          <span className="inline-flex px-2 py-0.5 rounded-full text-[10.5px] font-semibold" style={{ backgroundColor: meta.bg, color: meta.color }}>
                            {meta.label}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 tabular-nums whitespace-nowrap" style={{ color: 'var(--text-muted)' }}>
                          {new Date(r.createdAt).toLocaleDateString('es-PE')}
                        </td>
                      </tr>
                    );
                  })}
                  {(installations?.items.length ?? 0) === 0 && (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center" style={{ color: 'var(--text-muted)' }}>
                        {loading ? 'Cargando datos...' : 'No hay instalaciones para el período y filtros seleccionados.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

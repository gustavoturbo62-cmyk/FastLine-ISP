import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Cable,
  Clock,
  MessageSquare,
  PauseCircle,
  RefreshCw,
  TrendingUp,
  Users,
  Wallet,
  Wrench,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import type { DashboardMetricsResponse, DashboardRange } from '@fastline/shared';
import { apiFetch } from '../lib/api.js';
import { useAuth } from '../providers/AuthProvider.js';
import { useSystemConfig } from '../providers/SystemConfigProvider.js';
import { GlobalTabs, type GlobalTabItem } from '../components/GlobalTabs.js';
import {
  BoardAreaChart,
  BoardBarChart,
  BoardChartCard,
  BoardFunnelChart,
  BoardMeterBar,
} from '../components/boardui/BoardCharts.js';

const RANGE_TABS: ReadonlyArray<GlobalTabItem<DashboardRange>> = [
  { id: '7d', label: '7 días' },
  { id: '30d', label: '30 días' },
  { id: '90d', label: '90 días' },
  { id: '12m', label: '12 meses' },
];

const CHANNEL_LABELS: Record<string, string> = {
  WHATSAPP: 'WhatsApp',
  WEB: 'Web',
  EMAIL: 'Correo',
  INTERNAL: 'Interno',
};

const CUSTOMER_STATUS_META: Record<string, { label: string; color: string }> = {
  ACTIVE: { label: 'Activos', color: 'var(--bui-success)' },
  PENDING: { label: 'Pendientes', color: 'var(--bui-warning)' },
  SUSPENDED: { label: 'Suspendidos', color: 'var(--bui-danger)' },
  INACTIVE: { label: 'Inactivos', color: 'var(--text-muted)' },
};

function formatCurrency(cents: number, currency: string): string {
  const amount = cents / 100;
  try {
    return new Intl.NumberFormat('es-PE', {
      style: 'currency',
      currency: currency || 'PEN',
      maximumFractionDigits: amount >= 1000 ? 0 : 2,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

function DeltaBadge({ delta, onColor = false }: { delta: number | null; onColor?: boolean }) {
  if (delta === null) {
    return (
      <span
        className="inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[11px] font-semibold"
        style={
          onColor
            ? {
                backgroundColor: 'rgba(255,255,255,0.22)',
                color: '#ffffff',
                backdropFilter: 'blur(4px)',
              }
            : {
                backgroundColor: 'var(--bui-accent-soft)',
                color: 'var(--bui-accent)',
              }
        }
      >
        Nuevo
      </span>
    );
  }
  const positive = delta >= 0;
  const Icon = positive ? ArrowUpRight : ArrowDownRight;
  const color = onColor ? '#ffffff' : positive ? 'var(--bui-success)' : 'var(--bui-danger)';
  const bg = onColor
    ? 'rgba(255,255,255,0.22)'
    : positive
      ? 'color-mix(in srgb, var(--bui-success) 13%, transparent)'
      : 'var(--bui-danger-soft)';

  return (
    <span
      className="inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums"
      style={{ backgroundColor: bg, color }}
    >
      <Icon className="w-3 h-3" />
      {positive ? `+${delta}%` : `${delta}%`}
    </span>
  );
}

export function DashboardPage() {
  const { user } = useAuth();
  const { config } = useSystemConfig();
  const [range, setRange] = useState<DashboardRange>('30d');
  const [metrics, setMetrics] = useState<DashboardMetricsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const activeTenantId = user?.activeTenant?.id ?? null;

  const loadMetrics = useCallback(async (targetRange: DashboardRange, fresh = false) => {
    setLoading(true);
    setError(null);
    const res = await apiFetch<DashboardMetricsResponse>(
      `/admin/api/v1/dashboard/metrics?range=${targetRange}${fresh ? '&fresh=1' : ''}`,
    );
    if (res.ok) {
      setMetrics(res.data);
    } else {
      setError(res.error.message || 'No se pudieron cargar las métricas.');
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadMetrics(range);
  }, [range, activeTenantId, loadMetrics]);

  const currency = metrics?.currency ?? 'PEN';

  const suspendedCount =
    metrics?.customersByStatus.find((r) => r.status === 'SUSPENDED')?.count ?? 0;
  const inactiveCount =
    metrics?.customersByStatus.find((r) => r.status === 'INACTIVE')?.count ?? 0;

  const kpiCards = metrics
    ? [
        {
          title: 'Clientes activos',
          value: metrics.kpis.customersActive.value.toLocaleString('es-PE'),
          meta: `${metrics.kpis.customersTotal.toLocaleString('es-PE')} registrados en total`,
          delta: metrics.kpis.customersActive.deltaPercent as number | null,
          icon: Users,
          to: '/customers',
          footerLabel: 'Ver clientes',
          gradient: 'linear-gradient(135deg, #059669 0%, #0d9488 100%)',
          shadowColor: 'rgba(5, 150, 105, 0.28)',
        },
        {
          title: 'Recaudación cobrada',
          value: formatCurrency(metrics.kpis.revenuePaidCents.value, currency),
          meta: `Cobros confirmados en el período`,
          delta: metrics.kpis.revenuePaidCents.deltaPercent as number | null,
          icon: TrendingUp,
          to: '/receipts',
          footerLabel: 'Ver recaudación',
          gradient: 'linear-gradient(135deg, #2563eb 0%, #4f46e5 100%)',
          shadowColor: 'rgba(37, 99, 235, 0.28)',
        },
        {
          title: 'Instalaciones completadas',
          value: metrics.kpis.installationsCompleted.value.toLocaleString('es-PE'),
          meta: `${metrics.kpis.installationsPending.toLocaleString('es-PE')} en proceso/programadas`,
          delta: metrics.kpis.installationsCompleted.deltaPercent as number | null,
          icon: Wrench,
          to: '/installations',
          footerLabel: 'Ver instalaciones',
          gradient: 'linear-gradient(135deg, #7c3aed 0%, #6d28d9 100%)',
          shadowColor: 'rgba(124, 58, 237, 0.28)',
        },
        {
          title: 'Conversaciones abiertas',
          value: metrics.kpis.conversationsOpen.value.toLocaleString('es-PE'),
          meta: `${metrics.kpis.conversationsTotal.toLocaleString('es-PE')} en el período`,
          delta: metrics.kpis.conversationsOpen.deltaPercent as number | null,
          icon: MessageSquare,
          to: '/messages',
          footerLabel: 'Ir a mensajes',
          gradient: 'linear-gradient(135deg, #0284c7 0%, #0891b2 100%)',
          shadowColor: 'rgba(2, 132, 199, 0.28)',
        },
        {
          title: 'Clientes suspendidos',
          value: suspendedCount.toLocaleString('es-PE'),
          meta: `${inactiveCount.toLocaleString('es-PE')} inactivos en cartera`,
          delta: null as number | null,
          showBadge: false,
          icon: PauseCircle,
          to: '/customers',
          footerLabel: 'Gestionar suspendidos',
          gradient: 'linear-gradient(135deg, #d97706 0%, #f59e0b 100%)',
          shadowColor: 'rgba(217, 119, 6, 0.28)',
        },
        {
          title: 'Cobros pendientes',
          value: formatCurrency(metrics.kpis.revenuePendingCents, currency),
          meta: 'Recibos por vencer / vigentes',
          delta: null as number | null,
          showBadge: false,
          icon: Clock,
          to: '/receipts',
          footerLabel: 'Ver pendientes',
          gradient: 'linear-gradient(135deg, #0f766e 0%, #14b8a6 100%)',
          shadowColor: 'rgba(15, 118, 110, 0.28)',
        },
        {
          title: 'Saldo vencido',
          value: formatCurrency(metrics.kpis.revenueOverdueCents, currency),
          meta: 'Requiere seguimiento de cobranza',
          delta: null as number | null,
          showBadge: false,
          icon: Wallet,
          to: '/receipts',
          footerLabel: 'Revisar deuda',
          gradient: 'linear-gradient(135deg, #dc2626 0%, #e11d48 100%)',
          shadowColor: 'rgba(220, 38, 38, 0.30)',
        },
        {
          title: 'Nodos FTTH activos',
          value: `${metrics.ftth.activeNodes}/${metrics.ftth.totalNodes}`,
          meta: `${metrics.ftth.totalPorts ?? 0} puertos registrados`,
          delta: null as number | null,
          showBadge: false,
          icon: Cable,
          to: '/maps',
          footerLabel: 'Abrir mapa FTTH',
          gradient: 'linear-gradient(135deg, #ea580c 0%, #f97316 100%)',
          shadowColor: 'rgba(234, 88, 12, 0.28)',
        },
      ]
    : [];

  return (
    <div className="space-y-6 min-w-0">
      {/* Header Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0">
        <div className="min-w-0">
          <h1
            className="text-xl font-semibold tracking-tight truncate"
            style={{ color: 'var(--text-primary)' }}
          >
            Panel operativo
          </h1>
          <p className="text-xs mt-0.5 truncate" style={{ color: 'var(--text-muted)' }}>
            {metrics?.company?.tradeName ?? config.company.tradeName ?? user?.activeTenant?.name ?? 'Tenant Global'}
            {metrics?.company?.taxId ? ` · RUC ${metrics.company.taxId}` : ''} · Moneda{' '}
            <strong style={{ color: 'var(--text-primary)' }}>{currency}</strong> · Plan{' '}
            {user?.activeTenant?.planCode ?? 'enterprise'} · v{config.version}
          </p>
        </div>

        <div className="flex items-center gap-2 min-w-0">
          <div className="min-w-0 overflow-x-auto">
            <GlobalTabs
              tabs={RANGE_TABS}
              activeTab={range}
              onChange={(next) => setRange(next)}
              ariaLabel="Rango de tiempo del dashboard"
            />
          </div>
          <button
            type="button"
            onClick={() => void loadMetrics(range, true)}
            disabled={loading}
            title="Sincronizar métricas ahora"
            className="w-10 h-10 rounded-full border inline-flex items-center justify-center shrink-0 transition-transform active:scale-95 disabled:opacity-50"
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

      {/* Error State */}
      {error ? (
        <div
          className="rounded-3xl border p-4 flex flex-wrap items-center justify-between gap-3"
          style={{
            borderColor: 'color-mix(in srgb, var(--brand-danger) 35%, transparent)',
            backgroundColor: 'var(--md3-danger-container)',
          }}
        >
          <div className="flex items-center gap-2.5 text-sm" style={{ color: 'var(--brand-danger)' }}>
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadMetrics(range)}
            className="rounded-full px-4 py-1.5 text-xs font-medium"
            style={{
              backgroundColor: 'var(--brand-primary)',
              color: 'var(--brand-primary-foreground)',
            }}
          >
            Reintentar
          </button>
        </div>
      ) : null}

      {/* KPI Grid — vivid color-differentiated cards inspired by ISP ops boards */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        {loading && !metrics
          ? Array.from({ length: 8 }).map((_, i) => (
              <div
                key={i}
                className="rounded-2xl border p-4 space-y-3 h-[132px]"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-surface)',
                }}
              >
                <div className="h-3 w-24 rounded-full bui-skeleton" />
                <div className="h-7 w-28 rounded-full bui-skeleton" />
                <div className="h-2.5 w-32 rounded-full bui-skeleton" />
              </div>
            ))
          : kpiCards.map((card) => {
              const Icon = card.icon;
              const showBadge = card.showBadge !== false;
              return (
                <Link
                  key={card.title}
                  to={card.to}
                  className="group relative rounded-2xl overflow-hidden flex flex-col justify-between text-white min-w-0 transition-all duration-200 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
                  style={{
                    background: card.gradient,
                    boxShadow: `0 8px 20px -8px ${card.shadowColor}`,
                  }}
                >
                  {/* Subtle decorative watermark icon */}
                  <Icon
                    aria-hidden="true"
                    className="pointer-events-none absolute right-2.5 bottom-7 w-16 h-16 sm:w-20 sm:h-20 text-white/[0.16] transition-transform duration-300 group-hover:scale-110 group-hover:rotate-[-4deg]"
                    strokeWidth={1.6}
                  />

                  <div className="relative z-10 p-3.5 sm:p-4 flex flex-col gap-1.5 min-w-0">
                    <div className="flex items-start justify-between gap-2 min-w-0">
                      <span className="text-[11px] sm:text-xs font-semibold uppercase tracking-wide text-white/85 leading-snug line-clamp-1 min-w-0">
                        {card.title}
                      </span>
                      {showBadge ? <DeltaBadge delta={card.delta} onColor /> : null}
                    </div>

                    <div className="text-xl sm:text-[26px] font-extrabold tracking-tight tabular-nums leading-tight truncate drop-shadow-sm">
                      {card.value}
                    </div>

                    <span className="text-[10.5px] sm:text-[11.5px] font-medium text-white/80 truncate tabular-nums">
                      {card.meta}
                    </span>
                  </div>

                  {/* Translucent bottom action bar */}
                  <div className="relative z-10 px-3.5 sm:px-4 py-1.5 sm:py-2 bg-black/15 group-hover:bg-black/25 transition-colors flex items-center justify-between text-[11px] font-semibold text-white/95">
                    <span className="truncate">{card.footerLabel}</span>
                    <ArrowRight className="w-3.5 h-3.5 shrink-0 transition-transform duration-200 group-hover:translate-x-1" />
                  </div>
                </Link>
              );
            })}
      </div>

      {/* Main Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 min-w-0">
        <BoardChartCard
          title="Ingresos y cobranza"
          subtitle="Recibos emitidos agrupados por estado en el período"
          highlight={
            metrics ? formatCurrency(metrics.kpis.revenuePaidCents.value, currency) : undefined
          }
          badge={
            metrics && metrics.kpis.revenueOverdueCents > 0 ? (
              <span
                className="rounded-full px-2 py-0.5 text-[10px] font-medium tabular-nums shrink-0"
                style={{
                  backgroundColor: 'var(--bui-danger-soft)',
                  color: 'var(--bui-danger)',
                }}
              >
                Vencido: {formatCurrency(metrics.kpis.revenueOverdueCents, currency)}
              </span>
            ) : null
          }
        >
          {loading && !metrics ? (
            <div className="h-[220px] rounded-2xl bui-skeleton" />
          ) : (
            <BoardAreaChart
              data={metrics?.revenueSeries ?? []}
              formatValue={(v) => formatCurrency(v, currency)}
              series={[
                { key: 'paidCents', label: 'Cobrado', color: 'var(--bui-success)' },
                { key: 'pendingCents', label: 'Pendiente', color: 'var(--bui-accent)' },
                { key: 'overdueCents', label: 'Vencido', color: 'var(--bui-danger)' },
              ]}
            />
          )}
        </BoardChartCard>

        <BoardChartCard
          title="Instalaciones operativas"
          subtitle="Evolución de órdenes completadas, programadas y en progreso"
          highlight={
            metrics ? `${metrics.kpis.installationsCompleted.value}` : undefined
          }
        >
          {loading && !metrics ? (
            <div className="h-[220px] rounded-2xl bui-skeleton" />
          ) : (
            <BoardBarChart
              data={metrics?.installationsSeries ?? []}
              series={[
                { key: 'completed', label: 'Completadas', color: 'var(--bui-success)' },
                { key: 'inProgress', label: 'En progreso', color: 'var(--bui-accent)' },
                { key: 'scheduled', label: 'Programadas', color: 'var(--bui-warning)' },
              ]}
            />
          )}
        </BoardChartCard>
      </div>

      {/* Funnel + FTTH + Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 min-w-0">
        <BoardChartCard
          title="Embudo de conversión"
          subtitle="De conversaciones a clientes activos"
        >
          {loading && !metrics ? (
            <div className="h-44 rounded-2xl bui-skeleton" />
          ) : (
            <BoardFunnelChart stages={metrics?.funnel ?? []} />
          )}
        </BoardChartCard>

        <BoardChartCard
          title="Estado de clientes y canales"
          subtitle="Distribución actual de cartera y conversaciones"
        >
          {loading && !metrics ? (
            <div className="h-44 rounded-2xl bui-skeleton" />
          ) : (
            <div className="space-y-4">
              <div className="space-y-2">
                <span className="text-[11px] font-medium uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
                  Clientes por estado
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {(metrics?.customersByStatus ?? []).map((row) => {
                    const meta = CUSTOMER_STATUS_META[row.status] ?? {
                      label: row.status,
                      color: 'var(--text-muted)',
                    };
                    return (
                      <div
                        key={row.status}
                        className="rounded-2xl border px-3 py-2 flex items-center justify-between gap-2 text-xs"
                        style={{
                          borderColor: 'var(--border-subtle)',
                          backgroundColor: 'var(--bg-subtle)',
                        }}
                      >
                        <span className="flex items-center gap-1.5 truncate" style={{ color: 'var(--text-muted)' }}>
                          <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: meta.color }} />
                          <span className="truncate">{meta.label}</span>
                        </span>
                        <span className="font-semibold tabular-nums" style={{ color: 'var(--text-primary)' }}>
                          {row.count}
                        </span>
                      </div>
                    );
                  })}
                  {(metrics?.customersByStatus.length ?? 0) === 0 ? (
                    <span className="col-span-2 text-xs" style={{ color: 'var(--text-muted)' }}>
                      Sin clientes registrados aún.
                    </span>
                  ) : null}
                </div>
              </div>

              <div className="space-y-2">
                <span className="text-[11px] font-medium uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
                  Conversaciones por canal
                </span>
                <div className="space-y-1.5">
                  {(metrics?.conversationsByChannel ?? []).map((ch) => (
                    <div
                      key={ch.channel}
                      className="flex items-center justify-between gap-2 text-xs rounded-xl px-2.5 py-1.5 border"
                      style={{
                        borderColor: 'var(--border-subtle)',
                        backgroundColor: 'var(--bg-surface)',
                      }}
                    >
                      <span className="font-medium" style={{ color: 'var(--text-primary)' }}>
                        {CHANNEL_LABELS[ch.channel] ?? ch.channel}
                      </span>
                      <span className="tabular-nums" style={{ color: 'var(--text-muted)' }}>
                        {ch.count} total · {ch.openCount} abiertas
                      </span>
                    </div>
                  ))}
                  {(metrics?.conversationsByChannel.length ?? 0) === 0 ? (
                    <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                      Sin conversaciones en este período.
                    </span>
                  ) : null}
                </div>
              </div>
            </div>
          )}
        </BoardChartCard>

        <BoardChartCard
          title="Capacidad de red FTTH"
          subtitle={
            metrics
              ? `${metrics.ftth.activeNodes}/${metrics.ftth.totalNodes} nodos activos`
              : 'Resumen de nodos y puertos'
          }
          action={
            <Link
              to="/maps"
              className="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium hover:border-[var(--border-strong)]"
              style={{
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              <Cable className="w-3 h-3" />
              Mapa
            </Link>
          }
          badge={
            metrics && metrics.ftth.faultNodes > 0 ? (
              <span
                className="rounded-full px-2 py-0.5 text-[10px] font-medium inline-flex items-center gap-1"
                style={{
                  backgroundColor: 'var(--bui-danger-soft)',
                  color: 'var(--bui-danger)',
                }}
              >
                <Activity className="w-3 h-3" />
                {metrics.ftth.faultNodes} con falla
              </span>
            ) : null
          }
        >
          {loading && !metrics ? (
            <div className="h-44 rounded-2xl bui-skeleton" />
          ) : (
            <BoardMeterBar
              segments={[
                {
                  key: 'occupied',
                  label: 'Ocupados',
                  value: metrics?.ftth.occupiedPorts ?? 0,
                  color: 'var(--bui-accent)',
                },
                {
                  key: 'free',
                  label: 'Libres',
                  value: metrics?.ftth.freePorts ?? 0,
                  color: 'var(--bui-success)',
                },
                {
                  key: 'reserved',
                  label: 'Reservados',
                  value: metrics?.ftth.reservedPorts ?? 0,
                  color: 'var(--bui-warning)',
                },
                {
                  key: 'fault',
                  label: 'Falla',
                  value: metrics?.ftth.faultPorts ?? 0,
                  color: 'var(--bui-danger)',
                },
              ]}
            />
          )}
        </BoardChartCard>
      </div>
    </div>
  );
}

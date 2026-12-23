import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowDownRight,
  ArrowUpRight,
  Cable,
  MessageSquare,
  RefreshCw,
  TrendingUp,
  Users,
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

function DeltaBadge({ delta }: { delta: number | null }) {
  if (delta === null) {
    return (
      <span
        className="inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[11px] font-medium"
        style={{
          backgroundColor: 'var(--bui-accent-soft)',
          color: 'var(--bui-accent)',
        }}
      >
        Nuevo
      </span>
    );
  }
  const positive = delta >= 0;
  const Icon = positive ? ArrowUpRight : ArrowDownRight;
  const color = positive ? 'var(--bui-success)' : 'var(--bui-danger)';
  const bg = positive
    ? 'color-mix(in srgb, var(--bui-success) 13%, transparent)'
    : 'var(--bui-danger-soft)';

  return (
    <span
      className="inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums"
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

  const loadMetrics = useCallback(async (targetRange: DashboardRange) => {
    setLoading(true);
    setError(null);
    const res = await apiFetch<DashboardMetricsResponse>(
      `/admin/api/v1/dashboard/metrics?range=${targetRange}`,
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
  }, [range, loadMetrics]);

  const currency = metrics?.currency ?? 'PEN';

  const kpiCards = metrics
    ? [
        {
          title: 'Clientes activos',
          value: metrics.kpis.customersActive.value.toLocaleString('es-PE'),
          meta: `${metrics.kpis.customersTotal.toLocaleString('es-PE')} en total`,
          delta: metrics.kpis.customersActive.deltaPercent,
          icon: Users,
          to: '/customers',
        },
        {
          title: 'Recaudación cobrada',
          value: formatCurrency(metrics.kpis.revenuePaidCents.value, currency),
          meta: `Pendiente: ${formatCurrency(metrics.kpis.revenuePendingCents, currency)}`,
          delta: metrics.kpis.revenuePaidCents.deltaPercent,
          icon: TrendingUp,
          to: '/customers',
        },
        {
          title: 'Instalaciones completadas',
          value: metrics.kpis.installationsCompleted.value.toLocaleString('es-PE'),
          meta: `${metrics.kpis.installationsPending.toLocaleString('es-PE')} en proceso/programadas`,
          delta: metrics.kpis.installationsCompleted.deltaPercent,
          icon: Wrench,
          to: '/installations',
        },
        {
          title: 'Conversaciones abiertas',
          value: metrics.kpis.conversationsOpen.value.toLocaleString('es-PE'),
          meta: `${metrics.kpis.conversationsTotal.toLocaleString('es-PE')} en el período`,
          delta: metrics.kpis.conversationsOpen.deltaPercent,
          icon: MessageSquare,
          to: '/messages',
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
            {user?.activeTenant?.name ?? 'Tenant Global'} · Plan{' '}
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
            onClick={() => void loadMetrics(range)}
            disabled={loading}
            title="Actualizar métricas"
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

      {/* KPI Row — 2 columns on mobile/tablet, 4 columns on xl desktop */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        {loading && !metrics
          ? Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="rounded-3xl border p-3.5 sm:p-5 space-y-2.5 sm:space-y-3"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-surface)',
                }}
              >
                <div className="h-3 w-20 sm:w-24 rounded-full bui-skeleton" />
                <div className="h-6 w-20 sm:h-7 sm:w-28 rounded-full bui-skeleton" />
                <div className="h-2.5 w-24 sm:w-36 rounded-full bui-skeleton" />
              </div>
            ))
          : kpiCards.map((card) => {
              const Icon = card.icon;
              return (
                <Link
                  key={card.title}
                  to={card.to}
                  className="p-3.5 sm:p-5 rounded-3xl border flex flex-col gap-2 sm:gap-3 hover:border-[var(--border-strong)] min-w-0"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-surface)',
                    boxShadow: 'var(--md3-elevation-1)',
                  }}
                >
                  <div className="flex items-start justify-between gap-2 min-w-0">
                    <span
                      className="text-[11px] sm:text-xs font-medium leading-snug line-clamp-2 min-w-0"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {card.title}
                    </span>
                    <span
                      className="w-8 h-8 sm:w-9 sm:h-9 rounded-2xl flex items-center justify-center shrink-0"
                      style={{
                        backgroundColor: 'var(--md3-accent-container)',
                        color: 'var(--brand-accent)',
                      }}
                    >
                      <Icon className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                    </span>
                  </div>
                  <div className="flex flex-wrap items-baseline justify-between gap-1.5 min-w-0">
                    <span
                      className="text-lg sm:text-2xl font-semibold tracking-tight tabular-nums truncate"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      {card.value}
                    </span>
                    <DeltaBadge delta={card.delta} />
                  </div>
                  <span className="text-[10.5px] sm:text-[11px] truncate tabular-nums" style={{ color: 'var(--text-muted)' }}>
                    {card.meta}
                  </span>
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

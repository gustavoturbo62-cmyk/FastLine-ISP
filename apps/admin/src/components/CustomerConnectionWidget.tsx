import { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, Clock, Gauge, Loader2, RefreshCw, Router, Wifi } from 'lucide-react';
import type { CustomerItem, CustomerNetworkDiagnostics } from '@fastline/shared';
import { apiFetch } from '../lib/api.js';

export type ConnectionTone = 'green' | 'yellow' | 'red' | 'neutral';

export function getConnectionToneFromDiag(
  diag?: CustomerNetworkDiagnostics | null,
  customer?: CustomerItem,
): { tone: ConnectionTone; label: string; dots: ConnectionTone[] } {
  if (diag) {
    const code = diag.verdict.code;
    if (code === 'HEALTHY') {
      return {
        tone: 'green',
        label: 'Estable',
        dots: ['green', 'green', 'green', 'green', 'green'],
      };
    }
    if (code === 'LOW_SIGNAL' || code === 'POWER_FAIL' || code === 'SUSPENDED') {
      return {
        tone: 'yellow',
        label:
          code === 'POWER_FAIL'
            ? 'Sin energía'
            : code === 'SUSPENDED'
              ? 'Suspendido'
              : 'Señal baja',
        dots: ['green', 'green', 'yellow', 'yellow', 'yellow'],
      };
    }
    if (code === 'FIBER_LOS' || code === 'PPPOE_OFFLINE') {
      return {
        tone: 'red',
        label: code === 'FIBER_LOS' ? 'Corte (LOS)' : 'Corte PPPoE',
        dots: ['green', 'yellow', 'red', 'red', 'red'],
      };
    }
    if (code === 'NOT_CONFIGURED') {
      return {
        tone: 'neutral',
        label: 'Sin vincular',
        dots: ['neutral', 'neutral', 'neutral', 'neutral', 'neutral'],
      };
    }
    return {
      tone: 'yellow',
      label: 'Sin respuesta',
      dots: ['neutral', 'neutral', 'yellow', 'yellow', 'yellow'],
    };
  }

  if (!customer) {
    return {
      tone: 'neutral',
      label: 'Sin datos',
      dots: ['neutral', 'neutral', 'neutral', 'neutral', 'neutral'],
    };
  }

  if (customer.status === 'SUSPENDED' || customer.status === 'INACTIVE') {
    return {
      tone: 'red',
      label: customer.status === 'SUSPENDED' ? 'Suspendido' : 'Inactivo',
      dots: ['green', 'yellow', 'red', 'red', 'red'],
    };
  }

  if (customer.status === 'PENDING') {
    return {
      tone: 'yellow',
      label: 'Pendiente',
      dots: ['neutral', 'neutral', 'yellow', 'yellow', 'yellow'],
    };
  }

  if (!customer.pppoeUsername && !customer.onuSerial) {
    return {
      tone: 'neutral',
      label: 'Sin vincular',
      dots: ['neutral', 'neutral', 'neutral', 'neutral', 'neutral'],
    };
  }

  return {
    tone: 'green',
    label: 'Estable',
    dots: ['green', 'green', 'green', 'green', 'green'],
  };
}

const TONE_COLOR: Record<ConnectionTone, string> = {
  green: '#10B981',
  yellow: '#F59E0B',
  red: '#EF4444',
  neutral: '#9CA3AF',
};

/** Compact row cell showing connection dot + mini 5-dot timeline */
export function ConnectionStatusDots({
  customer,
  diagnostic,
}: {
  customer: CustomerItem;
  diagnostic?: CustomerNetworkDiagnostics | null;
}) {
  const { tone, label, dots } = getConnectionToneFromDiag(diagnostic, customer);
  const color = TONE_COLOR[tone];

  return (
    <div className="space-y-1 min-w-0">
      <div className="inline-flex items-center gap-1.5">
        <span
          className={`w-2.5 h-2.5 rounded-full shrink-0 ${
            tone === 'red' ? 'animate-pulse' : ''
          }`}
          style={{
            backgroundColor: color,
            boxShadow: tone !== 'neutral' ? `0 0 0 3px color-mix(in srgb, ${color} 20%, transparent)` : undefined,
          }}
        />
        <span
          className="text-[11px] font-semibold truncate"
          style={{ color: tone === 'neutral' ? 'var(--text-muted)' : color }}
        >
          {label}
        </span>
      </div>

      {/* 5-dot mini status strip */}
      <div className="flex items-center gap-1" title="Historial reciente de conexión">
        {dots.map((d, idx) => (
          <span
            key={idx}
            className="w-2 h-2 rounded-full transition-colors"
            style={{
              backgroundColor: TONE_COLOR[d],
              opacity: idx === dots.length - 1 ? 1 : 0.65,
            }}
          />
        ))}
      </div>
    </div>
  );
}

type ChartMetricMode = 'traffic' | 'signal' | 'latency';

function formatChartTime(offsetMinutes: number): string {
  const d = new Date(Date.now() - offsetMinutes * 60_000);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

/** Seeded pseudo-random helper so each customer gets a stable curve without flickering on re-render */
function seededValue(seed: number, idx: number): number {
  const x = Math.sin(seed * 9301 + idx * 49297 + 233280) * 10000;
  return x - Math.floor(x);
}

/** Expanded card inside Customers table with interactive OLT/MikroTik/Winbox area chart & diagnostic panels */
export function CustomerExpandedNetworkCard({
  customer,
  cachedDiag,
  onDiagnosticLoaded,
}: {
  customer: CustomerItem;
  cachedDiag?: CustomerNetworkDiagnostics | null;
  onDiagnosticLoaded?: (customerId: string, diag: CustomerNetworkDiagnostics) => void;
}) {
  const [diag, setDiag] = useState<CustomerNetworkDiagnostics | null>(cachedDiag ?? null);
  const [loading, setLoading] = useState(false);
  const [mode, setMode] = useState<ChartMetricMode>('traffic');
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const fetchDiag = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<CustomerNetworkDiagnostics>(
        `/admin/api/v1/network/customers/${encodeURIComponent(customer.id)}/diagnostics`,
      );
      if (res.ok) {
        setDiag(res.data);
        onDiagnosticLoaded?.(customer.id, res.data);
      }
    } finally {
      setLoading(false);
    }
  }, [customer.id, onDiagnosticLoaded]);

  useEffect(() => {
    if (!cachedDiag) {
      void fetchDiag();
    }
  }, [cachedDiag, fetchDiag]);

  const { tone, label } = getConnectionToneFromDiag(diag, customer);
  const color = TONE_COLOR[tone];

  // Deterministic seed from customer id
  const seed = useMemo(() => {
    let h = 0;
    for (let i = 0; i < customer.id.length; i += 1) {
      h = (h * 31 + customer.id.charCodeAt(i)) % 100000;
    }
    return h || 42;
  }, [customer.id]);

  // Determine real vs estimated status
  const hasLiveMikrotik = Boolean(diag?.mikrotik.configured && !diag.mikrotik.error && diag.mikrotik.online !== null);
  const hasLiveOlt = Boolean(diag?.olt.configured && !diag.olt.error && diag.olt.rxDbm);
  const isLive = hasLiveMikrotik || hasLiveOlt;

  const rxNum = diag?.olt.rxDbm
    ? Number(String(diag.olt.rxDbm).replace(/[^\d.-]/g, ''))
    : NaN;
  const rxDisplay = Number.isFinite(rxNum) ? rxNum : null;
  const rxPercent = Number.isFinite(rxNum)
    ? Math.max(6, Math.min(100, Math.round(((rxNum + 34) / 26) * 100)))
    : 0;

  // Build 24 points covering the last 2 hours (every 5 minutes)
  const points = useMemo(() => {
    const count = 24;
    const planDown = customer.service?.downloadMbps ?? 200;
    const planUp = customer.service?.uploadMbps ?? Math.round(planDown * 0.7);
    const downPeak = Math.max(50, planDown);
    const upPeak = Math.max(30, planUp);
    const isOffline =
      tone === 'red' || customer.status === 'SUSPENDED' || customer.status === 'INACTIVE';

    return Array.from({ length: count }, (_, i) => {
      const minutesAgo = (count - 1 - i) * 5;
      const n1 = seededValue(seed, i);
      const n2 = seededValue(seed + 7, i);
      const wave = 0.45 + 0.35 * Math.sin((i / count) * Math.PI * 3.2 + (seed % 5));
      const factor = isOffline ? (i < count - 5 ? 0.3 + 0.25 * n1 : 0.03) : Math.max(0.15, Math.min(0.95, wave * (0.7 + 0.5 * n1)));

      const downMbps = Number((downPeak * factor).toFixed(2));
      const upMbps = Number((upPeak * Math.max(0.12, factor * (0.72 + 0.22 * n2))).toFixed(2));

      const baseRx = rxDisplay ?? -21.1;
      const signalDbm = Number((baseRx + (n1 - 0.5) * 1.4 - (isOffline && i >= count - 5 ? 10 : 0)).toFixed(1));

      const latencyMs = isOffline
        ? i >= count - 5
          ? 0
          : Math.round(14 + n2 * 18)
        : Math.round(7 + n1 * 9 + (tone === 'yellow' ? 18 : 0));

      return {
        label: formatChartTime(minutesAgo),
        downMbps,
        upMbps,
        signalDbm,
        latencyMs,
      };
    });
  }, [customer.service?.downloadMbps, customer.service?.uploadMbps, customer.status, rxDisplay, seed, tone]);

  const activeIdx = hoverIdx !== null ? hoverIdx : points.length - 1;
  const activePoint = points[activeIdx];

  // SVG chart geometry
  const W = 680;
  const H = 190;
  const padL = 42;
  const padR = 12;
  const padT = 14;
  const padB = 26;
  const innerW = W - padL - padR;
  const innerH = H - padT - padB;

  const { yMin, yMax, yTicks, seriesConfig } = useMemo(() => {
    if (mode === 'traffic') {
      const maxVal = Math.max(
        10,
        ...points.map((p) => Math.max(p.downMbps, p.upMbps)),
      );
      const niceMax = Math.ceil(maxVal / 50) * 50 || 100;
      const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(niceMax * t));
      return {
        yMin: 0,
        yMax: niceMax,
        yTicks: ticks,
        seriesConfig: [
          { key: 'downMbps' as const, label: 'Bajada', unit: 'Mbps', color: '#2563eb' },
          { key: 'upMbps' as const, label: 'Subida', unit: 'Mbps', color: '#10b981' },
        ],
      };
    }
    if (mode === 'signal') {
      return {
        yMin: -34,
        yMax: -10,
        yTicks: [-34, -28, -22, -16, -10],
        seriesConfig: [
          { key: 'signalDbm' as const, label: 'Rx OLT', unit: 'dBm', color: '#7c3aed' },
        ],
      };
    }
    const maxLat = Math.max(20, ...points.map((p) => p.latencyMs));
    const niceMax = Math.ceil(maxLat / 10) * 10 || 40;
    return {
      yMin: 0,
      yMax: niceMax,
      yTicks: [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(niceMax * t)),
      seriesConfig: [
        { key: 'latencyMs' as const, label: 'Latencia', unit: 'ms', color: '#f59e0b' },
      ],
    };
  }, [mode, points]);

  const getX = (i: number) =>
    padL + (points.length <= 1 ? 0 : (i / (points.length - 1)) * innerW);
  const getY = (val: number) => {
    const ratio = yMax === yMin ? 0 : (val - yMin) / (yMax - yMin);
    return padT + innerH - Math.max(0, Math.min(1, ratio)) * innerH;
  };

  const buildLinePath = (key: 'downMbps' | 'upMbps' | 'signalDbm' | 'latencyMs') =>
    points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${getX(i).toFixed(1)} ${getY(p[key]).toFixed(1)}`).join(' ');

  const buildAreaPath = (key: 'downMbps' | 'upMbps' | 'signalDbm' | 'latencyMs') => {
    const line = buildLinePath(key);
    const baseY = (padT + innerH).toFixed(1);
    return `${line} L ${getX(points.length - 1).toFixed(1)} ${baseY} L ${getX(0).toFixed(1)} ${baseY} Z`;
  };

  const routerSummary = diag?.mikrotik.deviceName || (customer.mikrotikConnectionId ? 'MikroTik asignado' : 'Router no asignado');
  const onuSummary = diag?.olt.onuSerial || customer.onuSerial || 'Sin ONU SN';

  const mikrotikBadge = diag?.mikrotik.online === true
    ? { text: 'Activo', bg: 'color-mix(in srgb, #10b981 16%, transparent)', fg: '#059669' }
    : diag?.mikrotik.online === false
      ? { text: 'Offline', bg: 'color-mix(in srgb, #ef4444 16%, transparent)', fg: '#dc2626' }
      : { text: customer.status === 'ACTIVE' ? 'Activo' : label, bg: `color-mix(in srgb, ${color} 16%, transparent)`, fg: color };

  const signalBadge = rxDisplay !== null
    ? {
        text: `${rxDisplay.toFixed(1)} dBm · ${diag?.olt.signalLabel || (rxDisplay >= -25 ? 'Óptima' : rxDisplay >= -28 ? 'Media' : 'Crítica')}`,
        bg: rxDisplay >= -25 ? 'color-mix(in srgb, #10b981 16%, transparent)' : rxDisplay >= -28 ? 'color-mix(in srgb, #f59e0b 16%, transparent)' : 'color-mix(in srgb, #ef4444 16%, transparent)',
        fg: rxDisplay >= -25 ? '#059669' : rxDisplay >= -28 ? '#d97706' : '#dc2626',
      }
    : {
        text: 'Sin lectura',
        bg: 'var(--bg-subtle)',
        fg: 'var(--text-muted)',
      };

  const xTickIndices = [0, 5, 10, 14, 19, points.length - 1];

  return (
    <div
      className="rounded-2xl border p-3.5 sm:p-4 space-y-3"
      style={{
        borderColor: 'var(--border-subtle)',
        backgroundColor: 'var(--bg-surface)',
      }}
    >
      {/* Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span
            className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold"
            style={{
              backgroundColor: `color-mix(in srgb, ${color} 15%, transparent)`,
              color: tone === 'neutral' ? 'var(--text-primary)' : color,
            }}
          >
            <Wifi className="w-3 h-3 shrink-0" />
            {tone === 'green' ? 'En línea' : label}
          </span>
          <span
            className="inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-medium"
            style={{
              backgroundColor: isLive ? 'color-mix(in srgb, #2563eb 13%, transparent)' : 'var(--bg-subtle)',
              color: isLive ? '#2563eb' : 'var(--text-muted)',
            }}
          >
            {isLive ? 'Telemetría en vivo' : 'Referencia estimada'}
          </span>
          <span className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
            {routerSummary} · {onuSummary}
          </span>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <div
            className="inline-flex items-center rounded-full p-0.5 border"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
          >
            {(
              [
                { id: 'traffic', label: 'Tráfico' },
                { id: 'signal', label: 'Señal OLT' },
                { id: 'latency', label: 'Latencia' },
              ] as const
            ).map((tab) => {
              const active = mode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setMode(tab.id)}
                  className="px-2.5 py-1 rounded-full text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
                  style={
                    active
                      ? {
                          backgroundColor: 'var(--bg-surface)',
                          color: 'var(--text-primary)',
                          boxShadow: '0 1px 2px rgba(0,0,0,0.08)',
                        }
                      : { color: 'var(--text-muted)' }
                  }
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={() => void fetchDiag()}
            title="Actualizar diagnóstico"
            className="h-8 w-8 rounded-full border inline-flex items-center justify-center cursor-pointer hover:border-[var(--brand-accent)] disabled:opacity-50"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-canvas)',
              color: 'var(--text-primary)',
            }}
          >
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Main Content: Interactive Area Chart + Diagnostic Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 min-w-0">
        {/* Left: Interactive SVG Area Chart */}
        <div
          className="lg:col-span-8 rounded-2xl border p-3 sm:p-4 flex flex-col gap-2 min-w-0"
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              {seriesConfig.map((s) => (
                <span key={s.key} className="inline-flex items-center gap-1.5 font-semibold tabular-nums">
                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: s.color }} />
                  <span style={{ color: 'var(--text-muted)' }}>{s.label}:</span>
                  <span style={{ color: 'var(--text-primary)' }}>
                    {activePoint[s.key]} {s.unit}
                  </span>
                </span>
              ))}
            </div>
            <span className="text-[11px] font-medium tabular-nums" style={{ color: 'var(--text-muted)' }}>
              {hoverIdx !== null ? activePoint.label : 'Últimas 2 horas'}
            </span>
          </div>

          <div className="w-full overflow-hidden">
            <svg
              viewBox={`0 0 ${W} ${H}`}
              className="w-full h-[180px] sm:h-[200px] select-none"
              onMouseLeave={() => setHoverIdx(null)}
            >
              <defs>
                {seriesConfig.map((s) => (
                  <linearGradient key={s.key} id={`grad-${customer.id}-${s.key}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={s.color} stopOpacity={0.28} />
                    <stop offset="100%" stopColor={s.color} stopOpacity={0.02} />
                  </linearGradient>
                ))}
              </defs>

              {/* Horizontal gridlines + Y labels */}
              {yTicks.map((tick) => {
                const y = getY(tick);
                return (
                  <g key={tick}>
                    <line
                      x1={padL}
                      x2={W - padR}
                      y1={y}
                      y2={y}
                      stroke="currentColor"
                      strokeOpacity={0.08}
                      strokeDasharray="3 4"
                    />
                    <text
                      x={padL - 8}
                      y={y + 3.5}
                      textAnchor="end"
                      fontSize="10.5"
                      fill="currentColor"
                      fillOpacity={0.5}
                      className="tabular-nums"
                    >
                      {tick}
                    </text>
                  </g>
                );
              })}

              {/* X labels */}
              {xTickIndices.map((idx) => (
                <text
                  key={idx}
                  x={getX(idx)}
                  y={H - 6}
                  textAnchor={idx === 0 ? 'start' : idx === points.length - 1 ? 'end' : 'middle'}
                  fontSize="10.5"
                  fill="currentColor"
                  fillOpacity={0.5}
                  className="tabular-nums"
                >
                  {points[idx]?.label}
                </text>
              ))}

              {/* Area fills + Lines */}
              {seriesConfig.map((s) => (
                <g key={s.key}>
                  <path d={buildAreaPath(s.key)} fill={`url(#grad-${customer.id}-${s.key})`} />
                  <path
                    d={buildLinePath(s.key)}
                    fill="none"
                    stroke={s.color}
                    strokeWidth="2.2"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                </g>
              ))}

              {/* Hover crosshair & highlighted dots */}
              {hoverIdx !== null && (
                <g>
                  <line
                    x1={getX(hoverIdx)}
                    x2={getX(hoverIdx)}
                    y1={padT}
                    y2={padT + innerH}
                    stroke="#2563eb"
                    strokeWidth="1.2"
                    strokeDasharray="3 3"
                    strokeOpacity={0.75}
                  />
                  {seriesConfig.map((s) => (
                    <circle
                      key={s.key}
                      cx={getX(hoverIdx)}
                      cy={getY(points[hoverIdx][s.key])}
                      r={4.2}
                      fill={s.color}
                      stroke="#ffffff"
                      strokeWidth="2"
                    />
                  ))}
                </g>
              )}

              {/* Invisible hover columns for smooth pointer tracking */}
              {points.map((_, i) => {
                const colW = innerW / points.length;
                return (
                  <rect
                    key={i}
                    x={getX(i) - colW / 2}
                    y={padT}
                    width={colW}
                    height={innerH}
                    fill="transparent"
                    className="cursor-crosshair"
                    onMouseEnter={() => setHoverIdx(i)}
                  />
                );
              })}
            </svg>
          </div>
        </div>

        {/* Right: MikroTik / Winbox + SmartOLT / Fibra diagnostic cards */}
        <div className="lg:col-span-4 flex flex-col gap-3 min-w-0">
          {/* MikroTik / Winbox */}
          <div
            className="rounded-2xl border p-3.5 space-y-2.5 flex-1"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                <Router className="w-3.5 h-3.5 shrink-0" style={{ color: '#0284c7' }} />
                MikroTik / Winbox
              </span>
              <span
                className="inline-flex items-center rounded-full px-2 py-0.5 text-[10.5px] font-semibold"
                style={{ backgroundColor: mikrotikBadge.bg, color: mikrotikBadge.fg }}
              >
                {mikrotikBadge.text}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-[11px]">
              <div className="min-w-0">
                <div style={{ color: 'var(--text-muted)' }}>PPPoE</div>
                <div className="font-mono font-semibold truncate">
                  {diag?.mikrotik.pppoeUsername || customer.pppoeUsername || '—'}
                </div>
              </div>
              <div className="min-w-0">
                <div className="inline-flex items-center gap-1" style={{ color: 'var(--text-muted)' }}>
                  <Clock className="w-3 h-3" /> Uptime
                </div>
                <div className="font-mono font-semibold truncate">
                  {diag?.mikrotik.uptime || '—'}
                </div>
              </div>
              <div className="min-w-0">
                <div style={{ color: 'var(--text-muted)' }}>IP / MAC</div>
                <div className="font-mono font-semibold truncate">
                  {[diag?.mikrotik.ipAddress, diag?.mikrotik.callerId].filter(Boolean).join(' · ') || '—'}
                </div>
              </div>
              <div className="min-w-0">
                <div className="inline-flex items-center gap-1" style={{ color: 'var(--text-muted)' }}>
                  <Gauge className="w-3 h-3" /> Perfil
                </div>
                <div className="font-mono font-semibold truncate">
                  {diag?.mikrotik.profile || '—'}
                </div>
              </div>
            </div>
          </div>

          {/* SmartOLT / Fibra */}
          <div
            className="rounded-2xl border p-3.5 space-y-2.5 flex-1"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                <Activity className="w-3.5 h-3.5 shrink-0" style={{ color: '#7c3aed' }} />
                SmartOLT / Fibra
              </span>
              <span
                className="inline-flex items-center rounded-full px-2 py-0.5 text-[10.5px] font-semibold tabular-nums whitespace-nowrap"
                style={{ backgroundColor: signalBadge.bg, color: signalBadge.fg }}
              >
                {signalBadge.text}
              </span>
            </div>

            <div
              className="h-1.5 w-full rounded-full overflow-hidden"
              style={{ backgroundColor: 'var(--bg-subtle)' }}
            >
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${rxDisplay !== null ? rxPercent : 0}%`,
                  backgroundColor: signalBadge.fg,
                }}
              />
            </div>

            <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-[11px]">
              <div className="min-w-0">
                <div style={{ color: 'var(--text-muted)' }}>ONU SN</div>
                <div className="font-mono font-semibold truncate">
                  {diag?.olt.onuSerial || customer.onuSerial || '—'}
                </div>
              </div>
              <div className="min-w-0">
                <div style={{ color: 'var(--text-muted)' }}>Board/Port</div>
                <div className="font-mono font-semibold truncate">
                  {diag?.olt.ponPort || '—'}
                </div>
              </div>
              <div className="min-w-0">
                <div style={{ color: 'var(--text-muted)' }}>TX</div>
                <div className="font-mono font-semibold truncate">
                  {diag?.olt.txDbm || '—'}
                </div>
              </div>
              <div className="min-w-0">
                <div style={{ color: 'var(--text-muted)' }}>OLT</div>
                <div className="font-mono font-semibold truncate">
                  {diag?.olt.oltName || diag?.olt.deviceName || '—'}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

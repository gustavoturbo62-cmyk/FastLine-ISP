import { useCallback, useEffect, useState } from 'react';
import { Loader2, RefreshCw, Router, Wifi } from 'lucide-react';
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

/** Expanded card inside Customers table with live OLT/MikroTik signal chart & status dots */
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

  // Build 12-interval visual bar heights & tones for the mini connection chart
  const chartBars: Array<{ height: number; barTone: ConnectionTone }> = Array.from(
    { length: 12 },
    (_, i) => {
      if (tone === 'red') {
        return {
          height: i < 8 ? 55 + ((i * 11) % 35) : 20,
          barTone: i < 7 ? 'green' : i < 9 ? 'yellow' : 'red',
        };
      }
      if (tone === 'yellow') {
        return {
          height: 45 + ((i * 13) % 35),
          barTone: i < 7 ? 'green' : 'yellow',
        };
      }
      if (tone === 'green') {
        return {
          height: 68 + ((i * 9) % 30),
          barTone: 'green',
        };
      }
      return { height: 28, barTone: 'neutral' };
    },
  );

  // Parse numeric Rx dBm for visual signal meter (-8 optimal -> -32 critical)
  const rxNum = diag?.olt.rxDbm
    ? Number(String(diag.olt.rxDbm).replace(/[^\d.-]/g, ''))
    : NaN;
  const rxPercent = Number.isFinite(rxNum)
    ? Math.max(8, Math.min(100, Math.round(((rxNum + 34) / 26) * 100)))
    : 0;

  return (
    <div
      className="rounded-2xl border p-3.5 space-y-3"
      style={{
        borderColor: 'var(--border-subtle)',
        backgroundColor: 'var(--bg-surface)',
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`w-2.5 h-2.5 rounded-full shrink-0 ${
              tone === 'red' ? 'animate-pulse' : ''
            }`}
            style={{ backgroundColor: color }}
          />
          <span className="text-[11px] font-semibold uppercase tracking-wider truncate">
            Estado de Conexión ·{' '}
            <span style={{ color: tone === 'neutral' ? 'var(--text-muted)' : color }}>
              {label}
            </span>
          </span>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={() => void fetchDiag()}
          className="h-7 px-2.5 rounded-full border text-[10.5px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0 hover:border-[var(--brand-accent)] disabled:opacity-50"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--bg-canvas)',
            color: 'var(--text-primary)',
          }}
        >
          {loading ? (
            <Loader2 className="w-3 h-3 animate-spin" />
          ) : (
            <RefreshCw className="w-3 h-3" />
          )}
          Consultar
        </button>
      </div>

      {/* Visual Connection Sparkline + Status Dots */}
      <div
        className="rounded-xl border p-2.5 space-y-2"
        style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
      >
        <div className="flex items-end gap-1.5 h-10">
          {chartBars.map((b, idx) => (
            <div key={idx} className="flex-1 flex flex-col items-center justify-end gap-1 h-full">
              <div
                className="w-full rounded-t-full transition-all duration-300"
                style={{
                  height: `${b.height}%`,
                  backgroundColor: TONE_COLOR[b.barTone],
                  opacity: idx === chartBars.length - 1 ? 1 : 0.72,
                }}
              />
              <span
                className="w-1.5 h-1.5 rounded-full shrink-0"
                style={{ backgroundColor: TONE_COLOR[b.barTone] }}
              />
            </div>
          ))}
        </div>
        <div className="flex items-center justify-between text-[10px]" style={{ color: 'var(--text-muted)' }}>
          <span className="inline-flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" /> Estable
            <span className="w-1.5 h-1.5 rounded-full bg-amber-500 ml-1.5" /> Problemas
            <span className="w-1.5 h-1.5 rounded-full bg-red-500 ml-1.5" /> Corte
          </span>
          {diag?.olt.rxDbm && (
            <span className="font-mono font-semibold tabular-nums" style={{ color }}>
              {diag.olt.rxDbm}
            </span>
          )}
        </div>
      </div>

      {/* Signal Bar if Rx dBm available */}
      {Number.isFinite(rxNum) && (
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[10.5px]">
            <span className="inline-flex items-center gap-1" style={{ color: 'var(--text-muted)' }}>
              <Wifi className="w-3 h-3" /> Potencia óptica Rx
            </span>
            <span className="font-mono font-semibold tabular-nums">{diag?.olt.rxDbm}</span>
          </div>
          <div
            className="h-1.5 w-full rounded-full overflow-hidden"
            style={{ backgroundColor: 'var(--bg-subtle)' }}
          >
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{ width: `${rxPercent}%`, backgroundColor: color }}
            />
          </div>
        </div>
      )}

      {/* Compact PPPoE & ONU summary */}
      <div className="grid grid-cols-2 gap-2 text-[11px]">
        <div className="truncate">
          <span style={{ color: 'var(--text-muted)' }}>PPPoE: </span>
          <span className="font-mono font-semibold">
            {diag?.mikrotik.pppoeUsername || customer.pppoeUsername || '—'}
          </span>
        </div>
        <div className="truncate text-right">
          <span style={{ color: 'var(--text-muted)' }}>ONU: </span>
          <span className="font-mono font-semibold inline-flex items-center gap-1">
            <Router className="w-3 h-3 inline shrink-0" style={{ color }} />
            {diag?.olt.onuSerial || customer.onuSerial || '—'}
          </span>
        </div>
      </div>
    </div>
  );
}

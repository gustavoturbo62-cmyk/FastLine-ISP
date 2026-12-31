import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  RefreshCw,
  Router,
  Wifi,
  WifiOff,
  ZapOff,
} from 'lucide-react';
import type { CustomerItem, CustomerNetworkDiagnostics } from '@fastline/shared';
import { apiFetch } from '../lib/api.js';

interface CustomerDiagnosticsPanelProps {
  customer: CustomerItem | null;
}

export function CustomerDiagnosticsPanel({ customer }: CustomerDiagnosticsPanelProps) {
  const [diag, setDiag] = useState<CustomerNetworkDiagnostics | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const runDiagnostics = useCallback(async (customerId: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<CustomerNetworkDiagnostics>(
        `/admin/api/v1/network/customers/${encodeURIComponent(customerId)}/diagnostics`,
      );
      if (res.ok) {
        setDiag(res.data);
      } else {
        setError(res.error.message);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setDiag(null);
    setError(null);
    if (customer?.id) {
      void runDiagnostics(customer.id);
    }
  }, [customer?.id, runDiagnostics]);

  if (!customer) {
    return (
      <div
        className="rounded-3xl border p-5 text-center space-y-2"
        style={{
          borderColor: 'var(--border-subtle)',
          backgroundColor: 'var(--bg-canvas)',
        }}
      >
        <WifiOff className="w-6 h-6 mx-auto opacity-60" style={{ color: 'var(--text-muted)' }} />
        <div className="text-xs font-semibold">Sin cliente vinculado</div>
        <p className="text-[11px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
          Registra este número en el módulo <strong>Clientes</strong> con su Usuario PPPoE o Serial
          ONU para consultar OLT y MikroTik en vivo aquí.
        </p>
      </div>
    );
  }

  const severityStyles = (() => {
    const sev = diag?.verdict.severity ?? 'neutral';
    if (sev === 'success') {
      return {
        bg: 'color-mix(in srgb, #10b981 12%, transparent)',
        border: 'color-mix(in srgb, #10b981 30%, transparent)',
        color: '#059669',
        Icon: CheckCircle2,
      };
    }
    if (sev === 'danger') {
      return {
        bg: 'var(--md3-danger-container)',
        border: 'color-mix(in srgb, var(--brand-danger) 35%, transparent)',
        color: 'var(--brand-danger)',
        Icon: WifiOff,
      };
    }
    if (sev === 'warning') {
      return {
        bg: 'color-mix(in srgb, #f59e0b 14%, transparent)',
        border: 'color-mix(in srgb, #f59e0b 35%, transparent)',
        color: '#d97706',
        Icon: diag?.verdict.code === 'POWER_FAIL' ? ZapOff : AlertTriangle,
      };
    }
    return {
      bg: 'var(--bg-canvas)',
      border: 'var(--border-subtle)',
      color: 'var(--text-muted)',
      Icon: Wifi,
    };
  })();

  const VerdictIcon = severityStyles.Icon;

  return (
    <div className="space-y-3">
      {/* Header + Refresh */}
      <div className="flex items-center justify-between gap-2 px-1">
        <span className="text-[11px] font-semibold truncate" style={{ color: 'var(--text-muted)' }}>
          Diagnóstico en vivo · {customer.fullName}
        </span>
        <button
          type="button"
          disabled={loading}
          onClick={() => void runDiagnostics(customer.id)}
          className="h-7 px-2.5 rounded-full border text-[10.5px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0 transition-transform active:scale-95 disabled:opacity-50"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--bg-surface)',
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

      {/* Verdict Banner */}
      {loading && !diag ? (
        <div
          className="rounded-3xl border p-4 flex items-center gap-3 text-xs"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--bg-canvas)',
          }}
        >
          <Loader2 className="w-4 h-4 animate-spin shrink-0" style={{ color: 'var(--brand-accent)' }} />
          <span>Consultando SmartOLT y MikroTik en tiempo real…</span>
        </div>
      ) : error ? (
        <div
          className="rounded-3xl border p-3.5 text-xs space-y-1"
          style={{
            borderColor: 'color-mix(in srgb, var(--brand-danger) 35%, transparent)',
            backgroundColor: 'var(--md3-danger-container)',
            color: 'var(--brand-danger)',
          }}
        >
          <div className="font-semibold">Error al diagnosticar</div>
          <div className="text-[11px] opacity-90">{error}</div>
        </div>
      ) : diag ? (
        <div
          className="rounded-3xl border p-3.5 flex items-start gap-2.5"
          style={{
            backgroundColor: severityStyles.bg,
            borderColor: severityStyles.border,
          }}
        >
          <VerdictIcon
            className="w-4 h-4 shrink-0 mt-0.5"
            style={{ color: severityStyles.color }}
          />
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="text-xs font-semibold" style={{ color: severityStyles.color }}>
              {diag.verdict.title}
            </div>
            <p className="text-[11px] leading-snug" style={{ color: 'var(--text-primary)' }}>
              {diag.verdict.detail}
            </p>
          </div>
        </div>
      ) : null}

      {/* Card 1: OLT / Fibra Óptica */}
      <div
        className="rounded-3xl border p-4 space-y-3"
        style={{
          borderColor: 'var(--border-subtle)',
          backgroundColor: 'var(--bg-canvas)',
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2 text-xs font-semibold min-w-0">
            <span
              className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
              style={{
                backgroundColor: 'var(--md3-accent-container)',
                color: 'var(--brand-accent)',
              }}
            >
              <Wifi className="w-4 h-4" />
            </span>
            <span className="truncate">{diag?.olt.deviceName || 'OLT / Fibra Óptica'}</span>
          </span>
          <span
            className="px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0"
            style={{
              backgroundColor:
                diag?.olt.status && /online/i.test(diag.olt.status)
                  ? 'color-mix(in srgb, #10b981 14%, transparent)'
                  : diag?.olt.status
                    ? 'var(--md3-danger-container)'
                    : 'var(--bg-surface)',
              color:
                diag?.olt.status && /online/i.test(diag.olt.status)
                  ? '#059669'
                  : diag?.olt.status
                    ? 'var(--brand-danger)'
                    : 'var(--text-muted)',
            }}
          >
            {diag?.olt.status || (diag?.olt.configured ? 'Sin estado' : 'Sin vincular')}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2 text-[11px]">
          <div
            className="rounded-2xl p-2.5 border min-w-0"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
          >
            <div style={{ color: 'var(--text-muted)' }}>Potencia Rx</div>
            <div className="font-mono font-semibold tabular-nums mt-0.5 truncate">
              {diag?.olt.rxDbm ? `${diag.olt.rxDbm}` : '— dBm'}
            </div>
            {diag?.olt.signalLabel && (
              <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                {diag.olt.signalLabel}
              </div>
            )}
          </div>
          <div
            className="rounded-2xl p-2.5 border min-w-0"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
          >
            <div style={{ color: 'var(--text-muted)' }}>Serial ONU</div>
            <div
              className="font-mono font-semibold mt-0.5 truncate"
              title={diag?.olt.onuSerial ?? undefined}
            >
              {diag?.olt.onuSerial || '—'}
            </div>
            {diag?.olt.ponPort && (
              <div className="text-[10px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
                PON {diag.olt.ponPort}
              </div>
            )}
          </div>
        </div>

        {diag?.olt.error && (
          <div className="text-[10.5px] px-1" style={{ color: 'var(--text-muted)' }}>
            {diag.olt.error}
          </div>
        )}
      </div>

      {/* Card 2: MikroTik / PPPoE */}
      <div
        className="rounded-3xl border p-4 space-y-3"
        style={{
          borderColor: 'var(--border-subtle)',
          backgroundColor: 'var(--bg-canvas)',
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2 text-xs font-semibold min-w-0">
            <span
              className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
              style={{
                backgroundColor: 'color-mix(in srgb, #10b981 14%, transparent)',
                color: '#059669',
              }}
            >
              <Router className="w-4 h-4" />
            </span>
            <span className="truncate">{diag?.mikrotik.deviceName || 'MikroTik / PPPoE'}</span>
          </span>
          <span
            className="px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0"
            style={{
              backgroundColor:
                diag?.mikrotik.online === true
                  ? 'color-mix(in srgb, #10b981 14%, transparent)'
                  : diag?.mikrotik.disabled === true
                    ? 'color-mix(in srgb, #f59e0b 14%, transparent)'
                    : diag?.mikrotik.online === false
                      ? 'var(--md3-danger-container)'
                      : 'var(--bg-surface)',
              color:
                diag?.mikrotik.online === true
                  ? '#059669'
                  : diag?.mikrotik.disabled === true
                    ? '#d97706'
                    : diag?.mikrotik.online === false
                      ? 'var(--brand-danger)'
                      : 'var(--text-muted)',
            }}
          >
            {diag?.mikrotik.online === true
              ? 'Activa'
              : diag?.mikrotik.disabled === true
                ? 'Suspendida'
                : diag?.mikrotik.online === false
                  ? 'Caída'
                  : 'Sin vincular'}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2 text-[11px]">
          <div
            className="rounded-2xl p-2.5 border min-w-0"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
          >
            <div style={{ color: 'var(--text-muted)' }}>Usuario PPPoE</div>
            <div
              className="font-mono font-semibold mt-0.5 truncate"
              title={diag?.mikrotik.pppoeUsername ?? undefined}
            >
              {diag?.mikrotik.pppoeUsername || '—'}
            </div>
            {diag?.mikrotik.profile && (
              <div className="text-[10px] truncate" style={{ color: 'var(--text-muted)' }}>
                Plan: {diag.mikrotik.profile}
              </div>
            )}
          </div>
          <div
            className="rounded-2xl p-2.5 border min-w-0"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
          >
            <div style={{ color: 'var(--text-muted)' }}>IP / Uptime</div>
            <div className="font-mono font-semibold tabular-nums mt-0.5 truncate">
              {diag?.mikrotik.ipAddress || '—'}
            </div>
            {diag?.mikrotik.uptime && (
              <div className="text-[10px] tabular-nums truncate" style={{ color: 'var(--text-muted)' }}>
                {diag.mikrotik.uptime}
              </div>
            )}
          </div>
        </div>

        {diag?.mikrotik.error && (
          <div className="text-[10.5px] px-1" style={{ color: 'var(--text-muted)' }}>
            {diag.mikrotik.error}
          </div>
        )}
      </div>

      {diag?.checkedAt && (
        <div className="text-[10px] text-center tabular-nums" style={{ color: 'var(--text-muted)' }}>
          Actualizado{' '}
          {new Intl.DateTimeFormat('es', { hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(
            new Date(diag.checkedAt),
          )}
          {diag.source === 'installation' ? ' · Datos tomados del Acta de instalación' : ''}
        </div>
      )}
    </div>
  );
}

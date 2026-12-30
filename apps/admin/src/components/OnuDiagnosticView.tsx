import { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Clock,
  Cpu,
  Gauge,
  MessageCircle,
  Ruler,
  ShieldCheck,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type { SmartOltOnuItem } from './SmartOltPanel.js';

function parseSignalNumber(raw: unknown): number | null {
  const s = String(raw ?? '').trim();
  if (!s) return null;
  const m = s.match(/-?\d+(\.\d+)?/);
  if (!m) return null;
  const n = Number(m[0]);
  return Number.isFinite(n) ? n : null;
}

function getSignalZone(dbm: number | null): { label: string; color: string; pct: number } {
  if (dbm === null) return { label: 'Sin señal', color: '#6b7280', pct: 0 };
  // Map -35 dBm (0%) to -10 dBm (100%)
  const pct = Math.max(0, Math.min(100, ((dbm - -35) / (-10 - -35)) * 100));
  if (dbm >= -24 && dbm <= -8) return { label: 'Óptima', color: '#059669', pct };
  if (dbm >= -27 && dbm < -24) return { label: 'Aceptable', color: '#d97706', pct };
  return { label: 'Crítica', color: '#dc2626', pct };
}

export function OnuDiagnosticView({
  onu,
  data,
}: {
  onu: SmartOltOnuItem;
  data: any;
}) {
  const [showRaw, setShowRaw] = useState(false);

  const info = data?.info ?? {};
  const details: Record<string, any> = info?.['ONU details'] ?? info ?? {};
  const quality: Record<string, any> = info?.['Line quality'] ?? {};
  const rawHistory: Record<string, any> = info?.['History'] ?? {};

  const runState = String(details?.['Run state'] ?? onu.status ?? 'Desconocido');
  const isOnline = runState.toLowerCase().includes('online');
  const distanceM = details?.['ONT last distance(m)'] ?? details?.distance ?? null;
  const lastDownCause = String(details?.['Last down cause'] ?? '—');
  const lastUpTime = String(details?.['Last up time'] ?? '—');
  const lastDownTime = String(details?.['Last down time'] ?? '—');
  const dyingGasp = String(details?.['Last dying gasp time'] ?? '—');
  const serviceProfile = String(details?.['Service profile name'] ?? '—');
  const lineProfile = String(details?.['Line profile name'] ?? '—');
  const nniType = String(details?.['Last ONT actual NNI type'] ?? details?.['ONT NNI type'] ?? '—');
  const mgmtMode = String(details?.['Management mode'] ?? '—');

  const rxDbm = parseSignalNumber(data?.signal ?? onu.rxPower);
  const sigZone = getSignalZone(rxDbm);

  const downErrors = String(quality?.['Downstream errors'] ?? '0');
  const upErrors = String(quality?.['Upstream errors'] ?? '0');
  const upErrRate = String(quality?.['Upstream error rate'] ?? '0');

  const downErrCount = Number.parseInt(downErrors.replace(/[^\d]/g, ''), 10) || 0;
  const upErrCount = Number.parseInt(upErrors.replace(/[^\d]/g, ''), 10) || 0;

  const historyItems = Object.entries(rawHistory)
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([key, val]: [string, any]) => ({
      id: key,
      authAt: String(val?.['Auth at'] ?? '—'),
      offlineAt: String(val?.['Offline at'] ?? '—'),
      cause: String(val?.['Cause'] ?? 'Evento registrado'),
    }));

  const hasIssue =
    !isOnline ||
    sigZone.label === 'Crítica' ||
    lastDownCause.toLowerCase().includes('los') ||
    lastDownCause.toLowerCase().includes('dying');

  function handleSendWhatsappAlert() {
    const msg = `⚠️ *Alerta Técnica FTTH*\nCliente/ONU: *${onu.name}*\nSerial: \`${onu.sn}\`\nPON: ${onu.board}/${onu.port}\nEstado: *${runState}*\nSeñal: *${rxDbm !== null ? `${rxDbm.toFixed(2)} dBm (${sigZone.label})` : 'Sin señal'}*\nÚltima causa: ${lastDownCause}\nDistancia: ${distanceM ? `${distanceM} m` : '—'}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
  }

  return (
    <div className="space-y-4">
      {/* Status Hero + Signal Gauge */}
      <div
        className="rounded-2xl border p-4 space-y-3.5"
        style={{
          borderColor: isOnline ? 'rgba(16, 185, 129, 0.35)' : 'rgba(239, 68, 68, 0.35)',
          background: isOnline
            ? 'linear-gradient(135deg, rgba(16, 185, 129, 0.08), var(--bg-canvas))'
            : 'linear-gradient(135deg, rgba(239, 68, 68, 0.08), var(--bg-canvas))',
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span
              className="w-10 h-10 rounded-2xl flex items-center justify-center shrink-0"
              style={{
                backgroundColor: isOnline ? 'rgba(16, 185, 129, 0.16)' : 'rgba(239, 68, 68, 0.16)',
                color: isOnline ? '#059669' : '#dc2626',
              }}
            >
              {isOnline ? <Wifi className="w-5 h-5" /> : <WifiOff className="w-5 h-5" />}
            </span>
            <div>
              <div className="text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
                Estado operativo
              </div>
              <div className="text-base font-bold uppercase tracking-tight" style={{ color: isOnline ? '#059669' : '#dc2626' }}>
                {runState}
              </div>
            </div>
          </div>

          <div className="text-right">
            <div className="text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
              Potencia óptica RX
            </div>
            <div className="text-base font-bold font-mono" style={{ color: sigZone.color }}>
              {rxDbm !== null ? `${rxDbm.toFixed(2)} dBm` : 'Sin señal'}{' '}
              <span className="text-xs font-semibold">({sigZone.label})</span>
            </div>
          </div>
        </div>

        {/* Visual Signal Gauge */}
        <div className="space-y-1.5">
          <div className="relative h-2.5 rounded-full overflow-hidden flex">
            <div className="w-[32%] h-full bg-red-500/80" title="Crítica (-35 a -27 dBm)" />
            <div className="w-[12%] h-full bg-amber-500/80" title="Aceptable (-27 a -24 dBm)" />
            <div className="flex-1 h-full bg-emerald-500/80" title="Óptima (-24 a -10 dBm)" />
            {rxDbm !== null && (
              <div
                className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-4 h-4 rounded-full bg-white border-2 shadow-md transition-all"
                style={{ left: `${sigZone.pct}%`, borderColor: sigZone.color }}
              />
            )}
          </div>
          <div className="flex justify-between text-[10px] font-mono" style={{ color: 'var(--text-muted)' }}>
            <span>-35 dBm (Crítica)</span>
            <span>-27</span>
            <span>-24</span>
            <span>-10 dBm (Óptima)</span>
          </div>
        </div>
      </div>

      {/* Key Metrics Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="rounded-xl border p-3" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}>
          <div className="flex items-center gap-1 text-[10px] font-semibold uppercase" style={{ color: 'var(--text-muted)' }}>
            <Ruler className="w-3 h-3" /> Distancia
          </div>
          <div className="text-sm font-bold font-mono mt-1">
            {distanceM ? `${Number(distanceM).toLocaleString('es-PE')} m` : '—'}
          </div>
        </div>
        <div className="rounded-xl border p-3" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}>
          <div className="flex items-center gap-1 text-[10px] font-semibold uppercase" style={{ color: 'var(--text-muted)' }}>
            <Cpu className="w-3 h-3" /> Perfil / ONT
          </div>
          <div className="text-xs font-bold font-mono mt-1 truncate" title={serviceProfile}>
            {serviceProfile}
          </div>
        </div>
        <div className="rounded-xl border p-3" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}>
          <div className="flex items-center gap-1 text-[10px] font-semibold uppercase" style={{ color: 'var(--text-muted)' }}>
            <Gauge className="w-3 h-3" /> Enlace NNI
          </div>
          <div className="text-xs font-bold font-mono mt-1 truncate">{nniType}</div>
        </div>
        <div className="rounded-xl border p-3" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}>
          <div className="flex items-center gap-1 text-[10px] font-semibold uppercase" style={{ color: 'var(--text-muted)' }}>
            <AlertTriangle className="w-3 h-3" /> Últ. caída
          </div>
          <div
            className="text-xs font-bold truncate mt-1"
            style={{ color: lastDownCause.toLowerCase().includes('los') ? '#dc2626' : 'var(--text-primary)' }}
            title={lastDownCause}
          >
            {lastDownCause}
          </div>
        </div>
      </div>

      {/* Line Quality Bars */}
      <div className="rounded-2xl border p-4 space-y-2.5" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}>
        <div className="flex items-center gap-1.5 text-xs font-semibold">
          <Activity className="w-3.5 h-3.5" style={{ color: 'var(--brand-accent)' }} />
          Calidad de línea y errores
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[11px]">
          <div className="space-y-1">
            <div className="flex justify-between">
              <span style={{ color: 'var(--text-muted)' }}>Errores Downstream</span>
              <span className="font-mono font-semibold" style={{ color: downErrCount > 1000 ? '#d97706' : '#059669' }}>
                {downErrCount.toLocaleString('es-PE')}
              </span>
            </div>
            <div className="h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--bg-subtle)' }}>
              <div
                className="h-full rounded-full"
                style={{
                  width: `${Math.min(100, downErrCount === 0 ? 4 : Math.max(12, Math.log10(downErrCount + 1) * 20))}%`,
                  backgroundColor: downErrCount > 1000 ? '#d97706' : '#059669',
                }}
              />
            </div>
          </div>
          <div className="space-y-1">
            <div className="flex justify-between">
              <span style={{ color: 'var(--text-muted)' }}>Errores Upstream</span>
              <span className="font-mono font-semibold" style={{ color: upErrCount > 0 ? '#d97706' : '#059669' }}>
                {upErrCount.toLocaleString('es-PE')}
              </span>
            </div>
            <div className="h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--bg-subtle)' }}>
              <div
                className="h-full rounded-full"
                style={{
                  width: `${Math.min(100, upErrCount === 0 ? 4 : Math.max(12, Math.log10(upErrCount + 1) * 20))}%`,
                  backgroundColor: upErrCount > 0 ? '#d97706' : '#059669',
                }}
              />
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-[10px] font-mono pt-1" style={{ color: 'var(--text-muted)' }}>
          <span>Tasa error upstream: {upErrRate}</span>
          <span>Gestión: {mgmtMode}</span>
          <span>Perfil línea: {lineProfile}</span>
        </div>
      </div>

      {/* Key Timestamps */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px]">
        <div className="rounded-xl border px-3 py-2" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}>
          <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>Última conexión</div>
          <div className="font-mono font-medium truncate">{lastUpTime}</div>
        </div>
        <div className="rounded-xl border px-3 py-2" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}>
          <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>Última caída</div>
          <div className="font-mono font-medium truncate">{lastDownTime}</div>
        </div>
        <div className="rounded-xl border px-3 py-2" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}>
          <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>Último Dying Gasp</div>
          <div className="font-mono font-medium truncate">{dyingGasp}</div>
        </div>
      </div>

      {/* Visual History Timeline */}
      {historyItems.length > 0 && (
        <div className="rounded-2xl border p-4 space-y-3" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}>
          <div className="flex items-center gap-1.5 text-xs font-semibold">
            <Clock className="w-3.5 h-3.5" style={{ color: 'var(--brand-accent)' }} />
            Historial de caídas y reconexiones ({historyItems.length})
          </div>
          <div className="space-y-2 relative pl-4 border-l" style={{ borderColor: 'var(--border-strong)' }}>
            {historyItems.map((h) => {
              const isLos = h.cause.toLowerCase().includes('los');
              return (
                <div key={h.id} className="relative rounded-xl border p-2.5 text-[11px]" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}>
                  <span
                    className="absolute -left-[21px] top-3 w-2.5 h-2.5 rounded-full border-2 border-white"
                    style={{ backgroundColor: isLos ? '#dc2626' : '#d97706' }}
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className="px-2 py-0.5 rounded-full text-[10px] font-semibold"
                      style={{
                        backgroundColor: isLos ? 'rgba(239,68,68,0.14)' : 'rgba(245,158,11,0.15)',
                        color: isLos ? '#dc2626' : '#d97706',
                      }}
                    >
                      {h.cause}
                    </span>
                    <span className="font-mono text-[10px]" style={{ color: 'var(--text-muted)' }}>
                      #{h.id}
                    </span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-0.5 font-mono text-[10px]" style={{ color: 'var(--text-muted)' }}>
                    <span>↑ {h.authAt}</span>
                    <span>↓ {h.offlineAt}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* WhatsApp Technical Alert Action */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <button
          type="button"
          onClick={() => setShowRaw((v) => !v)}
          className="h-8 px-3 rounded-full border text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
          style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
        >
          {showRaw ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          {showRaw ? 'Ocultar JSON técnico' : 'Ver JSON técnico'}
        </button>

        <button
          type="button"
          onClick={handleSendWhatsappAlert}
          className="h-9 px-4 rounded-full text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
          style={{ backgroundColor: hasIssue ? '#dc2626' : '#059669' }}
        >
          {hasIssue ? <MessageCircle className="w-3.5 h-3.5" /> : <ShieldCheck className="w-3.5 h-3.5" />}
          {hasIssue ? 'Enviar alerta por WhatsApp' : 'Compartir reporte óptico'}
        </button>
      </div>

      {showRaw && (
        <pre
          className="p-3.5 rounded-2xl border text-[11px] font-mono overflow-auto whitespace-pre-wrap max-h-64"
          style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-subtle)' }}
        >
          {JSON.stringify(data, null, 2)}
        </pre>
      )}
    </div>
  );
}

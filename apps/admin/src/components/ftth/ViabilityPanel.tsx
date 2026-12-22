import { CheckCircle2, MapPin, Radar, X, XCircle } from 'lucide-react';
import { getOpticalQuality, type FtthViabilityResult } from '@fastline/shared';
import { formatMeters } from '../../lib/ftthGeo.js';

interface ViabilityPanelProps {
  result: FtthViabilityResult | null;
  radiusMeters: number;
  onRadiusChange: (r: number) => void;
  onSelectCandidate: (nodeId: string) => void;
  onClose: () => void;
}

export function ViabilityPanel({
  result,
  radiusMeters,
  onRadiusChange,
  onSelectCandidate,
  onClose,
}: ViabilityPanelProps) {
  if (!result) return null;

  return (
    <div
      className="w-80 rounded-2xl border shadow-xl overflow-hidden flex flex-col max-h-[60vh]"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-subtle)',
        color: 'var(--text-primary)',
      }}
    >
      <div
        className="px-4 py-3 border-b flex items-center justify-between gap-2"
        style={{
          borderColor: 'var(--border-subtle)',
          backgroundColor: result.feasible ? 'rgba(16,185,129,0.08)' : 'rgba(239,68,68,0.08)',
        }}
      >
        <div className="flex items-center gap-2 min-w-0">
          {result.feasible ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-500" />
          ) : (
            <XCircle className="w-4 h-4 shrink-0 text-red-500" />
          )}
          <div className="min-w-0">
            <div className="text-xs font-semibold truncate">
              {result.feasible ? 'Factibilidad POSITIVA' : 'Sin cobertura directa'}
            </div>
            <div className="text-[10px] font-mono opacity-65">
              {result.lat.toFixed(5)}, {result.lng.toFixed(5)}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="w-6 h-6 rounded-full inline-flex items-center justify-center opacity-70 hover:opacity-100 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="px-4 py-2.5 border-b flex items-center gap-2 text-[11px]" style={{ borderColor: 'var(--border-subtle)' }}>
        <Radar className="w-3.5 h-3.5 opacity-60 shrink-0" />
        <span className="opacity-70">Radio:</span>
        <select
          value={radiusMeters}
          onChange={(e) => onRadiusChange(Number(e.target.value))}
          className="ml-auto rounded-lg border px-2 py-0.5 text-[11px] bg-transparent cursor-pointer"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <option value={100}>100 m</option>
          <option value={200}>200 m</option>
          <option value={300}>300 m</option>
          <option value={500}>500 m</option>
          <option value={1000}>1 km</option>
        </select>
      </div>

      <div className="p-2 overflow-y-auto space-y-1.5">
        {result.candidates.length === 0 ? (
          <div className="text-xs opacity-65 p-3 text-center">
            No se encontraron cajas NAP/CTO dentro de {formatMeters(radiusMeters)}.
          </div>
        ) : (
          result.candidates.map((c) => {
            const quality = getOpticalQuality(c.estimatedPowerDbm);
            const hasFree = c.freePorts > 0 && c.status !== 'FAULT';
            return (
              <button
                key={c.nodeId}
                type="button"
                onClick={() => onSelectCandidate(c.nodeId)}
                className="w-full text-left p-2.5 rounded-xl border transition-all cursor-pointer hover:border-[var(--brand-accent)]"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-canvas)',
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <MapPin
                      className="w-3.5 h-3.5 shrink-0"
                      style={{ color: hasFree ? '#10b981' : '#94a3b8' }}
                    />
                    <span className="text-xs font-semibold truncate">{c.name}</span>
                  </div>
                  <span className="text-[11px] font-mono font-medium shrink-0">
                    {formatMeters(c.distanceMeters)}
                  </span>
                </div>
                <div className="mt-1.5 flex items-center justify-between text-[11px] opacity-75">
                  <span>
                    <strong style={{ color: hasFree ? '#10b981' : '#ef4444' }}>
                      {c.freePorts}
                    </strong>
                    /{c.totalPorts} puertos libres
                  </span>
                  <span style={{ color: quality.color }}>
                    {c.estimatedPowerDbm !== null
                      ? `${c.estimatedPowerDbm.toFixed(1)} dBm`
                      : quality.label}
                  </span>
                </div>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}

import { useState } from 'react';
import { Activity, ArrowUpRight, CheckCircle2, Gauge, Radio, Shield } from 'lucide-react';
import { useBranding } from '../providers/BrandingProvider.js';

const LATENCY_BARS = [
  { label: 'Lun', ms: 4.1, height: 34 },
  { label: 'Mar', ms: 3.8, height: 29 },
  { label: 'Mié', ms: 4.4, height: 38 },
  { label: 'Jue', ms: 3.6, height: 26 },
  { label: 'Vie', ms: 4.9, height: 45 },
  { label: 'Sáb', ms: 5.2, height: 50 },
  { label: 'Dom', ms: 3.9, height: 31 },
  { label: 'Lun', ms: 3.7, height: 28 },
  { label: 'Mar', ms: 4.0, height: 33 },
  { label: 'Mié', ms: 3.5, height: 25 },
  { label: 'Jue', ms: 3.8, height: 30 },
  { label: 'Hoy', ms: 3.4, height: 24 },
];

// 12 columns × 4 rows = 48 blocks (mostly optimal uptime)
const HEATMAP_LEVELS = [
  3, 3, 3, 3, 2, 3, 3, 3, 3, 3, 3, 3,
  3, 3, 3, 3, 3, 3, 3, 3, 2, 3, 3, 3,
  3, 3, 2, 3, 3, 3, 3, 3, 3, 3, 3, 3,
  3, 3, 3, 3, 3, 3, 2, 3, 3, 3, 3, 3,
];

const METERS = [
  { label: 'Troncal Fibra FTTH', value: 99.98, status: 'Óptimo' },
  { label: 'Enrutamiento DNS & IP', value: 99.92, status: 'Óptimo' },
  { label: 'Atención & Soporte IA', value: 98.4, status: 'En línea' },
];

export function NetworkBentoSection() {
  const { catalog } = useBranding();
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const activeBar = hoveredIdx !== null ? LATENCY_BARS[hoveredIdx] : LATENCY_BARS[LATENCY_BARS.length - 1];

  return (
    <section
      id="red"
      className="py-16 md:py-24 border-t relative bg-dots-subtle"
      style={{ borderColor: 'var(--border-subtle)' }}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10 md:mb-12">
          <div className="max-w-2xl">
            <p
              className="font-mono-label text-[11px] uppercase tracking-wider mb-2.5"
              style={{ color: 'var(--brand-accent)' }}
            >
              02 · Telemetría &amp; Rendimiento
            </p>
            <h2 className="text-3xl sm:text-4xl font-semibold tracking-tight leading-tight">
              Infraestructura diseñada para{' '}
              <span className="font-display-serif italic font-normal">máxima</span>{' '}
              estabilidad.
            </h2>
          </div>
          <span
            className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-medium border self-start md:self-auto"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-surface)',
              color: 'var(--text-muted)',
            }}
          >
            <span className="w-2 h-2 rounded-full bg-emerald-500" />
            Todos los sistemas operativos
          </span>
        </div>

        {/* BoardUI-inspired Data-Rich Bento Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-5">
          {/* Card 1: Latency Bar Chart */}
          <div
            className="lg:col-span-5 rounded-3xl border p-6 flex flex-col justify-between"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-surface)',
              boxShadow: 'var(--md3-elevation-1)',
            }}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                  <Gauge className="w-4 h-4" style={{ color: 'var(--brand-accent)' }} />
                  Latencia promedio
                </div>
                <div className="mt-2 flex items-baseline gap-2">
                  <span className="text-4xl font-semibold tracking-tight tabular-nums">
                    {activeBar.ms.toFixed(1)} ms
                  </span>
                  <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-500/12 text-emerald-600 dark:text-emerald-400">
                    -18%
                    <ArrowUpRight className="w-3 h-3" />
                  </span>
                </div>
                <p className="text-xs mt-1 font-mono-label" style={{ color: 'var(--text-muted)' }}>
                  Muestra: {activeBar.label} · ruta nacional
                </p>
              </div>
            </div>

            <div className="mt-8 grid grid-cols-12 gap-1.5 items-end h-28">
              {LATENCY_BARS.map((bar, idx) => {
                const isSelected = hoveredIdx === idx || (hoveredIdx === null && idx === LATENCY_BARS.length - 1);
                return (
                  <button
                    key={`${bar.label}-${idx}`}
                    type="button"
                    onMouseEnter={() => setHoveredIdx(idx)}
                    onMouseLeave={() => setHoveredIdx(null)}
                    onFocus={() => setHoveredIdx(idx)}
                    aria-label={`${bar.label}: ${bar.ms} ms`}
                    className="h-full flex flex-col justify-end items-center gap-1.5 group cursor-pointer focus:outline-none"
                  >
                    <span
                      className="w-full rounded-t-lg transition-all duration-200"
                      style={{
                        height: `${bar.height + 28}%`,
                        backgroundColor: isSelected
                          ? 'var(--brand-accent)'
                          : 'color-mix(in srgb, var(--brand-accent) 22%, var(--bg-subtle))',
                      }}
                    />
                    <span
                      className="text-[9px] font-mono-label hidden sm:block"
                      style={{ color: isSelected ? 'var(--text-primary)' : 'var(--text-muted)' }}
                    >
                      {bar.label.slice(0, 1)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Card 2: 12-week Uptime Heatmap (BoardUI Activity Heatmap inspired) */}
          <div
            className="lg:col-span-4 rounded-3xl border p-6 flex flex-col justify-between"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-surface)',
              boxShadow: 'var(--md3-elevation-1)',
            }}
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                  <Activity className="w-4 h-4 text-emerald-500" />
                  Disponibilidad 90 días
                </div>
                <span className="font-mono-label text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                  99.98%
                </span>
              </div>
              <p className="mt-2 text-sm leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                Monitoreo continuo en nodos OLT y distribución FTTH sin interrupciones prolongadas.
              </p>
            </div>

            <div className="mt-6 grid grid-cols-12 gap-1.5" aria-label="Mapa de disponibilidad de los últimos 90 días">
              {HEATMAP_LEVELS.map((level, idx) => (
                <div
                  key={idx}
                  className="aspect-square rounded-[5px] transition-transform hover:scale-110"
                  title={level === 3 ? 'Operación 100%' : 'Mantenimiento breve'}
                  style={{
                    backgroundColor:
                      level === 3
                        ? '#10b981'
                        : 'color-mix(in srgb, #10b981 48%, var(--bg-subtle))',
                    opacity: level === 3 ? 0.85 : 0.65,
                  }}
                />
              ))}
            </div>

            <div className="mt-4 flex items-center justify-between text-[11px] font-mono-label" style={{ color: 'var(--text-muted)' }}>
              <span>Hace 12 semanas</span>
              <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Hoy · 100%
              </span>
            </div>
          </div>

          {/* Card 3: Service Health Meters */}
          <div
            className="md:col-span-2 lg:col-span-3 rounded-3xl border p-6 flex flex-col justify-between"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-surface)',
              boxShadow: 'var(--md3-elevation-1)',
            }}
          >
            <div className="flex items-center gap-2 text-xs font-medium mb-4" style={{ color: 'var(--text-muted)' }}>
              <Shield className="w-4 h-4" style={{ color: 'var(--brand-accent)' }} />
              Estado de servicios
            </div>

            <div className="space-y-4 flex-1">
              {METERS.map((m) => (
                <div key={m.label}>
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="font-medium truncate pr-2">{m.label}</span>
                    <span className="font-mono-label tabular-nums shrink-0" style={{ color: 'var(--text-muted)' }}>
                      {m.value}%
                    </span>
                  </div>
                  <div
                    className="h-2 rounded-full overflow-hidden"
                    style={{ backgroundColor: 'var(--bg-subtle)' }}
                  >
                    <div
                      className="h-full rounded-full transition-all duration-700"
                      style={{
                        width: `${m.value}%`,
                        backgroundColor: 'var(--brand-accent)',
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>

            <div
              className="mt-6 pt-4 border-t flex items-center justify-between text-xs"
              style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
            >
              <span className="inline-flex items-center gap-1.5">
                <Radio className="w-3.5 h-3.5 text-emerald-500" />
                Zonas activas
              </span>
              <span className="font-mono-label font-semibold tabular-nums" style={{ color: 'var(--text-primary)' }}>
                {catalog.stats.coverageZones > 0 ? catalog.stats.coverageZones : 'FTTH'}
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

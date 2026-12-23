import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Check, Gauge, Play, RotateCcw } from 'lucide-react';
import { useBranding } from '../providers/BrandingProvider.js';
import { formatBillingCycle, formatMoney } from '../lib/types.js';

interface SpeedTestSectionProps {
  onRequestPlan: (planName: string) => void;
}

export function SpeedTestSection({ onRequestPlan }: SpeedTestSectionProps) {
  const { catalog } = useBranding();
  const [phase, setPhase] = useState<'idle' | 'ping' | 'download' | 'upload' | 'done'>('idle');
  const [ping, setPing] = useState(0);
  const [download, setDownload] = useState(0);
  const [upload, setUpload] = useState(0);

  const plans = catalog.services.slice(0, 3);
  const targetSpeed = Math.max(
    300,
    ...catalog.services.map((s) => s.downloadMbps || 0),
  );

  useEffect(() => {
    if (phase === 'idle' || phase === 'done') return;

    const timer = window.setInterval(() => {
      if (phase === 'ping') {
        setPing((prev) => {
          const next = prev + 1;
          if (next >= 4) setPhase('download');
          return Math.min(4, next);
        });
      } else if (phase === 'download') {
        setDownload((prev) => {
          const step = Math.max(12, Math.round(targetSpeed * 0.08 + Math.random() * 18));
          const next = prev + step;
          if (next >= targetSpeed) {
            setPhase('upload');
            return targetSpeed;
          }
          return next;
        });
      } else if (phase === 'upload') {
        setUpload((prev) => {
          const step = Math.max(12, Math.round(targetSpeed * 0.085 + Math.random() * 16));
          const next = prev + step;
          if (next >= targetSpeed) {
            setPhase('done');
            return targetSpeed;
          }
          return next;
        });
      }
    }, 90);

    return () => window.clearInterval(timer);
  }, [phase, targetSpeed]);

  const startTest = () => {
    setPing(0);
    setDownload(0);
    setUpload(0);
    setPhase('ping');
  };

  const progress =
    phase === 'idle'
      ? 0
      : phase === 'ping'
        ? 15
        : phase === 'download'
          ? 20 + Math.round((download / targetSpeed) * 40)
          : phase === 'upload'
            ? 60 + Math.round((upload / targetSpeed) * 40)
            : 100;

  return (
    <section
      id="comparador"
      className="py-16 md:py-24 border-t"
      style={{ borderColor: 'var(--border-subtle)' }}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          {/* Interactive Speed Test Reference Card */}
          <div
            className="lg:col-span-5 rounded-3xl border p-7 flex flex-col justify-between"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-surface)',
              boxShadow: 'var(--md3-elevation-1)',
            }}
          >
            <div>
              <div className="flex items-center justify-between gap-2 mb-4">
                <span
                  className="font-mono-label text-[11px] uppercase tracking-wider inline-flex items-center gap-1.5"
                  style={{ color: 'var(--brand-accent)' }}
                >
                  <Gauge className="w-4 h-4" />
                  Simulador de velocidad
                </span>
                <span
                  className="px-2.5 py-0.5 rounded-full font-mono-label text-[10px] border"
                  style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
                >
                  Referencia FTTH
                </span>
              </div>

              <h3 className="text-2xl font-semibold tracking-tight leading-tight">
                Comprueba el potencial de la fibra simétrica.
              </h3>
              <p className="mt-2 text-sm" style={{ color: 'var(--text-muted)' }}>
                Demostración visual de baja latencia y ancho de banda simétrico para nuestro plan máximo.
              </p>

              {/* Progress ring bar */}
              <div className="mt-7 space-y-2">
                <div className="flex items-center justify-between text-xs font-mono-label">
                  <span style={{ color: 'var(--text-muted)' }}>
                    {phase === 'idle' && 'Listo para iniciar'}
                    {phase === 'ping' && 'Midiendo latencia...'}
                    {phase === 'download' && 'Probando bajada...'}
                    {phase === 'upload' && 'Probando subida...'}
                    {phase === 'done' && 'Prueba completada'}
                  </span>
                  <span className="tabular-nums font-semibold">{progress}%</span>
                </div>
                <div className="h-2.5 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--bg-subtle)' }}>
                  <div
                    className="h-full rounded-full transition-all duration-150"
                    style={{
                      width: `${progress}%`,
                      backgroundColor: 'var(--brand-accent)',
                    }}
                  />
                </div>
              </div>

              {/* Metrics */}
              <div className="mt-6 grid grid-cols-3 gap-3">
                <div className="rounded-2xl border p-3.5 text-center" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}>
                  <p className="text-[11px] font-mono-label" style={{ color: 'var(--text-muted)' }}>Ping</p>
                  <p className="text-xl font-semibold tabular-nums mt-1">{ping > 0 ? `${ping} ms` : '—'}</p>
                </div>
                <div className="rounded-2xl border p-3.5 text-center" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}>
                  <p className="text-[11px] font-mono-label inline-flex items-center gap-1" style={{ color: 'var(--text-muted)' }}>
                    <ArrowDown className="w-3 h-3 text-emerald-500" />
                    Bajada
                  </p>
                  <p className="text-xl font-semibold tabular-nums mt-1">{download > 0 ? `${download}M` : '—'}</p>
                </div>
                <div className="rounded-2xl border p-3.5 text-center" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}>
                  <p className="text-[11px] font-mono-label inline-flex items-center gap-1" style={{ color: 'var(--text-muted)' }}>
                    <ArrowUp className="w-3 h-3" style={{ color: 'var(--brand-accent)' }} />
                    Subida
                  </p>
                  <p className="text-xl font-semibold tabular-nums mt-1">{upload > 0 ? `${upload}M` : '—'}</p>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={startTest}
              disabled={phase !== 'idle' && phase !== 'done'}
              className="mt-7 w-full h-11 rounded-full inline-flex items-center justify-center gap-2 text-sm font-medium pill-cta transition-all cursor-pointer disabled:opacity-65"
            >
              {phase === 'done' ? <RotateCcw className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              {phase === 'done' ? 'Repetir simulación' : phase === 'idle' ? 'Iniciar prueba' : 'Midiendo...'}
            </button>
          </div>

          {/* Side-by-side Plan Comparator */}
          <div
            className="lg:col-span-7 rounded-3xl border p-6 sm:p-7 flex flex-col justify-between overflow-hidden"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-surface)',
              boxShadow: 'var(--md3-elevation-1)',
            }}
          >
            <div>
              <p className="font-mono-label text-[11px] uppercase tracking-wider mb-2" style={{ color: 'var(--brand-accent)' }}>
                Comparador rápido
              </p>
              <h3 className="text-2xl font-semibold tracking-tight mb-5">
                Compara tus planes lado a lado.
              </h3>

              {plans.length === 0 ? (
                <p className="text-sm py-10 text-center" style={{ color: 'var(--text-muted)' }}>
                  Los planes activos se compararán aquí automáticamente.
                </p>
              ) : (
                <div className="overflow-x-auto -mx-2 px-2">
                  <table className="w-full text-left border-collapse text-sm min-w-[460px]">
                    <thead>
                      <tr className="border-b" style={{ borderColor: 'var(--border-subtle)' }}>
                        <th className="py-3 pr-4 font-medium text-xs uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                          Característica
                        </th>
                        {plans.map((p) => (
                          <th key={p.id} className="py-3 px-3 font-semibold">
                            {p.name}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      <tr className="border-b" style={{ borderColor: 'var(--border-subtle)' }}>
                        <td className="py-3.5 pr-4" style={{ color: 'var(--text-muted)' }}>Tarifa</td>
                        {plans.map((p) => (
                          <td key={p.id} className="py-3.5 px-3 font-semibold tabular-nums" style={{ color: 'var(--brand-accent)' }}>
                            {formatMoney(p.priceCents, p.currency)}
                            <span className="text-xs font-normal" style={{ color: 'var(--text-muted)' }}>
                              {formatBillingCycle(p.billingCycle)}
                            </span>
                          </td>
                        ))}
                      </tr>
                      <tr className="border-b" style={{ borderColor: 'var(--border-subtle)' }}>
                        <td className="py-3.5 pr-4" style={{ color: 'var(--text-muted)' }}>Velocidad</td>
                        {plans.map((p) => (
                          <td key={p.id} className="py-3.5 px-3 font-medium tabular-nums">
                            {p.downloadMbps ? `${p.downloadMbps} Mbps` : 'Consultar'}
                          </td>
                        ))}
                      </tr>
                      <tr className="border-b" style={{ borderColor: 'var(--border-subtle)' }}>
                        <td className="py-3.5 pr-4" style={{ color: 'var(--text-muted)' }}>Fibra simétrica</td>
                        {plans.map((p) => (
                          <td key={p.id} className="py-3.5 px-3">
                            <span className="w-6 h-6 rounded-full inline-flex items-center justify-center bg-emerald-500/12 text-emerald-600 dark:text-emerald-400">
                              <Check className="w-3.5 h-3.5" />
                            </span>
                          </td>
                        ))}
                      </tr>
                      <tr className="border-b" style={{ borderColor: 'var(--border-subtle)' }}>
                        <td className="py-3.5 pr-4" style={{ color: 'var(--text-muted)' }}>Soporte local</td>
                        {plans.map((p) => (
                          <td key={p.id} className="py-3.5 px-3">
                            <span className="w-6 h-6 rounded-full inline-flex items-center justify-center bg-emerald-500/12 text-emerald-600 dark:text-emerald-400">
                              <Check className="w-3.5 h-3.5" />
                            </span>
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td className="pt-4 pr-4" />
                        {plans.map((p) => (
                          <td key={p.id} className="pt-4 px-3">
                            <button
                              type="button"
                              onClick={() => onRequestPlan(p.name)}
                              className="h-9 px-4 rounded-full border text-xs font-medium hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer whitespace-nowrap"
                              style={{ borderColor: 'var(--border-subtle)' }}
                            >
                              Elegir
                            </button>
                          </td>
                        ))}
                      </tr>
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

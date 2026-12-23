import { useMemo, useState, type ReactNode } from 'react';

interface BoardChartCardProps {
  title: string;
  subtitle?: string;
  highlight?: string;
  badge?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function BoardChartCard({
  title,
  subtitle,
  highlight,
  badge,
  action,
  children,
  className = '',
}: BoardChartCardProps) {
  return (
    <section
      className={`rounded-3xl border p-5 flex flex-col gap-4 min-w-0 ${className}`}
      style={{
        backgroundColor: 'var(--bui-surface)',
        borderColor: 'var(--bui-border)',
        boxShadow: 'var(--bui-elevation)',
      }}
    >
      <header className="flex flex-wrap items-start justify-between gap-3 min-w-0">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2 min-w-0">
            <h2
              className="text-sm font-semibold tracking-tight truncate"
              style={{ color: 'var(--bui-text)' }}
            >
              {title}
            </h2>
            {badge}
          </div>
          {subtitle ? (
            <p className="text-xs" style={{ color: 'var(--bui-text-muted)' }}>
              {subtitle}
            </p>
          ) : null}
        </div>
        <div className="flex items-center gap-3 shrink-0">
          {highlight ? (
            <span
              className="text-lg font-semibold tracking-tight tabular-nums"
              style={{ color: 'var(--bui-text)' }}
            >
              {highlight}
            </span>
          ) : null}
          {action}
        </div>
      </header>
      <div className="min-w-0 w-full flex-1">{children}</div>
    </section>
  );
}

export interface AreaSeriesConfig<T> {
  key: keyof T & string;
  label: string;
  color: string;
}

interface BoardAreaChartProps<T extends { label: string }> {
  data: T[];
  series: AreaSeriesConfig<T>[];
  formatValue?: (val: number) => string;
  height?: number;
}

export function BoardAreaChart<T extends { label: string }>({
  data,
  series,
  formatValue = (v) => v.toLocaleString('es-PE'),
  height = 220,
}: BoardAreaChartProps<T>) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const width = 640;
  const padTop = 18;
  const padRight = 12;
  const padBottom = 28;
  const padLeft = 12;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const { maxVal, paths, points } = useMemo(() => {
    let max = 0;
    for (const row of data) {
      for (const s of series) {
        const v = Number(row[s.key] ?? 0);
        if (v > max) max = v;
      }
    }
    const safeMax = max <= 0 ? 10 : max * 1.15;
    const count = Math.max(data.length, 1);

    const xAt = (i: number) =>
      count === 1 ? padLeft + plotW / 2 : padLeft + (i / (count - 1)) * plotW;
    const yAt = (v: number) => padTop + plotH - (v / safeMax) * plotH;

    const builtPaths = series.map((s) => {
      const coords = data.map((row, i) => ({
        x: xAt(i),
        y: yAt(Number(row[s.key] ?? 0)),
      }));
      if (coords.length === 0) return { ...s, line: '', area: '' };
      const line = coords
        .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
        .join(' ');
      const baseY = (padTop + plotH).toFixed(1);
      const area = `${line} L ${coords[coords.length - 1].x.toFixed(1)} ${baseY} L ${coords[0].x.toFixed(1)} ${baseY} Z`;
      return { ...s, line, area };
    });

    const builtPoints = data.map((row, i) => ({
      x: xAt(i),
      label: row.label,
      values: series.map((s) => ({
        key: s.key,
        label: s.label,
        color: s.color,
        value: Number(row[s.key] ?? 0),
        y: yAt(Number(row[s.key] ?? 0)),
      })),
    }));

    return { maxVal: safeMax, paths: builtPaths, points: builtPoints };
  }, [data, series, plotW, plotH]);

  const activePoint = hoverIdx !== null ? points[hoverIdx] ?? null : null;
  const labelStep = data.length > 14 ? Math.ceil(data.length / 7) : 1;

  if (data.length === 0) {
    return (
      <div
        className="flex items-center justify-center rounded-2xl border border-dashed text-xs"
        style={{
          height,
          borderColor: 'var(--bui-border)',
          color: 'var(--bui-text-muted)',
        }}
      >
        Sin datos para este período
      </div>
    );
  }

  return (
    <div className="space-y-3 min-w-0">
      <div className="flex flex-wrap items-center gap-4 text-xs">
        {series.map((s) => (
          <div key={s.key} className="flex items-center gap-1.5">
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{ backgroundColor: s.color }}
            />
            <span style={{ color: 'var(--bui-text-muted)' }}>{s.label}</span>
          </div>
        ))}
        <span
          className="ml-auto text-[11px] tabular-nums"
          style={{ color: 'var(--bui-text-muted)' }}
        >
          Máx: {formatValue(Math.round(maxVal / 1.15))}
        </span>
      </div>

      <div className="relative w-full overflow-hidden">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto block select-none"
          role="img"
          aria-label="Gráfico de área de evolución temporal"
          onMouseLeave={() => setHoverIdx(null)}
        >
          <defs>
            {series.map((s) => (
              <linearGradient
                key={s.key}
                id={`bui-grad-${s.key}`}
                x1="0"
                y1="0"
                x2="0"
                y2="1"
              >
                <stop offset="0%" stopColor={s.color} stopOpacity="0.22" />
                <stop offset="100%" stopColor={s.color} stopOpacity="0.01" />
              </linearGradient>
            ))}
          </defs>

          {[0, 0.33, 0.66, 1].map((t) => {
            const y = padTop + plotH * t;
            return (
              <line
                key={t}
                x1={padLeft}
                x2={width - padRight}
                y1={y}
                y2={y}
                stroke="var(--bui-border)"
                strokeDasharray={t === 1 ? undefined : '4 4'}
                strokeWidth="1"
              />
            );
          })}

          {paths.map((p) => (
            <g key={p.key}>
              {p.area ? (
                <path d={p.area} fill={`url(#bui-grad-${p.key})`} />
              ) : null}
              {p.line ? (
                <path
                  d={p.line}
                  fill="none"
                  stroke={p.color}
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ) : null}
            </g>
          ))}

          {activePoint ? (
            <g>
              <line
                x1={activePoint.x}
                x2={activePoint.x}
                y1={padTop}
                y2={padTop + plotH}
                stroke="var(--bui-border-strong)"
                strokeDasharray="3 3"
                strokeWidth="1.2"
              />
              {activePoint.values.map((v) => (
                <circle
                  key={v.key}
                  cx={activePoint.x}
                  cy={v.y}
                  r="4.2"
                  fill="var(--bui-surface)"
                  stroke={v.color}
                  strokeWidth="2.2"
                />
              ))}
            </g>
          ) : null}

          {points.map((pt, i) => {
            const showLabel = i % labelStep === 0 || i === points.length - 1;
            const hitW = Math.max(plotW / points.length, 8);
            return (
              <g key={`${pt.label}-${i}`}>
                {showLabel ? (
                  <text
                    x={pt.x}
                    y={height - 8}
                    textAnchor="middle"
                    fontSize="10.5"
                    fill="var(--bui-text-muted)"
                    style={{ fontVariantNumeric: 'tabular-nums' }}
                  >
                    {pt.label}
                  </text>
                ) : null}
                <rect
                  x={pt.x - hitW / 2}
                  y={padTop}
                  width={hitW}
                  height={plotH}
                  fill="transparent"
                  onMouseEnter={() => setHoverIdx(i)}
                />
              </g>
            );
          })}
        </svg>

        {activePoint ? (
          <div
            className="pointer-events-none absolute top-2 right-2 rounded-2xl border px-3 py-2 text-xs shadow-lg backdrop-blur-md"
            style={{
              backgroundColor: 'color-mix(in srgb, var(--bui-surface) 92%, transparent)',
              borderColor: 'var(--bui-border-strong)',
              color: 'var(--bui-text)',
            }}
          >
            <div className="font-semibold mb-1 tabular-nums">{activePoint.label}</div>
            <div className="space-y-0.5">
              {activePoint.values.map((v) => (
                <div key={v.key} className="flex items-center justify-between gap-4">
                  <span className="flex items-center gap-1.5" style={{ color: 'var(--bui-text-muted)' }}>
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: v.color }}
                    />
                    {v.label}
                  </span>
                  <span className="font-medium tabular-nums">{formatValue(v.value)}</span>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

interface BoardBarChartProps<T extends { label: string }> {
  data: T[];
  series: AreaSeriesConfig<T>[];
  height?: number;
}

export function BoardBarChart<T extends { label: string }>({
  data,
  series,
  height = 220,
}: BoardBarChartProps<T>) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const width = 640;
  const padTop = 18;
  const padRight = 10;
  const padBottom = 28;
  const padLeft = 10;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const maxTotal = useMemo(() => {
    let max = 0;
    for (const row of data) {
      const sum = series.reduce((acc, s) => acc + Number(row[s.key] ?? 0), 0);
      if (sum > max) max = sum;
    }
    return Math.max(max, 4);
  }, [data, series]);

  const labelStep = data.length > 14 ? Math.ceil(data.length / 7) : 1;
  const slotW = data.length > 0 ? plotW / data.length : plotW;
  const barW = Math.min(Math.max(slotW * 0.6, 5), 24);
  const activeRow = hoverIdx !== null ? data[hoverIdx] ?? null : null;

  return (
    <div className="space-y-3 min-w-0">
      <div className="flex flex-wrap items-center gap-4 text-xs">
        {series.map((s) => (
          <div key={s.key} className="flex items-center gap-1.5">
            <span
              className="w-2.5 h-2.5 rounded-sm shrink-0"
              style={{ backgroundColor: s.color }}
            />
            <span style={{ color: 'var(--bui-text-muted)' }}>{s.label}</span>
          </div>
        ))}
      </div>

      <div className="relative w-full overflow-hidden">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto block select-none"
          role="img"
          aria-label="Gráfico de barras apiladas"
          onMouseLeave={() => setHoverIdx(null)}
        >
          {[0, 0.5, 1].map((t) => {
            const y = padTop + plotH * t;
            return (
              <line
                key={t}
                x1={padLeft}
                x2={width - padRight}
                y1={y}
                y2={y}
                stroke="var(--bui-border)"
                strokeDasharray={t === 1 ? undefined : '4 4'}
                strokeWidth="1"
              />
            );
          })}

          {data.map((row, i) => {
            const cx = padLeft + i * slotW + slotW / 2;
            const x = cx - barW / 2;
            let cursorY = padTop + plotH;
            const showLabel = i % labelStep === 0 || i === data.length - 1;

            return (
              <g
                key={`${row.label}-${i}`}
                onMouseEnter={() => setHoverIdx(i)}
                style={{ cursor: 'default' }}
              >
                <rect
                  x={padLeft + i * slotW}
                  y={padTop}
                  width={slotW}
                  height={plotH}
                  fill={hoverIdx === i ? 'var(--bui-accent-soft)' : 'transparent'}
                  rx="6"
                />
                {series.map((s) => {
                  const val = Number(row[s.key] ?? 0);
                  if (val <= 0) return null;
                  const h = Math.max((val / maxTotal) * plotH, 3);
                  cursorY -= h;
                  return (
                    <rect
                      key={s.key}
                      x={x}
                      y={cursorY}
                      width={barW}
                      height={h - 0.5}
                      rx="3"
                      fill={s.color}
                    />
                  );
                })}
                {showLabel ? (
                  <text
                    x={cx}
                    y={height - 8}
                    textAnchor="middle"
                    fontSize="10.5"
                    fill="var(--bui-text-muted)"
                    style={{ fontVariantNumeric: 'tabular-nums' }}
                  >
                    {row.label}
                  </text>
                ) : null}
              </g>
            );
          })}
        </svg>

        {activeRow ? (
          <div
            className="pointer-events-none absolute top-2 right-2 rounded-2xl border px-3 py-2 text-xs shadow-lg backdrop-blur-md"
            style={{
              backgroundColor: 'color-mix(in srgb, var(--bui-surface) 92%, transparent)',
              borderColor: 'var(--bui-border-strong)',
              color: 'var(--bui-text)',
            }}
          >
            <div className="font-semibold mb-1 tabular-nums">{activeRow.label}</div>
            <div className="space-y-0.5">
              {series.map((s) => (
                <div key={s.key} className="flex items-center justify-between gap-4">
                  <span className="flex items-center gap-1.5" style={{ color: 'var(--bui-text-muted)' }}>
                    <span className="w-2 h-2 rounded-sm" style={{ backgroundColor: s.color }} />
                    {s.label}
                  </span>
                  <span className="font-medium tabular-nums">
                    {Number(activeRow[s.key] ?? 0)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

interface FunnelStage {
  key: string;
  label: string;
  value: number;
}

export function BoardFunnelChart({ stages }: { stages: FunnelStage[] }) {
  const max = Math.max(...stages.map((s) => s.value), 1);

  return (
    <div className="space-y-3">
      {stages.map((stage, idx) => {
        const pct = Math.max((stage.value / max) * 100, stage.value > 0 ? 6 : 2);
        const prev = idx > 0 ? stages[idx - 1].value : null;
        const conv =
          prev !== null && prev > 0 ? Math.round((stage.value / prev) * 100) : null;
        const opacity = 1 - idx * 0.16;

        return (
          <div key={stage.key} className="space-y-1.5 min-w-0">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-medium truncate" style={{ color: 'var(--bui-text)' }}>
                {stage.label}
              </span>
              <div className="flex items-center gap-2 shrink-0 tabular-nums">
                {conv !== null ? (
                  <span
                    className="px-1.5 py-0.5 rounded-full text-[10px] font-medium"
                    style={{
                      backgroundColor: 'var(--bui-accent-soft)',
                      color: 'var(--bui-accent)',
                    }}
                  >
                    {conv}%
                  </span>
                ) : null}
                <span className="font-semibold" style={{ color: 'var(--bui-text)' }}>
                  {stage.value.toLocaleString('es-PE')}
                </span>
              </div>
            </div>
            <div
              className="h-3 w-full rounded-full overflow-hidden"
              style={{ backgroundColor: 'var(--bui-surface-subtle)' }}
            >
              <div
                className="h-full rounded-full transition-all duration-500 ease-out"
                style={{
                  width: `${Math.min(pct, 100)}%`,
                  backgroundColor: 'var(--bui-accent)',
                  opacity: Math.max(opacity, 0.35),
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

interface MeterSegment {
  key: string;
  label: string;
  value: number;
  color: string;
}

export function BoardMeterBar({ segments }: { segments: MeterSegment[] }) {
  const total = segments.reduce((acc, s) => acc + s.value, 0);

  return (
    <div className="space-y-3">
      <div
        className="h-3.5 w-full rounded-full overflow-hidden flex gap-[2px]"
        style={{ backgroundColor: 'var(--bui-surface-subtle)' }}
      >
        {total > 0
          ? segments.map((s) => {
              if (s.value <= 0) return null;
              const pct = (s.value / total) * 100;
              return (
                <div
                  key={s.key}
                  title={`${s.label}: ${s.value}`}
                  className="h-full first:rounded-l-full last:rounded-r-full transition-all duration-500"
                  style={{ width: `${pct}%`, backgroundColor: s.color }}
                />
              );
            })
          : null}
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {segments.map((s) => {
          const pct = total > 0 ? Math.round((s.value / total) * 100) : 0;
          return (
            <div
              key={s.key}
              className="rounded-2xl border px-3 py-2 flex flex-col gap-0.5 min-w-0"
              style={{
                borderColor: 'var(--bui-border)',
                backgroundColor: 'var(--bui-surface-subtle)',
              }}
            >
              <span className="flex items-center gap-1.5 text-[11px]" style={{ color: 'var(--bui-text-muted)' }}>
                <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: s.color }} />
                <span className="truncate">{s.label}</span>
              </span>
              <span className="text-sm font-semibold tabular-nums" style={{ color: 'var(--bui-text)' }}>
                {s.value.toLocaleString('es-PE')}{' '}
                <span className="text-[11px] font-normal" style={{ color: 'var(--bui-text-muted)' }}>
                  ({pct}%)
                </span>
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

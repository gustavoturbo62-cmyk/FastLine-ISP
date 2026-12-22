import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { CalendarStyle } from '@fastline/shared';
import { useSystemConfig } from '../providers/SystemConfigProvider.js';

const WEEKDAYS = ['Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sa', 'Do'];
const MONTHS = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

interface GlobalCalendarProps {
  value?: Date;
  onChange?: (date: Date) => void;
  styleOverride?: CalendarStyle;
}

export function GlobalCalendar({ value, onChange, styleOverride }: GlobalCalendarProps) {
  const { appearance } = useSystemConfig();
  const activeStyle = styleOverride ?? appearance.calendarStyle;

  const today = new Date();
  const [selected, setSelected] = useState<Date>(value ?? today);
  const [viewYear, setViewYear] = useState((value ?? today).getFullYear());
  const [viewMonth, setViewMonth] = useState((value ?? today).getMonth());

  const firstDay = new Date(viewYear, viewMonth, 1);
  const startOffset = (firstDay.getDay() + 6) % 7; // Monday = 0
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();

  const cells: Array<number | null> = [
    ...Array.from({ length: startOffset }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];

  const isSameDay = (day: number, ref: Date) =>
    ref.getFullYear() === viewYear && ref.getMonth() === viewMonth && ref.getDate() === day;

  const selectedDay =
    selected.getFullYear() === viewYear && selected.getMonth() === viewMonth
      ? selected.getDate()
      : null;

  const handleSelect = (day: number) => {
    const next = new Date(viewYear, viewMonth, day);
    setSelected(next);
    onChange?.(next);
  };

  const prevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const containerClass = (() => {
    switch (activeStyle) {
      case 'ELEVATED_CARD':
        return 'rounded-2xl border shadow-md p-4';
      case 'COMPACT_DENSE':
        return 'rounded-lg border p-2.5';
      case 'BORDERED_GRID':
        return 'rounded-xl border overflow-hidden';
      case 'SOFT_PILL':
        return 'rounded-2xl border p-4';
      case 'ACCENT_RANGE':
        return 'rounded-xl border p-4';
      default:
        return 'rounded-xl border p-4';
    }
  })();

  const cellSizeClass = activeStyle === 'COMPACT_DENSE' ? 'h-7 text-[11px]' : 'h-9 text-xs';

  const getDayRadius = () => {
    switch (activeStyle) {
      case 'SOFT_PILL':
        return 'rounded-full';
      case 'BORDERED_GRID':
        return 'rounded-none';
      case 'COMPACT_DENSE':
        return 'rounded';
      default:
        return 'rounded-lg';
    }
  };

  const getDayStyle = (day: number): React.CSSProperties => {
    const isSel = selectedDay === day;
    const isToday = isSameDay(day, today);
    const inRange =
      activeStyle === 'ACCENT_RANGE' &&
      selectedDay !== null &&
      day > Math.max(1, selectedDay - 2) &&
      day < Math.min(daysInMonth, selectedDay + 3) &&
      !isSel;

    if (isSel) {
      return {
        backgroundColor:
          activeStyle === 'SOFT_PILL' || activeStyle === 'ACCENT_RANGE'
            ? 'var(--brand-accent)'
            : 'var(--brand-primary)',
        color:
          activeStyle === 'SOFT_PILL' || activeStyle === 'ACCENT_RANGE'
            ? '#FFFFFF'
            : 'var(--brand-primary-foreground)',
        fontWeight: 600,
      };
    }

    if (inRange) {
      return {
        backgroundColor: 'color-mix(in srgb, var(--brand-accent) 16%, transparent)',
        color: 'var(--text-primary)',
      };
    }

    if (isToday) {
      return {
        borderColor: 'var(--brand-accent)',
        color: 'var(--brand-accent)',
        fontWeight: 600,
      };
    }

    return {
      color: 'var(--text-primary)',
    };
  };

  return (
    <div
      className={`w-full min-w-0 max-w-sm ${containerClass}`}
      style={{
        borderColor: 'var(--border-subtle)',
        backgroundColor:
          activeStyle === 'SOFT_PILL' ? 'var(--bg-subtle)' : 'var(--bg-canvas)',
      }}
    >
      <div
        className={`flex items-center justify-between ${
          activeStyle === 'BORDERED_GRID' ? 'px-3 py-2.5 border-b' : 'mb-3'
        }`}
        style={
          activeStyle === 'BORDERED_GRID'
            ? { borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }
            : undefined
        }
      >
        <button
          type="button"
          onClick={prevMonth}
          className="h-7 w-7 aspect-square shrink-0 inline-flex items-center justify-center rounded-lg border cursor-pointer hover:border-[var(--border-strong)]"
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
          aria-label="Mes anterior"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
        </button>

        <span
          className={
            activeStyle === 'COMPACT_DENSE'
              ? 'text-xs font-semibold truncate px-1'
              : 'text-sm font-semibold tracking-tight truncate px-1'
          }
        >
          {MONTHS[viewMonth]} {viewYear}
        </span>

        <button
          type="button"
          onClick={nextMonth}
          className="h-7 w-7 aspect-square shrink-0 inline-flex items-center justify-center rounded-lg border cursor-pointer hover:border-[var(--border-strong)]"
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
          aria-label="Mes siguiente"
        >
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>

      <div
        className={`grid grid-cols-7 ${
          activeStyle === 'BORDERED_GRID' ? 'border-b' : 'mb-1'
        }`}
        style={
          activeStyle === 'BORDERED_GRID'
            ? { borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-subtle)' }
            : undefined
        }
      >
        {WEEKDAYS.map((d) => (
          <div
            key={d}
            className={`text-center font-medium py-1.5 ${
              activeStyle === 'COMPACT_DENSE' ? 'text-[10px]' : 'text-[11px]'
            }`}
            style={{ color: 'var(--text-muted)' }}
          >
            {d}
          </div>
        ))}
      </div>

      <div
        className={`grid grid-cols-7 ${
          activeStyle === 'BORDERED_GRID' ? 'gap-0' : activeStyle === 'COMPACT_DENSE' ? 'gap-0.5' : 'gap-1'
        }`}
      >
        {cells.map((day, idx) => {
          if (day === null) {
            return (
              <div
                key={`empty-${idx}`}
                className={`${cellSizeClass} ${
                  activeStyle === 'BORDERED_GRID' ? 'border-r border-b' : ''
                }`}
                style={
                  activeStyle === 'BORDERED_GRID'
                    ? { borderColor: 'var(--border-subtle)' }
                    : undefined
                }
              />
            );
          }

          const isToday = isSameDay(day, today) && selectedDay !== day;

          return (
            <button
              key={day}
              type="button"
              onClick={() => handleSelect(day)}
              className={`${cellSizeClass} aspect-square w-full min-w-0 ${getDayRadius()} flex items-center justify-center transition-colors cursor-pointer ${
                activeStyle === 'BORDERED_GRID'
                  ? 'border-r border-b hover:bg-[var(--bg-subtle)]'
                  : isToday
                    ? 'border'
                    : 'hover:bg-[var(--bg-subtle)]'
              }`}
              style={{
                ...(activeStyle === 'BORDERED_GRID'
                  ? { borderColor: 'var(--border-subtle)' }
                  : {}),
                ...getDayStyle(day),
              }}
            >
              {day}
            </button>
          );
        })}
      </div>
    </div>
  );
}

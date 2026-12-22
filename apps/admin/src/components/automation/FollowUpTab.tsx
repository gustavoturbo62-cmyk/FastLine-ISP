import { useState, type FormEvent } from 'react';
import { CalendarClock, Check, Copy, Plus, Trash2 } from 'lucide-react';
import type { FollowUpItem } from '../../lib/automationTypes.js';
import { useToast } from '../../providers/GlobalToastProvider.js';
import { Md3Switch } from '../Md3Switch.js';

interface FollowUpTabProps {
  items: FollowUpItem[];
  onChange: (items: FollowUpItem[]) => void;
}

export function FollowUpTab({ items, onChange }: FollowUpTabProps) {
  const { showToast } = useToast();
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [form, setForm] = useState<{
    title: string;
    delayValue: string;
    delayUnit: FollowUpItem['delayUnit'];
    trigger: FollowUpItem['trigger'];
    body: string;
  }>({
    title: '',
    delayValue: '24',
    delayUnit: 'horas',
    trigger: 'Nuevo chat',
    body: '',
  });

  function handleAdd(e: FormEvent) {
    e.preventDefault();
    if (!form.title.trim() || !form.body.trim()) return;
    onChange([
      ...items,
      {
        id: `fu-${Date.now()}`,
        title: form.title.trim(),
        delayValue: Math.max(1, Number(form.delayValue) || 1),
        delayUnit: form.delayUnit,
        trigger: form.trigger,
        body: form.body.trim(),
        enabled: true,
      },
    ]);
    setForm({ title: '', delayValue: '24', delayUnit: 'horas', trigger: 'Nuevo chat', body: '' });
    showToast({ variant: 'success', title: 'Seguimiento agregado' });
  }

  async function handleCopy(item: FollowUpItem) {
    try {
      await navigator.clipboard.writeText(item.body);
      setCopiedId(item.id);
      showToast({ variant: 'success', title: 'Mensaje copiado para usar' });
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      showToast({ variant: 'info', title: 'No se pudo copiar' });
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Create Form */}
      <form
        onSubmit={handleAdd}
        className="lg:col-span-5 rounded-3xl border p-5 sm:p-6 space-y-3.5"
        style={{
          borderColor: 'var(--border-subtle)',
          backgroundColor: 'var(--bg-surface)',
          boxShadow: 'var(--md3-elevation-1)',
        }}
      >
        <div className="flex items-center gap-2 text-sm font-semibold">
          <CalendarClock className="w-4 h-4" style={{ color: 'var(--brand-accent)' }} />
          <span>Programar nuevo seguimiento</span>
        </div>

        <input
          type="text"
          required
          value={form.title}
          onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
          placeholder="Título (ej. Recordatorio de pago)"
          className="w-full h-10 rounded-full border px-4 text-xs outline-none"
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
        />

        <div className="grid grid-cols-2 gap-2.5">
          <div className="flex items-center gap-1.5">
            <input
              type="number"
              min={1}
              value={form.delayValue}
              onChange={(e) => setForm((p) => ({ ...p, delayValue: e.target.value }))}
              className="w-20 h-10 rounded-full border px-3 text-xs outline-none text-center"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
            />
            <select
              value={form.delayUnit}
              onChange={(e) =>
                setForm((p) => ({ ...p, delayUnit: e.target.value as FollowUpItem['delayUnit'] }))
              }
              className="flex-1 h-10 rounded-full border px-3 text-xs outline-none"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
            >
              <option value="minutos">minutos</option>
              <option value="horas">horas</option>
              <option value="días">días</option>
            </select>
          </div>

          <select
            value={form.trigger}
            onChange={(e) =>
              setForm((p) => ({ ...p, trigger: e.target.value as FollowUpItem['trigger'] }))
            }
            className="h-10 rounded-full border px-3 text-xs outline-none"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
          >
            <option value="Nuevo chat">Nuevo chat</option>
            <option value="Acta programada">Acta programada</option>
            <option value="Acta instalada">Acta instalada</option>
            <option value="Pago pendiente">Pago pendiente</option>
          </select>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {[
            { label: 'Contrato (DNI)', token: `${window.location.origin}/admin/consulta/contrato` },
            { label: 'Recibos (DNI)', token: `${window.location.origin}/admin/consulta/recibos` },
            { label: 'Actas (DNI)', token: `${window.location.origin}/admin/consulta/actas` },
          ].map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() =>
                setForm((p) => ({
                  ...p,
                  body: p.body ? `${p.body.trim()} ${item.token}` : item.token,
                }))
              }
              className="px-2.5 py-1 rounded-full text-[10px] font-semibold border cursor-pointer hover:border-[var(--border-strong)]"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--md3-accent-container)',
                color: 'var(--brand-accent)',
              }}
            >
              + {item.label}
            </button>
          ))}
        </div>

        <textarea
          rows={3}
          required
          value={form.body}
          onChange={(e) => setForm((p) => ({ ...p, body: e.target.value }))}
          placeholder="Mensaje programado (usa {{nombre}} para personalizar)..."
          className="w-full rounded-2xl border px-3.5 py-2.5 text-xs outline-none resize-y"
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
        />

        <button
          type="submit"
          className="w-full h-10 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          style={{
            backgroundColor: 'var(--brand-primary)',
            color: 'var(--brand-primary-foreground)',
          }}
        >
          <Plus className="w-4 h-4" />
          <span>Agregar a la lista</span>
        </button>
      </form>

      {/* Scheduled List */}
      <div className="lg:col-span-7 space-y-3">
        {items.length === 0 ? (
          <div
            className="rounded-3xl border p-8 text-center text-xs"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-surface)',
              color: 'var(--text-muted)',
            }}
          >
            No hay mensajes de seguimiento programados todavía.
          </div>
        ) : (
          items.map((item) => (
            <div
              key={item.id}
              className={`rounded-3xl border p-4 sm:p-5 space-y-3 transition-opacity ${
                item.enabled ? 'opacity-100' : 'opacity-55'
              }`}
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-surface)',
                boxShadow: 'var(--md3-elevation-1)',
              }}
            >
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div className="space-y-1 min-w-0">
                  <div className="text-sm font-semibold truncate">{item.title}</div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span
                      className="px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold"
                      style={{
                        backgroundColor: 'var(--md3-accent-container)',
                        color: 'var(--brand-accent)',
                      }}
                    >
                      Después de {item.delayValue} {item.delayUnit}
                    </span>
                    <span
                      className="px-2.5 py-0.5 rounded-full text-[10.5px] font-medium border"
                      style={{
                        borderColor: 'var(--border-subtle)',
                        backgroundColor: 'var(--bg-canvas)',
                        color: 'var(--text-muted)',
                      }}
                    >
                      Evento: {item.trigger}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleCopy(item)}
                    className="h-8 px-3 rounded-full border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                    style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                  >
                    {copiedId === item.id ? (
                      <Check className="w-3 h-3" style={{ color: '#059669' }} />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    <span>{copiedId === item.id ? 'Copiado' : 'Usar'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onChange(items.filter((i) => i.id !== item.id))}
                    className="w-8 h-8 rounded-full border inline-flex items-center justify-center cursor-pointer"
                    style={{
                      borderColor: 'color-mix(in srgb, var(--brand-danger) 25%, transparent)',
                      color: 'var(--brand-danger)',
                    }}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <p
                className="text-xs leading-relaxed rounded-2xl border p-3"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-canvas)',
                }}
              >
                {item.body}
              </p>

              <div className="flex justify-end">
                <Md3Switch
                  label={item.enabled ? 'Activo' : 'Pausado'}
                  checked={item.enabled}
                  onChange={(v) =>
                    onChange(items.map((i) => (i.id === item.id ? { ...i, enabled: v } : i)))
                  }
                />
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

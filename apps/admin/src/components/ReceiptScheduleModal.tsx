import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BellRing,
  CalendarClock,
  Check,
  Clock,
  Copy,
  ExternalLink,
  Eye,
  FileText,
  Mail,
  MessageCircle,
  RotateCcw,
  Send,
  Smartphone,
  Sparkles,
  X,
  AlertOctagon,
} from 'lucide-react';
import { Md3Switch } from './Md3Switch.js';
import { useToast } from '../providers/GlobalToastProvider.js';
import { useSystemConfig } from '../providers/SystemConfigProvider.js';

export interface ReceiptScheduleSample {
  id: string;
  code: string;
  customerName: string;
  dni: string;
  phone: string;
  email: string;
  planName: string;
  speedLabel: string;
  amountLabel: string;
  dueDateLabel: string;
  receiptUrl: string;
}

type StageId = 'issued' | 'reminder' | 'due_day' | 'overdue';

interface StageConfig {
  id: StageId;
  active: boolean;
  daysOffset: number;
  sendTime: string;
  channels: { whatsapp: boolean; email: boolean; sms: boolean };
  emailSubject: string;
  template: string;
}

interface SchedulePayload {
  companyName: string;
  supportPhone: string;
  defaultPaymentUrl: string;
  stages: Record<StageId, StageConfig>;
}

const DEFAULT_TEMPLATES: Record<StageId, StageConfig> = {
  issued: {
    id: 'issued',
    active: true,
    daysOffset: 0,
    sendTime: '09:00',
    channels: { whatsapp: true, email: true, sms: false },
    emailSubject: 'Nuevo recibo emitido — {recibo_nro}',
    template: `Hola *{cliente}*,

Te informamos que ya se emitió tu recibo de internet *{plan}* por el monto de *{monto}*.

- *N° de Recibo:* {recibo_nro}
- *DNI:* {dni}
- *Fecha de Vencimiento:* {fecha_vencimiento}

Consulta y descarga tu recibo aquí:
{url_recibo}

Gracias por preferir *{empresa}*.`,
  },
  reminder: {
    id: 'reminder',
    active: true,
    daysOffset: 3,
    sendTime: '08:30',
    channels: { whatsapp: true, email: false, sms: false },
    emailSubject: 'Recordatorio de recibo próximo a vencer — {recibo_nro}',
    template: `Estimado(a) *{cliente}*,

Le recordamos que su servicio de internet *{plan}* cuenta con su recibo emitido por el monto de *{monto}*.

- *N° de Recibo:* {recibo_nro}
- *Fecha Límite de Pago:* {fecha_vencimiento}

Evite recargos y revise su recibo o realice su pago aquí:
{url_recibo}

Atentamente,
*{empresa}* · Soporte: {telefono_soporte}`,
  },
  due_day: {
    id: 'due_day',
    active: true,
    daysOffset: 0,
    sendTime: '09:00',
    channels: { whatsapp: true, email: true, sms: false },
    emailSubject: 'Hoy vence tu recibo de internet — {recibo_nro}',
    template: `Hola *{cliente}*,

Hoy *{fecha_vencimiento}* vence tu recibo *{recibo_nro}* de tu plan *{plan}* por *{monto}*.

Ingresa al enlace de tu recibo para confirmar tu pago hoy mismo:
{url_recibo}

Si ya realizaste el pago, por favor omite este mensaje.
*{empresa}* · {telefono_soporte}`,
  },
  overdue: {
    id: 'overdue',
    active: true,
    daysOffset: 2,
    sendTime: '10:00',
    channels: { whatsapp: true, email: false, sms: false },
    emailSubject: 'Aviso importante: recibo vencido — {recibo_nro}',
    template: `Estimado(a) *{cliente}*,

Tu recibo *{recibo_nro}* del plan *{plan}* por *{monto}* presenta *{dias_vencido} día(s) de vencimiento* (fecha límite: {fecha_vencimiento}).

Regulariza tu servicio revisando tu recibo en:
{url_recibo}

Para asistencia inmediata contáctanos al {telefono_soporte}.
*{empresa}*`,
  },
};

const VARIABLES = [
  { token: '{cliente}', color: '#2563eb' },
  { token: '{dni}', color: '#2563eb' },
  { token: '{plan}', color: '#2563eb' },
  { token: '{velocidad}', color: '#2563eb' },
  { token: '{monto}', color: '#059669' },
  { token: '{fecha_vencimiento}', color: '#d97706' },
  { token: '{recibo_nro}', color: '#2563eb' },
  { token: '{url_recibo}', color: '#059669' },
  { token: '{dias_vencido}', color: '#dc2626' },
  { token: '{empresa}', color: '#52525b' },
  { token: '{telefono_soporte}', color: '#52525b' },
] as const;

const STAGE_META: Array<{
  id: StageId;
  step: number;
  label: string;
  chip: string;
  chipColor: string;
  title: string;
  subtitle: string;
  icon: typeof FileText;
}> = [
  {
    id: 'issued',
    step: 1,
    label: 'Emitido',
    chip: 'Nuevo',
    chipColor: '#2563eb',
    title: '1. Al Emitir el Recibo',
    subtitle: 'Envía el enlace del recibo inmediatamente o en el horario programado',
    icon: FileText,
  },
  {
    id: 'reminder',
    step: 2,
    label: 'Recordatorio',
    chip: 'Preventivo',
    chipColor: '#0284c7',
    title: '2. Recordatorio Preventivo',
    subtitle: 'Aviso cordial enviado antes de la fecha límite de pago',
    icon: BellRing,
  },
  {
    id: 'due_day',
    step: 3,
    label: 'Día de vencimiento',
    chip: 'Día de Pago',
    chipColor: '#d97706',
    title: '3. Día de Vencimiento',
    subtitle: 'Recordatorio el mismo día que vence el recibo del cliente',
    icon: CalendarClock,
  },
  {
    id: 'overdue',
    step: 4,
    label: 'Vencido',
    chip: 'Post-vencimiento',
    chipColor: '#dc2626',
    title: '4. Recibo Vencido',
    subtitle: 'Aviso de regularización para recibos con días de retraso',
    icon: AlertOctagon,
  },
];

function storageKey(tenantId?: string | null) {
  return `fastline.receipts.schedule.${tenantId || 'default'}`;
}

function interpolateTemplate(
  raw: string,
  sample: ReceiptScheduleSample,
  companyName: string,
  supportPhone: string,
  daysOffset: number,
): string {
  return raw
    .replaceAll('{cliente}', sample.customerName)
    .replaceAll('{dni}', sample.dni)
    .replaceAll('{plan}', sample.planName)
    .replaceAll('{velocidad}', sample.speedLabel)
    .replaceAll('{monto}', sample.amountLabel)
    .replaceAll('{fecha_vencimiento}', sample.dueDateLabel)
    .replaceAll('{recibo_nro}', sample.code)
    .replaceAll('{url_recibo}', sample.receiptUrl)
    .replaceAll('{dias_vencido}', String(Math.max(1, daysOffset)))
    .replaceAll('{empresa}', companyName || 'FASTLINE')
    .replaceAll('{telefono_soporte}', supportPhone || '+51 999 000 000');
}

function renderWhatsappFormatting(text: string) {
  const lines = text.split('\n');
  return lines.map((line, i) => {
    const parts = line.split(/(\*[^*]+\*|_[^_]+_|https?:\/\/[^\s]+)/g);
    return (
      <div key={i} className={line.trim() === '' ? 'h-2' : 'leading-relaxed break-words'}>
        {parts.map((part, j) => {
          if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
            return (
              <strong key={j} className="font-semibold">
                {part.slice(1, -1)}
              </strong>
            );
          }
          if (part.startsWith('_') && part.endsWith('_') && part.length > 2) {
            return (
              <em key={j} className="italic">
                {part.slice(1, -1)}
              </em>
            );
          }
          if (/^https?:\/\//.test(part)) {
            return (
              <a
                key={j}
                href={part}
                target="_blank"
                rel="noreferrer"
                className="underline font-medium break-all"
                style={{ color: '#0369a1' }}
              >
                {part}
              </a>
            );
          }
          return <span key={j}>{part}</span>;
        })}
      </div>
    );
  });
}

export function ReceiptScheduleModal({
  open,
  onClose,
  tenantId,
  samples,
}: {
  open: boolean;
  onClose: () => void;
  tenantId?: string | null;
  samples: ReceiptScheduleSample[];
}) {
  const { showToast } = useToast();
  const { company } = useSystemConfig();
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const [activeStage, setActiveStage] = useState<StageId>('reminder');
  const [selectedSampleId, setSelectedSampleId] = useState<string>('');
  const [testOpen, setTestOpen] = useState(false);
  const [testPhone, setTestPhone] = useState('');

  const [payload, setPayload] = useState<SchedulePayload>(() => ({
    companyName: company.tradeName || 'FASTLINE',
    supportPhone: '',
    defaultPaymentUrl: `${window.location.origin}/admin/consulta/recibos`,
    stages: DEFAULT_TEMPLATES,
  }));

  useEffect(() => {
    if (!open) return;
    try {
      const raw = localStorage.getItem(storageKey(tenantId));
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<SchedulePayload>;
        setPayload({
          companyName: parsed.companyName || company.tradeName || 'FASTLINE',
          supportPhone: parsed.supportPhone || '',
          defaultPaymentUrl:
            parsed.defaultPaymentUrl || `${window.location.origin}/admin/consulta/recibos`,
          stages: {
            issued: { ...DEFAULT_TEMPLATES.issued, ...(parsed.stages?.issued ?? {}) },
            reminder: { ...DEFAULT_TEMPLATES.reminder, ...(parsed.stages?.reminder ?? {}) },
            due_day: { ...DEFAULT_TEMPLATES.due_day, ...(parsed.stages?.due_day ?? {}) },
            overdue: { ...DEFAULT_TEMPLATES.overdue, ...(parsed.stages?.overdue ?? {}) },
          },
        });
      }
    } catch {
      // ignore invalid cache
    }
  }, [open, tenantId, company.tradeName]);

  const fallbackSample: ReceiptScheduleSample = useMemo(
    () => ({
      id: 'demo',
      code: 'REC-0001',
      customerName: 'Carlos Mendoza Silva',
      dni: '70400059',
      phone: '51987654321',
      email: 'cliente@ejemplo.com',
      planName: 'Fibra Ultra 200 Mbps',
      speedLabel: '200 / 200 Mbps',
      amountLabel: 'S/ 79.00',
      dueDateLabel: new Date(Date.now() + 3 * 86400_000).toLocaleDateString('es-PE'),
      receiptUrl: `${window.location.origin}/admin/recibos/demo-recibo`,
    }),
    [],
  );

  const activeSample = useMemo(() => {
    if (selectedSampleId) {
      const found = samples.find((s) => s.id === selectedSampleId);
      if (found) return found;
    }
    return samples[0] ?? fallbackSample;
  }, [samples, selectedSampleId, fallbackSample]);

  useEffect(() => {
    if (open && activeSample.phone && !testPhone) {
      setTestPhone(activeSample.phone);
    }
  }, [open, activeSample.phone, testPhone]);

  if (!open) return null;

  const stage = payload.stages[activeStage];
  const stageMeta = STAGE_META.find((m) => m.id === activeStage)!;
  const previewText = interpolateTemplate(
    stage.template,
    activeSample,
    payload.companyName,
    payload.supportPhone,
    stage.daysOffset,
  );

  function patchStage(patch: Partial<StageConfig>) {
    setPayload((prev) => ({
      ...prev,
      stages: {
        ...prev.stages,
        [activeStage]: { ...prev.stages[activeStage], ...patch },
      },
    }));
  }

  function insertToken(token: string) {
    const el = textareaRef.current;
    const current = stage.template;
    if (!el) {
      patchStage({ template: `${current}${token}` });
      return;
    }
    const start = el.selectionStart ?? current.length;
    const end = el.selectionEnd ?? current.length;
    const next = current.slice(0, start) + token + current.slice(end);
    patchStage({ template: next });
    window.setTimeout(() => {
      el.focus();
      el.setSelectionRange(start + token.length, start + token.length);
    }, 0);
  }

  function wrapSelection(marker: string) {
    const el = textareaRef.current;
    if (!el) return;
    const current = stage.template;
    const start = el.selectionStart ?? 0;
    const end = el.selectionEnd ?? 0;
    const selected = current.slice(start, end) || 'texto';
    const next = current.slice(0, start) + marker + selected + marker + current.slice(end);
    patchStage({ template: next });
    window.setTimeout(() => {
      el.focus();
      el.setSelectionRange(start + marker.length, start + marker.length + selected.length);
    }, 0);
  }

  function handleSave() {
    try {
      localStorage.setItem(storageKey(tenantId), JSON.stringify(payload));
      showToast({
        variant: 'success',
        title: 'Programación de envíos guardada',
        description: 'Los 4 procesos y plantillas quedaron guardados.',
      });
    } catch {
      showToast({ variant: 'error', title: 'No se pudo guardar la programación' });
    }
  }

  function handleCopyPreview() {
    void navigator.clipboard.writeText(previewText).then(() => {
      showToast({ variant: 'success', title: 'Mensaje copiado al portapapeles' });
    });
  }

  function handleOpenTestWhatsapp() {
    const cleanPhone = (testPhone || activeSample.phone || '').replace(/\D+/g, '');
    const waUrl = cleanPhone
      ? `https://wa.me/${cleanPhone}?text=${encodeURIComponent(previewText)}`
      : `https://wa.me/?text=${encodeURIComponent(previewText)}`;
    window.open(waUrl, '_blank', 'noopener,noreferrer');
    showToast({
      variant: 'success',
      title: 'Prueba lista en WhatsApp',
      description: `Plantilla "${stageMeta.label}" cargada con la URL del recibo.`,
    });
    setTestOpen(false);
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[1000] flex items-center justify-center p-3 sm:p-5 bg-black/55 backdrop-blur-sm animate-md3-backdrop"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[min(96vw,1220px)] max-h-[92dvh] rounded-[1.75rem] border flex flex-col overflow-hidden animate-md3-dialog"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
          boxShadow: 'var(--md3-elevation-3)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className="px-5 py-4 border-b flex items-center justify-between gap-3 shrink-0"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <span
              className="w-10 h-10 rounded-2xl flex items-center justify-center shrink-0"
              style={{
                backgroundColor: 'var(--md3-accent-container)',
                color: 'var(--brand-accent)',
              }}
            >
              <Send className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm sm:text-base font-semibold">
                  Configuración de Envíos de Recibo
                </h2>
                <span
                  className="px-2 py-0.5 rounded-full text-[10px] font-semibold"
                  style={{
                    backgroundColor: 'var(--md3-accent-container)',
                    color: 'var(--brand-accent)',
                  }}
                >
                  4 Procesos Clave
                </span>
              </div>
              <p className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                Programa envíos cuando el recibo es emitido, recordatorio, día de vencimiento y vencido
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full border inline-flex items-center justify-center cursor-pointer shrink-0 hover:bg-[var(--bg-subtle)]"
            style={{ borderColor: 'var(--border-subtle)' }}
            aria-label="Cerrar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {/* Sender Metadata Row */}
          <div
            className="rounded-2xl border p-3.5 grid grid-cols-1 md:grid-cols-3 gap-3"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
          >
            <div className="space-y-1">
              <label className="block text-[11px] font-semibold">Nombre Comercial de la Empresa</label>
              <input
                type="text"
                value={payload.companyName}
                onChange={(e) => setPayload((p) => ({ ...p, companyName: e.target.value }))}
                className="w-full h-9 px-3 rounded-xl border text-xs outline-none focus:border-[var(--brand-accent)]"
                style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
              />
            </div>
            <div className="space-y-1">
              <label className="block text-[11px] font-semibold">WhatsApp / Teléfono de Soporte</label>
              <input
                type="text"
                placeholder="+51 987 654 321"
                value={payload.supportPhone}
                onChange={(e) => setPayload((p) => ({ ...p, supportPhone: e.target.value }))}
                className="w-full h-9 px-3 rounded-xl border text-xs outline-none focus:border-[var(--brand-accent)]"
                style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
              />
            </div>
            <div className="space-y-1">
              <label className="block text-[11px] font-semibold">Portal de Recibos (Base)</label>
              <input
                type="url"
                value={payload.defaultPaymentUrl}
                onChange={(e) => setPayload((p) => ({ ...p, defaultPaymentUrl: e.target.value }))}
                className="w-full h-9 px-3 rounded-xl border text-xs outline-none focus:border-[var(--brand-accent)]"
                style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
              />
            </div>
          </div>

          {/* 4 Stage Tabs */}
          <div className="flex flex-wrap items-center gap-2 border-b pb-2" style={{ borderColor: 'var(--border-subtle)' }}>
            {STAGE_META.map((m) => {
              const active = activeStage === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setActiveStage(m.id)}
                  className="inline-flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer transition-all border"
                  style={{
                    borderColor: active ? m.chipColor : 'transparent',
                    backgroundColor: active ? `color-mix(in srgb, ${m.chipColor} 10%, var(--bg-surface))` : 'transparent',
                    color: active ? 'var(--text-primary)' : 'var(--text-muted)',
                  }}
                >
                  <span
                    className="w-5 h-5 rounded-full text-[10px] font-bold inline-flex items-center justify-center"
                    style={{
                      backgroundColor: active ? m.chipColor : 'var(--bg-subtle)',
                      color: active ? '#fff' : 'var(--text-muted)',
                    }}
                  >
                    {m.step}
                  </span>
                  <span>{m.label}</span>
                  <span
                    className="px-1.5 py-0.5 rounded-md text-[10px] font-semibold"
                    style={{
                      backgroundColor: `color-mix(in srgb, ${m.chipColor} 14%, transparent)`,
                      color: m.chipColor,
                    }}
                  >
                    {m.chip}
                  </span>
                </button>
              );
            })}
          </div>

          {/* 2-Column Builder + Live Simulator */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* Left Column: Config + Template Builder */}
            <div className="lg:col-span-7 space-y-3.5 min-w-0">
              {/* Stage Toggle Header */}
              <div
                className="rounded-2xl border p-4 flex items-center justify-between gap-3"
                style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold">{stageMeta.title}</div>
                  <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    {stageMeta.subtitle}
                  </div>
                </div>
                <Md3Switch
                  checked={stage.active}
                  onChange={(next) => patchStage({ active: next })}
                  label={stage.active ? 'Activo' : 'Pausado'}
                />
              </div>

              {/* Timing & Channels */}
              <div
                className="rounded-2xl border p-4 space-y-3.5"
                style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {(activeStage === 'reminder' || activeStage === 'overdue') && (
                    <div className="space-y-1">
                      <label className="block text-[11px] font-semibold">
                        {activeStage === 'reminder' ? 'Días de anticipación' : 'Días después del vencimiento'}
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min={1}
                          max={30}
                          value={stage.daysOffset}
                          onChange={(e) =>
                            patchStage({ daysOffset: Math.max(1, Number(e.target.value) || 1) })
                          }
                          className="w-24 h-9 px-3 rounded-xl border text-xs outline-none focus:border-[var(--brand-accent)]"
                          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                        />
                        <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                          {activeStage === 'reminder' ? 'días antes' : 'días después'}
                        </span>
                      </div>
                    </div>
                  )}

                  <div className="space-y-1">
                    <label className="block text-[11px] font-semibold flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      <span>Hora programada de envío</span>
                    </label>
                    <input
                      type="time"
                      value={stage.sendTime}
                      onChange={(e) => patchStage({ sendTime: e.target.value })}
                      className="w-full h-9 px-3 rounded-xl border text-xs outline-none focus:border-[var(--brand-accent)]"
                      style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold">Canales de notificación habilitados</div>
                  <div className="flex flex-wrap gap-2">
                    {[
                      { key: 'whatsapp' as const, label: 'WhatsApp', icon: MessageCircle },
                      { key: 'email' as const, label: 'Correo electrónico', icon: Mail },
                      { key: 'sms' as const, label: 'SMS', icon: Smartphone },
                    ].map((ch) => (
                      <label
                        key={ch.key}
                        className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-medium cursor-pointer"
                        style={{
                          borderColor: stage.channels[ch.key]
                            ? 'var(--brand-accent)'
                            : 'var(--border-subtle)',
                          backgroundColor: stage.channels[ch.key]
                            ? 'color-mix(in srgb, var(--brand-accent) 8%, var(--bg-surface))'
                            : 'var(--bg-canvas)',
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={stage.channels[ch.key]}
                          onChange={(e) =>
                            patchStage({
                              channels: { ...stage.channels, [ch.key]: e.target.checked },
                            })
                          }
                        />
                        <ch.icon className="w-3.5 h-3.5" />
                        <span>{ch.label}</span>
                      </label>
                    ))}
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="block text-[11px] font-semibold">Asunto (Para Correo Electrónico)</label>
                  <input
                    type="text"
                    value={stage.emailSubject}
                    onChange={(e) => patchStage({ emailSubject: e.target.value })}
                    className="w-full h-9 px-3 rounded-xl border text-xs outline-none focus:border-[var(--brand-accent)]"
                    style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                  />
                </div>
              </div>

              {/* Message Builder */}
              <div
                className="rounded-2xl border p-4 space-y-3"
                style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-3.5 h-3.5" style={{ color: 'var(--brand-accent)' }} />
                    <span className="text-xs font-semibold">Constructor Fácil de Mensaje</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => wrapSelection('*')}
                      className="h-7 px-2 rounded-lg border text-[11px] font-bold cursor-pointer"
                      style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                      title="Negrita"
                    >
                      *B*
                    </button>
                    <button
                      type="button"
                      onClick={() => wrapSelection('_')}
                      className="h-7 px-2 rounded-lg border text-[11px] italic cursor-pointer"
                      style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                      title="Cursiva"
                    >
                      _I_
                    </button>
                    <button
                      type="button"
                      onClick={() => patchStage({ template: DEFAULT_TEMPLATES[activeStage].template })}
                      className="h-7 px-2.5 rounded-lg border text-[11px] inline-flex items-center gap-1 cursor-pointer"
                      style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Restablecer</span>
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {VARIABLES.map((v) => (
                    <button
                      key={v.token}
                      type="button"
                      onClick={() => insertToken(v.token)}
                      className="px-2 py-1 rounded-lg border text-[11px] font-mono font-semibold cursor-pointer transition-transform active:scale-95"
                      style={{
                        borderColor: `color-mix(in srgb, ${v.color} 30%, transparent)`,
                        backgroundColor: `color-mix(in srgb, ${v.color} 10%, var(--bg-surface))`,
                        color: v.color,
                      }}
                    >
                      + {v.token}
                    </button>
                  ))}
                </div>

                <textarea
                  ref={textareaRef}
                  rows={8}
                  value={stage.template}
                  onChange={(e) => patchStage({ template: e.target.value })}
                  className="w-full p-3 rounded-xl border text-xs font-mono leading-relaxed outline-none focus:border-[var(--brand-accent)] resize-y"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-canvas)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>
            </div>

            {/* Right Column: Real-Time WhatsApp Simulator */}
            <div className="lg:col-span-5 space-y-2.5 min-w-0 lg:sticky lg:top-0">
              <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                <div className="flex items-center gap-1.5 text-xs font-semibold">
                  <Eye className="w-3.5 h-3.5 text-emerald-500" />
                  <span>Simulador en Tiempo Real</span>
                </div>
                <span
                  className="px-2 py-0.5 rounded-full text-[10px] font-semibold"
                  style={{ backgroundColor: 'rgba(16,185,129,0.14)', color: '#059669' }}
                >
                  Previsualización
                </span>
              </div>

              {samples.length > 0 && (
                <select
                  value={selectedSampleId || samples[0]?.id || ''}
                  onChange={(e) => setSelectedSampleId(e.target.value)}
                  className="ui-select w-full h-9 px-3 rounded-xl border text-xs outline-none"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-canvas)',
                    color: 'var(--text-primary)',
                  }}
                >
                  {samples.slice(0, 20).map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code} · {s.customerName} ({s.amountLabel})
                    </option>
                  ))}
                </select>
              )}

              <div
                className="rounded-2xl border overflow-hidden shadow-sm"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                {/* Simulator Header */}
                <div
                  className="px-3.5 py-2.5 border-b flex items-center justify-between gap-2"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white shrink-0"
                      style={{ backgroundColor: 'var(--brand-accent)' }}
                    >
                      {(payload.companyName || 'F')[0]?.toUpperCase()}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">
                        {payload.companyName || 'FASTLINE'}
                      </div>
                      <div className="text-[10px] text-emerald-500 font-medium">
                        ● En línea (Cuenta Oficial)
                      </div>
                    </div>
                  </div>
                  <span
                    className="px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0"
                    style={{
                      backgroundColor: `color-mix(in srgb, ${stageMeta.chipColor} 14%, transparent)`,
                      color: stageMeta.chipColor,
                    }}
                  >
                    {stageMeta.chip}
                  </span>
                </div>

                {/* Chat Bubble Canvas */}
                <div
                  className="p-4 min-h-[300px] vercel-grid-bg flex flex-col justify-between gap-3"
                  style={{ backgroundColor: 'var(--bg-canvas)' }}
                >
                  <div
                    className="rounded-2xl rounded-tl-sm p-3.5 shadow-sm border text-xs space-y-0.5"
                    style={{
                      backgroundColor: '#dcf8c6',
                      borderColor: 'rgba(16, 185, 129, 0.28)',
                      color: '#111827',
                    }}
                  >
                    {renderWhatsappFormatting(previewText)}
                    <div className="pt-1 text-right text-[10px] text-emerald-800/70 font-mono">
                      {stage.sendTime} ✓✓
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span
                      className="px-2.5 py-1 rounded-full border text-[10px] font-medium"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-muted)',
                      }}
                    >
                      Muestra: {activeSample.customerName} · {activeSample.amountLabel}
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyPreview}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[10px] font-semibold cursor-pointer"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-subtle)',
                      }}
                    >
                      <Copy className="w-3 h-3" />
                      <span>Copiar</span>
                    </button>
                  </div>
                </div>
              </div>

              {testOpen && (
                <div
                  className="rounded-2xl border p-3.5 space-y-2.5"
                  style={{
                    borderColor: 'var(--brand-accent)',
                    backgroundColor: 'var(--bg-canvas)',
                  }}
                >
                  <div className="text-xs font-semibold">Enviar mensaje de prueba (WhatsApp)</div>
                  <div className="flex gap-2">
                    <input
                      type="tel"
                      value={testPhone}
                      onChange={(e) => setTestPhone(e.target.value)}
                      placeholder="Ej: 51987654321"
                      className="flex-1 h-9 px-3 rounded-xl border text-xs outline-none"
                      style={{
                        borderColor: 'var(--border-subtle)',
                        backgroundColor: 'var(--bg-surface)',
                      }}
                    />
                    <button
                      type="button"
                      onClick={handleOpenTestWhatsapp}
                      className="h-9 px-3.5 rounded-xl text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
                      style={{ backgroundColor: '#059669' }}
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Abrir</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div
          className="px-5 py-3.5 border-t flex flex-wrap items-center justify-between gap-3 shrink-0"
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
        >
          <span className="inline-flex items-center gap-1.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
            <span className="w-2 h-2 rounded-full bg-emerald-500" />
            Configuración lista por tenant
          </span>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 rounded-full border text-xs font-semibold cursor-pointer"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
            >
              Cerrar
            </button>
            <button
              type="button"
              onClick={() => setTestOpen((v) => !v)}
              className="h-9 px-4 rounded-full text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer transition-all active:scale-[0.98]"
              style={{ backgroundColor: '#059669' }}
            >
              <Send className="w-3.5 h-3.5" />
              <span>Probar mensaje</span>
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="h-9 px-4 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-all active:scale-[0.98]"
              style={{
                backgroundColor: 'var(--brand-primary)',
                color: 'var(--brand-primary-foreground)',
              }}
            >
              <Check className="w-3.5 h-3.5" />
              <span>Guardar configuración</span>
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

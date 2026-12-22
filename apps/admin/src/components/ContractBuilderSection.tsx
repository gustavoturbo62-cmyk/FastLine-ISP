import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Eye,
  FileSignature,
  FileText,
  PenLine,
  Plus,
  Printer,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { BillingCycle, ServiceItem } from '@fastline/shared';
import { apiFetch } from '../lib/api.js';
import { useAuth } from '../providers/AuthProvider.js';
import { useSystemConfig } from '../providers/SystemConfigProvider.js';
import { useToast } from '../providers/GlobalToastProvider.js';
import { GlobalInputField } from './GlobalInputField.js';
import { Md3Switch } from './Md3Switch.js';

interface ContractClause {
  id: string;
  title: string;
  body: string;
  enabled: boolean;
}

interface ContractTemplateState {
  title: string;
  subtitle: string;
  code: string;
  city: string;
  selectedServiceId: string;
  commitmentMonths: string;
  installationFee: string;
  billingDay: string;
  showSpeedBadge: boolean;
  showSignatures: boolean;
  accentStyle: 'minimal' | 'modern' | 'editorial';
  clauses: ContractClause[];
}

const BILLING_LABELS: Record<BillingCycle, string> = {
  MONTHLY: 'mensual',
  QUARTERLY: 'trimestral',
  SEMIANNUAL: 'semestral',
  ANNUAL: 'anual',
  ONE_TIME: 'pago único',
};

const DEFAULT_CLAUSES: ContractClause[] = [
  {
    id: 'c-objeto',
    title: '1) ¿Qué estás contratando?',
    body: '{{empresa}} se compromete a prestarte el servicio de acceso a Internet fijo prepago con tecnología FTTH para {{cliente}} (Doc. {{documento}}) en el domicilio registrado. Plan tarifario: {{plan}} — Tarifa: {{precio}} por 30 días (descarga ilimitada). Todos los precios incluyen IGV.',
    enabled: true,
  },
  {
    id: 'c-velocidad',
    title: '2) ¿Qué incluye tu plan? (Velocidad mínima garantizada 70%)',
    body: 'Velocidad del plan: {{velocidad}}. La velocidad mínima garantizada es el 70% de la velocidad máxima contratada y debe medirse mediante cable Ethernet. El desempeño Wi-Fi está condicionado a la ubicación del router, distancia y capacidad de los dispositivos del abonado.',
    enabled: true,
  },
  {
    id: 'c-equipos',
    title: '3) Equipos en comodato',
    body: 'La ONT/router necesaria para el servicio se entrega en calidad de comodato y es propiedad de {{empresa}}. Al finalizar el contrato deberá devolverse en un plazo máximo de 15 días calendario, sin más deterioro que el uso normal. El abonado asume daños o pérdidas ocasionadas.',
    enabled: true,
  },
  {
    id: 'c-instalacion',
    title: '4) Instalación del servicio',
    body: 'La instalación se realiza en un plazo máximo de 2 días hábiles desde la contratación, previa coordinación. Si no se ejecuta por causas ajenas a la empresa se fijará un nuevo plazo de 2 días. De no lograrse la instalación, el contrato queda terminado con devolución de lo pagado en un plazo máximo de 7 días hábiles.',
    enabled: true,
  },
  {
    id: 'c-pagos',
    title: '5) Recibo y pago del servicio',
    body: 'El recibo se factura en soles e incluye cargo fijo, consumos y servicios adicionales si aplica. Será enviado mensualmente al correo registrado (o vía SMS si no se registró correo). El abonado debe efectuar el pago hasta la fecha de vencimiento indicada.',
    enabled: true,
  },
  {
    id: 'c-derechos',
    title: '6) Derechos y obligaciones',
    body: 'El abonado no puede comercializar, revender ni usar el servicio para fines ilícitos. Debe permitir el ingreso del personal técnico para instalación, verificación, reparación o retiro de equipos, y conservar la infraestructura sin alteraciones ni reubicaciones no autorizadas.',
    enabled: true,
  },
  {
    id: 'c-modificacion',
    title: '7) Modificación y baja del servicio',
    body: '{{empresa}} solo podrá modificar el contrato por variación de tarifas o aumento de beneficios. El abonado puede solicitar la baja en cualquier momento; esta se ejecutará en un plazo máximo de 5 días hábiles (o en la fecha indicada con 1 mes de anticipación).',
    enabled: true,
  },
  {
    id: 'c-filtro',
    title: '8) Bloqueo de páginas web y datos personales',
    body: 'El abonado puede solicitar gratuitamente el filtro de bloqueo de páginas de contenido pornográfico o violento. {{empresa}} realiza el tratamiento de datos personales exclusivamente para la ejecución y prestación del servicio. Contrato vigente desde el {{fecha}}.',
    enabled: true,
  },
  {
    id: 'c-aceptacion',
    title: '9) Aceptación del contrato',
    body: 'La aceptación se realiza mediante firma manuscrita, huella dactilar o firma digital en la versión electrónica del presente contrato, formando parte integrante la Hoja de Instalación y la cartilla informativa.',
    enabled: true,
  },
];

const DEFAULT_TEMPLATE: ContractTemplateState = {
  title: 'Contrato de Prestación de Servicios de Internet Fijo Prepago',
  subtitle: 'Tecnología FTTH · Contrato tipo versión 1.0 · Velocidad mínima garantizada 70%',
  code: 'CTR-FTTH-V1.0',
  city: 'Lima, Perú',
  selectedServiceId: '',
  commitmentMonths: '0',
  installationFee: '0.00',
  billingDay: '30',
  showSpeedBadge: true,
  showSignatures: true,
  accentStyle: 'modern',
  clauses: DEFAULT_CLAUSES,
};

const DYNAMIC_VARIABLES = [
  '{{cliente}}',
  '{{documento}}',
  '{{empresa}}',
  '{{plan}}',
  '{{precio}}',
  '{{velocidad}}',
  '{{fecha}}',
] as const;

function formatMoney(cents: number, currency: string): string {
  try {
    return new Intl.NumberFormat('es-PE', {
      style: 'currency',
      currency: currency || 'PEN',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(cents / 100);
  } catch {
    return `${currency} ${(cents / 100).toFixed(2)}`;
  }
}

export function ContractBuilderSection({ services }: { services: ServiceItem[] }) {
  const { user } = useAuth();
  const { company, appearance } = useSystemConfig();
  const { showToast } = useToast();

  const tenantKey = user?.activeTenant?.id ?? 'default';
  const storageKey = `fastline.contract_builder.${tenantKey}`;

  const [mobilePane, setMobilePane] = useState<'editor' | 'preview'>('editor');
  const [wsLoaded, setWsLoaded] = useState(false);
  const [template, setTemplate] = useState<ContractTemplateState>(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        return { ...DEFAULT_TEMPLATE, ...(JSON.parse(saved) as Partial<ContractTemplateState>) };
      }
    } catch {
      // ignore invalid localStorage
    }
    return {
      ...DEFAULT_TEMPLATE,
      selectedServiceId: services[0]?.id ?? '',
    };
  });

  useEffect(() => {
    let cancelled = false;
    setWsLoaded(false);
    void apiFetch<{ contractTemplate?: Partial<ContractTemplateState> | null }>(
      '/admin/api/v1/settings/workspace-config',
    ).then((res) => {
      if (cancelled) return;
      if (res.ok && res.data?.contractTemplate && typeof res.data.contractTemplate === 'object') {
        setTemplate((prev) => ({ ...prev, ...res.data.contractTemplate }));
      }
      setWsLoaded(true);
    });
    return () => {
      cancelled = true;
    };
  }, [tenantKey]);

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(template));
    } catch {
      // ignore quota errors
    }
    if (!wsLoaded) return;
    const t = setTimeout(() => {
      void apiFetch('/admin/api/v1/settings/workspace-config', {
        method: 'PUT',
        body: JSON.stringify({ contractTemplate: template }),
      });
    }, 600);
    return () => clearTimeout(t);
  }, [template, storageKey, wsLoaded]);

  const selectedService = useMemo(
    () => services.find((s) => s.id === template.selectedServiceId) ?? services[0] ?? null,
    [services, template.selectedServiceId],
  );

  const brandName = company.tradeName || user?.activeTenant?.name || 'FASTLINE';
  const legalName = company.legalName || brandName;
  const logoSrc = company.logoLightUrl || company.logoDarkUrl || null;
  const accent = appearance.lightAccentColor || '#0070F3';

  const todayFormatted = useMemo(() => {
    try {
      return new Intl.DateTimeFormat('es', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      }).format(new Date());
    } catch {
      return new Date().toISOString().slice(0, 10);
    }
  }, []);

  function interpolateText(raw: string): string {
    const planName = selectedService?.name ?? 'Plan Fibra Óptica';
    const priceStr = selectedService
      ? `${formatMoney(selectedService.priceCents, selectedService.currency)} (${BILLING_LABELS[selectedService.billingCycle]})`
      : 'S/ 0.00 (mensual)';
    const speedStr = selectedService?.downloadMbps
      ? `${selectedService.downloadMbps} Mbps máx. bajada (${Math.round(selectedService.downloadMbps * 0.7)} Mbps mín. garantizada 70%) / ${selectedService.uploadMbps ?? selectedService.downloadMbps} Mbps máx. subida (${Math.round((selectedService.uploadMbps ?? selectedService.downloadMbps) * 0.7)} Mbps mín. garantizada)`
      : 'Según plan contratado (mínima garantizada 70%)';

    return raw
      .replaceAll('{{cliente}}', 'Juan Pérez García')
      .replaceAll('{{documento}}', '12345678')
      .replaceAll('{{empresa}}', brandName)
      .replaceAll('{{plan}}', planName)
      .replaceAll('{{precio}}', priceStr)
      .replaceAll('{{velocidad}}', speedStr)
      .replaceAll('{{fecha}}', todayFormatted);
  }

  function addClause() {
    setTemplate((prev) => ({
      ...prev,
      clauses: [
        ...prev.clauses,
        {
          id: `c-${Date.now()}`,
          title: 'Nueva cláusula',
          body: 'Describe aquí las condiciones aplicables para {{cliente}} respecto al servicio {{plan}}.',
          enabled: true,
        },
      ],
    }));
  }

  function updateClause(id: string, patch: Partial<ContractClause>) {
    setTemplate((prev) => ({
      ...prev,
      clauses: prev.clauses.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    }));
  }

  function removeClause(id: string) {
    setTemplate((prev) => ({
      ...prev,
      clauses: prev.clauses.filter((c) => c.id !== id),
    }));
  }

  function moveClause(index: number, dir: -1 | 1) {
    setTemplate((prev) => {
      const nextIndex = index + dir;
      if (nextIndex < 0 || nextIndex >= prev.clauses.length) return prev;
      const copy = [...prev.clauses];
      const [moved] = copy.splice(index, 1);
      copy.splice(nextIndex, 0, moved);
      return { ...prev, clauses: copy };
    });
  }

  function resetTemplate() {
    setTemplate({
      ...DEFAULT_TEMPLATE,
      selectedServiceId: services[0]?.id ?? '',
      clauses: DEFAULT_CLAUSES.map((c) => ({ ...c })),
    });
    showToast({ variant: 'info', title: 'Plantilla restablecida' });
  }

  async function handleCopyText() {
    const enabledClauses = template.clauses.filter((c) => c.enabled);
    const lines = [
      `${template.title.toUpperCase()} — ${brandName}`,
      `${template.subtitle} | Código: ${template.code}`,
      `Lugar y fecha: ${template.city}, ${todayFormatted}`,
      '',
      ...enabledClauses.map((c, idx) => `${idx + 1}. ${c.title}\n${interpolateText(c.body)}\n`),
    ].join('\n');

    try {
      await navigator.clipboard.writeText(lines);
      showToast({ variant: 'success', title: 'Contrato copiado al portapapeles' });
    } catch {
      showToast({ variant: 'error', title: 'No se pudo copiar el texto' });
    }
  }

  function handlePrintPreview() {
    const el = document.getElementById('contract-builder-preview-doc');
    if (!el) return;
    const win = window.open('', '_blank', 'width=920,height=780');
    if (!win) {
      showToast({
        variant: 'info',
        title: 'Ventana bloqueada',
        description: 'Permite ventanas emergentes para imprimir o guardar en PDF.',
      });
      return;
    }
    const styles = Array.from(document.querySelectorAll('style, link[rel="stylesheet"]'))
      .map((n) => n.outerHTML)
      .join('\n');
    win.document.open();
    win.document.write(
      `<!doctype html><html lang="es"><head><meta charset="utf-8" /><title>${template.title}</title>${styles}<style>body{background:#fff!important;padding:24px;margin:0}@media print{body{padding:0}}</style></head><body>${el.outerHTML}</body></html>`,
    );
    win.document.close();
    win.focus();
    setTimeout(() => win.print(), 300);
  }

  const enabledClauses = template.clauses.filter((c) => c.enabled);

  return (
    <div className="space-y-5 min-w-0">
      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight flex items-center gap-2">
            <FileSignature className="w-5 h-5" style={{ color: 'var(--brand-accent)' }} />
            <span>Constructor de Contratos</span>
          </h2>
          <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
            Diseña contratos modernos con variables dinámicas, cláusulas ordenables y el logo de {brandName}.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={resetTemplate}
            className="h-9 px-3 rounded-full border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer hover:border-[var(--border-strong)] transition-colors"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Restablecer</span>
          </button>
          <button
            type="button"
            onClick={() => void handleCopyText()}
            className="h-9 px-3 rounded-full border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer hover:border-[var(--border-strong)] transition-colors"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
          >
            <Copy className="w-3.5 h-3.5" />
            <span>Copiar texto</span>
          </button>
          <button
            type="button"
            onClick={handlePrintPreview}
            className="h-9 px-4 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-opacity hover:opacity-90"
            style={{
              backgroundColor: 'var(--brand-primary)',
              color: 'var(--brand-primary-foreground)',
            }}
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Imprimir / PDF</span>
          </button>
        </div>
      </div>

      {/* Mobile Pane Toggle */}
      <div
        className="grid grid-cols-2 gap-1 p-1 rounded-2xl border lg:hidden"
        style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
      >
        <button
          type="button"
          onClick={() => setMobilePane('editor')}
          className="h-9 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-all"
          style={{
            backgroundColor: mobilePane === 'editor' ? 'var(--md3-accent-container)' : 'transparent',
            color: mobilePane === 'editor' ? 'var(--brand-accent)' : 'var(--text-muted)',
          }}
        >
          <PenLine className="w-3.5 h-3.5" />
          <span>Editor</span>
        </button>
        <button
          type="button"
          onClick={() => setMobilePane('preview')}
          className="h-9 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-all"
          style={{
            backgroundColor: mobilePane === 'preview' ? 'var(--md3-accent-container)' : 'transparent',
            color: mobilePane === 'preview' ? 'var(--brand-accent)' : 'var(--text-muted)',
          }}
        >
          <Eye className="w-3.5 h-3.5" />
          <span>Vista previa</span>
        </button>
      </div>

      {/* Split-Pane Builder */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Editor Panel */}
        <div
          className={`lg:col-span-5 space-y-4 min-w-0 ${
            mobilePane === 'preview' ? 'hidden lg:block' : 'block'
          }`}
        >
          {/* General & Style Card */}
          <div
            className="rounded-3xl border p-5 space-y-4"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-surface)',
              boxShadow: 'var(--md3-elevation-1)',
            }}
          >
            <div
              className="text-[11px] font-semibold uppercase tracking-wider flex items-center gap-1.5"
              style={{ color: 'var(--text-muted)' }}
            >
              <Sparkles className="w-3.5 h-3.5" style={{ color: 'var(--brand-accent)' }} />
              <span>Identidad y plan base</span>
            </div>

            <div className="space-y-3">
              <div className="space-y-1">
                <label className="text-xs font-medium block">Plan / Servicio para vista previa</label>
                <select
                  value={template.selectedServiceId}
                  onChange={(e) =>
                    setTemplate((p) => ({ ...p, selectedServiceId: e.target.value }))
                  }
                  className="w-full h-10 rounded-xl border px-3 text-sm outline-none"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-canvas)',
                    color: 'var(--text-primary)',
                  }}
                >
                  {services.length === 0 && <option value="">Sin servicios creados</option>}
                  {services.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} — {formatMoney(s.priceCents, s.currency)}
                    </option>
                  ))}
                </select>
              </div>

              <GlobalInputField
                label="Título del contrato"
                value={template.title}
                onChange={(v) => setTemplate((p) => ({ ...p, title: v }))}
              />

              <GlobalInputField
                label="Subtítulo"
                value={template.subtitle}
                onChange={(v) => setTemplate((p) => ({ ...p, subtitle: v }))}
              />

              <div className="grid grid-cols-2 gap-3">
                <GlobalInputField
                  label="Código"
                  value={template.code}
                  onChange={(v) => setTemplate((p) => ({ ...p, code: v }))}
                />
                <GlobalInputField
                  label="Ciudad / Lugar"
                  value={template.city}
                  onChange={(v) => setTemplate((p) => ({ ...p, city: v }))}
                />
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <GlobalInputField
                  label="Permanencia (meses)"
                  type="number"
                  value={template.commitmentMonths}
                  onChange={(v) => setTemplate((p) => ({ ...p, commitmentMonths: v }))}
                />
                <GlobalInputField
                  label="Instalación"
                  value={template.installationFee}
                  onChange={(v) => setTemplate((p) => ({ ...p, installationFee: v }))}
                />
                <GlobalInputField
                  label="Día de pago"
                  type="number"
                  value={template.billingDay}
                  onChange={(v) => setTemplate((p) => ({ ...p, billingDay: v }))}
                />
              </div>

              {/* Style Selector */}
              <div className="space-y-1.5 pt-1">
                <span className="text-xs font-medium block">Estilo visual del documento</span>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'modern', label: 'Moderno' },
                      { id: 'minimal', label: 'Minimal' },
                      { id: 'editorial', label: 'Ejecutivo' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setTemplate((p) => ({ ...p, accentStyle: opt.id }))}
                      className="h-9 rounded-xl border text-xs font-semibold cursor-pointer transition-all"
                      style={{
                        borderColor:
                          template.accentStyle === opt.id
                            ? 'var(--brand-accent)'
                            : 'var(--border-subtle)',
                        backgroundColor:
                          template.accentStyle === opt.id
                            ? 'var(--md3-accent-container)'
                            : 'var(--bg-canvas)',
                        color:
                          template.accentStyle === opt.id
                            ? 'var(--brand-accent)'
                            : 'var(--text-muted)',
                      }}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2.5 pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                <Md3Switch
                  label="Mostrar ficha destacada del plan"
                  checked={template.showSpeedBadge}
                  onChange={(v) => setTemplate((p) => ({ ...p, showSpeedBadge: v }))}
                />
                <Md3Switch
                  label="Incluir bloque de firmas digitales"
                  checked={template.showSignatures}
                  onChange={(v) => setTemplate((p) => ({ ...p, showSignatures: v }))}
                />
              </div>
            </div>
          </div>

          {/* Variables Helper */}
          <div
            className="rounded-2xl border p-4 space-y-2"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-surface)',
            }}
          >
            <div className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
              Variables dinámicas (clic para copiar)
            </div>
            <div className="flex flex-wrap gap-1.5">
              {DYNAMIC_VARIABLES.map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(v);
                    showToast({ variant: 'info', title: `Copiado: ${v}` });
                  }}
                  className="px-2.5 py-1 rounded-full text-[11px] font-mono border cursor-pointer hover:border-[var(--brand-accent)] transition-colors"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-canvas)',
                    color: 'var(--brand-accent)',
                  }}
                >
                  {v}
                </button>
              ))}
            </div>
          </div>

          {/* Clauses List */}
          <div
            className="rounded-3xl border p-5 space-y-3"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-surface)',
              boxShadow: 'var(--md3-elevation-1)',
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <div
                className="text-[11px] font-semibold uppercase tracking-wider flex items-center gap-1.5"
                style={{ color: 'var(--text-muted)' }}
              >
                <FileText className="w-3.5 h-3.5" style={{ color: 'var(--brand-accent)' }} />
                <span>Cláusulas ({template.clauses.length})</span>
              </div>
              <button
                type="button"
                onClick={addClause}
                className="h-8 px-3 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                style={{
                  backgroundColor: 'var(--md3-accent-container)',
                  color: 'var(--brand-accent)',
                }}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Agregar</span>
              </button>
            </div>

            <div className="space-y-3">
              {template.clauses.map((clause, idx) => (
                <div
                  key={clause.id}
                  className={`rounded-2xl border p-3.5 space-y-2 transition-opacity ${
                    clause.enabled ? 'opacity-100' : 'opacity-55'
                  }`}
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-canvas)',
                  }}
                >
                  <div className="flex items-center gap-2">
                    <span
                      className="w-6 h-6 rounded-full text-[10px] font-bold flex items-center justify-center shrink-0"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        color: 'var(--text-muted)',
                      }}
                    >
                      {idx + 1}
                    </span>
                    <input
                      type="text"
                      value={clause.title}
                      onChange={(e) => updateClause(clause.id, { title: e.target.value })}
                      className="flex-1 bg-transparent text-xs font-semibold outline-none min-w-0"
                    />
                    <button
                      type="button"
                      title="Subir"
                      onClick={() => moveClause(idx, -1)}
                      disabled={idx === 0}
                      className="p-1 opacity-60 hover:opacity-100 disabled:opacity-20 cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Bajar"
                      onClick={() => moveClause(idx, 1)}
                      disabled={idx === template.clauses.length - 1}
                      className="p-1 opacity-60 hover:opacity-100 disabled:opacity-20 cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Eliminar cláusula"
                      onClick={() => removeClause(clause.id)}
                      className="p-1 opacity-70 hover:opacity-100 cursor-pointer"
                      style={{ color: 'var(--brand-danger)' }}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <textarea
                    rows={3}
                    value={clause.body}
                    onChange={(e) => updateClause(clause.id, { body: e.target.value })}
                    className="w-full rounded-xl border px-3 py-2 text-xs outline-none resize-y leading-relaxed"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-surface)',
                      color: 'var(--text-primary)',
                    }}
                  />

                  <div className="flex items-center justify-end">
                    <Md3Switch
                      label={clause.enabled ? 'Visible en el contrato' : 'Oculta'}
                      checked={clause.enabled}
                      onChange={(v) => updateClause(clause.id, { enabled: v })}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Live Modern Contract Preview */}
        <div
          className={`lg:col-span-7 min-w-0 lg:sticky lg:top-4 ${
            mobilePane === 'editor' ? 'hidden lg:block' : 'block'
          }`}
        >
          <div
            id="contract-builder-preview-doc"
            className="bg-white text-zinc-900 rounded-3xl border border-zinc-200 overflow-hidden shadow-sm"
          >
            {/* Accent Header Variant */}
            {template.accentStyle === 'modern' && (
              <div className="h-2 w-full" style={{ backgroundColor: accent }} />
            )}
            {template.accentStyle === 'editorial' && (
              <div className="px-6 sm:px-8 py-4 bg-zinc-950 text-white flex items-center justify-between gap-3">
                <span className="text-[11px] font-semibold uppercase tracking-[0.2em] opacity-85">
                  Documento Oficial
                </span>
                <span className="font-mono text-[11px] opacity-75">{template.code}</span>
              </div>
            )}

            <div className="p-6 sm:p-9 space-y-6">
              {/* Header */}
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 pb-5 border-b border-zinc-200">
                <div className="flex items-start gap-3.5 min-w-0">
                  {logoSrc ? (
                    <img
                      src={logoSrc}
                      alt={brandName}
                      className="h-11 max-w-[160px] w-auto object-contain shrink-0"
                    />
                  ) : (
                    <div
                      className="w-11 h-11 rounded-2xl flex items-center justify-center font-bold text-white shrink-0"
                      style={{
                        backgroundColor:
                          template.accentStyle === 'minimal' ? '#18181b' : accent,
                      }}
                    >
                      {brandName.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="text-base font-bold tracking-tight text-zinc-900">
                      {brandName}
                    </div>
                    <div className="text-xs text-zinc-500">{legalName}</div>
                    {company.supportEmail && (
                      <div className="text-[11px] text-zinc-400 mt-0.5">
                        {company.supportEmail}
                      </div>
                    )}
                  </div>
                </div>

                <div className="sm:text-right shrink-0">
                  <div className="text-[10px] font-semibold uppercase tracking-widest text-zinc-400">
                    {template.code}
                  </div>
                  <div className="text-xs text-zinc-600 mt-1">
                    {template.city}, {todayFormatted}
                  </div>
                </div>
              </div>

              {/* Title Block */}
              <div className="space-y-1">
                <h3 className="text-xl sm:text-2xl font-bold tracking-tight text-zinc-900">
                  {template.title}
                </h3>
                <p className="text-xs sm:text-sm text-zinc-500">{template.subtitle}</p>
              </div>

              {/* Plan Highlight Card */}
              {template.showSpeedBadge && (
                <div
                  className={`rounded-2xl p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 border ${
                    template.accentStyle === 'modern'
                      ? 'bg-zinc-50 border-zinc-200'
                      : 'bg-white border-zinc-300'
                  }`}
                >
                  <div>
                    <div className="text-[10px] uppercase font-semibold text-zinc-400">Plan</div>
                    <div className="text-xs font-bold text-zinc-900 mt-0.5 truncate">
                      {selectedService?.name ?? 'Plan Fibra Óptica'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase font-semibold text-zinc-400">Tarifa</div>
                    <div className="text-xs font-bold mt-0.5" style={{ color: accent }}>
                      {selectedService
                        ? formatMoney(selectedService.priceCents, selectedService.currency)
                        : 'S/ 0.00'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase font-semibold text-zinc-400">
                      Permanencia
                    </div>
                    <div className="text-xs font-semibold text-zinc-900 mt-0.5">
                      {template.commitmentMonths ? `${template.commitmentMonths} meses` : 'Libre'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase font-semibold text-zinc-400">
                      Instalación
                    </div>
                    <div className="text-xs font-semibold text-zinc-900 mt-0.5">
                      {Number(template.installationFee) > 0
                        ? template.installationFee
                        : 'Sin costo'}
                    </div>
                  </div>
                </div>
              )}

              {/* Parties */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="rounded-2xl border border-zinc-200 p-3.5">
                  <div className="text-[10px] uppercase font-semibold text-zinc-400">
                    EL PROVEEDOR
                  </div>
                  <div className="font-semibold text-zinc-900 mt-0.5">{legalName}</div>
                  <div className="text-zinc-500 mt-0.5">
                    {company.supportEmail ?? 'soporte@empresa.com'}
                  </div>
                </div>
                <div className="rounded-2xl border border-zinc-200 p-3.5">
                  <div className="text-[10px] uppercase font-semibold text-zinc-400">
                    EL TITULAR (EJEMPLO)
                  </div>
                  <div className="font-semibold text-zinc-900 mt-0.5">Juan Pérez García</div>
                  <div className="text-zinc-500 mt-0.5">
                    Doc: 12345678 · Día de pago: {template.billingDay || '5'} de cada mes
                  </div>
                </div>
              </div>

              {/* Clauses */}
              <div className="space-y-4">
                {enabledClauses.map((clause, idx) => (
                  <div key={clause.id} className="space-y-1">
                    <h4 className="text-xs font-bold uppercase tracking-wide text-zinc-900 flex items-center gap-2">
                      <span
                        className="inline-flex items-center justify-center w-5 h-5 rounded-full text-[10px] font-bold text-white shrink-0"
                        style={{
                          backgroundColor:
                            template.accentStyle === 'minimal' ? '#18181b' : accent,
                        }}
                      >
                        {idx + 1}
                      </span>
                      <span>{clause.title}</span>
                    </h4>
                    <p className="text-[12.5px] leading-relaxed text-zinc-600 pl-7 whitespace-pre-wrap">
                      {interpolateText(clause.body)}
                    </p>
                  </div>
                ))}
              </div>

              {/* Signatures */}
              {template.showSignatures && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-8">
                  <div className="text-center">
                    <div className="h-14 border-b border-zinc-400" />
                    <div className="text-xs font-semibold text-zinc-900 mt-2">{legalName}</div>
                    <div className="text-[11px] text-zinc-500">Representante Autorizado</div>
                  </div>
                  <div className="text-center">
                    <div className="h-14 border-b border-zinc-400" />
                    <div className="text-xs font-semibold text-zinc-900 mt-2">
                      Juan Pérez García
                    </div>
                    <div className="text-[11px] text-zinc-500">El Titular · Doc: 12345678</div>
                  </div>
                </div>
              )}

              {/* Footer */}
              <div className="pt-4 border-t border-zinc-200 flex items-center justify-between text-[10px] text-zinc-400">
                <span className="inline-flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5" style={{ color: accent }} />
                  Contrato generado con {brandName}
                </span>
                <span className="font-mono">{template.code}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

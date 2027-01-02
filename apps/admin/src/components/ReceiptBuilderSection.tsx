import { useEffect, useMemo, useState } from 'react';
import { Printer, Receipt, RotateCcw, Save } from 'lucide-react';
import type { ServiceItem } from '@fastline/shared';
import { useAuth } from '../providers/AuthProvider.js';
import { useSystemConfig } from '../providers/SystemConfigProvider.js';
import { useToast } from '../providers/GlobalToastProvider.js';
import { printElementById } from '../lib/printDocument.js';
import { ReceiptDocumentView, type ReceiptRecord } from './ReceiptDocumentView.js';

interface ReceiptTemplateConfig {
  prefix: string;
  currency: 'PEN' | 'USD' | 'EUR';
  igvRate: number;
  billingCycleDays: number;
  guaranteedPercent: number;
  technology: string;
  downloadLabel: string;
  defaultNotes: string;
  equipmentPolicy: string;
  selectedServiceId: string;
}

const DEFAULT_RECEIPT_TEMPLATE: ReceiptTemplateConfig = {
  prefix: 'REC',
  currency: 'PEN',
  igvRate: 18,
  billingCycleDays: 30,
  guaranteedPercent: 70,
  technology: 'FTTH',
  downloadLabel: 'Ilimitada',
  defaultNotes:
    'Realiza el pago hasta la fecha de vencimiento indicada para mantener tu servicio activo sin interrupciones.',
  equipmentPolicy:
    'Los equipos (ONT/router) son propiedad del proveedor en calidad de comodato. Deben devolverse dentro de los 15 días calendario de finalizado el contrato.',
  selectedServiceId: '',
};

export function ReceiptBuilderSection({ services }: { services: ServiceItem[] }) {
  const { user } = useAuth();
  const { company, appearance } = useSystemConfig();
  const { showToast } = useToast();

  const tenantKey = user?.activeTenant?.id ?? 'default';
  const storageKey = `fastline.receipt_builder.${tenantKey}`;

  const [config, setConfig] = useState<ReceiptTemplateConfig>(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) return { ...DEFAULT_RECEIPT_TEMPLATE, ...(JSON.parse(saved) as Partial<ReceiptTemplateConfig>) };
    } catch {
      // ignore invalid cache
    }
    return DEFAULT_RECEIPT_TEMPLATE;
  });

  useEffect(() => {
    if (!config.selectedServiceId && services.length > 0) {
      setConfig((prev) => ({ ...prev, selectedServiceId: services[0].id }));
    }
  }, [services, config.selectedServiceId]);

  const selectedService = useMemo(
    () => services.find((s) => s.id === config.selectedServiceId) ?? services[0] ?? null,
    [services, config.selectedServiceId],
  );

  const previewReceipt = useMemo<ReceiptRecord>(() => {
    const totalCents = selectedService?.priceCents ?? 4900;
    const rate = Math.max(0, Math.min(30, Number(config.igvRate) || 0));
    const subtotalCents = Math.round(totalCents / (1 + rate / 100));
    const igvCents = totalCents - subtotalCents;
    const downMax = selectedService?.downloadMbps ?? 100;
    const upMax = selectedService?.uploadMbps ?? downMax;
    const pct = Math.max(10, Math.min(100, Number(config.guaranteedPercent) || 70));
    const now = new Date();
    const due = new Date(now);
    due.setDate(due.getDate() + 15);
    const periodLabel = new Intl.DateTimeFormat('es-PE', {
      month: 'long',
      year: 'numeric',
    }).format(now);

    return {
      id: 'preview',
      code: `${config.prefix || 'REC'}-0001`,
      shareToken: 'preview',
      periodLabel: periodLabel.charAt(0).toUpperCase() + periodLabel.slice(1),
      issuedAt: now.toISOString(),
      dueDate: due.toISOString(),
      status: 'PENDING',
      currency: config.currency || selectedService?.currency || 'PEN',
      igvRate: rate,
      subtotalCents,
      igvCents,
      totalCents,
      items: [
        {
          description: `Servicio Internet Fijo — ${selectedService?.name ?? 'Plan Fibra 100 Mbps'}`,
          quantity: 1,
          unitPriceCents: totalCents,
          totalCents,
        },
      ],
      technicalDetails: {
        planName: selectedService?.name ?? 'Plan Fibra 100 Mbps',
        technology: config.technology || 'FTTH',
        downloadLabel: config.downloadLabel || 'Ilimitada',
        billingCycleDays: config.billingCycleDays || 30,
        downloadMaxMbps: downMax,
        downloadMinMbps: Math.round((downMax * pct) / 100),
        uploadMaxMbps: upMax,
        uploadMinMbps: Math.round((upMax * pct) / 100),
        guaranteedPercent: pct,
        equipmentPolicy: config.equipmentPolicy,
      },
      notes: config.defaultNotes,
      customer: {
        code: 'CLI-0001',
        fullName: 'JUAN PÉREZ GARCÍA',
        documentType: 'DNI',
        documentNumber: '12345678',
        email: 'cliente@ejemplo.com',
        phone: '999 888 777',
        address: 'Av. Principal 123',
        city: 'Lima',
      },
    };
  }, [config, selectedService]);

  function handleSave() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(config));
      showToast({
        variant: 'success',
        title: 'Plantilla de recibo guardada',
        description: 'Se aplicará como referencia visual en la emisión de recibos.',
      });
    } catch {
      showToast({ variant: 'error', title: 'No se pudo guardar la plantilla' });
    }
  }

  function handleReset() {
    setConfig({
      ...DEFAULT_RECEIPT_TEMPLATE,
      selectedServiceId: services[0]?.id ?? '',
    });
    showToast({ variant: 'info', title: 'Plantilla restablecida' });
  }

  const inputClass =
    'w-full h-9 px-3 text-xs rounded-xl border outline-none transition-colors focus:border-[var(--brand-accent)]';
  const inputStyle = {
    backgroundColor: 'var(--bg-canvas)',
    borderColor: 'var(--border-subtle)',
    color: 'var(--text-primary)',
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold inline-flex items-center gap-2">
            <Receipt className="w-4 h-4" style={{ color: 'var(--brand-accent)' }} />
            <span>Constructor de Recibos</span>
          </h3>
          <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
            Personaliza impuestos (IGV), ciclo de facturación, velocidad garantizada y textos del recibo.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleReset}
            className="h-9 px-3.5 rounded-full border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Restablecer</span>
          </button>
          <button
            type="button"
            onClick={() => printElementById('receipt-builder-preview-doc', `Recibo - ${previewReceipt.code}`)}
            className="h-9 px-3.5 rounded-full border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Imprimir</span>
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="h-9 px-4 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            style={{
              backgroundColor: 'var(--brand-primary)',
              color: 'var(--brand-primary-foreground)',
            }}
          >
            <Save className="w-3.5 h-3.5" />
            <span>Guardar plantilla</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[360px_minmax(0,1fr)] gap-5 items-start">
        {/* Editor */}
        <div
          className="rounded-3xl border p-5 space-y-3.5"
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
        >
          <div>
            <label className="block text-[11px] font-semibold mb-1">Plan de ejemplo (vista previa)</label>
            <select
              value={config.selectedServiceId}
              onChange={(e) => setConfig((p) => ({ ...p, selectedServiceId: e.target.value }))}
              className={inputClass}
              style={inputStyle}
            >
              {services.length === 0 && <option value="">Plan Fibra 100 Mbps (demo)</option>}
              {services.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-semibold mb-1">Prefijo de serie</label>
              <input
                type="text"
                value={config.prefix}
                onChange={(e) => setConfig((p) => ({ ...p, prefix: e.target.value.toUpperCase() }))}
                className={`${inputClass} font-mono`}
                style={inputStyle}
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold mb-1">Moneda</label>
              <select
                value={config.currency}
                onChange={(e) =>
                  setConfig((p) => ({ ...p, currency: e.target.value as 'PEN' | 'USD' | 'EUR' }))
                }
                className={inputClass}
                style={inputStyle}
              >
                <option value="PEN">PEN (S/)</option>
                <option value="USD">USD ($)</option>
                <option value="EUR">EUR (€)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label className="block text-[11px] font-semibold mb-1">IGV (%)</label>
              <input
                type="number"
                min={0}
                max={30}
                value={config.igvRate}
                onChange={(e) => setConfig((p) => ({ ...p, igvRate: Number(e.target.value) || 0 }))}
                className={inputClass}
                style={inputStyle}
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold mb-1">Ciclo (días)</label>
              <input
                type="number"
                min={1}
                max={365}
                value={config.billingCycleDays}
                onChange={(e) =>
                  setConfig((p) => ({ ...p, billingCycleDays: Number(e.target.value) || 30 }))
                }
                className={inputClass}
                style={inputStyle}
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold mb-1">Mín. (%)</label>
              <input
                type="number"
                min={10}
                max={100}
                value={config.guaranteedPercent}
                onChange={(e) =>
                  setConfig((p) => ({ ...p, guaranteedPercent: Number(e.target.value) || 70 }))
                }
                className={inputClass}
                style={inputStyle}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-semibold mb-1">Tecnología</label>
              <input
                type="text"
                value={config.technology}
                onChange={(e) => setConfig((p) => ({ ...p, technology: e.target.value }))}
                className={inputClass}
                style={inputStyle}
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold mb-1">Descarga</label>
              <input
                type="text"
                value={config.downloadLabel}
                onChange={(e) => setConfig((p) => ({ ...p, downloadLabel: e.target.value }))}
                className={inputClass}
                style={inputStyle}
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold mb-1">Nota al pie del recibo</label>
            <textarea
              rows={2}
              value={config.defaultNotes}
              onChange={(e) => setConfig((p) => ({ ...p, defaultNotes: e.target.value }))}
              className="w-full p-2.5 text-xs rounded-xl border outline-none resize-y"
              style={inputStyle}
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold mb-1">Política de equipos en comodato</label>
            <textarea
              rows={3}
              value={config.equipmentPolicy}
              onChange={(e) => setConfig((p) => ({ ...p, equipmentPolicy: e.target.value }))}
              className="w-full p-2.5 text-xs rounded-xl border outline-none resize-y"
              style={inputStyle}
            />
          </div>
        </div>

        {/* Live Preview */}
        <div id="receipt-builder-preview-doc" className="min-w-0">
          <ReceiptDocumentView
            receipt={previewReceipt}
            branding={{
              tradeName: company.tradeName || 'FASTLINE',
              legalName: company.legalName || company.tradeName || 'FASTLINE',
              supportEmail: company.supportEmail,
              logoLightUrl: company.logoLightUrl,
              logoDarkUrl: company.logoDarkUrl,
              faviconUrl: company.faviconUrl,
              accentColor: appearance.lightPrimaryColor || '#094F98',
            }}
            showPrintButton={false}
          />
        </div>
      </div>
    </div>
  );
}

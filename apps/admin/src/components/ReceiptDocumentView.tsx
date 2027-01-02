import { useRef } from 'react';
import { ArrowDown, ArrowUp, CheckCircle2, Clock, Printer } from 'lucide-react';
import { printHtmlElement } from '../lib/printDocument.js';

export interface ReceiptLineItem {
  description: string;
  quantity: number;
  unitPriceCents: number;
  totalCents: number;
}

export interface ReceiptTechnicalDetails {
  planName?: string;
  technology?: string;
  downloadLabel?: string;
  billingCycleDays?: number;
  downloadMaxMbps?: number | null;
  downloadMinMbps?: number | null;
  uploadMaxMbps?: number | null;
  uploadMinMbps?: number | null;
  guaranteedPercent?: number;
  equipmentPolicy?: string;
}

export interface ReceiptRecord {
  id: string;
  code: string;
  shareToken: string;
  periodLabel: string;
  issuedAt: string;
  dueDate: string;
  status: string;
  currency: string;
  igvRate: number;
  subtotalCents: number;
  igvCents: number;
  totalCents: number;
  items: ReceiptLineItem[];
  technicalDetails?: ReceiptTechnicalDetails | null;
  notes?: string | null;
  paidAt?: string | null;
  customer?: {
    code?: string | null;
    fullName: string;
    documentType?: string | null;
    documentNumber?: string | null;
    email?: string | null;
    phone?: string | null;
    address?: string | null;
    city?: string | null;
    zone?: string | null;
  } | null;
}

export interface ReceiptBranding {
  tradeName: string;
  legalName: string;
  supportEmail?: string | null;
  logoLightUrl?: string | null;
  logoDarkUrl?: string | null;
  faviconUrl?: string | null;
  accentColor?: string;
}

export function formatReceiptMoney(cents: number, currency = 'PEN') {
  try {
    return new Intl.NumberFormat('es-PE', {
      style: 'currency',
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(cents / 100);
  } catch {
    return `${currency} ${(cents / 100).toFixed(2)}`;
  }
}

export function formatReceiptDate(iso: string) {
  try {
    return new Intl.DateTimeFormat('es-PE', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

const STATUS_BADGE: Record<string, { label: string; color: string; bg: string }> = {
  PAID: {
    label: 'Pagado',
    color: '#059669',
    bg: 'color-mix(in srgb, #059669 14%, transparent)',
  },
  PENDING: {
    label: 'Pendiente',
    color: '#d97706',
    bg: 'color-mix(in srgb, #d97706 14%, transparent)',
  },
  OVERDUE: {
    label: 'Vencido',
    color: '#dc2626',
    bg: 'color-mix(in srgb, #dc2626 14%, transparent)',
  },
  VOID: {
    label: 'Anulado',
    color: '#6b7280',
    bg: 'color-mix(in srgb, #6b7280 14%, transparent)',
  },
};

export function ReceiptDocumentView({
  receipt,
  branding,
  showPrintButton = true,
}: {
  receipt: ReceiptRecord;
  branding: ReceiptBranding;
  showPrintButton?: boolean;
}) {
  const accent = branding.accentColor || '#094F98';
  const badge = STATUS_BADGE[receipt.status] ?? STATUS_BADGE.PENDING;
  const tech = receipt.technicalDetails ?? {};
  const lines = Array.isArray(receipt.items) ? receipt.items : [];
  const guaranteedPct = tech.guaranteedPercent ?? 70;
  const articleRef = useRef<HTMLElement | null>(null);
  const logoSrc = branding.logoLightUrl || branding.logoDarkUrl || branding.faviconUrl || null;
  const isDarkOnlyLogo = !branding.logoLightUrl && Boolean(branding.logoDarkUrl);

  return (
    <article
      ref={articleRef}
      className="rounded-3xl border bg-white text-zinc-900 p-5 sm:p-8 space-y-6 shadow-sm print:shadow-none print:border-0 print:rounded-none print:p-4"
      style={{ borderColor: '#e4e4e7' }}
    >
      {/* Header */}
      <header
        className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b print-keep-row"
        style={{ borderColor: '#e4e4e7' }}
      >
        <div className="space-y-1.5 min-w-0">
          {logoSrc ? (
            <div
              className={
                isDarkOnlyLogo
                  ? 'px-2.5 py-1.5 rounded-lg bg-zinc-900 inline-flex items-center'
                  : 'inline-flex items-center'
              }
            >
              <img
                src={logoSrc}
                alt={branding.tradeName}
                className="h-9 max-w-[160px] object-contain"
              />
            </div>
          ) : (
            <div className="text-xl font-bold tracking-tight" style={{ color: accent }}>
              {branding.tradeName}
            </div>
          )}
          <div className="text-xs text-zinc-600">{branding.legalName}</div>
          {branding.supportEmail && (
            <div className="text-[11px] text-zinc-500">{branding.supportEmail}</div>
          )}
        </div>

        <div className="text-left sm:text-right print-keep-right space-y-1.5">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
            Recibo de Servicio de Internet Fijo
          </div>
          <div className="text-lg font-bold font-mono">{receipt.code}</div>
          <span
            className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold"
            style={{ backgroundColor: badge.bg, color: badge.color }}
          >
            {receipt.status === 'PAID' ? (
              <CheckCircle2 className="w-3 h-3" />
            ) : (
              <Clock className="w-3 h-3" />
            )}
            {badge.label}
          </span>
        </div>
      </header>

      {/* Subscriber & Billing Dates */}
      <section className="grid grid-cols-1 sm:grid-cols-2 print:grid-cols-2 print-keep-2col gap-4 text-xs">
        <div className="rounded-2xl bg-zinc-50 border border-zinc-200 p-4 space-y-1.5">
          <div
            className="text-[10px] font-semibold uppercase tracking-wider"
            style={{ color: accent }}
          >
            Datos del abonado
          </div>
          <div className="text-sm font-semibold text-zinc-900">
            {receipt.customer?.fullName || 'Cliente'}
          </div>
          <div className="text-zinc-600 font-mono">
            {receipt.customer?.documentType || 'DNI'}: {receipt.customer?.documentNumber || '—'}
            {receipt.customer?.code ? ` · ${receipt.customer.code}` : ''}
          </div>
          {(receipt.customer?.address || receipt.customer?.zone || receipt.customer?.city) && (
            <div className="text-zinc-600">
              {[receipt.customer?.address, receipt.customer?.zone, receipt.customer?.city]
                .filter(Boolean)
                .join(' · ')}
            </div>
          )}
          {receipt.customer?.phone && (
            <div className="text-zinc-500">Tel: {receipt.customer.phone}</div>
          )}
          {receipt.customer?.email && (
            <div className="text-zinc-500">{receipt.customer.email}</div>
          )}
        </div>

        <div className="rounded-2xl bg-zinc-50 border border-zinc-200 p-4 space-y-2">
          <div
            className="text-[10px] font-semibold uppercase tracking-wider"
            style={{ color: accent }}
          >
            Facturación
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-zinc-500">Periodo</span>
            <span className="font-semibold text-right">{receipt.periodLabel}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-zinc-500">Fecha de emisión</span>
            <span className="font-medium tabular-nums">{formatReceiptDate(receipt.issuedAt)}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-zinc-500">Fecha de vencimiento</span>
            <span className="font-semibold tabular-nums text-zinc-900">
              {formatReceiptDate(receipt.dueDate)}
            </span>
          </div>
          {receipt.paidAt && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-zinc-500">Fecha de pago</span>
              <span className="font-semibold tabular-nums text-emerald-700">
                {formatReceiptDate(receipt.paidAt)}
              </span>
            </div>
          )}
        </div>
      </section>

      {/* Technical Plan & Guaranteed Speed Table (from Contract PDF) */}
      <section className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-bold uppercase tracking-wider" style={{ color: accent }}>
            Detalle técnico del plan contratado
          </h3>
          <span className="text-[11px] text-zinc-500">
            Tecnología: <strong className="text-zinc-800">{tech.technology || 'FTTH'}</strong> ·
            Descarga: <strong className="text-zinc-800">{tech.downloadLabel || 'Ilimitada'}</strong> ·
            Ciclo: <strong className="text-zinc-800">{tech.billingCycleDays ?? 30} días</strong>
          </span>
        </div>

        <div className="overflow-x-auto rounded-2xl border border-zinc-200">
          <table className="w-full text-xs">
            <thead>
              <tr style={{ backgroundColor: accent, color: '#ffffff' }}>
                <th className="py-2 px-3 text-left font-semibold" colSpan={2}>
                  <span className="inline-flex items-center gap-1">
                    <ArrowDown className="w-3.5 h-3.5" />
                    Bajada (Descarga) Mbps
                  </span>
                </th>
                <th className="py-2 px-3 text-left font-semibold border-l border-white/20" colSpan={2}>
                  <span className="inline-flex items-center gap-1">
                    <ArrowUp className="w-3.5 h-3.5" />
                    Subida (Carga) Mbps
                  </span>
                </th>
              </tr>
              <tr className="bg-zinc-100 text-zinc-700 border-b border-zinc-200">
                <th className="py-1.5 px-3 text-left font-medium">Máxima</th>
                <th className="py-1.5 px-3 text-left font-medium">Mín. garantizada ({guaranteedPct}%)</th>
                <th className="py-1.5 px-3 text-left font-medium border-l border-zinc-200">Máxima</th>
                <th className="py-1.5 px-3 text-left font-medium">Mín. garantizada ({guaranteedPct}%)</th>
              </tr>
            </thead>
            <tbody>
              <tr className="text-center font-mono font-bold text-sm">
                <td className="py-2.5 px-3 text-left">{tech.downloadMaxMbps ?? '—'}</td>
                <td className="py-2.5 px-3 text-left">{tech.downloadMinMbps ?? '—'}</td>
                <td className="py-2.5 px-3 text-left border-l border-zinc-200">
                  {tech.uploadMaxMbps ?? '—'}
                </td>
                <td className="py-2.5 px-3 text-left">{tech.uploadMinMbps ?? '—'}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="text-[11px] text-zinc-500">
          La velocidad mínima garantizada es el {guaranteedPct}% de la velocidad máxima y debe
          medirse mediante cable Ethernet.
        </p>
      </section>

      {/* Itemized Charges Table */}
      <section className="space-y-3">
        <div className="overflow-x-auto rounded-2xl border border-zinc-200">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-zinc-100 text-zinc-700 border-b border-zinc-200">
                <th className="py-2.5 px-4 text-left font-semibold">Concepto</th>
                <th className="py-2.5 px-3 text-right font-semibold">Cant.</th>
                <th className="py-2.5 px-3 text-right font-semibold">P. Unit.</th>
                <th className="py-2.5 px-4 text-right font-semibold">Importe</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200">
              {lines.map((line, idx) => (
                <tr key={idx}>
                  <td className="py-2.5 px-4 text-zinc-900 font-medium">{line.description}</td>
                  <td className="py-2.5 px-3 text-right tabular-nums text-zinc-600">
                    {line.quantity}
                  </td>
                  <td className="py-2.5 px-3 text-right tabular-nums text-zinc-600">
                    {formatReceiptMoney(line.unitPriceCents, receipt.currency)}
                  </td>
                  <td className="py-2.5 px-4 text-right tabular-nums font-semibold text-zinc-900">
                    {formatReceiptMoney(line.totalCents, receipt.currency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Totals with IGV */}
        <div className="flex justify-end">
          <div className="w-full sm:w-72 rounded-2xl bg-zinc-50 border border-zinc-200 p-4 space-y-2 text-xs">
            <div className="flex items-center justify-between text-zinc-600">
              <span>Op. Gravada (Subtotal)</span>
              <span className="font-mono tabular-nums">
                {formatReceiptMoney(receipt.subtotalCents, receipt.currency)}
              </span>
            </div>
            <div className="flex items-center justify-between text-zinc-600">
              <span>IGV ({receipt.igvRate}%)</span>
              <span className="font-mono tabular-nums">
                {formatReceiptMoney(receipt.igvCents, receipt.currency)}
              </span>
            </div>
            <div className="pt-2 border-t border-zinc-200 flex items-center justify-between text-sm font-bold">
              <span>Total a pagar</span>
              <span className="font-mono tabular-nums" style={{ color: accent }}>
                {formatReceiptMoney(receipt.totalCents, receipt.currency)}
              </span>
            </div>
            <div className="text-[10px] text-zinc-500 text-right">
              Todos los precios incluyen IGV.
            </div>
          </div>
        </div>
      </section>

      {receipt.notes && (
        <section className="rounded-2xl bg-zinc-50 border border-zinc-200 p-3.5 text-xs text-zinc-600">
          <strong className="text-zinc-800">Observaciones:</strong> {receipt.notes}
        </section>
      )}

      <footer className="pt-3 border-t border-zinc-200 flex flex-wrap items-center justify-between gap-3 text-[11px] text-zinc-500">
        <span>
          {tech.equipmentPolicy ||
            'Equipos (ONT/router) entregados en comodato. Devolver dentro de los 15 días calendario al finalizar el contrato.'}
        </span>

        {showPrintButton && (
          <button
            type="button"
            onClick={() => printHtmlElement(articleRef.current, `Recibo - ${receipt.code}`)}
            className="print:hidden h-9 px-4 rounded-full text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
            style={{ backgroundColor: accent }}
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Imprimir</span>
          </button>
        )}
      </footer>
    </article>
  );
}

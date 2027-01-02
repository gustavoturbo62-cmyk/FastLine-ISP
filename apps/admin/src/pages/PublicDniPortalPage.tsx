import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ClipboardCheck,
  ExternalLink,
  FileSignature,
  IdCard,
  Loader2,
  Printer,
  Receipt,
} from 'lucide-react';
import { apiFetch } from '../lib/api.js';
import { printElementById } from '../lib/printDocument.js';
import {
  ReceiptDocumentView,
  formatReceiptDate,
  formatReceiptMoney,
  type ReceiptBranding,
  type ReceiptRecord,
} from '../components/ReceiptDocumentView.js';
import { ContractDocumentView } from '../components/ContractDocumentView.js';

export type PublicConsultaMode = 'contract' | 'receipts' | 'installations';

interface ConsultaPayload {
  customer: {
    id: string;
    code: string | null;
    fullName: string;
    documentType: string;
    documentNumber: string | null;
    email: string | null;
    phone: string | null;
    address: string | null;
    city: string | null;
    zone: string | null;
    status: string;
  };
  service: {
    id: string;
    name: string;
    priceCents: number;
    currency: string;
    downloadMbps: number | null;
    uploadMbps: number | null;
  } | null;
  installations: Array<{
    id: string;
    code: string | null;
    status: string;
    installedAt: string;
    address: string | null;
    city: string | null;
    zone: string | null;
    routerModel: string | null;
    customerSignature: string | null;
    technicianSignature: string | null;
    shareToken: string | null;
  }>;
  receipts: ReceiptRecord[];
  branding: ReceiptBranding;
}

const MODE_META: Record<
  PublicConsultaMode,
  { title: string; subtitle: string; icon: typeof FileSignature }
> = {
  contract: {
    title: 'Consultar mi contrato',
    subtitle: 'Ingresa tu número de DNI registrado para ver e imprimir tu contrato de servicio.',
    icon: FileSignature,
  },
  receipts: {
    title: 'Consultar mis recibos',
    subtitle: 'Ingresa tu número de DNI registrado para revisar tus recibos actuales e historial.',
    icon: Receipt,
  },
  installations: {
    title: 'Consultar mis actas de instalación',
    subtitle: 'Ingresa tu número de DNI registrado para ver tus actas de instalación.',
    icon: ClipboardCheck,
  },
};

const RECEIPT_STATUS: Record<string, { label: string; color: string; bg: string }> = {
  PAID: { label: 'Pagado', color: '#059669', bg: 'color-mix(in srgb, #059669 14%, transparent)' },
  PENDING: { label: 'Pendiente', color: '#d97706', bg: 'color-mix(in srgb, #d97706 14%, transparent)' },
  OVERDUE: { label: 'Vencido', color: '#dc2626', bg: 'color-mix(in srgb, #dc2626 14%, transparent)' },
  VOID: { label: 'Anulado', color: '#6b7280', bg: 'color-mix(in srgb, #6b7280 14%, transparent)' },
};

const INST_STATUS: Record<string, string> = {
  DRAFT: 'Borrador',
  SCHEDULED: 'Programada',
  IN_PROGRESS: 'En progreso',
  INSTALLED: 'Completada',
  COMPLETED: 'Completada',
  CANCELLED: 'Cancelada',
};

export function PublicDniPortalPage({ mode }: { mode: PublicConsultaMode }) {
  const meta = MODE_META[mode];
  const Icon = meta.icon;

  const [dni, setDni] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<ConsultaPayload | null>(null);
  const [selectedReceipt, setSelectedReceipt] = useState<ReceiptRecord | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const clean = dni.trim();
    if (clean.length < 6) {
      setError('Ingresa un número de DNI válido.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<ConsultaPayload>(
        `/admin/api/v1/public/consulta?dni=${encodeURIComponent(clean)}`,
      );
      if (res.ok) {
        setData(res.data);
        setSelectedReceipt(null);
      } else {
        setError(res.error.message || 'No encontramos un cliente registrado con ese DNI.');
      }
    } finally {
      setLoading(false);
    }
  }

  function handleReset() {
    setData(null);
    setSelectedReceipt(null);
    setError(null);
  }

  // Step 1: DNI gate screen
  if (!data) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-zinc-950 text-zinc-100">
        <div className="w-full max-w-[420px] rounded-[1.75rem] border border-zinc-800 bg-zinc-900/90 p-6 sm:p-7 space-y-5 shadow-2xl">
          <div className="space-y-2 text-center">
            <div className="w-12 h-12 rounded-2xl bg-zinc-800 text-zinc-100 flex items-center justify-center mx-auto">
              <Icon className="w-5 h-5" />
            </div>
            <h1 className="text-lg font-semibold tracking-tight">{meta.title}</h1>
            <p className="text-xs text-zinc-400 leading-relaxed">{meta.subtitle}</p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 p-3 rounded-2xl border border-red-500/40 bg-red-500/10 text-red-400 text-xs"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="public-dni" className="block text-xs font-medium text-zinc-300">
                DNI registrado
              </label>
              <div className="relative">
                <IdCard className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-500 pointer-events-none" />
                <input
                  id="public-dni"
                  type="text"
                  inputMode="numeric"
                  maxLength={20}
                  value={dni}
                  onChange={(e) => setDni(e.target.value.replace(/\s+/g, ''))}
                  placeholder="Ej. 12345678"
                  className="w-full h-11 pl-10 pr-4 rounded-xl border border-zinc-700 bg-zinc-950 text-sm font-mono tracking-wider tabular-nums text-zinc-100 outline-none focus:border-blue-500"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full h-11 rounded-full bg-white text-zinc-950 text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-[0.98] disabled:opacity-60"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Consultando...</span>
                </>
              ) : (
                <>
                  <span>Consultar</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const accent = data.branding.accentColor || '#094F98';
  const downMax = data.service?.downloadMbps ?? null;
  const downMin = downMax !== null ? Math.round(downMax * 0.7) : null;
  const upMax = data.service?.uploadMbps ?? null;
  const upMin = upMax !== null ? Math.round(upMax * 0.7) : null;
  const latestActa = data.installations[0] ?? null;

  return (
    <div className="min-h-screen bg-zinc-100 text-zinc-900 py-6 px-4 sm:py-10 print:bg-white print:p-0">
      <div className="max-w-3xl mx-auto space-y-4">
        {/* Top bar */}
        <header className="print:hidden flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-zinc-200 bg-white px-5 py-3.5 shadow-xs">
          <div className="min-w-0">
            <div className="text-sm font-semibold truncate">{data.customer.fullName}</div>
            <div className="text-[11px] font-mono text-zinc-500">
              {data.customer.documentType}: {data.customer.documentNumber}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {selectedReceipt && (
              <button
                type="button"
                onClick={() => setSelectedReceipt(null)}
                className="h-9 px-3.5 rounded-full border border-zinc-200 bg-zinc-50 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Volver</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleReset}
              className="h-9 px-3.5 rounded-full border border-zinc-200 bg-zinc-50 text-xs font-semibold cursor-pointer"
            >
              Cambiar DNI
            </button>
          </div>
        </header>

        {/* CONTRACT VIEW */}
        {mode === 'contract' && (
          <div className="space-y-4">
            <div className="print:hidden flex justify-end">
              <button
                type="button"
                onClick={() => printElementById('public-dni-contract-doc', `Contrato - ${data.customer.fullName}`)}
                className="h-9 px-4 rounded-full text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
                style={{ backgroundColor: accent }}
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Imprimir / PDF</span>
              </button>
            </div>
            <ContractDocumentView
              id="public-dni-contract-doc"
              branding={{
                tradeName: data.branding.tradeName,
                legalName: data.branding.legalName,
                supportEmail: data.branding.supportEmail,
                logoLightUrl: data.branding.logoLightUrl,
                logoDarkUrl: data.branding.logoDarkUrl,
                faviconUrl: data.branding.faviconUrl,
                accentColor: accent,
              }}
              customer={{
                code: data.customer.code,
                fullName: data.customer.fullName,
                documentType: data.customer.documentType,
                documentNumber: data.customer.documentNumber,
                email: data.customer.email,
                phone: data.customer.phone,
                address: data.customer.address,
                city: data.customer.city,
                zone: data.customer.zone,
              }}
              service={
                data.service
                  ? {
                      name: data.service.name,
                      priceCents: data.service.priceCents,
                      currency: data.service.currency,
                      downloadMbps: data.service.downloadMbps,
                      uploadMbps: data.service.uploadMbps,
                    }
                  : null
              }
              meta={{
                signedAt: latestActa?.installedAt,
                customerSignature: latestActa?.customerSignature,
                companySignature: latestActa?.technicianSignature,
              }}
            />
          </div>
        )}

        {/* RECEIPTS VIEW */}
        {mode === 'receipts' &&
          (selectedReceipt ? (
            <ReceiptDocumentView
              receipt={{
                ...selectedReceipt,
                customer: {
                  code: data.customer.code,
                  fullName: data.customer.fullName,
                  documentType: data.customer.documentType,
                  documentNumber: data.customer.documentNumber,
                  email: data.customer.email,
                  phone: data.customer.phone,
                  address: data.customer.address,
                  city: data.customer.city,
                  zone: data.customer.zone,
                },
              }}
              branding={data.branding}
              showPrintButton
            />
          ) : (
            <div className="space-y-3">
              {data.receipts.length === 0 ? (
                <div className="rounded-3xl border border-zinc-200 bg-white p-8 text-center text-xs text-zinc-500">
                  No hay recibos emitidos para este cliente.
                </div>
              ) : (
                data.receipts.map((r) => {
                  const badge = RECEIPT_STATUS[r.status] ?? RECEIPT_STATUS.PENDING;
                  return (
                    <div
                      key={r.id}
                      onClick={() => setSelectedReceipt(r)}
                      className="rounded-2xl border border-zinc-200 bg-white p-4 cursor-pointer hover:border-zinc-400 transition-colors flex flex-wrap items-center justify-between gap-3"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold font-mono">{r.code}</span>
                          <span
                            className="px-2 py-0.5 rounded-full text-[10px] font-semibold"
                            style={{ backgroundColor: badge.bg, color: badge.color }}
                          >
                            {badge.label}
                          </span>
                        </div>
                        <div className="text-xs text-zinc-500 mt-0.5">
                          {r.periodLabel} · Vence {formatReceiptDate(r.dueDate)}
                        </div>
                      </div>

                      <div className="text-right">
                        <div className="text-sm font-bold font-mono tabular-nums" style={{ color: accent }}>
                          {formatReceiptMoney(r.totalCents, r.currency)}
                        </div>
                        <div className="text-[10px] text-zinc-500">Incluye IGV</div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          ))}

        {/* INSTALLATIONS VIEW */}
        {mode === 'installations' && (
          <div className="space-y-3">
            {data.installations.length === 0 ? (
              <div className="rounded-3xl border border-zinc-200 bg-white p-8 text-center text-xs text-zinc-500">
                No hay actas de instalación registradas para este cliente.
              </div>
            ) : (
              data.installations.map((inst) => (
                <div
                  key={inst.id}
                  className="rounded-2xl border border-zinc-200 bg-white p-4 flex flex-wrap items-center justify-between gap-3"
                >
                  <div>
                    <div className="text-sm font-bold font-mono">{inst.code || 'Acta'}</div>
                    <div className="text-xs text-zinc-500 mt-0.5">
                      {INST_STATUS[inst.status] ?? inst.status} ·{' '}
                      {formatReceiptDate(inst.installedAt)}
                      {inst.routerModel ? ` · ${inst.routerModel}` : ''}
                    </div>
                  </div>

                  {inst.shareToken && (
                    <a
                      href={`/admin/actas/${inst.shareToken}`}
                      className="h-9 px-4 rounded-full text-xs font-semibold text-white inline-flex items-center gap-1.5"
                      style={{ backgroundColor: accent }}
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Ver acta</span>
                    </a>
                  )}
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}

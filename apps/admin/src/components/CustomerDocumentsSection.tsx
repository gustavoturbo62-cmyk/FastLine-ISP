import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  Eye,
  FileSignature,
  Loader2,
  Printer,
  ShieldCheck,
  X,
} from 'lucide-react';
import type {
  BillingCycle,
  CustomerItem,
  InstallationRecordItem,
  PublicInstallationBranding,
} from '@fastline/shared';
import { apiFetch } from '../lib/api.js';
import { useAuth } from '../providers/AuthProvider.js';
import { useSystemConfig } from '../providers/SystemConfigProvider.js';
import { InstallationDocumentView } from './InstallationDocumentView.js';
import { CustomerReceiptsSection } from './CustomerReceiptsSection.js';

interface ContractClause {
  id: string;
  title: string;
  body: string;
  enabled: boolean;
}

interface StoredContractTemplate {
  title?: string;
  subtitle?: string;
  code?: string;
  city?: string;
  commitmentMonths?: string;
  installationFee?: string;
  billingDay?: string;
  showSpeedBadge?: boolean;
  showSignatures?: boolean;
  accentStyle?: 'minimal' | 'modern' | 'editorial';
  clauses?: ContractClause[];
}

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
    body: 'Velocidad del plan: {{velocidad}}. La velocidad mínima garantizada es el 70% de la velocidad máxima contratada y debe medirse mediante cable Ethernet.',
    enabled: true,
  },
  {
    id: 'c-equipos',
    title: '3) Equipos en comodato',
    body: 'La ONT/router se entrega en comodato y es propiedad de {{empresa}}. Al concluir el contrato debe devolverse dentro de los 15 días calendario.',
    enabled: true,
  },
  {
    id: 'c-instalacion',
    title: '4) Instalación y baja del servicio',
    body: 'Instalación en máx. 2 días hábiles (devolución en máx. 7 días hábiles si no se logra instalar). Baja en máx. 5 días hábiles o con 1 mes de anticipación.',
    enabled: true,
  },
];

const BILLING_LABELS: Record<BillingCycle, string> = {
  MONTHLY: 'mensual',
  QUARTERLY: 'trimestral',
  SEMIANNUAL: 'semestral',
  ANNUAL: 'anual',
  ONE_TIME: 'pago único',
};

function formatDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat('es', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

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

export function CustomerDocumentsSection({ customer }: { customer: CustomerItem }) {
  const { user } = useAuth();
  const { company, appearance } = useSystemConfig();

  const [records, setRecords] = useState<InstallationRecordItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [dbTemplate, setDbTemplate] = useState<StoredContractTemplate | null>(null);
  const [viewActa, setViewActa] = useState<InstallationRecordItem | null>(null);
  const [viewContract, setViewContract] = useState<InstallationRecordItem | null>(null);

  const tenantKey = user?.activeTenant?.id ?? 'default';

  const tenantBranding = useMemo<PublicInstallationBranding>(
    () => ({
      tradeName: company.tradeName || user?.activeTenant?.name || 'FASTLINE',
      legalName: company.legalName || company.tradeName || 'FASTLINE',
      logoLightUrl: company.logoLightUrl ?? null,
      logoDarkUrl: company.logoDarkUrl ?? null,
      supportEmail: company.supportEmail ?? null,
      phone: null,
      address: null,
      accentColor: appearance.lightAccentColor || '#0070F3',
    }),
    [company, appearance.lightAccentColor, user?.activeTenant?.name],
  );

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void Promise.all([
      apiFetch<InstallationRecordItem[]>(
        `/admin/api/v1/installations?customerId=${encodeURIComponent(customer.id)}`,
      ),
      apiFetch<{ contractTemplate?: StoredContractTemplate | null }>(
        '/admin/api/v1/settings/workspace-config',
      ),
    ]).then(([res, wsRes]) => {
      if (cancelled) return;
      if (res.ok) {
        const finalized = res.data.filter(
          (r) => r.status === 'INSTALLED' || r.status === 'COMPLETED',
        );
        setRecords(finalized);
      } else {
        setRecords([]);
      }
      if (wsRes.ok && wsRes.data?.contractTemplate) {
        setDbTemplate(wsRes.data.contractTemplate);
      }
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [customer.id]);

  const contractTemplate = useMemo<Required<StoredContractTemplate>>(() => {
    let saved: StoredContractTemplate = dbTemplate ?? {};
    if (!dbTemplate) {
      try {
        const raw = localStorage.getItem(`fastline.contract_builder.${tenantKey}`);
        if (raw) saved = JSON.parse(raw) as StoredContractTemplate;
      } catch {
        // fallback to defaults
      }
    }
    return {
      title: saved.title || 'Contrato de Prestación de Servicios',
      subtitle: saved.subtitle || 'Internet y Telecomunicaciones',
      code: saved.code || 'CTR-ISP',
      city: saved.city || 'Lima, Perú',
      commitmentMonths: saved.commitmentMonths ?? '12',
      installationFee: saved.installationFee ?? '0.00',
      billingDay: saved.billingDay || '5',
      showSpeedBadge: saved.showSpeedBadge ?? true,
      showSignatures: saved.showSignatures ?? true,
      accentStyle: saved.accentStyle ?? 'modern',
      clauses:
        Array.isArray(saved.clauses) && saved.clauses.length > 0
          ? saved.clauses.filter((c) => c.enabled)
          : DEFAULT_CLAUSES,
    };
  }, [tenantKey, dbTemplate]);

  function interpolateContract(raw: string, record: InstallationRecordItem): string {
    const svc = record.service ?? customer.service ?? null;
    const planName = svc?.name ?? 'Servicio de Telecomunicaciones';
    const cycle: BillingCycle = customer.service?.billingCycle ?? 'MONTHLY';
    const priceStr = svc
      ? `${formatMoney(svc.priceCents, svc.currency)} (${BILLING_LABELS[cycle]})`
      : 'Según plan contratado';
    const speedStr = svc?.downloadMbps
      ? `${svc.downloadMbps} Mbps máx. (${Math.round(svc.downloadMbps * 0.7)} Mbps mín. garantizada 70%) / ${svc.uploadMbps ?? svc.downloadMbps} Mbps subida`
      : 'Según plan contratado (mínima garantizada 70%)';
    const doc = [customer.documentType, customer.documentNumber].filter(Boolean).join(' ') || '—';

    return raw
      .replaceAll('{{cliente}}', customer.fullName)
      .replaceAll('{{documento}}', doc)
      .replaceAll('{{empresa}}', tenantBranding.tradeName)
      .replaceAll('{{plan}}', planName)
      .replaceAll('{{precio}}', priceStr)
      .replaceAll('{{velocidad}}', speedStr)
      .replaceAll('{{fecha}}', formatDate(record.installedAt));
  }

  function handlePrintContract() {
    const el = document.getElementById('customer-contract-doc');
    if (!el) return;
    const win = window.open('', '_blank', 'width=920,height=780');
    if (!win) return;
    const styles = Array.from(document.querySelectorAll('style, link[rel="stylesheet"]'))
      .map((n) => n.outerHTML)
      .join('\n');
    win.document.open();
    win.document.write(
      `<!doctype html><html lang="es"><head><meta charset="utf-8" /><title>Contrato - ${customer.fullName}</title>${styles}<style>body{background:#fff!important;padding:24px;margin:0}@media print{body{padding:0}}</style></head><body>${el.outerHTML}</body></html>`,
    );
    win.document.close();
    win.focus();
    setTimeout(() => win.print(), 300);
  }

  const accent = tenantBranding.accentColor || '#0070F3';
  const logoSrc = tenantBranding.logoLightUrl || tenantBranding.logoDarkUrl || null;

  return (
    <div className="space-y-2.5">
      <div
        className="text-[11px] font-semibold uppercase tracking-wider flex items-center justify-between gap-2"
        style={{ color: 'var(--text-muted)' }}
      >
        <span>Acta y contrato de servicio</span>
        {records.length > 0 && (
          <span
            className="text-[10px] font-semibold px-2 py-0.5 rounded-full"
            style={{
              backgroundColor: 'color-mix(in srgb, #10b981 14%, transparent)',
              color: '#059669',
            }}
          >
            {records.length} {records.length === 1 ? 'finalizada' : 'finalizadas'}
          </span>
        )}
      </div>

      {loading ? (
        <div
          className="p-4 rounded-2xl border flex items-center gap-2 text-xs"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--bg-canvas)',
            color: 'var(--text-muted)',
          }}
        >
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
          <span>Cargando documentos vinculados...</span>
        </div>
      ) : records.length === 0 ? (
        <div
          className="p-3.5 rounded-2xl border flex items-center justify-between gap-3 text-xs"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--bg-canvas)',
            color: 'var(--text-muted)',
          }}
        >
          <span>Sin acta finalizada aún. Se adjuntará al marcarla como Instalada.</span>
          <Link
            to="/installations"
            className="font-semibold underline underline-offset-2 shrink-0"
            style={{ color: 'var(--brand-accent)' }}
          >
            Ir a Actas
          </Link>
        </div>
      ) : (
        <div className="space-y-2.5">
          {records.map((rec) => {
            const planName = rec.service?.name ?? customer.service?.name ?? 'Sin plan asignado';
            return (
              <div key={rec.id} className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {/* Card: Acta de Instalación */}
                <div
                  className="rounded-2xl border p-3.5 flex flex-col justify-between gap-3"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-canvas)',
                  }}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
                        style={{
                          backgroundColor: 'color-mix(in srgb, #10b981 14%, transparent)',
                          color: '#059669',
                        }}
                      >
                        <ClipboardCheck className="w-4 h-4" />
                      </span>
                      <span
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold"
                        style={{
                          backgroundColor: 'color-mix(in srgb, #10b981 14%, transparent)',
                          color: '#059669',
                        }}
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        Instalado
                      </span>
                    </div>
                    <div className="text-xs font-semibold">Acta de Instalación</div>
                    <div className="text-[11px] font-mono" style={{ color: 'var(--text-muted)' }}>
                      {rec.code ?? 'ACTA'} · {formatDate(rec.installedAt)}
                    </div>
                    <div className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                      {rec.technicianName ?? rec.technician?.fullName ?? 'Técnico no especificado'}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setViewActa(rec)}
                      className="flex-1 h-8 px-2.5 rounded-full border text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer hover:border-[var(--border-strong)] transition-colors"
                      style={{
                        borderColor: 'var(--border-subtle)',
                        backgroundColor: 'var(--bg-surface)',
                      }}
                    >
                      <Eye className="w-3 h-3" />
                      <span>Ver acta</span>
                    </button>
                    {rec.shareToken && (
                      <a
                        href={`/admin/actas/${rec.shareToken}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Abrir enlace público"
                        className="w-8 h-8 rounded-full border inline-flex items-center justify-center shrink-0 hover:border-[var(--border-strong)] transition-colors"
                        style={{
                          borderColor: 'var(--border-subtle)',
                          backgroundColor: 'var(--bg-surface)',
                          color: 'var(--brand-accent)',
                        }}
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                </div>

                {/* Card: Contrato de Servicio */}
                <div
                  className="rounded-2xl border p-3.5 flex flex-col justify-between gap-3"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-canvas)',
                  }}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
                        style={{
                          backgroundColor: 'var(--md3-accent-container)',
                          color: 'var(--brand-accent)',
                        }}
                      >
                        <FileSignature className="w-4 h-4" />
                      </span>
                      <span
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold"
                        style={{
                          backgroundColor: 'var(--md3-accent-container)',
                          color: 'var(--brand-accent)',
                        }}
                      >
                        {rec.customerSignature ? 'Firmado' : 'Vinculado'}
                      </span>
                    </div>
                    <div className="text-xs font-semibold">Contrato de Servicio</div>
                    <div className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                      {planName}
                    </div>
                    <div className="text-[11px] font-mono" style={{ color: 'var(--text-muted)' }}>
                      {contractTemplate.code} · {rec.code ?? 'ACTA'}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setViewContract(rec)}
                    className="w-full h-8 px-2.5 rounded-full text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer transition-opacity hover:opacity-90"
                    style={{
                      backgroundColor: 'var(--brand-primary)',
                      color: 'var(--brand-primary-foreground)',
                    }}
                  >
                    <Eye className="w-3 h-3" />
                    <span>Ver contrato</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal: Ver Acta WebView */}
      {viewActa &&
        createPortal(
          <div
            className="fixed inset-0 z-[1020] flex items-center justify-center p-3 sm:p-6 bg-black/60 backdrop-blur-sm"
            onClick={() => setViewActa(null)}
          >
            <div
              role="dialog"
              aria-modal="true"
              className="w-full max-w-4xl max-h-[92vh] rounded-3xl border overflow-hidden flex flex-col shadow-2xl"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-canvas)',
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <div
                className="px-5 py-3.5 border-b flex items-center justify-between gap-3 shrink-0"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-surface)',
                }}
              >
                <div className="text-sm font-semibold truncate">
                  Acta {viewActa.code ?? ''} · {customer.fullName}
                </div>
                <button
                  type="button"
                  onClick={() => setViewActa(null)}
                  className="w-8 h-8 rounded-full border inline-flex items-center justify-center cursor-pointer"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-canvas)',
                  }}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-3 sm:p-6">
                <InstallationDocumentView record={viewActa} branding={tenantBranding} />
              </div>
            </div>
          </div>,
          document.body,
        )}

      {/* Modal: Ver Contrato de Servicio */}
      {viewContract &&
        createPortal(
          <div
            className="fixed inset-0 z-[1020] flex items-center justify-center p-3 sm:p-6 bg-black/60 backdrop-blur-sm"
            onClick={() => setViewContract(null)}
          >
            <div
              role="dialog"
              aria-modal="true"
              className="w-full max-w-4xl max-h-[92vh] rounded-3xl border overflow-hidden flex flex-col shadow-2xl"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-canvas)',
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <div
                className="px-5 py-3.5 border-b flex items-center justify-between gap-3 shrink-0"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-surface)',
                }}
              >
                <div className="text-sm font-semibold truncate">
                  Contrato de Servicio · {customer.fullName}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handlePrintContract}
                    className="h-8 px-3 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    style={{
                      backgroundColor: 'var(--brand-primary)',
                      color: 'var(--brand-primary-foreground)',
                    }}
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Imprimir / PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewContract(null)}
                    className="w-8 h-8 rounded-full border inline-flex items-center justify-center cursor-pointer"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-canvas)',
                    }}
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-3 sm:p-6">
                <div
                  id="customer-contract-doc"
                  className="bg-white text-zinc-900 rounded-3xl border border-zinc-200 overflow-hidden shadow-sm"
                >
                  <div className="h-2 w-full" style={{ backgroundColor: accent }} />
                  <div className="p-6 sm:p-9 space-y-6">
                    <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 pb-5 border-b border-zinc-200">
                      <div className="flex items-start gap-3.5">
                        {logoSrc ? (
                          <img
                            src={logoSrc}
                            alt={tenantBranding.tradeName}
                            className="h-11 max-w-[160px] w-auto object-contain"
                          />
                        ) : (
                          <div
                            className="w-11 h-11 rounded-2xl flex items-center justify-center font-bold text-white"
                            style={{ backgroundColor: accent }}
                          >
                            {tenantBranding.tradeName.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <div>
                          <div className="text-base font-bold">{tenantBranding.tradeName}</div>
                          <div className="text-xs text-zinc-500">{tenantBranding.legalName}</div>
                        </div>
                      </div>
                      <div className="sm:text-right">
                        <div className="text-[10px] uppercase tracking-widest text-zinc-400 font-semibold">
                          {contractTemplate.code} · {viewContract.code ?? 'ACTA'}
                        </div>
                        <div className="text-xs text-zinc-600 mt-1">
                          {contractTemplate.city}, {formatDate(viewContract.installedAt)}
                        </div>
                      </div>
                    </div>

                    <div>
                      <h3 className="text-xl font-bold tracking-tight">{contractTemplate.title}</h3>
                      <p className="text-xs text-zinc-500 mt-0.5">{contractTemplate.subtitle}</p>
                    </div>

                    <div className="space-y-4">
                      {contractTemplate.clauses.map((c, idx) => (
                        <div key={c.id} className="space-y-1">
                          <h4 className="text-xs font-bold uppercase tracking-wide flex items-center gap-2">
                            <span
                              className="w-5 h-5 rounded-full text-[10px] text-white inline-flex items-center justify-center shrink-0"
                              style={{ backgroundColor: accent }}
                            >
                              {idx + 1}
                            </span>
                            <span>{c.title}</span>
                          </h4>
                          <p className="text-[12.5px] leading-relaxed text-zinc-600 pl-7 whitespace-pre-wrap">
                            {interpolateContract(c.body, viewContract)}
                          </p>
                        </div>
                      ))}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-6">
                      <div className="text-center">
                        {viewContract.technicianSignature ? (
                          <img
                            src={viewContract.technicianSignature}
                            alt="Firma empresa"
                            className="h-20 mx-auto object-contain"
                          />
                        ) : (
                          <div className="h-20" />
                        )}
                        <div className="border-t border-zinc-400 pt-2 mt-1">
                          <div className="text-xs font-semibold">{tenantBranding.legalName}</div>
                          <div className="text-[11px] text-zinc-500">El Proveedor</div>
                        </div>
                      </div>

                      <div className="text-center">
                        {viewContract.customerSignature ? (
                          <img
                            src={viewContract.customerSignature}
                            alt="Firma cliente"
                            className="h-20 mx-auto object-contain"
                          />
                        ) : (
                          <div className="h-20" />
                        )}
                        <div className="border-t border-zinc-400 pt-2 mt-1">
                          <div className="text-xs font-semibold">{customer.fullName}</div>
                          <div className="text-[11px] text-zinc-500">
                            El Titular · Doc: {customer.documentNumber ?? '—'}
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="pt-4 border-t border-zinc-200 flex items-center justify-between text-[10px] text-zinc-400">
                      <span className="inline-flex items-center gap-1">
                        <ShieldCheck className="w-3.5 h-3.5" style={{ color: accent }} />
                        Documento vinculado al acta {viewContract.code ?? viewContract.id}
                      </span>
                      <span className="font-mono">{contractTemplate.code}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>,
          document.body,
        )}

      <CustomerReceiptsSection customer={customer} />
    </div>
  );
}

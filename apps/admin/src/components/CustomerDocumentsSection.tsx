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
import { printElementById } from '../lib/printDocument.js';
import { useAuth } from '../providers/AuthProvider.js';
import { useSystemConfig } from '../providers/SystemConfigProvider.js';
import { InstallationDocumentView } from './InstallationDocumentView.js';
import { CustomerReceiptsSection } from './CustomerReceiptsSection.js';
import { ContractDocumentView } from './ContractDocumentView.js';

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
      faviconUrl: company.faviconUrl ?? null,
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
    printElementById('customer-contract-doc', `Contrato - ${customer.fullName}`);
  }

  function handlePrintUnsignedContract() {
    printElementById('customer-contract-unsigned-doc', `Contrato sin firma - ${customer.fullName}`);
  }

  const accent = tenantBranding.accentColor || '#0070F3';

  return (
    <div className="space-y-2.5">
      <div
        className="text-[11px] font-semibold uppercase tracking-wider flex flex-wrap items-center justify-between gap-2"
        style={{ color: 'var(--text-muted)' }}
      >
        <span>Acta y contrato de servicio</span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handlePrintUnsignedContract}
            className="h-7 px-2.5 rounded-full border text-[10.5px] font-semibold normal-case tracking-normal inline-flex items-center gap-1 cursor-pointer transition-colors"
            style={{
              borderColor: 'color-mix(in srgb, var(--brand-accent) 40%, transparent)',
              backgroundColor: 'var(--md3-accent-container)',
              color: 'var(--brand-accent)',
            }}
            title="Descargar contrato prerellenado sin firma manteniendo el diseño"
          >
            <Printer className="w-3 h-3" />
            <span>Contrato sin firma</span>
          </button>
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
                    onClick={handlePrintUnsignedContract}
                    className="h-8 px-3 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    style={{
                      borderColor: 'color-mix(in srgb, var(--brand-accent) 40%, transparent)',
                      backgroundColor: 'var(--md3-accent-container)',
                      color: 'var(--brand-accent)',
                    }}
                    title="Descargar contrato prerellenado sin firmas manteniendo el diseño"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Sin firma (PDF)</span>
                  </button>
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
                <ContractDocumentView
                  id="customer-contract-doc"
                  branding={{
                    tradeName: tenantBranding.tradeName,
                    legalName: tenantBranding.legalName,
                    address: contractTemplate.city,
                    supportEmail: tenantBranding.supportEmail,
                    website: typeof window !== 'undefined' ? window.location.host : 'fastline.pe',
                    logoLightUrl: tenantBranding.logoLightUrl,
                    logoDarkUrl: tenantBranding.logoDarkUrl,
                    faviconUrl: tenantBranding.faviconUrl,
                    accentColor: accent,
                  }}
                  customer={{
                    code: customer.code,
                    fullName: customer.fullName,
                    documentType: customer.documentType,
                    documentNumber: customer.documentNumber,
                    email: customer.email,
                    phone: customer.phone,
                    address: viewContract.address || customer.address,
                    city: viewContract.city || customer.city,
                    zone: viewContract.zone || customer.zone,
                  }}
                  service={
                    customer.service
                      ? {
                          name: customer.service.name,
                          priceCents: customer.service.priceCents,
                          currency: customer.service.currency,
                          downloadMbps: customer.service.downloadMbps,
                          uploadMbps: customer.service.uploadMbps,
                        }
                      : null
                  }
                  meta={{
                    title: contractTemplate.title,
                    versionLabel: `Contrato tipo versión: 1.0 · ${contractTemplate.code}`,
                    installationFee: contractTemplate.installationFee,
                    signedAt: viewContract.installedAt,
                    customerSignature: viewContract.customerSignature,
                    companySignature: viewContract.technicianSignature,
                  }}
                />
              </div>
            </div>
          </div>,
          document.body,
        )}

      {/* Hidden prefilled unsigned contract for instant PDF download keeping exact 2-column design */}
      <div className="hidden" aria-hidden="true">
        <ContractDocumentView
          id="customer-contract-unsigned-doc"
          branding={{
            tradeName: tenantBranding.tradeName,
            legalName: tenantBranding.legalName,
            address: contractTemplate.city,
            supportEmail: tenantBranding.supportEmail,
            website: typeof window !== 'undefined' ? window.location.host : 'fastline.pe',
            logoLightUrl: tenantBranding.logoLightUrl,
            logoDarkUrl: tenantBranding.logoDarkUrl,
            faviconUrl: tenantBranding.faviconUrl,
            accentColor: accent,
          }}
          customer={{
            code: customer.code,
            fullName: customer.fullName,
            documentType: customer.documentType,
            documentNumber: customer.documentNumber,
            email: customer.email,
            phone: customer.phone,
            address: viewContract?.address || customer.address,
            city: viewContract?.city || customer.city,
            zone: viewContract?.zone || customer.zone,
          }}
          service={
            customer.service
              ? {
                  name: customer.service.name,
                  priceCents: customer.service.priceCents,
                  currency: customer.service.currency,
                  downloadMbps: customer.service.downloadMbps,
                  uploadMbps: customer.service.uploadMbps,
                }
              : null
          }
          meta={{
            title: contractTemplate.title,
            versionLabel: `Contrato tipo versión: 1.0 · ${contractTemplate.code}`,
            installationFee: contractTemplate.installationFee,
            signedAt: viewContract?.installedAt ?? new Date(),
            customerSignature: null,
            companySignature: null,
          }}
        />
      </div>

      <CustomerReceiptsSection customer={customer} />
    </div>
  );
}

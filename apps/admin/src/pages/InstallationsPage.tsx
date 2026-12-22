import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import {
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Copy,
  ExternalLink,
  Eye,
  FileSignature,
  Loader2,
  MessageCircle,
  Pencil,
  Plus,
  Share2,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import type {
  InstallationRecordItem,
  InstallationStatus,
  InstallationSummaryStats,
  PublicInstallationBranding,
} from '@fastline/shared';
import { apiFetch } from '../lib/api.js';
import { useAuth } from '../providers/AuthProvider.js';
import { useConfirm } from '../providers/ConfirmModalProvider.js';
import { useToast } from '../providers/GlobalToastProvider.js';
import { useSystemConfig } from '../providers/SystemConfigProvider.js';
import { GlobalDataTable, type TableColumn } from '../components/GlobalDataTable.js';
import { GlobalTabs, type GlobalTabItem } from '../components/GlobalTabs.js';
import { InstallationDocumentView } from '../components/InstallationDocumentView.js';

type StatusFilter = 'ALL' | InstallationStatus;

const EMPTY_STATS: InstallationSummaryStats = {
  total: 0,
  draft: 0,
  scheduled: 0,
  inProgress: 0,
  installed: 0,
  completed: 0,
  cancelled: 0,
  signed: 0,
};

const STATUS_META: Record<
  InstallationStatus,
  { label: string; bg: string; color: string; border: string }
> = {
  DRAFT: {
    label: 'Borrador',
    bg: 'var(--bg-subtle)',
    color: 'var(--text-muted)',
    border: 'var(--border-subtle)',
  },
  SCHEDULED: {
    label: 'Programado',
    bg: 'color-mix(in srgb, #f59e0b 14%, transparent)',
    color: '#d97706',
    border: 'color-mix(in srgb, #f59e0b 32%, transparent)',
  },
  IN_PROGRESS: {
    label: 'En progreso',
    bg: 'color-mix(in srgb, #f59e0b 14%, transparent)',
    color: '#d97706',
    border: 'color-mix(in srgb, #f59e0b 32%, transparent)',
  },
  INSTALLED: {
    label: 'Instalado',
    bg: 'color-mix(in srgb, #10b981 14%, transparent)',
    color: '#059669',
    border: 'color-mix(in srgb, #10b981 32%, transparent)',
  },
  COMPLETED: {
    label: 'Instalado',
    bg: 'color-mix(in srgb, #10b981 14%, transparent)',
    color: '#059669',
    border: 'color-mix(in srgb, #10b981 32%, transparent)',
  },
  CANCELLED: {
    label: 'Cancelada',
    bg: 'var(--md3-danger-container)',
    color: 'var(--brand-danger)',
    border: 'color-mix(in srgb, var(--brand-danger) 28%, transparent)',
  },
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

export function InstallationsPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { company, appearance } = useSystemConfig();
  const { showToast } = useToast();
  const { confirm } = useConfirm();

  const activeTenantId = user?.activeTenant?.id ?? null;
  const perms = user?.role.permissions ?? [];
  const isSuperadmin = user?.role.slug === 'superadmin';
  const canCreate = isSuperadmin || perms.includes('installations.create');
  const canUpdate = isSuperadmin || perms.includes('installations.update');
  const canDelete = isSuperadmin || perms.includes('installations.delete');

  const [records, setRecords] = useState<InstallationRecordItem[]>([]);
  const [stats, setStats] = useState<InstallationSummaryStats>(EMPTY_STATS);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');

  const [viewing, setViewing] = useState<InstallationRecordItem | null>(null);
  const [sharing, setSharing] = useState<InstallationRecordItem | null>(null);
  const [shareToken, setShareToken] = useState<string | null>(null);
  const [shareLoading, setShareLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  // Respect current active tenant logo and branding in modals & previews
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

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [listRes, statsRes] = await Promise.all([
        apiFetch<InstallationRecordItem[]>('/admin/api/v1/installations'),
        apiFetch<InstallationSummaryStats>('/admin/api/v1/installations/stats'),
      ]);

      if (listRes.ok) {
        setRecords(listRes.data);
      } else {
        showToast({
          variant: 'error',
          title: 'No se pudieron cargar las actas',
          description: listRes.error.message,
        });
      }
      if (statsRes.ok) setStats(statsRes.data);
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadData();
  }, [loadData, activeTenantId]);

  useEffect(() => {
    if (!viewing && !sharing) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setViewing(null);
        setSharing(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [viewing, sharing]);

  const filteredRows = useMemo(() => {
    if (statusFilter === 'ALL') return records;
    if (statusFilter === 'INSTALLED') {
      return records.filter((r) => r.status === 'INSTALLED' || r.status === 'COMPLETED');
    }
    return records.filter((r) => r.status === statusFilter);
  }, [records, statusFilter]);

  const tabs = useMemo<ReadonlyArray<GlobalTabItem<StatusFilter>>>(
    () => [
      { id: 'ALL', label: 'Todas', icon: ClipboardCheck, badge: stats.total },
      { id: 'DRAFT', label: 'Borrador', icon: Pencil, badge: stats.draft },
      { id: 'SCHEDULED', label: 'Programado', icon: Clock, badge: stats.scheduled },
      { id: 'INSTALLED', label: 'Instalado', icon: CheckCircle2, badge: stats.installed },
      { id: 'CANCELLED', label: 'Cancelada', icon: XCircle, badge: stats.cancelled },
    ],
    [stats],
  );

  async function openShareModal(item: InstallationRecordItem) {
    setSharing(item);
    setCopied(false);
    if (item.shareToken) {
      setShareToken(item.shareToken);
      setShareLoading(false);
      return;
    }

    setShareToken(null);
    setShareLoading(true);
    try {
      const res = await apiFetch<{ shareToken: string }>(
        `/admin/api/v1/installations/${item.id}/share-token`,
        { method: 'POST' },
      );
      if (res.ok) {
        setShareToken(res.data.shareToken);
        setRecords((prev) =>
          prev.map((r) => (r.id === item.id ? { ...r, shareToken: res.data.shareToken } : r)),
        );
      } else {
        showToast({
          variant: 'error',
          title: 'No se pudo generar el enlace',
          description: res.error.message,
        });
      }
    } finally {
      setShareLoading(false);
    }
  }

  const shareUrl = shareToken ? `${window.location.origin}/admin/actas/${shareToken}` : '';

  async function handleCopyLink() {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      showToast({ variant: 'success', title: 'Enlace copiado al portapapeles' });
      setTimeout(() => setCopied(false), 2000);
    } catch {
      showToast({
        variant: 'error',
        title: 'No se pudo copiar automáticamente',
        description: 'Copia el enlace manualmente desde el campo.',
      });
    }
  }

  function handleWhatsAppShare(item: InstallationRecordItem) {
    if (!shareUrl) return;
    const rawPhone = (item.customer.phone ?? '').replace(/\D/g, '');
    const msg = `Hola ${item.customer.fullName}, te compartimos tu Acta de Instalación ${item.code ?? ''} de ${tenantBranding.tradeName}:\n${shareUrl}`;
    const url = rawPhone
      ? `https://wa.me/${rawPhone}?text=${encodeURIComponent(msg)}`
      : `https://wa.me/?text=${encodeURIComponent(msg)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  async function handleDelete(item: InstallationRecordItem) {
    const ok = await confirm({
      title: 'Eliminar acta de instalación',
      description: `¿Seguro que deseas eliminar el acta ${item.code ?? ''} de "${item.customer.fullName}"? Esta acción no se puede deshacer.`,
      confirmLabel: 'Eliminar',
      cancelLabel: 'Cancelar',
      destructive: true,
    });
    if (!ok) return;

    const res = await apiFetch(`/admin/api/v1/installations/${item.id}`, {
      method: 'DELETE',
    });
    if (!res.ok) {
      showToast({
        variant: 'error',
        title: 'No se pudo eliminar',
        description: res.error.message,
      });
      return;
    }

    showToast({ variant: 'success', title: 'Acta eliminada' });
    if (viewing?.id === item.id) setViewing(null);
    if (sharing?.id === item.id) setSharing(null);
    await loadData();
  }

  const columns: TableColumn<InstallationRecordItem>[] = [
    {
      key: 'code',
      label: 'Acta',
      render: (r) => (
        <div className="min-w-0">
          <div className="font-mono text-xs font-semibold">{r.code ?? '—'}</div>
          <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            {formatDate(r.installedAt)}
          </div>
        </div>
      ),
    },
    {
      key: 'customer',
      label: 'Cliente',
      render: (r) => (
        <div className="min-w-0">
          <div className="text-sm font-medium truncate">{r.customer.fullName}</div>
          <div className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
            {[r.customer.documentType, r.customer.documentNumber].filter(Boolean).join(' ') ||
              r.address ||
              '—'}
          </div>
        </div>
      ),
    },
    {
      key: 'service',
      label: 'Servicio / Equipo',
      render: (r) => (
        <div className="min-w-0">
          <div className="text-xs font-medium truncate">{r.service?.name ?? 'Sin plan'}</div>
          <div className="text-[11px] truncate font-mono" style={{ color: 'var(--text-muted)' }}>
            {[r.routerModel, r.routerSerial].filter(Boolean).join(' · ') || 'Sin equipo'}
          </div>
        </div>
      ),
    },
    {
      key: 'technician',
      label: 'Técnico',
      render: (r) => (
        <span className="text-xs">{r.technicianName ?? r.technician?.fullName ?? '—'}</span>
      ),
    },
    {
      key: 'status',
      label: 'Estado',
      render: (r) => {
        const meta = STATUS_META[r.status];
        return (
          <div className="flex items-center gap-1.5 flex-wrap">
            <span
              className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium border"
              style={{
                backgroundColor: meta.bg,
                color: meta.color,
                borderColor: meta.border,
              }}
            >
              {meta.label}
            </span>
            {r.customerSignature && (
              <span
                title="Acta firmada por el cliente"
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium border"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-canvas)',
                  color: 'var(--brand-accent)',
                }}
              >
                <FileSignature className="w-3 h-3" />
                Firmada
              </span>
            )}
          </div>
        );
      },
    },
    {
      key: 'actions',
      label: 'Acciones',
      align: 'right',
      render: (r) => (
        <div className="inline-flex items-center gap-1 justify-end">
          <button
            type="button"
            title="Ver acta"
            onClick={() => setViewing(r)}
            className="w-8 h-8 rounded-full border inline-flex items-center justify-center cursor-pointer hover:border-[var(--border-strong)] transition-colors"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-surface)',
            }}
          >
            <Eye className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            title="Compartir enlace público"
            onClick={() => void openShareModal(r)}
            className="w-8 h-8 rounded-full border inline-flex items-center justify-center cursor-pointer hover:border-[var(--border-strong)] transition-colors"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-surface)',
              color: 'var(--brand-accent)',
            }}
          >
            <Share2 className="w-3.5 h-3.5" />
          </button>
          {canUpdate && (
            <button
              type="button"
              title="Editar acta"
              onClick={() => navigate(`/installations/${r.id}/edit`)}
              className="w-8 h-8 rounded-full border inline-flex items-center justify-center cursor-pointer hover:border-[var(--border-strong)] transition-colors"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-surface)',
              }}
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
          )}
          {canDelete && (
            <button
              type="button"
              title="Eliminar acta"
              onClick={() => void handleDelete(r)}
              className="w-8 h-8 rounded-full border inline-flex items-center justify-center cursor-pointer transition-colors"
              style={{
                borderColor: 'color-mix(in srgb, var(--brand-danger) 25%, transparent)',
                backgroundColor: 'var(--bg-surface)',
                color: 'var(--brand-danger)',
              }}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6 pb-20 md:pb-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Actas de Instalación</h1>
          <p className="text-sm mt-0.5" style={{ color: 'var(--text-muted)' }}>
            Registra órdenes ejecutadas, equipos, materiales, verificación técnica y firmas digitales.
          </p>
        </div>

        {canCreate && (
          <button
            type="button"
            onClick={() => navigate('/installations/new')}
            className="h-10 px-4 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-opacity hover:opacity-90 shrink-0"
            style={{
              backgroundColor: 'var(--brand-primary)',
              color: 'var(--brand-primary-foreground)',
            }}
          >
            <Plus className="w-4 h-4" />
            <span>Nueva acta</span>
          </button>
        )}
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: 'Total de actas', value: stats.total, icon: ClipboardCheck },
          { label: 'Borradores', value: stats.draft, icon: Pencil },
          { label: 'Programadas', value: stats.scheduled, icon: Clock },
          { label: 'Instaladas', value: stats.installed, icon: CheckCircle2 },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="rounded-2xl border p-4 flex items-center justify-between gap-3"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-surface)',
            }}
          >
            <div className="min-w-0">
              <div className="text-[11px] font-medium truncate" style={{ color: 'var(--text-muted)' }}>
                {kpi.label}
              </div>
              <div className="text-2xl font-semibold tracking-tight mt-0.5">{kpi.value}</div>
            </div>
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                color: 'var(--brand-accent)',
              }}
            >
              <kpi.icon className="w-4 h-4" />
            </div>
          </div>
        ))}
      </div>

      {/* Filter Tabs */}
      <GlobalTabs
        tabs={tabs}
        activeTab={statusFilter}
        onChange={setStatusFilter}
        ariaLabel="Filtrar actas por estado"
      />

      {/* Table */}
      <GlobalDataTable
        rows={filteredRows}
        columns={columns}
        loading={loading}
        csvFilename="actas-instalacion.csv"
        searchPlaceholder="Buscar por código, cliente, técnico o serie..."
        emptyMessage="No hay actas de instalación registradas todavía."
      />

      {/* Modal WebView Preview */}
      {viewing &&
        createPortal(
          <div
            className="fixed inset-0 z-[1000] flex items-center justify-center p-3 sm:p-6 bg-black/55 backdrop-blur-sm"
            onClick={() => setViewing(null)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label={`Vista previa del acta ${viewing.code ?? ''}`}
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
                <div className="min-w-0">
                  <div className="text-sm font-semibold truncate">
                    Vista Web · {viewing.code ?? 'Acta'}
                  </div>
                  <div className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                    {viewing.customer.fullName}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      const target = viewing;
                      setViewing(null);
                      void openShareModal(target);
                    }}
                    className="h-8 px-3 rounded-full border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer hover:border-[var(--border-strong)]"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-canvas)',
                      color: 'var(--brand-accent)',
                    }}
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Compartir</span>
                  </button>
                  {canUpdate && (
                    <button
                      type="button"
                      onClick={() => {
                        setViewing(null);
                        navigate(`/installations/${viewing.id}/edit`);
                      }}
                      className="h-8 px-3 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      style={{
                        backgroundColor: 'var(--brand-primary)',
                        color: 'var(--brand-primary-foreground)',
                      }}
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Editar</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setViewing(null)}
                    aria-label="Cerrar"
                    className="w-8 h-8 rounded-full border inline-flex items-center justify-center cursor-pointer hover:border-[var(--border-strong)]"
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
                <InstallationDocumentView record={viewing} branding={tenantBranding} />
              </div>
            </div>
          </div>,
          document.body,
        )}

      {/* Share Public Link Modal */}
      {sharing &&
        createPortal(
          <div
            className="fixed inset-0 z-[1000] flex items-center justify-center p-3 sm:p-6 bg-black/55 backdrop-blur-sm"
            onClick={() => setSharing(null)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label={`Compartir acta ${sharing.code ?? ''}`}
              className="w-full max-w-3xl max-h-[92vh] rounded-3xl border overflow-hidden flex flex-col shadow-2xl"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-surface)',
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <div
                className="px-5 py-4 border-b flex items-center justify-between gap-3 shrink-0"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <div className="min-w-0">
                  <h2 className="text-base font-semibold truncate">
                    Compartir acta {sharing.code ?? ''}
                  </h2>
                  <p className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>
                    Envía este enlace público con vista moderna y el logo de {tenantBranding.tradeName}.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSharing(null)}
                  aria-label="Cerrar"
                  className="w-8 h-8 rounded-full border inline-flex items-center justify-center cursor-pointer hover:border-[var(--border-strong)] shrink-0"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-canvas)',
                  }}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
                {/* Share link controls */}
                <div
                  className="rounded-2xl border p-3.5 space-y-3"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-canvas)',
                  }}
                >
                  <div className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
                    Enlace de vista pública
                  </div>

                  {shareLoading ? (
                    <div className="flex items-center gap-2 text-xs py-2" style={{ color: 'var(--text-muted)' }}>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Generando enlace seguro...</span>
                    </div>
                  ) : (
                    <>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          readOnly
                          value={shareUrl}
                          onFocus={(e) => e.currentTarget.select()}
                          className="flex-1 h-10 rounded-xl border px-3 text-xs font-mono outline-none"
                          style={{
                            borderColor: 'var(--border-subtle)',
                            backgroundColor: 'var(--bg-surface)',
                            color: 'var(--text-primary)',
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => void handleCopyLink()}
                          disabled={!shareUrl}
                          className="h-10 px-4 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-50"
                          style={{
                            backgroundColor: 'var(--brand-primary)',
                            color: 'var(--brand-primary-foreground)',
                          }}
                        >
                          {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                          <span>{copied ? 'Copiado' : 'Copiar enlace'}</span>
                        </button>
                      </div>

                      <div className="flex items-center gap-2 flex-wrap">
                        <button
                          type="button"
                          onClick={() => handleWhatsAppShare(sharing)}
                          disabled={!shareUrl}
                          className="h-9 px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer text-white bg-emerald-600 hover:bg-emerald-700 transition-colors disabled:opacity-50"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>Enviar por WhatsApp</span>
                        </button>
                        {shareUrl && (
                          <a
                            href={shareUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="h-9 px-3.5 rounded-full border text-xs font-medium inline-flex items-center gap-1.5 hover:border-[var(--border-strong)] transition-colors"
                            style={{
                              borderColor: 'var(--border-subtle)',
                              backgroundColor: 'var(--bg-surface)',
                            }}
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>Abrir vista pública</span>
                          </a>
                        )}
                      </div>
                    </>
                  )}
                </div>

                {/* Live Document Preview */}
                <div className="space-y-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
                    Vista previa del documento público
                  </div>
                  <InstallationDocumentView record={sharing} branding={tenantBranding} compact />
                </div>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}

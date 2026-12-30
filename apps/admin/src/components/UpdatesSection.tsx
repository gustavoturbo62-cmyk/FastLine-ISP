import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowRight,
  CheckCircle2,
  Database,
  Download,
  FileText,
  GitBranch,
  GitCommit,
  HardDrive,
  RefreshCw,
  Save,
  ShieldCheck,
  Sparkles,
  Terminal,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api.js';
import { useConfirm } from '../providers/ConfirmModalProvider.js';
import { useToast } from '../providers/GlobalToastProvider.js';
import { BackupsSection } from './BackupsSection.js';
import { GlobalDataTable, type TableColumn } from './GlobalDataTable.js';
import { GlobalInputField } from './GlobalInputField.js';
import { GlobalTabs } from './GlobalTabs.js';
import { Md3Switch } from './Md3Switch.js';

interface UpdateConfig {
  repoUrl: string;
  branch: string;
  strategy: 'git_pull' | 'release';
  hasGithubToken: boolean;
  autoBackupDb: boolean;
  runMigrations: boolean;
}

interface UpdateCheckResult {
  currentVersion: string;
  currentSha?: string | null;
  latestVersion: string;
  latestSha?: string | null;
  hasUpdate: boolean;
  configured: boolean;
  message?: string;
  changelog?: string;
  publishedAt?: string | null;
}

interface UpdateLogItem {
  id: string;
  fromVersion: string;
  toVersion: string;
  status: 'PENDING' | 'RUNNING' | 'SUCCESS' | 'FAILED' | 'ROLLED_BACK';
  startedAt: string;
  finishedAt: string | null;
  outputLog?: string | null;
  triggeredBy?: { fullName: string; email: string } | null;
}

const SECTION_TABS = [
  { id: 'updates', label: 'Actualizaciones', icon: RefreshCw },
  { id: 'backups', label: 'Backups de BD', icon: Database },
] as const;

type SectionTabId = (typeof SECTION_TABS)[number]['id'];

const STATUS_META: Record<
  UpdateLogItem['status'],
  { label: string; color: string; bg: string }
> = {
  SUCCESS: {
    label: 'Completado',
    color: '#059669',
    bg: 'color-mix(in srgb, #059669 14%, transparent)',
  },
  FAILED: {
    label: 'Error',
    color: 'var(--brand-danger)',
    bg: 'var(--md3-danger-container)',
  },
  ROLLED_BACK: {
    label: 'Revertido',
    color: '#d97706',
    bg: 'color-mix(in srgb, #d97706 14%, transparent)',
  },
  RUNNING: {
    label: 'En curso',
    color: 'var(--brand-accent)',
    bg: 'var(--md3-accent-container)',
  },
  PENDING: {
    label: 'Pendiente',
    color: 'var(--text-muted)',
    bg: 'var(--bg-subtle)',
  },
};

export function UpdatesSection() {
  const { showToast } = useToast();
  const { confirm } = useConfirm();

  const [subTab, setSubTab] = useState<SectionTabId>('updates');
  const [config, setConfig] = useState<UpdateConfig>({
    repoUrl: '',
    branch: 'main',
    strategy: 'git_pull',
    hasGithubToken: false,
    autoBackupDb: true,
    runMigrations: false,
  });
  const [githubToken, setGithubToken] = useState('');
  const [currentVersion, setCurrentVersion] = useState('0.1.0');
  const [currentSha, setCurrentSha] = useState<string | null>(null);
  const [hostingMode, setHostingMode] = useState<'vps' | 'cpanel'>('vps');
  const [publicHtmlDir, setPublicHtmlDir] = useState<string | null>(null);
  const [publicHtmlWritable, setPublicHtmlWritable] = useState<boolean>(false);
  const [checkResult, setCheckResult] = useState<UpdateCheckResult | null>(null);
  const [logs, setLogs] = useState<UpdateLogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [checking, setChecking] = useState(false);
  const [applying, setApplying] = useState(false);
  const [viewingLog, setViewingLog] = useState<UpdateLogItem | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    const [statusRes, cfgRes, logsRes] = await Promise.all([
      apiFetch<{
        currentVersion: string;
        currentSha?: string | null;
        hostingMode?: 'vps' | 'cpanel';
        publicHtmlDir?: string | null;
        publicHtmlWritable?: boolean;
      }>('/admin/api/v1/updates/status'),
      apiFetch<UpdateConfig>('/admin/api/v1/updates/config'),
      apiFetch<UpdateLogItem[]>('/admin/api/v1/updates/logs'),
    ]);
    setLoading(false);
    if (statusRes.ok) {
      setCurrentVersion(statusRes.data.currentVersion);
      setCurrentSha(statusRes.data.currentSha ?? null);
      if (statusRes.data.hostingMode) setHostingMode(statusRes.data.hostingMode);
      setPublicHtmlDir(statusRes.data.publicHtmlDir ?? null);
      setPublicHtmlWritable(Boolean(statusRes.data.publicHtmlWritable));
    }
    if (cfgRes.ok) setConfig(cfgRes.data);
    if (logsRes.ok) setLogs(logsRes.data);
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function handleSaveConfig(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiFetch<UpdateConfig>('/admin/api/v1/updates/config', {
        method: 'PUT',
        body: JSON.stringify({
          repoUrl: config.repoUrl,
          branch: config.branch,
          strategy: config.strategy,
          autoBackupDb: config.autoBackupDb,
          runMigrations: config.runMigrations,
          ...(githubToken.trim() ? { githubToken: githubToken.trim() } : {}),
        }),
      });
      if (res.ok) {
        setConfig(res.data);
        setGithubToken('');
        showToast({ variant: 'success', title: 'Configuración de actualización guardada' });
      } else {
        showToast({ variant: 'error', title: 'Error al guardar', description: res.error.message });
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleCheck() {
    setChecking(true);
    try {
      const res = await apiFetch<UpdateCheckResult>('/admin/api/v1/updates/check');
      if (res.ok) {
        setCheckResult(res.data);
        if (res.data.currentSha) setCurrentSha(res.data.currentSha);
        showToast({
          variant: res.data.hasUpdate ? 'info' : 'success',
          title: res.data.hasUpdate
            ? `Nueva versión disponible (${res.data.latestVersion})`
            : 'Sistema al día',
          description: res.data.message,
        });
      } else {
        showToast({ variant: 'error', title: 'Error al verificar', description: res.error.message });
      }
    } finally {
      setChecking(false);
    }
  }

  async function handleApply() {
    const ok = await confirm({
      title: '¿Aplicar actualización ahora?',
      description:
        hostingMode === 'cpanel'
          ? 'Se descargará el release precompilado desde GitHub, se actualizarán el backend y public_html, y Passenger se reiniciará automáticamente. Tu .env, uploads y datos de PostgreSQL permanecerán intactos.'
          : 'Se actualizará el código desde GitHub, se compilará producción y se recargará la API. Tu archivo .env y tus datos de PostgreSQL permanecerán intactos.',
      confirmLabel: 'Sí, actualizar',
      cancelLabel: 'Cancelar',
    });
    if (!ok) return;

    setApplying(true);
    try {
      const res = await apiFetch<{
        id: string;
        status: string;
        toSha?: string | null;
        reloading?: boolean;
      }>('/admin/api/v1/updates/apply', {
        method: 'POST',
      });
      if (res.ok) {
        if (res.data.toSha) {
          setCurrentSha(res.data.toSha);
          setCheckResult((prev) =>
            prev
              ? {
                  ...prev,
                  currentSha: res.data.toSha,
                  hasUpdate: false,
                  message: `Tu sistema ya está actualizado en el último commit (${res.data.toSha}).`,
                }
              : prev,
          );
        }
        showToast({
          variant: 'success',
          title: 'Actualización aplicada correctamente',
          description: res.data.reloading
            ? 'La API se está recargando. Recarga esta página en unos segundos.'
            : 'Los cambios ya están compilados.',
        });
        await loadAll();
        if (res.data.reloading) {
          setTimeout(() => {
            window.location.reload();
          }, 3000);
        }
      } else {
        showToast({
          variant: 'error',
          title: 'No se pudo completar la actualización',
          description: res.error.message,
        });
        await loadAll();
      }
    } finally {
      setApplying(false);
    }
  }

  const columns: TableColumn<UpdateLogItem>[] = [
    {
      key: 'fromVersion',
      label: 'Actualización',
      render: (row) => (
        <div className="flex items-center gap-1.5 text-xs font-mono">
          <span style={{ color: 'var(--text-muted)' }}>{row.fromVersion}</span>
          <ArrowRight className="w-3 h-3 opacity-45 shrink-0" />
          <span className="font-semibold">{row.toVersion}</span>
        </div>
      ),
    },
    {
      key: 'status',
      label: 'Estado',
      render: (row) => {
        const meta = STATUS_META[row.status];
        return (
          <span
            className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold"
            style={{ backgroundColor: meta.bg, color: meta.color }}
          >
            {meta.label}
          </span>
        );
      },
    },
    {
      key: 'triggeredBy',
      label: 'Ejecutado por',
      render: (row) => (
        <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
          {row.triggeredBy?.fullName ?? 'Sistema'}
        </span>
      ),
    },
    {
      key: 'startedAt',
      label: 'Fecha',
      render: (row) => (
        <span className="text-xs tabular-nums" style={{ color: 'var(--text-muted)' }}>
          {new Date(row.startedAt).toLocaleString('es-PE')}
        </span>
      ),
    },
    {
      key: 'actions',
      label: 'Registro',
      align: 'right',
      render: (row) =>
        row.outputLog ? (
          <button
            type="button"
            onClick={() => setViewingLog(row)}
            className="h-8 px-3 rounded-full border text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer hover:border-[var(--brand-accent)] transition-colors"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-canvas)',
            }}
          >
            <FileText className="w-3 h-3" style={{ color: 'var(--brand-accent)' }} />
            <span>Ver log</span>
          </button>
        ) : (
          <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            —
          </span>
        ),
    },
  ];

  const isUpToDate = checkResult && !checkResult.hasUpdate;
  const hasUpdate = Boolean(checkResult?.hasUpdate);

  return (
    <div className="space-y-5">
      {/* Unified Sub-navigation Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <GlobalTabs
          tabs={SECTION_TABS}
          activeTab={subTab}
          onChange={setSubTab}
          ariaLabel="Actualizaciones y respaldos"
        />

        {subTab === 'updates' && (
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={checking || applying}
              onClick={() => void handleCheck()}
              className="h-9 px-4 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 hover:border-[var(--border-strong)] transition-colors"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-surface)',
              }}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
              <span>{checking ? 'Buscando...' : 'Buscar actualizaciones'}</span>
            </button>

            {hasUpdate && (
              <button
                type="button"
                disabled={applying}
                onClick={() => void handleApply()}
                className="h-9 px-4 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 transition-all active:scale-[0.98]"
                style={{
                  backgroundColor: 'var(--brand-primary)',
                  color: 'var(--brand-primary-foreground)',
                }}
              >
                <Download className={`w-3.5 h-3.5 ${applying ? 'animate-bounce' : ''}`} />
                <span>{applying ? 'Actualizando...' : 'Aplicar actualización'}</span>
              </button>
            )}
          </div>
        )}
      </div>

      {subTab === 'backups' ? (
        <BackupsSection />
      ) : (
        <div className="space-y-5">
          {/* Modern System Release Hero */}
          <section
            className="rounded-3xl border overflow-hidden"
            style={{
              borderColor: hasUpdate
                ? 'color-mix(in srgb, var(--brand-accent) 42%, transparent)'
                : 'var(--border-subtle)',
              backgroundColor: 'var(--bg-surface)',
              boxShadow: 'var(--md3-elevation-1)',
            }}
          >
            <div
              className="p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5"
              style={{
                background: hasUpdate
                  ? 'linear-gradient(135deg, color-mix(in srgb, var(--brand-accent) 9%, var(--bg-surface)), var(--bg-surface) 60%)'
                  : 'var(--bg-surface)',
              }}
            >
              <div className="flex items-start gap-4 min-w-0">
                <span
                  className="w-12 h-12 rounded-2xl flex items-center justify-center shrink-0"
                  style={{
                    backgroundColor: hasUpdate
                      ? 'var(--md3-accent-container)'
                      : 'color-mix(in srgb, #10b981 14%, transparent)',
                    color: hasUpdate ? 'var(--brand-accent)' : '#10b981',
                  }}
                >
                  {hasUpdate ? (
                    <Sparkles className="w-5 h-5" />
                  ) : (
                    <CheckCircle2 className="w-5 h-5" />
                  )}
                </span>
                <div className="min-w-0 space-y-1.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-base font-semibold tracking-tight">
                      {hasUpdate
                        ? 'Nueva versión lista para instalar'
                        : isUpToDate
                          ? 'Sistema actualizado y operativo'
                          : 'Actualizaciones del Sistema'}
                    </h2>
                    <span
                      className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold"
                      style={{
                        backgroundColor: hasUpdate
                          ? 'var(--md3-accent-container)'
                          : 'color-mix(in srgb, #10b981 14%, transparent)',
                        color: hasUpdate ? 'var(--brand-accent)' : '#10b981',
                      }}
                    >
                      {hasUpdate ? `v${checkResult?.latestVersion}` : `v${currentVersion}`}
                    </span>
                    <span
                      className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wide"
                      style={{
                        backgroundColor: 'var(--bg-subtle)',
                        color: 'var(--text-muted)',
                      }}
                    >
                      {hostingMode === 'cpanel' ? 'cPanel · Release' : 'VPS · Git'}
                    </span>
                  </div>
                  <p className="text-xs max-w-2xl" style={{ color: 'var(--text-muted)' }}>
                    {checkResult?.message ||
                      (hostingMode === 'cpanel'
                        ? 'Descarga el paquete precompilado desde GitHub Releases y actualiza backend + public_html sin tocar tu .env ni PostgreSQL.'
                        : 'Sincroniza el código desde GitHub, compila en producción y recarga la API sin alterar tu base de datos.')}
                  </p>
                </div>
              </div>

              {/* Compact Version Flow Indicator */}
              <div
                className="flex items-center gap-3 px-4 py-3 rounded-2xl border shrink-0 self-start lg:self-center"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-canvas)',
                }}
              >
                <div className="min-w-0">
                  <div
                    className="text-[10px] font-semibold uppercase tracking-wider flex items-center gap-1"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <GitCommit className="w-3 h-3" />
                    <span>Instalada</span>
                  </div>
                  <code className="text-xs font-mono font-semibold block mt-0.5">
                    {currentSha || `v${currentVersion}`}
                  </code>
                </div>
                <ArrowRight className="w-4 h-4 opacity-40 shrink-0" />
                <div className="min-w-0">
                  <div
                    className="text-[10px] font-semibold uppercase tracking-wider flex items-center gap-1"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <GitBranch className="w-3 h-3" />
                    <span>GitHub ({config.branch})</span>
                  </div>
                  <code
                    className="text-xs font-mono font-semibold block mt-0.5"
                    style={{ color: hasUpdate ? 'var(--brand-accent)' : 'var(--text-primary)' }}
                  >
                    {checkResult?.latestSha || checkResult?.latestVersion || '—'}
                  </code>
                </div>
              </div>
            </div>

            {/* Environment Status Strip */}
            <div
              className="px-5 sm:px-6 py-3 border-t flex flex-wrap items-center justify-between gap-3 text-xs"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-canvas)',
              }}
            >
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 min-w-0">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                  <span>Protege BD PostgreSQL y .env</span>
                </span>
                {hostingMode === 'cpanel' && (
                  <span className="inline-flex items-center gap-1.5 min-w-0">
                    <HardDrive
                      className="w-3.5 h-3.5 shrink-0"
                      style={{ color: publicHtmlWritable ? '#10b981' : '#d97706' }}
                    />
                    <span className="font-medium shrink-0">
                      {publicHtmlWritable ? 'public_html conectado' : 'public_html no detectado'}
                    </span>
                    {publicHtmlDir && (
                      <code
                        className="text-[11px] font-mono truncate max-w-[280px]"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {publicHtmlDir}
                      </code>
                    )}
                  </span>
                )}
              </div>

              <span
                className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-semibold"
                style={{
                  backgroundColor:
                    hostingMode !== 'cpanel' || publicHtmlWritable
                      ? 'color-mix(in srgb, #10b981 14%, transparent)'
                      : 'color-mix(in srgb, #d97706 14%, transparent)',
                  color:
                    hostingMode !== 'cpanel' || publicHtmlWritable ? '#10b981' : '#d97706',
                }}
              >
                {hostingMode !== 'cpanel' || publicHtmlWritable ? 'Listo para desplegar' : 'Revisar ruta'}
              </span>
            </div>

            {checkResult?.changelog && (
              <div
                className="px-5 sm:px-6 py-4 border-t space-y-1.5"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-subtle)',
                }}
              >
                <div
                  className="text-[10px] font-semibold uppercase tracking-wider flex items-center gap-1.5"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <Terminal className="w-3 h-3" />
                  <span>Notas de la versión</span>
                </div>
                <p className="font-mono text-[11px] leading-relaxed whitespace-pre-wrap">
                  {checkResult.changelog}
                </p>
              </div>
            )}
          </section>

          {/* Repository & Deployment Settings */}
          <form
            autoComplete="off"
            onSubmit={handleSaveConfig}
            className="rounded-3xl border p-5 sm:p-6 space-y-5"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-surface)',
              boxShadow: 'var(--md3-elevation-1)',
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span
                  className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    color: 'var(--brand-accent)',
                  }}
                >
                  <GitBranch className="w-4 h-4" />
                </span>
                <div>
                  <h3 className="text-sm font-semibold">Origen de Actualización (GitHub)</h3>
                  <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    El token personal se almacena cifrado con AES-256-GCM.
                  </p>
                </div>
              </div>

              <button
                type="submit"
                disabled={saving}
                className="h-9 px-4 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 transition-all active:scale-[0.98]"
                style={{
                  backgroundColor: 'var(--brand-primary)',
                  color: 'var(--brand-primary-foreground)',
                }}
              >
                <Save className="w-3.5 h-3.5" />
                <span>{saving ? 'Guardando...' : 'Guardar configuración'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <GlobalInputField
                label="URL del repositorio"
                placeholder="https://github.com/usuario/repo.git"
                value={config.repoUrl}
                onChange={(val) => setConfig((p) => ({ ...p, repoUrl: val }))}
              />
              <GlobalInputField
                label="Rama (branch)"
                placeholder="main"
                value={config.branch}
                onChange={(val) => setConfig((p) => ({ ...p, branch: val }))}
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium">Estrategia</label>
                <select
                  value={config.strategy}
                  onChange={(e) =>
                    setConfig((p) => ({ ...p, strategy: e.target.value as 'git_pull' | 'release' }))
                  }
                  className="ui-select w-full h-10 px-3.5 rounded-xl border text-sm outline-none"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <option value="git_pull">Git Pull (rama directa — VPS)</option>
                  <option value="release">Release precompilado (cPanel / VPS)</option>
                </select>
                <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {config.strategy === 'release'
                    ? 'Descarga fastline-cpanel-update.tar.gz desde GitHub Releases y reinicia sin compilar en el servidor.'
                    : 'Ejecuta git fetch/reset y npm run build localmente (solo para VPS con Git).'}
                </p>
              </div>
              <GlobalInputField
                label={
                  config.hasGithubToken
                    ? 'Nuevo token GitHub (vacío para conservar)'
                    : 'Token de GitHub (opcional)'
                }
                type="password"
                placeholder="ghp_..."
                value={githubToken}
                onChange={setGithubToken}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <Md3Switch
                checked={config.autoBackupDb}
                onChange={(next) => setConfig((p) => ({ ...p, autoBackupDb: next }))}
                label="Backup automático de BD"
                description="Respaldo PostgreSQL antes de actualizar."
              />
              <Md3Switch
                checked={config.runMigrations}
                onChange={(next) => setConfig((p) => ({ ...p, runMigrations: next }))}
                label="Sincronizar esquema Prisma"
                description="Solo cambios aditivos (sin borrar datos)."
              />
            </div>
          </form>

          {/* Update History Table */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2 px-1">
              <h3 className="text-sm font-semibold">Historial de actualizaciones</h3>
              <span className="text-[11px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
                {logs.length} {logs.length === 1 ? 'registro' : 'registros'}
              </span>
            </div>
            <GlobalDataTable
              rows={logs}
              columns={columns}
              loading={loading}
              searchPlaceholder="Buscar en historial..."
              emptyMessage="Aún no se han ejecutado actualizaciones."
              showCsv={false}
            />
          </div>
        </div>
      )}

      {/* Log Viewer Floating Modal */}
      {viewingLog &&
        createPortal(
          <div
            className="fixed inset-0 z-[1000] flex items-end justify-center p-4 pb-[max(1rem,env(safe-area-inset-bottom,0px))] sm:pb-6 bg-black/55 backdrop-blur-sm animate-md3-backdrop"
            role="dialog"
            aria-modal="true"
            onClick={() => setViewingLog(null)}
          >
            <div
              className="w-full max-w-2xl max-h-[80dvh] rounded-[1.75rem] border flex flex-col overflow-hidden animate-md3-sheet-up"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
                boxShadow: 'var(--md3-elevation-3)',
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <div
                className="px-5 py-4 border-b flex items-center justify-between gap-3 shrink-0"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <div>
                  <h4 className="text-sm font-semibold">Registro de actualización</h4>
                  <p className="text-[11px] font-mono" style={{ color: 'var(--text-muted)' }}>
                    {viewingLog.fromVersion} → {viewingLog.toVersion}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setViewingLog(null)}
                  className="w-8 h-8 rounded-full border flex items-center justify-center cursor-pointer"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <pre
                className="p-5 text-[11px] font-mono leading-relaxed overflow-auto whitespace-pre-wrap"
                style={{ backgroundColor: 'var(--bg-canvas)', color: 'var(--text-primary)' }}
              >
                {viewingLog.outputLog || 'Sin salida registrada.'}
              </pre>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}

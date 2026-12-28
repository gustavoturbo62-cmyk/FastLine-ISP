import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowRight,
  CheckCircle2,
  Download,
  FileText,
  GitBranch,
  GitCommit,
  RefreshCw,
  Save,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api.js';
import { useConfirm } from '../providers/ConfirmModalProvider.js';
import { useToast } from '../providers/GlobalToastProvider.js';
import { GlobalDataTable, type TableColumn } from './GlobalDataTable.js';
import { GlobalInputField } from './GlobalInputField.js';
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
          ? 'Se descargará el release precompilado desde GitHub, se actualizarán el backend y public_html, y Passenger se reiniciará automáticamente (sin entrar a cPanel). Tu .env, uploads y datos de PostgreSQL permanecerán intactos.'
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
          <span>{row.fromVersion}</span>
          <ArrowRight className="w-3 h-3 opacity-40" />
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
      key: 'outputLog',
      label: 'Registro',
      render: (row) =>
        row.outputLog ? (
          <button
            type="button"
            onClick={() => setViewingLog(row)}
            className="h-8 px-3 rounded-full border text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer hover:border-[var(--border-strong)]"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-canvas)',
            }}
          >
            <FileText className="w-3 h-3" />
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

  return (
    <div className="space-y-5">
      {/* Modern Hero Status Card */}
      <section
        className="rounded-3xl border p-5 sm:p-6 space-y-5"
        style={{
          borderColor: checkResult?.hasUpdate
            ? 'color-mix(in srgb, var(--brand-primary) 35%, transparent)'
            : 'var(--border-subtle)',
          backgroundColor: 'var(--bg-surface)',
          boxShadow: 'var(--md3-elevation-1)',
        }}
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <span
              className="w-12 h-12 rounded-2xl flex items-center justify-center shrink-0"
              style={{
                backgroundColor: checkResult?.hasUpdate
                  ? 'var(--md3-accent-container)'
                  : 'color-mix(in srgb, #059669 14%, transparent)',
                color: checkResult?.hasUpdate ? 'var(--brand-primary)' : '#059669',
              }}
            >
              {checkResult?.hasUpdate ? (
                <Sparkles className="w-5 h-5" />
              ) : (
                <CheckCircle2 className="w-5 h-5" />
              )}
            </span>
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base font-semibold tracking-tight">Actualizaciones del Sistema</h2>
                <span
                  className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold"
                  style={{
                    backgroundColor: checkResult?.hasUpdate
                      ? 'var(--md3-accent-container)'
                      : 'color-mix(in srgb, #059669 14%, transparent)',
                    color: checkResult?.hasUpdate ? 'var(--brand-primary)' : '#059669',
                  }}
                >
                  {checkResult?.hasUpdate
                    ? 'Actualización disponible'
                    : isUpToDate
                      ? 'Al día'
                      : `v${currentVersion}`}
                </span>
                <span
                  className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wide"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    color: 'var(--text-muted)',
                  }}
                >
                  {hostingMode === 'cpanel' ? 'cPanel · Sin entrar al panel' : 'VPS'}
                </span>
              </div>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                {checkResult?.message ||
                  (hostingMode === 'cpanel'
                    ? 'Actualiza backend y public_html desde GitHub Releases y reinicia Passenger automáticamente sin entrar a cPanel.'
                    : 'Actualiza el código desde GitHub sin reescribir tu .env ni tus datos de PostgreSQL.')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={checking || applying}
              onClick={() => void handleCheck()}
              className="h-10 px-4 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 hover:border-[var(--border-strong)]"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-canvas)',
              }}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
              <span>{checking ? 'Buscando...' : 'Buscar actualizaciones'}</span>
            </button>

            {checkResult?.hasUpdate && (
              <button
                type="button"
                disabled={applying}
                onClick={() => void handleApply()}
                className="h-10 px-4 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 transition-all active:scale-[0.98]"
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
        </div>

        {/* Version comparison chips */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div
            className="rounded-2xl border p-3.5 flex items-center justify-between gap-2"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
          >
            <div className="flex items-center gap-2 text-xs" style={{ color: 'var(--text-muted)' }}>
              <GitCommit className="w-4 h-4" />
              <span>Versión instalada</span>
            </div>
            <code className="text-xs font-mono font-semibold">
              v{currentVersion}
              {currentSha ? ` · ${currentSha}` : ''}
            </code>
          </div>

          <div
            className="rounded-2xl border p-3.5 flex items-center justify-between gap-2"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
          >
            <div className="flex items-center gap-2 text-xs" style={{ color: 'var(--text-muted)' }}>
              <GitBranch className="w-4 h-4" />
              <span>Última en GitHub ({config.branch})</span>
            </div>
            <code className="text-xs font-mono font-semibold">
              {checkResult?.latestSha || checkResult?.latestVersion || 'Sin verificar'}
            </code>
          </div>
        </div>

        {hostingMode === 'cpanel' && (
          <div
            className="rounded-2xl border p-3.5 flex items-center justify-between gap-2 text-xs"
            style={{
              borderColor: publicHtmlWritable
                ? 'color-mix(in srgb, #059669 30%, transparent)'
                : 'color-mix(in srgb, #d97706 35%, transparent)',
              backgroundColor: 'var(--bg-canvas)',
            }}
          >
            <div className="min-w-0">
              <span className="font-semibold">
                {publicHtmlWritable ? 'public_html conectado' : 'public_html no detectado'}
              </span>
              <span className="ml-2 text-[11px] font-mono break-all" style={{ color: 'var(--text-muted)' }}>
                {publicHtmlDir || 'Configura PUBLIC_HTML_DIR en .env si no está junto a fastline-api'}
              </span>
            </div>
            <span
              className="shrink-0 px-2 py-0.5 rounded-full text-[10px] font-semibold"
              style={{
                backgroundColor: publicHtmlWritable
                  ? 'color-mix(in srgb, #059669 14%, transparent)'
                  : 'color-mix(in srgb, #d97706 14%, transparent)',
                color: publicHtmlWritable ? '#059669' : '#d97706',
              }}
            >
              {publicHtmlWritable ? 'Listo' : 'Revisar'}
            </span>
          </div>
        )}

        {checkResult?.changelog && (
          <div
            className="rounded-2xl border p-3.5 text-xs space-y-1"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-subtle)',
            }}
          >
            <div className="text-[10px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
              Notas de la versión
            </div>
            <p className="font-mono text-[11px] leading-relaxed whitespace-pre-wrap">
              {checkResult.changelog}
            </p>
          </div>
        )}
      </section>

      {/* Repository Configuration Card */}
      <form
        autoComplete="off"
        onSubmit={handleSaveConfig}
        className="rounded-3xl border p-5 sm:p-6 space-y-4"
        style={{
          borderColor: 'var(--border-subtle)',
          backgroundColor: 'var(--bg-surface)',
          boxShadow: 'var(--md3-elevation-1)',
        }}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <GitBranch className="w-4 h-4" style={{ color: 'var(--brand-primary)' }} />
            <div>
              <h3 className="text-sm font-semibold">Origen de Actualización (GitHub)</h3>
              <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                El token personal se guarda cifrado con AES-256-GCM.
              </p>
            </div>
          </div>
          <span
            className="hidden sm:inline-flex items-center gap-1 text-[11px]"
            style={{ color: 'var(--text-muted)' }}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            Protege BD y .env
          </span>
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
              className="ui-select w-full h-10 px-3.5 rounded-full border text-sm outline-none"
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
                ? 'Descarga fastline-cpanel-update.tar.gz desde GitHub Releases y reinicia automáticamente sin compilar en el servidor.'
                : 'Ejecuta git fetch/reset y npm run build localmente (solo para VPS con Git).'}
            </p>
          </div>
          <GlobalInputField
            label={config.hasGithubToken ? 'Nuevo token GitHub (vacío para conservar)' : 'Token de GitHub (opcional)'}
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

        <div className="flex justify-end pt-1">
          <button
            type="submit"
            disabled={saving}
            className="h-10 px-5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            style={{
              backgroundColor: 'var(--brand-primary)',
              color: 'var(--brand-primary-foreground)',
            }}
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Guardando...' : 'Guardar configuración'}</span>
          </button>
        </div>
      </form>

      {/* Update History Table */}
      <div className="space-y-3">
        <h3 className="text-sm font-semibold px-1">Historial de actualizaciones</h3>
        <GlobalDataTable
          rows={logs}
          columns={columns}
          loading={loading}
          searchPlaceholder="Buscar en historial..."
          emptyMessage="Aún no se han ejecutado actualizaciones."
          csvFilename="actualizaciones.csv"
        />
      </div>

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

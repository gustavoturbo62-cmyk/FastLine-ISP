import { useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Download,
  GitBranch,
  RefreshCw,
  Save,
  Sparkles,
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
  latestVersion: string;
  hasUpdate: boolean;
  configured: boolean;
  message?: string;
  changelog?: string;
}

interface UpdateLogItem {
  id: string;
  fromVersion: string;
  toVersion: string;
  status: 'PENDING' | 'RUNNING' | 'SUCCESS' | 'FAILED' | 'ROLLED_BACK';
  startedAt: string;
  finishedAt: string | null;
  triggeredBy?: { fullName: string; email: string } | null;
}

const STATUS_META: Record<
  UpdateLogItem['status'],
  { label: string; color: string; bg: string }
> = {
  SUCCESS: {
    label: 'Completado',
    color: '#10b981',
    bg: 'color-mix(in srgb, #10b981 14%, transparent)',
  },
  FAILED: {
    label: 'Error',
    color: 'var(--brand-danger)',
    bg: 'var(--md3-danger-container)',
  },
  ROLLED_BACK: {
    label: 'Revertido',
    color: '#f59e0b',
    bg: 'color-mix(in srgb, #f59e0b 14%, transparent)',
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
  const [checkResult, setCheckResult] = useState<UpdateCheckResult | null>(null);
  const [logs, setLogs] = useState<UpdateLogItem[]>([]);
  const [currentVersion, setCurrentVersion] = useState('0.1.0');
  const [checking, setChecking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [applying, setApplying] = useState(false);
  const [loadingLogs, setLoadingLogs] = useState(true);

  async function loadAll() {
    setLoadingLogs(true);
    const [statusRes, cfgRes, logsRes] = await Promise.all([
      apiFetch<{ currentVersion: string }>('/admin/api/v1/updates/status'),
      apiFetch<UpdateConfig>('/admin/api/v1/updates/config'),
      apiFetch<UpdateLogItem[]>('/admin/api/v1/updates/logs'),
    ]);
    setLoadingLogs(false);
    if (statusRes.ok && statusRes.data.currentVersion) {
      setCurrentVersion(statusRes.data.currentVersion);
    }
    if (cfgRes.ok) {
      setConfig(cfgRes.data);
    }
    if (logsRes.ok) {
      setLogs(logsRes.data);
    }
  }

  useEffect(() => {
    void loadAll();
  }, []);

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
        showToast({ variant: 'success', title: 'Configuración de actualizaciones guardada' });
      } else {
        showToast({ variant: 'error', title: 'Error', description: res.error.message });
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleCheckUpdates() {
    setChecking(true);
    try {
      const res = await apiFetch<UpdateCheckResult>('/admin/api/v1/updates/check');
      if (res.ok) {
        setCheckResult(res.data);
        showToast({
          variant: res.data.hasUpdate ? 'info' : 'success',
          title: res.data.hasUpdate
            ? `Nueva versión disponible: ${res.data.latestVersion}`
            : 'El sistema está actualizado',
          description: res.data.message,
        });
      } else {
        showToast({ variant: 'error', title: 'Error al verificar', description: res.error.message });
      }
    } finally {
      setChecking(false);
    }
  }

  async function handleApplyUpdate() {
    const ok = await confirm({
      title: '¿Aplicar actualización del sistema?',
      description: config.autoBackupDb
        ? 'Se creará un respaldo automático de la base de datos antes de actualizar el código.'
        : 'Se actualizará el código manteniendo intactos los datos de PostgreSQL.',
      confirmLabel: 'Actualizar ahora',
      destructive: true,
    });
    if (!ok) return;

    setApplying(true);
    try {
      const res = await apiFetch<{ id: string; status: string }>('/admin/api/v1/updates/apply', {
        method: 'POST',
      });
      if (res.ok) {
        showToast({ variant: 'success', title: 'Actualización completada' });
        await loadAll();
      } else {
        showToast({
          variant: 'error',
          title: 'Falló la actualización',
          description: res.error.message,
        });
        await loadAll();
      }
    } finally {
      setApplying(false);
    }
  }

  const logColumns: TableColumn<UpdateLogItem>[] = [
    {
      key: 'versions',
      label: 'Versión',
      csvValue: (l) => `${l.fromVersion} -> ${l.toVersion}`,
      render: (l) => (
        <span className="font-mono text-xs tabular-nums">
          {l.fromVersion} → <strong>{l.toVersion}</strong>
        </span>
      ),
    },
    {
      key: 'status',
      label: 'Estado',
      csvValue: (l) => l.status,
      render: (l) => {
        const meta = STATUS_META[l.status] ?? STATUS_META.PENDING;
        return (
          <span
            className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium"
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
      csvValue: (l) => l.triggeredBy?.fullName ?? 'Sistema',
      render: (l) => <span className="text-xs">{l.triggeredBy?.fullName ?? 'Sistema'}</span>,
    },
    {
      key: 'startedAt',
      label: 'Fecha',
      csvValue: (l) => new Date(l.startedAt).toLocaleString(),
      render: (l) => (
        <span className="text-xs tabular-nums" style={{ color: 'var(--text-muted)' }}>
          {new Date(l.startedAt).toLocaleString()}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      {/* Hero Version Status Card */}
      <div
        className="rounded-xl border p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
      >
        <div className="flex items-start gap-3.5 min-w-0">
          <span
            className="w-11 h-11 rounded-2xl flex items-center justify-center shrink-0"
            style={{
              backgroundColor: checkResult?.hasUpdate
                ? 'var(--md3-accent-container)'
                : 'color-mix(in srgb, #10b981 14%, transparent)',
              color: checkResult?.hasUpdate ? 'var(--brand-accent)' : '#10b981',
            }}
          >
            {checkResult?.hasUpdate ? (
              <Sparkles className="w-5 h-5" />
            ) : (
              <CheckCircle2 className="w-5 h-5" />
            )}
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm font-semibold">Actualizaciones del Sistema</h2>
              <span
                className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded-full border tabular-nums"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-canvas)',
                  color: 'var(--text-muted)',
                }}
              >
                v{currentVersion}
              </span>
            </div>
            <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
              {checkResult
                ? checkResult.message ||
                  (checkResult.hasUpdate
                    ? `Disponible ${checkResult.latestVersion} (actual: v${checkResult.currentVersion})`
                    : `Estás en la versión más reciente (v${checkResult.currentVersion}).`)
                : 'Actualiza el código desde GitHub sin perder ni alterar tus datos de PostgreSQL.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <button
            type="button"
            disabled={checking}
            onClick={() => void handleCheckUpdates()}
            className="h-10 px-4 rounded-full border text-xs font-medium inline-flex items-center gap-2 cursor-pointer hover:border-[var(--border-strong)] disabled:opacity-50"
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
              onClick={() => void handleApplyUpdate()}
              className="h-10 px-4 rounded-full text-xs font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
              style={{
                backgroundColor: 'var(--brand-primary)',
                color: 'var(--brand-primary-foreground)',
              }}
            >
              <Download className="w-3.5 h-3.5" />
              <span>{applying ? 'Actualizando...' : 'Aplicar ahora'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Changelog note when available */}
      {checkResult?.changelog && (
        <div
          className="rounded-xl border p-4 space-y-1.5"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--bg-surface)',
          }}
        >
          <div className="text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>
            Notas de la versión ({checkResult.latestVersion})
          </div>
          <pre className="text-xs font-mono whitespace-pre-wrap break-words opacity-90">
            {checkResult.changelog}
          </pre>
        </div>
      )}

      {/* Repository Configuration */}
      <form
        onSubmit={handleSaveConfig}
        autoComplete="off"
        className="rounded-xl border p-5 space-y-4"
        style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
      >
        <div className="flex items-center gap-2.5">
          <GitBranch className="w-4 h-4" style={{ color: 'var(--brand-accent)' }} />
          <div>
            <h3 className="text-sm font-semibold">Origen de Actualización (GitHub)</h3>
            <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              El token personal se guarda cifrado con AES-256-GCM.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <GlobalInputField
            label="URL del repositorio"
            placeholder="https://github.com/tu-org/fastline"
            value={config.repoUrl}
            onChange={(val) => setConfig((p) => ({ ...p, repoUrl: val }))}
          />
          <GlobalInputField
            label="Rama (branch)"
            placeholder="main"
            value={config.branch}
            onChange={(val) => setConfig((p) => ({ ...p, branch: val }))}
          />
          <div className="space-y-1.5">
            <label htmlFor="update-strategy" className="block text-xs font-medium">
              Estrategia
            </label>
            <select
              id="update-strategy"
              value={config.strategy}
              onChange={(e) =>
                setConfig((p) => ({ ...p, strategy: e.target.value as 'git_pull' | 'release' }))
              }
              className="ui-select w-full h-10 px-3 text-sm rounded-lg border outline-none transition-all duration-150 hover:border-[var(--border-strong)] focus:border-[var(--brand-accent)] focus:ring-2 focus:ring-[color-mix(in_srgb,var(--brand-accent)_22%,transparent)]"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              <option value="git_pull">Git Pull (rama directa)</option>
              <option value="release">Release precompilado</option>
            </select>
          </div>
          <GlobalInputField
            label={config.hasGithubToken ? 'Token de GitHub (guardado — dejar vacío para conservar)' : 'Token de GitHub (opcional)'}
            type="password"
            placeholder="ghp_..."
            value={githubToken}
            onChange={setGithubToken}
          />
        </div>

        {/* MD3 Switches */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <Md3Switch
            checked={config.autoBackupDb}
            onChange={(next) => setConfig((p) => ({ ...p, autoBackupDb: next }))}
            label="Backup automático de BD"
            description="Respaldo PostgreSQL antes de actualizar"
          />
          <Md3Switch
            checked={config.runMigrations}
            onChange={(next) => setConfig((p) => ({ ...p, runMigrations: next }))}
            label="Ejecutar migraciones Prisma"
            description="Aplica cambios aditivos al esquema"
          />
        </div>

        <div className="pt-1">
          <button
            type="submit"
            disabled={saving}
            className="h-9 px-4 rounded-full text-xs font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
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

      {/* Update History */}
      <div className="space-y-2.5">
        <h3 className="text-sm font-semibold px-1">Historial de actualizaciones</h3>
        <GlobalDataTable
          rows={logs}
          columns={logColumns}
          loading={loadingLogs}
          searchPlaceholder="Buscar en historial..."
          emptyMessage="Aún no se han ejecutado actualizaciones."
          csvFilename="historial-actualizaciones.csv"
        />
      </div>
    </div>
  );
}

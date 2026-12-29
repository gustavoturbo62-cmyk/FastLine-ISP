import { useCallback, useEffect, useState, type ChangeEvent } from 'react';
import { Database, Download, Loader2, Upload } from 'lucide-react';
import { apiFetch } from '../lib/api.js';
import { useToast } from '../providers/GlobalToastProvider.js';
import { useConfirm } from '../providers/ConfirmModalProvider.js';
import { GlobalDataTable, type TableColumn } from './GlobalDataTable.js';

interface BackupLogItem {
  id: string;
  filename: string;
  type: 'EXPORT' | 'RESTORE' | string;
  sizeBytes: number;
  createdBy: string;
  createdAt: string;
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function BackupsSection() {
  const { showToast } = useToast();
  const { confirm } = useConfirm();

  const [logs, setLogs] = useState<BackupLogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [restoring, setRestoring] = useState(false);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    const res = await apiFetch<{ logs: BackupLogItem[] }>('/admin/api/v1/backups');
    if (res.ok) setLogs(res.data.logs);
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  async function handleExport() {
    setExporting(true);
    try {
      const res = await apiFetch<{ filename: string; payload: unknown }>('/admin/api/v1/backups/export', {
        method: 'POST',
      });
      if (res.ok) {
        const blob = new Blob([JSON.stringify(res.data.payload, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = res.data.filename;
        a.click();
        URL.revokeObjectURL(url);
        showToast({ variant: 'success', title: 'Backup exportado', description: res.data.filename });
        void loadLogs();
      } else {
        showToast({ variant: 'error', title: 'Error al exportar', description: res.error.message });
      }
    } finally {
      setExporting(false);
    }
  }

  async function handleRestoreFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const ok = await confirm({
      title: 'Restaurar backup JSON',
      description: `¿Deseas restaurar la configuración desde "${file.name}" en el tenant actual?`,
      confirmLabel: 'Restaurar',
    });
    if (!ok) return;

    setRestoring(true);
    try {
      const text = await file.text();
      const payload = JSON.parse(text);
      const res = await apiFetch('/admin/api/v1/backups/restore', {
        method: 'POST',
        body: JSON.stringify({ filename: file.name, payload }),
      });
      if (res.ok) {
        showToast({ variant: 'success', title: 'Backup restaurado correctamente' });
        void loadLogs();
      } else {
        showToast({ variant: 'error', title: 'Error al restaurar', description: res.error.message });
      }
    } catch {
      showToast({ variant: 'error', title: 'Archivo JSON inválido' });
    } finally {
      setRestoring(false);
    }
  }

  const columns: TableColumn<BackupLogItem>[] = [
    {
      key: 'filename',
      label: 'Archivo',
      render: (l) => <span className="font-mono text-xs font-medium">{l.filename}</span>,
    },
    {
      key: 'type',
      label: 'Operación',
      render: (l) => (
        <span
          className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold"
          style={{
            backgroundColor:
              l.type === 'EXPORT'
                ? 'var(--md3-accent-container)'
                : 'color-mix(in srgb, #059669 14%, transparent)',
            color: l.type === 'EXPORT' ? 'var(--brand-accent)' : '#059669',
          }}
        >
          {l.type === 'EXPORT' ? 'Exportación' : 'Restauración'}
        </span>
      ),
    },
    {
      key: 'size',
      label: 'Tamaño',
      render: (l) => <span className="text-xs tabular-nums">{formatBytes(l.sizeBytes)}</span>,
    },
    {
      key: 'user',
      label: 'Responsable',
      render: (l) => <span className="text-xs">{l.createdBy}</span>,
    },
    {
      key: 'date',
      label: 'Fecha',
      render: (l) => (
        <span className="text-xs tabular-nums" style={{ color: 'var(--text-muted)' }}>
          {new Date(l.createdAt).toLocaleString('es-PE')}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div
        className="rounded-3xl border p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
      >
        <div className="flex items-start gap-3">
          <div
            className="w-10 h-10 rounded-2xl flex items-center justify-center shrink-0"
            style={{ backgroundColor: 'var(--md3-accent-container)', color: 'var(--brand-accent)' }}
          >
            <Database className="w-5 h-5" />
          </div>
          <div>
            <div className="text-sm font-semibold">Respaldo y restauración JSON por tenant</div>
            <div className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
              Exporta o restaura la configuración del tenant, roles, apariencia y categorías sin afectar la base de datos global.
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={exporting}
            onClick={() => void handleExport()}
            className="h-10 px-4 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            style={{
              backgroundColor: 'var(--brand-primary)',
              color: 'var(--brand-primary-foreground)',
            }}
          >
            {exporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
            Exportar JSON
          </button>

          <label
            className="h-10 px-4 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
          >
            {restoring ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
            Restaurar JSON
            <input type="file" accept="application/json,.json" className="hidden" onChange={handleRestoreFile} />
          </label>
        </div>
      </div>

      <GlobalDataTable
        columns={columns}
        rows={logs}
        loading={loading}
        emptyMessage="Aún no se han realizado backups en este tenant."
      />
    </div>
  );
}

import { useCallback, useEffect, useState, type ChangeEvent } from 'react';
import { CalendarClock, Database, Download, Loader2, Mail, Play, Save, Upload } from 'lucide-react';
import type { BackupScheduleItem } from '@fastline/shared';
import { apiFetch } from '../lib/api.js';
import { useToast } from '../providers/GlobalToastProvider.js';
import { useConfirm } from '../providers/ConfirmModalProvider.js';
import { GlobalDataTable, type TableColumn } from './GlobalDataTable.js';
import { GlobalInputField } from './GlobalInputField.js';
import { GlobalNumberField } from './GlobalNumberField.js';
import { Md3Switch } from './Md3Switch.js';

interface BackupLogItem {
  id: string;
  filename: string;
  type: 'EXPORT' | 'RESTORE' | 'AUTO_EXPORT' | string;
  sizeBytes: number;
  createdBy: string;
  createdAt: string;
}

interface MailAccountOption {
  id: string;
  emailAddress: string;
  senderName: string | null;
  label: string;
  smtpHost: string;
  smtpPort: number;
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

  const [schedule, setSchedule] = useState<BackupScheduleItem>({
    isEnabled: false,
    intervalDays: 1,
    runHour: 3,
    runMinute: 0,
    retentionCount: 14,
    sendByEmail: false,
    recipientEmail: null,
    mailAccountId: null,
    customSmtpHost: null,
    customSmtpPort: 587,
    customSmtpTls: true,
    customSmtpUser: null,
    hasCustomSmtpPass: false,
    lastRunAt: null,
    lastStatus: null,
  });
  const [mailAccounts, setMailAccounts] = useState<MailAccountOption[]>([]);
  const [customSmtpPass, setCustomSmtpPass] = useState('');
  const [savingSched, setSavingSched] = useState(false);
  const [testingEmail, setTestingEmail] = useState(false);
  const [runningNow, setRunningNow] = useState(false);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    const [logRes, schedRes] = await Promise.all([
      apiFetch<{ logs: BackupLogItem[] }>('/admin/api/v1/backups'),
      apiFetch<{ schedule: BackupScheduleItem; mailAccounts: MailAccountOption[] }>(
        '/admin/api/v1/backups/schedule',
      ),
    ]);
    if (logRes.ok) setLogs(logRes.data.logs);
    if (schedRes.ok) {
      setSchedule(schedRes.data.schedule);
      setMailAccounts(schedRes.data.mailAccounts);
    }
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

  async function handleSaveSchedule() {
    setSavingSched(true);
    try {
      const res = await apiFetch<{ schedule: BackupScheduleItem }>('/admin/api/v1/backups/schedule', {
        method: 'PUT',
        body: JSON.stringify({
          ...schedule,
          customSmtpPass: customSmtpPass.trim() || null,
        }),
      });
      if (res.ok) {
        setSchedule(res.data.schedule);
        setCustomSmtpPass('');
        showToast({ variant: 'success', title: 'Programación de backups guardada' });
      } else {
        showToast({ variant: 'error', title: 'Error', description: res.error.message });
      }
    } finally {
      setSavingSched(false);
    }
  }

  async function handleTestEmail() {
    setTestingEmail(true);
    try {
      const res = await apiFetch<{ recipient: string }>('/admin/api/v1/backups/schedule/test-email', {
        method: 'POST',
        body: JSON.stringify({ recipientEmail: schedule.recipientEmail }),
      });
      if (res.ok) {
        showToast({ variant: 'success', title: 'Correo de prueba enviado', description: res.data.recipient });
      } else {
        showToast({ variant: 'error', title: 'Error SMTP', description: res.error.message });
      }
    } finally {
      setTestingEmail(false);
    }
  }

  async function handleRunNow() {
    setRunningNow(true);
    try {
      const res = await apiFetch<{ status: string }>('/admin/api/v1/backups/schedule/run-now', {
        method: 'POST',
      });
      if (res.ok) {
        showToast({ variant: 'success', title: 'Backup ejecutado', description: res.data.status });
        void loadLogs();
      } else {
        showToast({ variant: 'error', title: 'Error', description: res.error.message });
      }
    } finally {
      setRunningNow(false);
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
              l.type === 'RESTORE'
                ? 'color-mix(in srgb, #059669 14%, transparent)'
                : 'var(--md3-accent-container)',
            color: l.type === 'RESTORE' ? '#059669' : 'var(--brand-accent)',
          }}
        >
          {l.type === 'AUTO_EXPORT'
            ? 'Automático'
            : l.type === 'EXPORT'
            ? 'Exportación'
            : 'Restauración'}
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
      {/* Automated Backup Schedule */}
      <div
        className="rounded-3xl border p-5 space-y-4"
        style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div
              className="w-10 h-10 rounded-2xl flex items-center justify-center shrink-0"
              style={{ backgroundColor: 'var(--md3-accent-container)', color: 'var(--brand-accent)' }}
            >
              <CalendarClock className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm font-semibold">Backups Automáticos Programados + SMTP</div>
              <div className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                Programa respaldos automáticos (incluye IPAM, servicios, bancos y suspensión) con envío opcional por correo.
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium">Activar</span>
            <Md3Switch
              label="Activar backups automáticos"
              checked={schedule.isEnabled}
              onChange={(v) => setSchedule((p) => ({ ...p, isEnabled: v }))}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <GlobalNumberField
            label="Intervalo (días)"
            value={schedule.intervalDays}
            min={1}
            max={30}
            onChange={(v) => setSchedule((p) => ({ ...p, intervalDays: v }))}
          />
          <GlobalNumberField
            label="Hora de ejecución (0–23)"
            value={schedule.runHour}
            min={0}
            max={23}
            onChange={(v) => setSchedule((p) => ({ ...p, runHour: v }))}
          />
          <GlobalNumberField
            label="Retención (archivos)"
            value={schedule.retentionCount}
            min={3}
            max={90}
            onChange={(v) => setSchedule((p) => ({ ...p, retentionCount: v }))}
          />
        </div>

        <div
          className="rounded-2xl border p-4 space-y-3"
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
        >
          <div className="flex items-center justify-between">
            <div className="text-xs font-semibold flex items-center gap-1.5">
              <Mail className="w-3.5 h-3.5" style={{ color: 'var(--brand-accent)' }} />
              Enviar backup por correo electrónico
            </div>
            <Md3Switch
              label="Enviar backup por correo"
              checked={schedule.sendByEmail}
              onChange={(v) => setSchedule((p) => ({ ...p, sendByEmail: v }))}
            />
          </div>

          {schedule.sendByEmail && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <GlobalInputField
                  label="Correo destinatario"
                  value={schedule.recipientEmail || ''}
                  onChange={(v) => setSchedule((p) => ({ ...p, recipientEmail: v || null }))}
                  placeholder="respaldos@tuempresa.com"
                />
                <div>
                  <label className="block text-xs font-medium mb-1">Cuenta SMTP del sistema</label>
                  <select
                    value={schedule.mailAccountId || ''}
                    onChange={(e) =>
                      setSchedule((p) => ({ ...p, mailAccountId: e.target.value || null }))
                    }
                    className="ui-select h-10 w-full px-3 rounded-xl border text-xs"
                    style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
                  >
                    <option value="">Usar SMTP personalizado</option>
                    {mailAccounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.label || a.emailAddress} ({a.emailAddress})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {!schedule.mailAccountId && (
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                  <GlobalInputField
                    label="Servidor SMTP"
                    value={schedule.customSmtpHost || ''}
                    onChange={(v) => setSchedule((p) => ({ ...p, customSmtpHost: v || null }))}
                    placeholder="smtp.gmail.com"
                  />
                  <GlobalNumberField
                    label="Puerto"
                    value={schedule.customSmtpPort || 587}
                    min={1}
                    max={65535}
                    onChange={(v) => setSchedule((p) => ({ ...p, customSmtpPort: v }))}
                  />
                  <GlobalInputField
                    label="Usuario / Email"
                    value={schedule.customSmtpUser || ''}
                    onChange={(v) => setSchedule((p) => ({ ...p, customSmtpUser: v || null }))}
                  />
                  <GlobalInputField
                    label={schedule.hasCustomSmtpPass ? 'Contraseña (guardada)' : 'Contraseña SMTP'}
                    type="password"
                    value={customSmtpPass}
                    onChange={setCustomSmtpPass}
                    placeholder="••••••••"
                  />
                </div>
              )}
            </div>
          )}
        </div>

        {schedule.lastStatus && (
          <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            Última ejecución:{' '}
            {schedule.lastRunAt ? new Date(schedule.lastRunAt).toLocaleString('es-PE') : '—'} ·{' '}
            {schedule.lastStatus}
          </div>
        )}

        <div className="flex flex-wrap justify-end gap-2">
          <button
            type="button"
            disabled={runningNow}
            onClick={() => void handleRunNow()}
            className="h-9 px-3.5 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            {runningNow ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
            Ejecutar ahora
          </button>
          {schedule.sendByEmail && (
            <button
              type="button"
              disabled={testingEmail}
              onClick={() => void handleTestEmail()}
              className="h-9 px-3.5 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              {testingEmail ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Mail className="w-3.5 h-3.5" />}
              Probar correo
            </button>
          )}
          <button
            type="button"
            disabled={savingSched}
            onClick={() => void handleSaveSchedule()}
            className="h-9 px-4 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            style={{ backgroundColor: 'var(--brand-primary)', color: 'var(--brand-primary-foreground)' }}
          >
            {savingSched ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            Guardar programación
          </button>
        </div>
      </div>

      {/* Manual Export / Restore */}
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
              Exporta o restaura la configuración del tenant, roles, apariencia, IPAM y categorías.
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

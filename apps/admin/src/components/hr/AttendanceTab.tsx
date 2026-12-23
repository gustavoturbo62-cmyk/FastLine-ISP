import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Loader2,
  Lock,
  MapPin,
  RefreshCw,
  Settings2,
  ShieldCheck,
  Unlock,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.js';
import { useAuth } from '../../providers/AuthProvider.js';
import { useToast } from '../../providers/GlobalToastProvider.js';
import { GlobalTabs, type GlobalTabItem } from '../GlobalTabs.js';
import { GlobalDataTable, type TableColumn } from '../GlobalDataTable.js';
import { Md3Switch } from '../Md3Switch.js';

type DatePreset = 'today' | '7d' | '15d' | '30d' | 'custom';

interface AttendanceConfig {
  enabled: boolean;
  defaultEntryTime: string;
  toleranceMinutes: number;
  requireLocation: boolean;
  requireSelfie: boolean;
  blockOnLate: boolean;
  timezone: string;
}

interface AttendanceRecord {
  id: string;
  userId: string;
  fullName: string;
  email: string;
  roleName: string;
  area: string;
  dateKey: string;
  checkInAt: string;
  expectedTime: string;
  toleranceMinutes: number;
  minutesLate: number;
  status: 'ON_TIME' | 'LATE' | 'BLOCKED';
  lat: number | null;
  lng: number | null;
  accuracyMeters: number | null;
  photoDataUrl: string | null;
  unlockedAt: string | null;
  unlockedByName: string | null;
}

interface AttendanceSummary {
  total: number;
  onTime: number;
  late: number;
  blocked: number;
  unlocked: number;
}

const PRESET_TABS: ReadonlyArray<GlobalTabItem<DatePreset>> = [
  { id: 'today', label: 'Hoy' },
  { id: '7d', label: '7 días' },
  { id: '15d', label: '15 días' },
  { id: '30d', label: 'Mes' },
  { id: 'custom', label: 'Rango' },
];

export function AttendanceTab() {
  const { user, hasPermission } = useAuth();
  const { showToast } = useToast();

  const isSuperadmin = user?.role.slug === 'superadmin';
  const canManage =
    isSuperadmin ||
    user?.role.slug === 'tenant_admin' ||
    hasPermission('users.manage') ||
    hasPermission('settings.write');

  const todayIso = new Date().toISOString().slice(0, 10);

  const [preset, setPreset] = useState<DatePreset>('today');
  const [fromDate, setFromDate] = useState(todayIso);
  const [toDate, setToDate] = useState(todayIso);
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ON_TIME' | 'LATE' | 'BLOCKED'>('ALL');

  const [loading, setLoading] = useState(true);
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [summary, setSummary] = useState<AttendanceSummary>({
    total: 0,
    onTime: 0,
    late: 0,
    blocked: 0,
    unlocked: 0,
  });

  // Config + TOTP panel
  const [showConfig, setShowConfig] = useState(false);
  const [config, setConfig] = useState<AttendanceConfig | null>(null);
  const [savingConfig, setSavingConfig] = useState(false);
  const [totpConfigured, setTotpConfigured] = useState(false);
  const [totpSetup, setTotpSetup] = useState<{ secret: string; otpauthUrl: string } | null>(null);
  const [totpConfirmCode, setTotpConfirmCode] = useState('');
  const [totpBusy, setTotpBusy] = useState(false);

  // Photo preview modal
  const [previewPhoto, setPreviewPhoto] = useState<AttendanceRecord | null>(null);
  const [unlockingId, setUnlockingId] = useState<string | null>(null);

  const loadRecords = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams({ preset, status: statusFilter });
    if (preset === 'custom') {
      params.set('from', fromDate);
      params.set('to', toDate);
    }
    const res = await apiFetch<{
      records: AttendanceRecord[];
      summary: AttendanceSummary;
      config: AttendanceConfig;
    }>(`/admin/api/v1/hr/attendance/records?${params.toString()}`);

    if (res.ok) {
      setRecords(res.data.records);
      setSummary(res.data.summary);
      setConfig((prev) => prev ?? res.data.config);
    }
    setLoading(false);
  }, [preset, statusFilter, fromDate, toDate]);

  const loadConfig = useCallback(async () => {
    const res = await apiFetch<{
      config: AttendanceConfig;
      totp: { currentUserEnabled: boolean; superadminTotpConfigured: boolean };
    }>('/admin/api/v1/hr/attendance/config');
    if (res.ok) {
      setConfig(res.data.config);
      setTotpConfigured(res.data.totp.superadminTotpConfigured);
    }
  }, []);

  useEffect(() => {
    void loadRecords();
  }, [loadRecords]);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  async function saveConfig() {
    if (!config) return;
    setSavingConfig(true);
    const res = await apiFetch<{ config: AttendanceConfig }>('/admin/api/v1/hr/attendance/config', {
      method: 'PUT',
      body: JSON.stringify(config),
    });
    setSavingConfig(false);
    if (res.ok) {
      setConfig(res.data.config);
      showToast({ variant: 'success', title: 'Configuración de asistencia guardada' });
    } else {
      showToast({ variant: 'error', title: res.error.message });
    }
  }

  async function handleUnlockRecord(id: string) {
    setUnlockingId(id);
    const res = await apiFetch<AttendanceRecord>(`/admin/api/v1/hr/attendance/records/${id}/unlock`, {
      method: 'POST',
    });
    setUnlockingId(null);
    if (res.ok) {
      showToast({ variant: 'success', title: 'Asistencia desbloqueada' });
      void loadRecords();
    } else {
      showToast({ variant: 'error', title: res.error.message });
    }
  }

  async function handleStartTotpSetup() {
    setTotpBusy(true);
    const res = await apiFetch<{ secret: string; otpauthUrl: string }>(
      '/admin/api/v1/hr/attendance/totp/setup',
      { method: 'POST' },
    );
    setTotpBusy(false);
    if (res.ok) {
      setTotpSetup(res.data);
      setTotpConfirmCode('');
    } else {
      showToast({ variant: 'error', title: res.error.message });
    }
  }

  async function handleConfirmTotp() {
    if (totpConfirmCode.length !== 6) return;
    setTotpBusy(true);
    const res = await apiFetch<{ enabled: boolean }>('/admin/api/v1/hr/attendance/totp/confirm', {
      method: 'POST',
      body: JSON.stringify({ code: totpConfirmCode }),
    });
    setTotpBusy(false);
    if (res.ok) {
      setTotpConfigured(true);
      setTotpSetup(null);
      setTotpConfirmCode('');
      showToast({ variant: 'success', title: 'Google Authenticator activado' });
    } else {
      showToast({ variant: 'error', title: res.error.message });
    }
  }

  async function handleDisableTotp() {
    setTotpBusy(true);
    const res = await apiFetch<{ enabled: boolean }>('/admin/api/v1/hr/attendance/totp/disable', {
      method: 'POST',
    });
    setTotpBusy(false);
    if (res.ok) {
      setTotpConfigured(false);
      setTotpSetup(null);
      showToast({ variant: 'success', title: 'Google Authenticator desactivado' });
    } else {
      showToast({ variant: 'error', title: res.error.message });
    }
  }

  const columns: TableColumn<AttendanceRecord>[] = [
    {
      key: 'fullName',
      label: 'Colaborador',
      sortable: true,
      csvValue: (r) => `${r.fullName} (${r.area})`,
      render: (r) => (
        <div className="flex items-center gap-2.5 min-w-0">
          {r.photoDataUrl ? (
            <button
              type="button"
              onClick={() => setPreviewPhoto(r)}
              title="Ver foto de ingreso"
              className="w-9 h-9 rounded-xl overflow-hidden border shrink-0 cursor-pointer hover:ring-2 hover:ring-[var(--brand-accent)]"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <img src={r.photoDataUrl} alt={r.fullName} className="w-full h-full object-cover" />
            </button>
          ) : (
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center text-[10px] font-bold shrink-0"
              style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
            >
              {r.fullName.slice(0, 2).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <div className="font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
              {r.fullName}
            </div>
            <div className="text-[10.5px] truncate" style={{ color: 'var(--text-muted)' }}>
              {r.area} · {r.roleName}
            </div>
          </div>
        </div>
      ),
    },
    {
      key: 'checkInAt',
      label: 'Ingreso',
      sortable: true,
      csvValue: (r) => `${r.dateKey} ${new Date(r.checkInAt).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' })}`,
      render: (r) => (
        <div className="tabular-nums">
          <div className="font-semibold">
            {new Date(r.checkInAt).toLocaleTimeString('es-PE', {
              hour: '2-digit',
              minute: '2-digit',
            })}
          </div>
          <div className="text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
            {r.dateKey} · esp. {r.expectedTime}
          </div>
        </div>
      ),
    },
    {
      key: 'status',
      label: 'Estado',
      sortable: true,
      align: 'center',
      csvValue: (r) =>
        r.status === 'ON_TIME'
          ? 'A tiempo'
          : r.status === 'LATE'
            ? `Tarde (+${r.minutesLate} min)`
            : r.unlockedAt
              ? 'Desbloqueado'
              : `Bloqueado (+${r.minutesLate} min)`,
      render: (r) => {
        if (r.status === 'ON_TIME') {
          return (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="w-3 h-3" />A tiempo
            </span>
          );
        }
        if (r.status === 'LATE') {
          return (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold bg-amber-500/15 text-amber-700 dark:text-amber-300 tabular-nums">
              <Clock className="w-3 h-3" />Tarde (+{r.minutesLate}m)
            </span>
          );
        }
        if (r.unlockedAt) {
          return (
            <span
              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold"
              style={{ backgroundColor: 'var(--md3-accent-container)', color: 'var(--brand-accent)' }}
              title={r.unlockedByName ? `Por: ${r.unlockedByName}` : undefined}
            >
              <Unlock className="w-3 h-3" />Desbloqueado
            </span>
          );
        }
        return (
          <span
            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold tabular-nums"
            style={{ backgroundColor: 'var(--md3-danger-container)', color: 'var(--brand-danger)' }}
          >
            <Lock className="w-3 h-3" />Bloqueado (+{r.minutesLate}m)
          </span>
        );
      },
    },
    {
      key: 'lat',
      label: 'Ubicación',
      csvValue: (r) => (r.lat != null && r.lng != null ? `${r.lat.toFixed(5)}, ${r.lng.toFixed(5)}` : 'Sin GPS'),
      render: (r) =>
        r.lat != null && r.lng != null ? (
          <a
            href={`https://www.google.com/maps?q=${r.lat},${r.lng}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-[11px] font-medium hover:underline tabular-nums"
            style={{ color: 'var(--brand-accent)' }}
          >
            <MapPin className="w-3 h-3 shrink-0" />
            <span>
              {r.lat.toFixed(4)}, {r.lng.toFixed(4)}
            </span>
            <ExternalLink className="w-2.5 h-2.5 shrink-0" />
          </a>
        ) : (
          <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            —
          </span>
        ),
    },
    {
      key: 'actions',
      label: 'Acción',
      align: 'center',
      csvValue: () => '',
      render: (r) =>
        r.status === 'BLOCKED' && !r.unlockedAt && canManage ? (
          <button
            type="button"
            disabled={unlockingId === r.id}
            onClick={() => void handleUnlockRecord(r.id)}
            className="h-7 px-3 rounded-full border text-[10.5px] font-semibold inline-flex items-center gap-1 cursor-pointer hover:border-[var(--brand-accent)]"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--md3-accent-container)',
              color: 'var(--brand-accent)',
            }}
          >
            {unlockingId === r.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Unlock className="w-3 h-3" />}
            Desbloquear
          </button>
        ) : r.photoDataUrl ? (
          <button
            type="button"
            onClick={() => setPreviewPhoto(r)}
            className="h-7 px-2.5 rounded-full border text-[10.5px] font-semibold cursor-pointer"
            style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
          >
            Ver foto
          </button>
        ) : (
          <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            —
          </span>
        ),
    },
  ];

  return (
    <div className="space-y-4 min-w-0">
      {/* KPI Row — 2 cols mobile, 4 cols desktop */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: 'Total ingresos', value: summary.total, color: 'var(--text-primary)' },
          { label: 'A tiempo', value: summary.onTime, color: 'var(--bui-success)' },
          { label: 'Tardanzas', value: summary.late, color: 'var(--bui-warning)' },
          { label: 'Bloqueados', value: summary.blocked, color: 'var(--bui-danger)' },
        ].map((k) => (
          <div
            key={k.label}
            className="rounded-3xl border p-4 space-y-1 min-w-0"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-surface)',
              boxShadow: 'var(--md3-elevation-1)',
            }}
          >
            <div className="text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
              {k.label}
            </div>
            <div className="text-2xl font-bold tabular-nums" style={{ color: k.color }}>
              {k.value}
            </div>
          </div>
        ))}
      </div>

      {/* Filters & Config Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 min-w-0">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <div className="min-w-0 overflow-x-auto">
            <GlobalTabs
              tabs={PRESET_TABS}
              activeTab={preset}
              onChange={(p) => setPreset(p)}
              ariaLabel="Filtro de fechas de asistencia"
            />
          </div>
          {preset === 'custom' && (
            <div className="flex items-center gap-1.5 flex-wrap">
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="h-9 rounded-full border px-3 text-xs outline-none"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--text-primary)',
                }}
              />
              <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                a
              </span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="h-9 rounded-full border px-3 text-xs outline-none"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void loadRecords()}
            disabled={loading}
            className="w-9 h-9 rounded-full border inline-flex items-center justify-center cursor-pointer"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
            title="Actualizar registros"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          {canManage && (
            <button
              type="button"
              onClick={() => setShowConfig((v) => !v)}
              className="h-9 px-3.5 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              style={{
                borderColor: showConfig ? 'var(--brand-accent)' : 'var(--border-subtle)',
                backgroundColor: showConfig ? 'var(--md3-accent-container)' : 'var(--bg-surface)',
                color: showConfig ? 'var(--brand-accent)' : 'var(--text-primary)',
              }}
            >
              <Settings2 className="w-3.5 h-3.5" />
              <span>Tolerancia y 2FA</span>
            </button>
          )}
        </div>
      </div>

      {/* Attendance Tolerance & Google Authenticator Config Panel */}
      {showConfig && config && canManage && (
        <div
          className="rounded-3xl border p-5 space-y-5"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--bg-surface)',
            boxShadow: 'var(--md3-elevation-1)',
          }}
        >
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <label className="space-y-1.5">
              <span className="text-xs font-semibold">Hora de entrada por defecto</span>
              <input
                type="time"
                value={config.defaultEntryTime}
                onChange={(e) => setConfig({ ...config, defaultEntryTime: e.target.value })}
                className="w-full h-10 rounded-2xl border px-3 text-sm outline-none"
                style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-xs font-semibold">Tolerancia de ingreso (minutos)</span>
              <input
                type="number"
                min={0}
                max={180}
                value={config.toleranceMinutes}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    toleranceMinutes: Math.max(0, Math.min(180, Number(e.target.value) || 0)),
                  })
                }
                className="w-full h-10 rounded-2xl border px-3 text-sm tabular-nums outline-none"
                style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-xs font-semibold">Zona horaria</span>
              <input
                type="text"
                value={config.timezone}
                onChange={(e) => setConfig({ ...config, timezone: e.target.value })}
                className="w-full h-10 rounded-2xl border px-3 text-sm outline-none"
                style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              {
                label: 'Control activo',
                checked: config.enabled,
                onChange: (v: boolean) => setConfig({ ...config, enabled: v }),
              },
              {
                label: 'Ubicación obligatoria',
                checked: config.requireLocation,
                onChange: (v: boolean) => setConfig({ ...config, requireLocation: v }),
              },
              {
                label: 'Foto selfie obligatoria',
                checked: config.requireSelfie,
                onChange: (v: boolean) => setConfig({ ...config, requireSelfie: v }),
              },
              {
                label: 'Bloquear por tardanza',
                checked: config.blockOnLate,
                onChange: (v: boolean) => setConfig({ ...config, blockOnLate: v }),
              },
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-2xl border px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-medium"
                style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
              >
                <span>{item.label}</span>
                <Md3Switch label={item.label} checked={item.checked} onChange={item.onChange} />
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
            <div className="flex items-center gap-2 text-xs">
              <ShieldCheck
                className="w-4 h-4"
                style={{ color: totpConfigured ? 'var(--bui-success)' : 'var(--text-muted)' }}
              />
              <span>
                Google Authenticator:{' '}
                <b>{totpConfigured ? 'Configurado y activo' : 'No configurado'}</b>
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {isSuperadmin && (
                <>
                  <button
                    type="button"
                    disabled={totpBusy}
                    onClick={() => void handleStartTotpSetup()}
                    className="h-9 px-3.5 rounded-full border text-xs font-semibold cursor-pointer"
                    style={{ borderColor: 'var(--border-strong)', backgroundColor: 'var(--bg-canvas)' }}
                  >
                    {totpConfigured ? 'Regenerar QR 2FA' : 'Configurar Google Authenticator'}
                  </button>
                  {totpConfigured && (
                    <button
                      type="button"
                      disabled={totpBusy}
                      onClick={() => void handleDisableTotp()}
                      className="h-9 px-3.5 rounded-full border text-xs font-semibold cursor-pointer"
                      style={{
                        borderColor: 'color-mix(in srgb, var(--brand-danger) 35%, transparent)',
                        color: 'var(--brand-danger)',
                      }}
                    >
                      Desactivar 2FA
                    </button>
                  )}
                </>
              )}
              <button
                type="button"
                disabled={savingConfig}
                onClick={() => void saveConfig()}
                className="h-9 px-4 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                style={{
                  backgroundColor: 'var(--brand-primary)',
                  color: 'var(--brand-primary-foreground)',
                }}
              >
                {savingConfig && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Guardar cambios
              </button>
            </div>
          </div>

          {/* TOTP Setup QR Box (Superadmin) */}
          {totpSetup && (
            <div
              className="rounded-2xl border p-4 flex flex-col sm:flex-row items-center gap-4"
              style={{ borderColor: 'var(--border-strong)', backgroundColor: 'var(--bg-canvas)' }}
            >
              <img
                src={`https://api.qrserver.com/v1/create-qr-code/?size=160x160&data=${encodeURIComponent(totpSetup.otpauthUrl)}`}
                alt="QR Google Authenticator"
                className="w-36 h-36 rounded-2xl border bg-white p-1 shrink-0"
              />
              <div className="flex-1 space-y-2.5 min-w-0">
                <p className="text-xs leading-relaxed">
                  Escanea este código QR con <b>Google Authenticator</b> o ingresa la clave manual:
                </p>
                <div className="flex items-center gap-2">
                  <code className="px-2.5 py-1 rounded-lg border text-[11px] font-mono break-all" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}>
                    {totpSetup.secret}
                  </code>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(totpSetup.secret);
                      showToast({ variant: 'success', title: 'Clave copiada' });
                    }}
                    className="w-8 h-8 rounded-full border inline-flex items-center justify-center shrink-0 cursor-pointer"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={totpConfirmCode}
                    onChange={(e) => setTotpConfirmCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="Código de 6 dígitos"
                    className="h-9 w-44 rounded-full border px-3 text-center text-xs font-bold tracking-[0.2em] tabular-nums outline-none"
                    style={{ borderColor: 'var(--border-strong)', backgroundColor: 'var(--bg-surface)' }}
                  />
                  <button
                    type="button"
                    disabled={totpConfirmCode.length !== 6 || totpBusy}
                    onClick={() => void handleConfirmTotp()}
                    className="h-9 px-4 rounded-full text-xs font-semibold cursor-pointer disabled:opacity-45"
                    style={{
                      backgroundColor: 'var(--brand-primary)',
                      color: 'var(--brand-primary-foreground)',
                    }}
                  >
                    Confirmar y activar
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Attendance Table (GlobalDataTable) */}
      <GlobalDataTable
        rows={records}
        columns={columns}
        loading={loading}
        emptyMessage="No hay registros de asistencia en este rango de fechas."
        searchPlaceholder="Buscar colaborador, área o rol..."
        csvFilename={`asistencia-${preset}.csv`}
        pageSize={10}
        mobileVisibleFields={4}
        toolbarFilters={
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'ALL', label: 'Todos' },
                { id: 'ON_TIME', label: 'A tiempo' },
                { id: 'LATE', label: 'Tarde' },
                { id: 'BLOCKED', label: 'Bloqueados' },
              ] as const
            ).map((st) => {
              const active = statusFilter === st.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setStatusFilter(st.id)}
                  className="h-8 px-3 rounded-full border text-[11px] font-semibold cursor-pointer"
                  style={{
                    borderColor: active ? 'var(--brand-primary)' : 'var(--border-subtle)',
                    backgroundColor: active ? 'var(--brand-primary)' : 'var(--bg-surface)',
                    color: active ? 'var(--brand-primary-foreground)' : 'var(--text-muted)',
                  }}
                >
                  {st.label}
                </button>
              );
            })}
          </div>
        }
      />

      {/* Selfie Preview Modal */}
      {previewPhoto &&
        createPortal(
          <div
            className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setPreviewPhoto(null)}
          >
            <div
              className="w-full max-w-md rounded-3xl border overflow-hidden"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-surface)',
                boxShadow: 'var(--md3-elevation-3)',
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between px-4 py-3 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
                <div>
                  <div className="text-sm font-bold">{previewPhoto.fullName}</div>
                  <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    {previewPhoto.dateKey} ·{' '}
                    {new Date(previewPhoto.checkInAt).toLocaleTimeString('es-PE', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewPhoto(null)}
                  className="w-8 h-8 rounded-full inline-flex items-center justify-center cursor-pointer"
                  style={{ backgroundColor: 'var(--bg-subtle)' }}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {previewPhoto.photoDataUrl && (
                <img
                  src={previewPhoto.photoDataUrl}
                  alt={previewPhoto.fullName}
                  className="w-full max-h-[65vh] object-cover"
                />
              )}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}

import { useMemo, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  LayoutGrid,
  List,
  Loader2,
  Power,
  RefreshCw,
  RotateCw,
  Search,
  ShieldAlert,
  Unplug,
  UserPlus,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { apiFetch } from '../lib/api.js';
import { useAuth } from '../providers/AuthProvider.js';
import { useConfirm } from '../providers/ConfirmModalProvider.js';
import { useToast } from '../providers/GlobalToastProvider.js';
import { OnuDiagnosticView } from './OnuDiagnosticView.js';

export interface SmartOltConnectionRef {
  id: string;
  name: string;
  baseUrl: string;
}

export interface SmartOltOltItem {
  id: string;
  name: string;
  ip?: string;
  hardware_version?: string;
  uptime?: string;
  env_temp?: string;
}

export interface SmartOltUnconfiguredItem {
  pon_type: string;
  board: string;
  port: string;
  onu: string;
  sn: string;
  onu_type_name: string;
  onu_type_id: string;
  olt_id: string;
  olt_name?: string;
}

export interface SmartOltOnuItem {
  externalId: string;
  sn: string;
  name: string;
  dni?: string | null;
  oltName: string;
  board: string;
  port: string;
  zone: string;
  odb: string;
  vlan?: string;
  mode?: string;
  status: string;
  rxPower: string;
  signalQuality: 'optimal' | 'warning' | 'critical' | 'unknown';
  signalLabel: string;
}

export interface SmartOltPonOutage {
  pon: string;
  downCount: number;
  losCount: number;
  powerFailCount: number;
  totalCount: number;
}

export interface SmartOltOverviewData {
  stats: {
    total: number;
    online: number;
    los: number;
    powerFail: number;
    offline: number;
    criticalSignal: number;
  };
  ponOutages?: SmartOltPonOutage[];
  onus: SmartOltOnuItem[];
}

type StatusFilter = 'ALL' | 'ONLINE' | 'LOS' | 'POWER' | 'CRITICAL';
type SortMode = 'signal_worst' | 'signal_best' | 'name_asc' | 'pon_asc';

function parseDbm(raw?: string): number {
  const num = Number(String(raw || '').replace(/[^\d.-]/g, ''));
  return Number.isFinite(num) && raw ? num : -999;
}

function getStatusBadgeStyle(status: string) {
  const low = status.toLowerCase();
  if (low.includes('online')) return { color: '#059669', bg: 'rgba(16, 185, 129, 0.14)' };
  if (low.includes('los')) return { color: '#dc2626', bg: 'rgba(239, 68, 68, 0.14)' };
  if (low.includes('power')) return { color: '#d97706', bg: 'rgba(245, 158, 11, 0.15)' };
  return { color: '#6b7280', bg: 'rgba(107, 114, 128, 0.15)' };
}

function getSignalColor(q: SmartOltOnuItem['signalQuality']) {
  if (q === 'optimal') return '#059669';
  if (q === 'warning') return '#d97706';
  if (q === 'critical') return '#dc2626';
  return 'var(--text-muted)';
}

export function SmartOltPanel({
  smartolts,
  selectedOltId,
  onSelectOltId,
  onOpenConnectModal,
  onReloadDevices,
}: {
  smartolts: SmartOltConnectionRef[];
  selectedOltId: string;
  onSelectOltId: (id: string) => void;
  onOpenConnectModal: () => void;
  onReloadDevices: () => void;
}) {
  const { user } = useAuth();
  const { confirm } = useConfirm();
  const { showToast } = useToast();

  const [busy, setBusy] = useState(false);
  const [syncingCustomers, setSyncingCustomers] = useState(false);
  const [oltList, setOltList] = useState<SmartOltOltItem[]>([]);
  const [unconfigured, setUnconfigured] = useState<SmartOltUnconfiguredItem[]>([]);
  const [overview, setOverview] = useState<SmartOltOverviewData | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [ponFilter, setPonFilter] = useState<string>('ALL');
  const [sortMode, setSortMode] = useState<SortMode>('signal_worst');
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');

  // Detail modal
  const [detailOnu, setDetailOnu] = useState<SmartOltOnuItem | null>(null);
  const [detailData, setDetailData] = useState<any>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);

  // Authorize modal
  const [authItem, setAuthItem] = useState<SmartOltUnconfiguredItem | null>(null);
  const [authMeta, setAuthMeta] = useState<{
    zones: Array<{ id: string; name: string }>;
    speedProfiles: Array<{ id: string; name: string }>;
  }>({ zones: [], speedProfiles: [] });
  const [authForm, setAuthForm] = useState({
    name: '',
    vlan: '100',
    zone: '',
    onuMode: 'Routing' as 'Bridging' | 'Routing',
    downloadSpeedProfileName: '',
    uploadSpeedProfileName: '',
    addressOrComment: '',
  });
  const [authSaving, setAuthSaving] = useState(false);

  const ponOptions = useMemo(() => {
    const set = new Set<string>();
    overview?.onus.forEach((o) => {
      if (o.board && o.port) set.add(`${o.board}/${o.port}`);
    });
    return Array.from(set).sort();
  }, [overview]);

  const filteredOnus = useMemo(() => {
    const list = overview?.onus ?? [];
    const q = search.trim().toLowerCase();
    return list
      .filter((o) => {
        if (statusFilter === 'ONLINE' && !o.status.toLowerCase().includes('online')) return false;
        if (statusFilter === 'LOS' && !o.status.toLowerCase().includes('los')) return false;
        if (statusFilter === 'POWER' && !o.status.toLowerCase().includes('power')) return false;
        if (statusFilter === 'CRITICAL' && o.signalQuality !== 'critical') return false;
        if (ponFilter !== 'ALL' && `${o.board}/${o.port}` !== ponFilter) return false;
        if (!q) return true;
        return (
          o.name.toLowerCase().includes(q) ||
          o.sn.toLowerCase().includes(q) ||
          (o.dni ?? '').toLowerCase().includes(q) ||
          o.zone.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (sortMode === 'signal_worst') return parseDbm(a.rxPower) - parseDbm(b.rxPower);
        if (sortMode === 'signal_best') return parseDbm(b.rxPower) - parseDbm(a.rxPower);
        if (sortMode === 'pon_asc') return `${a.board}/${a.port}`.localeCompare(`${b.board}/${b.port}`);
        return a.name.localeCompare(b.name);
      });
  }, [overview, search, statusFilter, ponFilter, sortMode]);

  async function handleListOlts() {
    if (!selectedOltId) return;
    setBusy(true);
    try {
      const res = await apiFetch<{ olts: SmartOltOltItem[]; message?: string }>(
        `/admin/api/v1/network/smartolt/${selectedOltId}/test`,
        { method: 'POST' },
      );
      if (res.ok) {
        setOltList(res.data.olts || []);
        showToast({ variant: 'success', title: res.data.message || 'SmartOLT conectado' });
      } else {
        showToast({ variant: 'error', title: 'Error SmartOLT', description: res.error.message });
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleLoadOnus() {
    if (!selectedOltId) return;
    setBusy(true);
    try {
      const [onusRes, uncfgRes] = await Promise.all([
        apiFetch<SmartOltOverviewData>(`/admin/api/v1/network/smartolt/${selectedOltId}/onus`),
        apiFetch<{ onus: SmartOltUnconfiguredItem[] }>(
          `/admin/api/v1/network/smartolt/${selectedOltId}/unconfigured`,
        ),
      ]);
      if (onusRes.ok) setOverview(onusRes.data);
      else showToast({ variant: 'error', title: 'Error ONUs', description: onusRes.error.message });
      if (uncfgRes.ok) setUnconfigured(uncfgRes.data.onus || []);
    } finally {
      setBusy(false);
    }
  }

  async function handleAssignTenant() {
    if (!selectedOltId) return;
    const tenantName = user?.activeTenant?.name || 'este tenant';
    const ok = await confirm({
      title: `¿Vincular esta OLT solo a ${tenantName}?`,
      description: 'Dejará de aparecer en los demás tenants y quedará aislada exclusivamente aquí.',
      confirmLabel: 'Vincular',
    });
    if (!ok) return;
    const res = await apiFetch(`/admin/api/v1/network/smartolt/${selectedOltId}/assign-tenant`, {
      method: 'POST',
    });
    if (res.ok) {
      showToast({ variant: 'success', title: `OLT vinculada a ${tenantName}` });
      onReloadDevices();
    } else {
      showToast({ variant: 'error', title: 'Error', description: res.error.message });
    }
  }

  async function handleDisconnectOlt() {
    if (!selectedOltId) return;
    const activeOlt = smartolts.find((s) => s.id === selectedOltId);
    const ok = await confirm({
      title: '¿Desconectar esta OLT?',
      description: `Se desconectará "${activeOlt?.name ?? 'SmartOLT'}" y se eliminarán del sistema los clientes que fueron sincronizados automáticamente desde esta OLT (no afecta a los clientes en la OLT física ni a los clientes creados manualmente).`,
      confirmLabel: 'Desconectar OLT',
      cancelLabel: 'Cancelar',
      destructive: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      const res = await apiFetch<{ deleted: boolean; deletedSyncedCustomers?: number }>(
        `/admin/api/v1/network/smartolt/${selectedOltId}`,
        { method: 'DELETE' },
      );
      if (res.ok) {
        const removed = res.data.deletedSyncedCustomers ?? 0;
        showToast({
          variant: 'success',
          title: 'OLT desconectada',
          description:
            removed > 0
              ? `Se eliminaron ${removed} cliente${removed === 1 ? '' : 's'} sincronizado${removed === 1 ? '' : 's'} del sistema.`
              : 'Conexión eliminada correctamente.',
        });
        setOverview(null);
        setOltList([]);
        setUnconfigured([]);
        onSelectOltId('');
        onReloadDevices();
      } else {
        showToast({
          variant: 'error',
          title: 'Error al desconectar OLT',
          description: res.error.message,
        });
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleSyncCustomers() {
    if (!selectedOltId) return;
    const ok = await confirm({
      title: '¿Sincronizar clientes desde SmartOLT?',
      description:
        'Se detectarán los clientes con formato NOMBRE-DNI en tus ONUs y se crearán los que aún no existan en el tenant activo.',
      confirmLabel: 'Sincronizar',
    });
    if (!ok) return;
    setSyncingCustomers(true);
    try {
      const res = await apiFetch<{ total: number; created: number; existing: number; skipped: number }>(
        `/admin/api/v1/network/smartolt/${selectedOltId}/sync-customers`,
        { method: 'POST' },
      );
      if (res.ok) {
        showToast({
          variant: 'success',
          title: 'Clientes sincronizados',
          description: `${res.data.created} nuevos · ${res.data.existing} existentes · ${res.data.skipped} sin DNI.`,
        });
      } else {
        showToast({ variant: 'error', title: 'Error al sincronizar', description: res.error.message });
      }
    } finally {
      setSyncingCustomers(false);
    }
  }

  async function handleOpenDetail(onu: SmartOltOnuItem) {
    setDetailOnu(onu);
    setDetailData(null);
    setLoadingDetail(true);
    const id = onu.externalId || onu.sn;
    const res = await apiFetch(`/admin/api/v1/network/smartolt/${selectedOltId}/onu/${encodeURIComponent(id)}`);
    setLoadingDetail(false);
    if (res.ok) setDetailData(res.data);
  }

  async function handleOnuAction(
    onu: SmartOltOnuItem,
    action: 'reboot' | 'resync' | 'disable' | 'enable',
    label: string,
  ) {
    const id = onu.externalId || onu.sn;
    if (!id) return;
    const ok = await confirm({
      title: `¿${label} ONU?`,
      description: `${onu.name} (${onu.sn})`,
      confirmLabel: `Sí, ${label.toLowerCase()}`,
      destructive: action === 'disable',
    });
    if (!ok) return;
    setActionBusyId(`${id}:${action}`);
    try {
      const res = await apiFetch(
        `/admin/api/v1/network/smartolt/${selectedOltId}/onu/${encodeURIComponent(id)}/action`,
        {
          method: 'POST',
          body: JSON.stringify({ action, label: `${onu.name} (${onu.sn})` }),
        },
      );
      if (res.ok) {
        showToast({ variant: 'success', title: `Acción "${label}" enviada a ${onu.sn}` });
      } else {
        showToast({ variant: 'error', title: `No se pudo ${label.toLowerCase()}`, description: res.error.message });
      }
    } finally {
      setActionBusyId(null);
    }
  }

  async function handleOpenAuthorize(item: SmartOltUnconfiguredItem) {
    setAuthItem(item);
    setAuthForm({
      name: '',
      vlan: '100',
      zone: authMeta.zones[0]?.name || '',
      onuMode: 'Routing',
      downloadSpeedProfileName: authMeta.speedProfiles[0]?.name || '',
      uploadSpeedProfileName: authMeta.speedProfiles[0]?.name || '',
      addressOrComment: '',
    });
    if (authMeta.zones.length === 0) {
      const res = await apiFetch<{
        zones: Array<{ id: string; name: string }>;
        speedProfiles: Array<{ id: string; name: string }>;
      }>(`/admin/api/v1/network/smartolt/${selectedOltId}/meta`);
      if (res.ok) {
        setAuthMeta({ zones: res.data.zones || [], speedProfiles: res.data.speedProfiles || [] });
        setAuthForm((p) => ({
          ...p,
          zone: p.zone || res.data.zones?.[0]?.name || '',
          downloadSpeedProfileName: p.downloadSpeedProfileName || res.data.speedProfiles?.[0]?.name || '',
          uploadSpeedProfileName: p.uploadSpeedProfileName || res.data.speedProfiles?.[0]?.name || '',
        }));
      }
    }
  }

  async function handleSubmitAuthorize(e: FormEvent) {
    e.preventDefault();
    if (!authItem || !selectedOltId) return;
    setAuthSaving(true);
    try {
      const res = await apiFetch(`/admin/api/v1/network/smartolt/${selectedOltId}/onu/authorize`, {
        method: 'POST',
        body: JSON.stringify({
          oltId: authItem.olt_id,
          ponType: authItem.pon_type || 'gpon',
          board: authItem.board,
          port: authItem.port,
          sn: authItem.sn,
          onuType: authItem.onu_type_name,
          ...authForm,
        }),
      });
      if (res.ok) {
        showToast({ variant: 'success', title: `ONU ${authItem.sn} autorizada correctamente` });
        setAuthItem(null);
        void handleLoadOnus();
      } else {
        showToast({ variant: 'error', title: 'Error al autorizar ONU', description: res.error.message });
      }
    } finally {
      setAuthSaving(false);
    }
  }

  if (smartolts.length === 0) {
    return (
      <div
        className="rounded-3xl border p-8 text-center space-y-3"
        style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
      >
        <div className="text-sm font-semibold">No hay conexiones SmartOLT configuradas</div>
        <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
          Agrega tu conexión SmartOLT con tu subdominio y X-Token directamente aquí.
        </p>
        <button
          type="button"
          onClick={onOpenConnectModal}
          className="h-9 px-4 rounded-full text-xs font-semibold text-white cursor-pointer"
          style={{ backgroundColor: 'var(--brand-accent)' }}
        >
          Conectar SmartOLT
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Top Toolbar */}
      <div
        className="rounded-3xl border p-3.5 flex flex-wrap items-center gap-2"
        style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
      >
        <select
          value={selectedOltId}
          onChange={(e) => onSelectOltId(e.target.value)}
          className="ui-select h-9 px-3 rounded-xl border text-xs font-medium min-w-[210px]"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--bg-canvas)',
            color: 'var(--text-primary)',
          }}
        >
          {smartolts.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} ({s.baseUrl})
            </option>
          ))}
        </select>

        <button
          type="button"
          disabled={busy}
          onClick={() => void handleListOlts()}
          className="h-9 px-3.5 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Cpu className="w-3.5 h-3.5" />}
          Listar OLTs
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={() => void handleLoadOnus()}
          className="h-9 px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          style={{
            backgroundColor: 'var(--brand-primary)',
            color: 'var(--brand-primary-foreground)',
          }}
        >
          <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
          Cargar ONUs y señales
        </button>

        <button
          type="button"
          disabled={syncingCustomers}
          onClick={() => void handleSyncCustomers()}
          className="h-9 px-3.5 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:border-[var(--brand-accent)]"
          style={{ borderColor: 'var(--border-subtle)' }}
          title="Importar clientes faltantes desde los nombres NOMBRE-DNI de SmartOLT"
        >
          {syncingCustomers ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Users className="w-3.5 h-3.5" />}
          Sincronizar clientes
        </button>

        <button
          type="button"
          onClick={() => void handleAssignTenant()}
          className="h-9 px-3 rounded-full border text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer ml-auto"
          style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
          title="Fijar esta OLT exclusivamente al tenant activo"
        >
          <ShieldAlert className="w-3 h-3" />
          Solo este tenant
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={() => void handleDisconnectOlt()}
          className="h-9 px-3 rounded-full border text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          style={{
            borderColor: 'color-mix(in srgb, var(--brand-danger) 40%, transparent)',
            backgroundColor: 'var(--md3-danger-container)',
            color: 'var(--brand-danger)',
          }}
          title="Desconectar esta OLT y eliminar del sistema los clientes sincronizados automáticamente"
        >
          <Unplug className="w-3.5 h-3.5" />
          Desconectar OLT
        </button>
      </div>

      {/* OLT Hardware List */}
      {oltList.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {oltList.map((o) => (
            <div
              key={o.id}
              className="rounded-2xl border p-3.5 space-y-1"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
            >
              <div className="text-sm font-semibold">{o.name}</div>
              <div className="text-[11px] font-mono" style={{ color: 'var(--text-muted)' }}>
                IP: {o.ip || '—'} · {o.hardware_version || 'OLT'}
              </div>
              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Uptime: {o.uptime || '—'} · Temp: {o.env_temp || '—'}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Massive PON Outage Alert Banner */}
      {overview?.ponOutages && overview.ponOutages.length > 0 && (
        <div
          className="rounded-2xl border p-3.5 flex flex-wrap items-center gap-2.5 text-xs"
          style={{
            borderColor: 'rgba(239, 68, 68, 0.35)',
            backgroundColor: 'rgba(239, 68, 68, 0.08)',
            color: '#dc2626',
          }}
        >
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span className="font-semibold">Posible corte masivo detectado:</span>
          {overview.ponOutages.map((p) => (
            <button
              key={p.pon}
              type="button"
              onClick={() => {
                setPonFilter(p.pon);
                setStatusFilter('ALL');
              }}
              className="px-2 py-0.5 rounded-full border font-mono font-semibold cursor-pointer"
              style={{ borderColor: 'rgba(239,68,68,0.4)', backgroundColor: 'var(--bg-surface)' }}
            >
              PON {p.pon}: {p.downCount} caídas ({p.losCount} LOS · {p.powerFailCount} PF)
            </button>
          ))}
        </div>
      )}

      {/* Unconfigured ONUs */}
      {unconfigured.length > 0 && (
        <div
          className="rounded-2xl border p-4 space-y-2.5"
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold">
              ONUs sin autorizar ({unconfigured.length})
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {unconfigured.map((u, idx) => (
              <div
                key={idx}
                className="rounded-xl border p-3 flex items-center justify-between gap-2"
                style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
              >
                <div className="min-w-0">
                  <div className="font-mono text-xs font-semibold truncate">{u.sn}</div>
                  <div className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                    {u.pon_type} · B{u.board}/P{u.port} · {u.onu_type_name}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleOpenAuthorize(u)}
                  className="h-8 px-3 rounded-full text-[11px] font-semibold text-white inline-flex items-center gap-1 cursor-pointer shrink-0"
                  style={{ backgroundColor: '#059669' }}
                >
                  <UserPlus className="w-3 h-3" />
                  Autorizar
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ONUs Console */}
      {overview && (
        <div className="space-y-3">
          {/* Health Strip + Filter Bar */}
          <div
            className="rounded-2xl border p-3 flex flex-wrap items-center justify-between gap-2.5"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
          >
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
              {([
                { id: 'ALL' as const, label: `Todas (${overview.stats.total})`, color: 'var(--brand-accent)' },
                { id: 'ONLINE' as const, label: `Online (${overview.stats.online})`, color: '#059669' },
                { id: 'LOS' as const, label: `LOS (${overview.stats.los})`, color: '#dc2626' },
                { id: 'POWER' as const, label: `Power fail (${overview.stats.powerFail})`, color: '#d97706' },
                { id: 'CRITICAL' as const, label: `Crítica (${overview.stats.criticalSignal})`, color: '#dc2626' },
              ]).map((f) => {
                const active = statusFilter === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setStatusFilter(f.id)}
                    className="h-7 px-2.5 rounded-full border cursor-pointer transition-colors"
                    style={{
                      borderColor: active ? f.color : 'var(--border-subtle)',
                      backgroundColor: active ? `color-mix(in srgb, ${f.color} 14%, transparent)` : 'transparent',
                      color: active ? f.color : 'var(--text-muted)',
                    }}
                  >
                    {f.label}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 opacity-50" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar nombre, DNI, SN..."
                  className="h-8 pl-8 pr-2.5 rounded-xl border text-xs outline-none w-44"
                  style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                />
              </div>

              <select
                value={ponFilter}
                onChange={(e) => setPonFilter(e.target.value)}
                className="h-8 px-2.5 rounded-xl border text-xs outline-none"
                style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
              >
                <option value="ALL">Todos los PON</option>
                {ponOptions.map((p) => (
                  <option key={p} value={p}>
                    PON {p}
                  </option>
                ))}
              </select>

              <select
                value={sortMode}
                onChange={(e) => setSortMode(e.target.value as SortMode)}
                className="h-8 px-2.5 rounded-xl border text-xs outline-none"
                style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
              >
                <option value="signal_worst">Peor señal (dBm)</option>
                <option value="signal_best">Mejor señal (dBm)</option>
                <option value="name_asc">Nombre (A–Z)</option>
                <option value="pon_asc">Puerto PON</option>
              </select>

              <div className="inline-flex rounded-xl border p-0.5" style={{ borderColor: 'var(--border-subtle)' }}>
                <button
                  type="button"
                  onClick={() => setViewMode('cards')}
                  className="w-7 h-7 rounded-lg inline-flex items-center justify-center cursor-pointer"
                  style={viewMode === 'cards' ? { backgroundColor: 'var(--bg-subtle)' } : undefined}
                  title="Vista tarjetas"
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('table')}
                  className="w-7 h-7 rounded-lg inline-flex items-center justify-center cursor-pointer"
                  style={viewMode === 'table' ? { backgroundColor: 'var(--bg-subtle)' } : undefined}
                  title="Vista tabla"
                >
                  <List className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* Cards or Table View */}
          {viewMode === 'cards' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
              {filteredOnus.slice(0, 120).map((o) => {
                const st = getStatusBadgeStyle(o.status);
                const sigColor = getSignalColor(o.signalQuality);
                const isDisabled = o.status.toLowerCase().includes('disabled');
                return (
                  <div
                    key={o.externalId || o.sn}
                    className="rounded-2xl border p-3 space-y-2.5 transition-colors hover:border-[var(--border-strong)]"
                    style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate">{o.name}</div>
                        <div className="text-[11px] font-mono truncate" style={{ color: 'var(--text-muted)' }}>
                          {o.sn} · PON {o.board}/{o.port}
                        </div>
                      </div>
                      <div className="text-right shrink-0 space-y-0.5">
                        <span
                          className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold"
                          style={{ backgroundColor: st.bg, color: st.color }}
                        >
                          {o.status}
                        </span>
                        <div className="text-[11px] font-mono font-semibold" style={{ color: sigColor }}>
                          {o.rxPower || '—'} ({o.signalLabel})
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                      <span className="text-[10px] truncate" style={{ color: 'var(--text-muted)' }}>
                        {o.zone || 'Sin zona'}{o.dni ? ` · DNI ${o.dni}` : ''}
                      </span>
                      <div className="inline-flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          title="Diagnóstico completo"
                          onClick={() => void handleOpenDetail(o)}
                          className="w-7 h-7 rounded-lg border inline-flex items-center justify-center cursor-pointer hover:border-[var(--brand-accent)]"
                          style={{ borderColor: 'var(--border-subtle)' }}
                        >
                          <Activity className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Reiniciar ONU"
                          disabled={actionBusyId !== null}
                          onClick={() => void handleOnuAction(o, 'reboot', 'Reiniciar')}
                          className="w-7 h-7 rounded-lg border inline-flex items-center justify-center cursor-pointer hover:border-amber-500"
                          style={{ borderColor: 'var(--border-subtle)' }}
                        >
                          <RotateCw className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Resincronizar configuración"
                          disabled={actionBusyId !== null}
                          onClick={() => void handleOnuAction(o, 'resync', 'Resincronizar')}
                          className="w-7 h-7 rounded-lg border inline-flex items-center justify-center cursor-pointer hover:border-sky-500"
                          style={{ borderColor: 'var(--border-subtle)' }}
                        >
                          <Zap className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          title={isDisabled ? 'Reactivar ONU' : 'Suspender ONU'}
                          disabled={actionBusyId !== null}
                          onClick={() =>
                            void handleOnuAction(
                              o,
                              isDisabled ? 'enable' : 'disable',
                              isDisabled ? 'Reactivar' : 'Suspender',
                            )
                          }
                          className="w-7 h-7 rounded-lg border inline-flex items-center justify-center cursor-pointer"
                          style={{
                            borderColor: 'var(--border-subtle)',
                            color: isDisabled ? '#059669' : '#dc2626',
                          }}
                        >
                          <Power className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div
              className="rounded-2xl border overflow-hidden"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
            >
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}>
                      <th className="text-left px-3 py-2.5 font-semibold" style={{ color: 'var(--text-muted)' }}>Cliente / DNI</th>
                      <th className="text-left px-3 py-2.5 font-semibold" style={{ color: 'var(--text-muted)' }}>Serial</th>
                      <th className="text-left px-3 py-2.5 font-semibold" style={{ color: 'var(--text-muted)' }}>PON / Zona</th>
                      <th className="text-left px-3 py-2.5 font-semibold" style={{ color: 'var(--text-muted)' }}>Señal (dBm)</th>
                      <th className="text-left px-3 py-2.5 font-semibold" style={{ color: 'var(--text-muted)' }}>Estado</th>
                      <th className="text-right px-3 py-2.5 font-semibold" style={{ color: 'var(--text-muted)' }}>Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredOnus.slice(0, 200).map((o) => {
                      const st = getStatusBadgeStyle(o.status);
                      const sigColor = getSignalColor(o.signalQuality);
                      return (
                        <tr key={o.externalId || o.sn} className="border-b last:border-b-0" style={{ borderColor: 'var(--border-subtle)' }}>
                          <td className="px-3 py-2 font-semibold">{o.name}</td>
                          <td className="px-3 py-2 font-mono">{o.sn}</td>
                          <td className="px-3 py-2">PON {o.board}/{o.port} · {o.zone || '—'}</td>
                          <td className="px-3 py-2 font-mono font-semibold" style={{ color: sigColor }}>
                            {o.rxPower || '—'} ({o.signalLabel})
                          </td>
                          <td className="px-3 py-2">
                            <span
                              className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold"
                              style={{ backgroundColor: st.bg, color: st.color }}
                            >
                              {o.status}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => void handleOpenDetail(o)}
                              className="h-7 px-2 rounded-lg border text-[10px] font-semibold mr-1 cursor-pointer"
                              style={{ borderColor: 'var(--border-subtle)' }}
                            >
                              Ver
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleOnuAction(o, 'reboot', 'Reiniciar')}
                              className="h-7 px-2 rounded-lg border text-[10px] font-semibold cursor-pointer"
                              style={{ borderColor: 'var(--border-subtle)' }}
                            >
                              Reiniciar
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Detail Modal */}
      {detailOnu &&
        createPortal(
          <div
            className="fixed inset-0 z-[1000] flex items-center justify-center p-4 bg-black/55 backdrop-blur-sm"
            onClick={() => setDetailOnu(null)}
          >
            <div
              className="w-full max-w-xl max-h-[85dvh] rounded-3xl border flex flex-col overflow-hidden"
              style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-5 py-4 border-b flex items-center justify-between gap-2" style={{ borderColor: 'var(--border-subtle)' }}>
                <div className="min-w-0">
                  <div className="text-sm font-semibold truncate">{detailOnu.name}</div>
                  <div className="text-[11px] font-mono" style={{ color: 'var(--text-muted)' }}>
                    {detailOnu.sn} · PON {detailOnu.board}/{detailOnu.port}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setDetailOnu(null)}
                  className="w-8 h-8 rounded-full border inline-flex items-center justify-center cursor-pointer"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-5 overflow-auto text-xs space-y-3">
                {loadingDetail ? (
                  <div className="py-8 flex items-center justify-center gap-2" style={{ color: 'var(--text-muted)' }}>
                    <Loader2 className="w-4 h-4 animate-spin" /> Consultando diagnóstico óptico...
                  </div>
                ) : (
                  <OnuDiagnosticView onu={detailOnu} data={detailData} />
                )}
              </div>
            </div>
          </div>,
          document.body,
        )}

      {/* Authorize ONU Modal */}
      {authItem &&
        createPortal(
          <div
            className="fixed inset-0 z-[1000] flex items-center justify-center p-4 bg-black/55 backdrop-blur-sm"
            onClick={() => setAuthItem(null)}
          >
            <div
              className="w-full max-w-lg rounded-3xl border overflow-hidden"
              style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-5 py-4 border-b flex items-center justify-between gap-2" style={{ borderColor: 'var(--border-subtle)' }}>
                <div>
                  <div className="text-sm font-semibold">Autorizar ONU {authItem.sn}</div>
                  <div className="text-[11px] font-mono" style={{ color: 'var(--text-muted)' }}>
                    {authItem.pon_type} · Board {authItem.board} / Port {authItem.port} · {authItem.onu_type_name}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setAuthItem(null)}
                  className="w-8 h-8 rounded-full border inline-flex items-center justify-center cursor-pointer"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={handleSubmitAuthorize} className="p-5 space-y-3 text-xs">
                <div className="space-y-1">
                  <label className="font-semibold">Nombre (recomendado: NOMBRE-DNI) *</label>
                  <input
                    type="text"
                    required
                    value={authForm.name}
                    onChange={(e) => setAuthForm((p) => ({ ...p, name: e.target.value }))}
                    placeholder="Ej: JUAN PEREZ-70400059"
                    className="w-full h-9 px-3 rounded-xl border outline-none"
                    style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="font-semibold">Zona *</label>
                    <input
                      type="text"
                      required
                      list="smartolt-zones"
                      value={authForm.zone}
                      onChange={(e) => setAuthForm((p) => ({ ...p, zone: e.target.value }))}
                      className="w-full h-9 px-3 rounded-xl border outline-none"
                      style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                    />
                    <datalist id="smartolt-zones">
                      {authMeta.zones.map((z) => (
                        <option key={z.id} value={z.name} />
                      ))}
                    </datalist>
                  </div>
                  <div className="space-y-1">
                    <label className="font-semibold">VLAN *</label>
                    <input
                      type="text"
                      required
                      value={authForm.vlan}
                      onChange={(e) => setAuthForm((p) => ({ ...p, vlan: e.target.value }))}
                      className="w-full h-9 px-3 rounded-xl border outline-none font-mono"
                      style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="font-semibold">Modo ONU</label>
                    <select
                      value={authForm.onuMode}
                      onChange={(e) =>
                        setAuthForm((p) => ({ ...p, onuMode: e.target.value as 'Bridging' | 'Routing' }))
                      }
                      className="w-full h-9 px-3 rounded-xl border outline-none"
                      style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                    >
                      <option value="Routing">Routing</option>
                      <option value="Bridging">Bridging</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="font-semibold">Perfil Bajada</label>
                    <input
                      type="text"
                      list="smartolt-profiles"
                      value={authForm.downloadSpeedProfileName}
                      onChange={(e) =>
                        setAuthForm((p) => ({ ...p, downloadSpeedProfileName: e.target.value }))
                      }
                      className="w-full h-9 px-3 rounded-xl border outline-none"
                      style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                    />
                    <datalist id="smartolt-profiles">
                      {authMeta.speedProfiles.map((sp) => (
                        <option key={sp.id} value={sp.name} />
                      ))}
                    </datalist>
                  </div>
                </div>
                <div className="pt-2 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setAuthItem(null)}
                    className="h-9 px-4 rounded-full border font-semibold cursor-pointer"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={authSaving}
                    className="h-9 px-4 rounded-full font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                    style={{ backgroundColor: '#059669' }}
                  >
                    {authSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                    Autorizar ONU
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}

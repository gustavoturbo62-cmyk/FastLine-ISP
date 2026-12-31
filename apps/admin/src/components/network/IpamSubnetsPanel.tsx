import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Network,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldBan,
  Trash2,
} from 'lucide-react';
import type {
  NetworkAccessType,
  NetworkHostItem,
  NetworkHostStatus,
  NetworkInterfaceItem,
  NetworkSubnetItem,
} from '@fastline/shared';
import { apiFetch } from '../../lib/api.js';
import { useToast } from '../../providers/GlobalToastProvider.js';
import { useConfirm } from '../../providers/ConfirmModalProvider.js';
import { GlobalContentModal } from '../GlobalContentModal.js';
import { GlobalInputField } from '../GlobalInputField.js';
import { GlobalNumberField } from '../GlobalNumberField.js';
import { Md3Switch } from '../Md3Switch.js';

interface RouterOption {
  id: string;
  name: string;
  baseUrl: string;
}

interface CidrPreview {
  networkAddress: string;
  broadcastAddress: string;
  mask: string;
  firstHost: string;
  lastHost: string;
  totalAddresses: number;
  usableCount: number;
  gatewayValid: boolean;
}

interface SyncConflict {
  hostId: string;
  ipAddress: string;
  dbStatus: string;
  sources: string[];
  suggestedReason: string;
  macAddress: string | null;
  username: string | null;
}

interface SyncResult {
  scannedRange: string;
  detectedInRouterCount: number;
  matchedAssignedCount: number;
  conflictsCount: number;
  autoExcludedCount: number;
  conflicts: SyncConflict[];
}

const HOST_STATUS_META: Record<
  NetworkHostStatus,
  { label: string; color: string; bg: string }
> = {
  AVAILABLE: {
    label: 'Disponible',
    color: '#059669',
    bg: 'color-mix(in srgb, #059669 14%, transparent)',
  },
  ASSIGNED: {
    label: 'Asignada',
    color: 'var(--brand-accent)',
    bg: 'var(--md3-accent-container)',
  },
  EXCLUDED: {
    label: 'Excluida',
    color: 'var(--brand-danger)',
    bg: 'var(--md3-danger-container)',
  },
  RESERVED: {
    label: 'Reservada',
    color: '#D97706',
    bg: 'color-mix(in srgb, #D97706 16%, transparent)',
  },
};

const EXCLUDE_PRESETS = [
  'Dirección local',
  'Otra interfaz',
  'Usuario manual MikroTik',
  'Equipo de infraestructura',
] as const;

export function IpamSubnetsPanel({
  routers,
  selectedRouterId,
  onSelectRouter,
}: {
  routers: RouterOption[];
  selectedRouterId: string;
  onSelectRouter: (id: string) => void;
}) {
  const { showToast } = useToast();
  const { confirm } = useConfirm();

  const [subnets, setSubnets] = useState<NetworkSubnetItem[]>([]);
  const [interfaces, setInterfaces] = useState<NetworkInterfaceItem[]>([]);
  const [selectedSubnetId, setSelectedSubnetId] = useState('');
  const [loadingSubnets, setLoadingSubnets] = useState(false);

  // Hosts state
  const [hosts, setHosts] = useState<NetworkHostItem[]>([]);
  const [hostStatusFilter, setHostStatusFilter] = useState<'ALL' | NetworkHostStatus>('ALL');
  const [hostSearch, setHostSearch] = useState('');
  const [hostPage, setHostPage] = useState(1);
  const [hostTotalPages, setHostTotalPages] = useState(1);
  const [hostTotal, setHostTotal] = useState(0);
  const [loadingHosts, setLoadingHosts] = useState(false);

  // Create subnet modal
  const [createOpen, setCreateOpen] = useState(false);
  const [accessType, setAccessType] = useState<NetworkAccessType>('PPPOE');
  const [networkId, setNetworkId] = useState('192.168.101.0');
  const [prefix, setPrefix] = useState(24);
  const [includeNetBcast, setIncludeNetBcast] = useState(false);
  const [gatewayIp, setGatewayIp] = useState('');
  const [ifaceId, setIfaceId] = useState('');
  const [vlanId, setVlanId] = useState('');
  const [comment, setComment] = useState('');
  const [autoSyncRouter, setAutoSyncRouter] = useState(false);
  const [preview, setPreview] = useState<CidrPreview | null>(null);
  const [savingSubnet, setSavingSubnet] = useState(false);

  // Edit host modal
  const [editingHost, setEditingHost] = useState<NetworkHostItem | null>(null);
  const [editStatus, setEditStatus] = useState<NetworkHostStatus>('EXCLUDED');
  const [editReason, setEditReason] = useState('');
  const [editMac, setEditMac] = useState('');
  const [editLabel, setEditLabel] = useState('');
  const [savingHost, setSavingHost] = useState(false);

  // Bulk exclude modal
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkFrom, setBulkFrom] = useState('');
  const [bulkTo, setBulkTo] = useState('');
  const [bulkReason, setBulkReason] = useState('Reservado por administrador');
  const [savingBulk, setSavingBulk] = useState(false);

  // Sync modal
  const [syncing, setSyncing] = useState(false);
  const [syncResult, setSyncResult] = useState<SyncResult | null>(null);
  const [syncModalOpen, setSyncModalOpen] = useState(false);

  const loadSubnetsAndInterfaces = useCallback(async () => {
    if (!selectedRouterId) {
      setSubnets([]);
      setInterfaces([]);
      return;
    }
    setLoadingSubnets(true);
    const [subRes, ifRes] = await Promise.all([
      apiFetch<{ subnets: NetworkSubnetItem[] }>(
        `/admin/api/v1/network/subnets?routerId=${encodeURIComponent(selectedRouterId)}`,
      ),
      apiFetch<{ interfaces: NetworkInterfaceItem[] }>(
        `/admin/api/v1/network/routers/${selectedRouterId}/interfaces`,
      ),
    ]);
    if (subRes.ok) {
      setSubnets(subRes.data.subnets);
      setSelectedSubnetId((prev) =>
        subRes.data.subnets.some((s) => s.id === prev) ? prev : subRes.data.subnets[0]?.id || '',
      );
    }
    if (ifRes.ok) setInterfaces(ifRes.data.interfaces);
    setLoadingSubnets(false);
  }, [selectedRouterId]);

  useEffect(() => {
    void loadSubnetsAndInterfaces();
  }, [loadSubnetsAndInterfaces]);

  const loadHosts = useCallback(async () => {
    if (!selectedSubnetId) {
      setHosts([]);
      return;
    }
    setLoadingHosts(true);
    const params = new URLSearchParams({
      page: String(hostPage),
      limit: '50',
    });
    if (hostStatusFilter !== 'ALL') params.set('status', hostStatusFilter);
    if (hostSearch.trim()) params.set('search', hostSearch.trim());
    const res = await apiFetch<{
      hosts: NetworkHostItem[];
      pagination: { page: number; total: number; totalPages: number };
    }>(`/admin/api/v1/network/subnets/${selectedSubnetId}/hosts?${params.toString()}`);
    if (res.ok) {
      setHosts(res.data.hosts);
      setHostTotal(res.data.pagination.total);
      setHostTotalPages(res.data.pagination.totalPages);
    }
    setLoadingHosts(false);
  }, [selectedSubnetId, hostPage, hostStatusFilter, hostSearch]);

  useEffect(() => {
    void loadHosts();
  }, [loadHosts]);

  // Live CIDR preview inside create modal
  useEffect(() => {
    if (!createOpen || !networkId.trim() || prefix < 1 || prefix > 32) {
      setPreview(null);
      return;
    }
    const timer = setTimeout(() => {
      void apiFetch<CidrPreview>('/admin/api/v1/network/subnets/preview', {
        method: 'POST',
        body: JSON.stringify({
          networkId: networkId.trim(),
          prefix: Number(prefix),
          includeNetworkAndBroadcast: includeNetBcast,
          gatewayIp: gatewayIp.trim() || null,
        }),
      }).then((res) => {
        if (res.ok) setPreview(res.data);
        else setPreview(null);
      });
    }, 180);
    return () => clearTimeout(timer);
  }, [createOpen, networkId, prefix, includeNetBcast, gatewayIp]);

  const selectedSubnet = subnets.find((s) => s.id === selectedSubnetId) || null;
  const availableVlans = useMemo(() => {
    const found = interfaces.find((i) => i.id === ifaceId);
    return found?.vlans ?? [];
  }, [interfaces, ifaceId]);

  const routerKpis = useMemo(() => {
    return subnets.reduce(
      (acc, s) => ({
        total: acc.total + s.stats.total,
        available: acc.available + s.stats.available,
        assigned: acc.assigned + s.stats.assigned,
        excluded: acc.excluded + s.stats.excluded,
      }),
      { total: 0, available: 0, assigned: 0, excluded: 0 },
    );
  }, [subnets]);

  async function handleCreateSubnet() {
    if (!selectedRouterId) return;
    setSavingSubnet(true);
    try {
      const res = await apiFetch<NetworkSubnetItem>('/admin/api/v1/network/subnets', {
        method: 'POST',
        body: JSON.stringify({
          routerConnectionId: selectedRouterId,
          accessType,
          networkId: networkId.trim(),
          prefix: Number(prefix),
          includeNetworkAndBroadcast: includeNetBcast,
          gatewayIp: gatewayIp.trim() || null,
          interfaceId: ifaceId || null,
          vlanId: vlanId || null,
          comment: comment.trim() || null,
          autoSyncRouter,
        }),
      });
      if (res.ok) {
        showToast({
          variant: 'success',
          title: 'Subred registrada',
          description: `${res.data.networkId}/${res.data.prefix} (${res.data.stats.total} hosts generados).`,
        });
        setCreateOpen(false);
        setComment('');
        setGatewayIp('');
        await loadSubnetsAndInterfaces();
        setSelectedSubnetId(res.data.id);
        setHostPage(1);
      } else {
        showToast({ variant: 'error', title: 'Error al registrar', description: res.error.message });
      }
    } finally {
      setSavingSubnet(false);
    }
  }

  async function handleDeleteSubnet(sub: NetworkSubnetItem) {
    const ok = await confirm({
      title: `Eliminar subred ${sub.networkId}/${sub.prefix}`,
      description: 'Se eliminarán todos los registros de hosts de esta subred en FASTLINE.',
      confirmLabel: 'Eliminar',
    });
    if (!ok) return;
    const res = await apiFetch(`/admin/api/v1/network/subnets/${sub.id}`, { method: 'DELETE' });
    if (res.ok) {
      showToast({ variant: 'success', title: 'Subred eliminada' });
      void loadSubnetsAndInterfaces();
    } else {
      showToast({ variant: 'error', title: 'No se pudo eliminar', description: res.error.message });
    }
  }

  function openEditHost(h: NetworkHostItem) {
    setEditingHost(h);
    setEditStatus(h.status === 'AVAILABLE' ? 'EXCLUDED' : h.status);
    setEditReason(h.excludeReason || '');
    setEditMac(h.macAddress || '');
    setEditLabel(h.label || '');
  }

  async function handleSaveHost() {
    if (!editingHost) return;
    setSavingHost(true);
    try {
      const res = await apiFetch<NetworkHostItem>(`/admin/api/v1/network/hosts/${editingHost.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: editStatus,
          excludeReason: editStatus === 'AVAILABLE' ? null : editReason.trim() || null,
          macAddress: editMac.trim() || null,
          label: editLabel.trim() || null,
        }),
      });
      if (res.ok) {
        showToast({ variant: 'success', title: `IP ${res.data.ipAddress} actualizada` });
        setEditingHost(null);
        void loadHosts();
        void loadSubnetsAndInterfaces();
      } else {
        showToast({ variant: 'error', title: 'Error', description: res.error.message });
      }
    } finally {
      setSavingHost(false);
    }
  }

  async function handleBulkExclude() {
    if (!selectedSubnetId || !bulkFrom.trim() || !bulkTo.trim()) return;
    setSavingBulk(true);
    try {
      const res = await apiFetch<{ updatedCount: number }>(
        `/admin/api/v1/network/subnets/${selectedSubnetId}/hosts/bulk-exclude`,
        {
          method: 'POST',
          body: JSON.stringify({
            fromIp: bulkFrom.trim(),
            toIp: bulkTo.trim(),
            status: 'EXCLUDED',
            reason: bulkReason.trim() || 'Exclusión masiva',
          }),
        },
      );
      if (res.ok) {
        showToast({
          variant: 'success',
          title: `${res.data.updatedCount} IP(s) excluidas`,
        });
        setBulkOpen(false);
        void loadHosts();
        void loadSubnetsAndInterfaces();
      } else {
        showToast({ variant: 'error', title: 'Error', description: res.error.message });
      }
    } finally {
      setSavingBulk(false);
    }
  }

  async function handleSyncMikrotik(applyExclusions = false) {
    if (!selectedSubnetId) return;
    setSyncing(true);
    try {
      const res = await apiFetch<SyncResult>(
        `/admin/api/v1/network/subnets/${selectedSubnetId}/sync-mikrotik`,
        {
          method: 'POST',
          body: JSON.stringify({ applyDetectedExclusions: applyExclusions }),
        },
      );
      if (res.ok) {
        setSyncResult(res.data);
        setSyncModalOpen(true);
        if (applyExclusions) {
          showToast({
            variant: 'success',
            title: `${res.data.autoExcludedCount} conflicto(s) excluidos automáticamente`,
          });
          void loadHosts();
          void loadSubnetsAndInterfaces();
        }
      } else {
        showToast({ variant: 'error', title: 'Error sincronizando', description: res.error.message });
      }
    } finally {
      setSyncing(false);
    }
  }

  if (routers.length === 0) {
    return (
      <div
        className="rounded-3xl border p-8 text-center text-sm"
        style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)', color: 'var(--text-muted)' }}
      >
        Primero registra un router MikroTik en <strong>Conexiones API</strong> para administrar tus subredes PPPoE y ARP.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div
        className="rounded-3xl border p-4 flex flex-col md:flex-row md:items-center justify-between gap-3"
        style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
      >
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedRouterId}
            onChange={(e) => onSelectRouter(e.target.value)}
            className="ui-select h-10 px-3 rounded-xl border text-sm min-w-[220px]"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-canvas)',
              color: 'var(--text-primary)',
            }}
          >
            {routers.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name} ({r.baseUrl})
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => {
              void loadSubnetsAndInterfaces();
              void loadHosts();
            }}
            className="h-10 w-10 rounded-full border inline-flex items-center justify-center cursor-pointer"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingSubnets ? 'animate-spin' : ''}`} />
          </button>
        </div>

        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="h-10 px-4 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
          style={{ backgroundColor: 'var(--brand-primary)', color: 'var(--brand-primary-foreground)' }}
        >
          <Plus className="w-3.5 h-3.5" />
          Registrar Subred
        </button>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: 'Total IPs', value: routerKpis.total, color: 'var(--text-primary)' },
          { label: 'Disponibles', value: routerKpis.available, color: '#059669' },
          { label: 'Asignadas', value: routerKpis.assigned, color: 'var(--brand-accent)' },
          { label: 'Excluidas', value: routerKpis.excluded, color: 'var(--brand-danger)' },
        ].map((k) => (
          <div
            key={k.label}
            className="rounded-2xl border p-4"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
          >
            <div className="text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
              {k.label}
            </div>
            <div className="text-2xl font-bold tabular-nums mt-0.5" style={{ color: k.color }}>
              {k.value}
            </div>
          </div>
        ))}
      </div>

      {/* Master-Detail: Subredes + Hosts */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Subredes */}
        <div
          className="xl:col-span-4 rounded-3xl border overflow-hidden"
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
        >
          <div
            className="px-5 py-3.5 border-b flex items-center justify-between"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Network className="w-4 h-4" style={{ color: 'var(--brand-accent)' }} />
              Subredes ({subnets.length})
            </div>
          </div>

          {loadingSubnets ? (
            <div className="p-8 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
              Cargando subredes...
            </div>
          ) : subnets.length === 0 ? (
            <div className="p-8 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
              Sin subredes registradas en este router.
            </div>
          ) : (
            <div className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
              {subnets.map((s) => {
                const active = s.id === selectedSubnetId;
                return (
                  <div
                    key={s.id}
                    onClick={() => {
                      setSelectedSubnetId(s.id);
                      setHostPage(1);
                    }}
                    className="p-4 cursor-pointer transition-colors space-y-2"
                    style={{
                      backgroundColor: active
                        ? 'color-mix(in srgb, var(--brand-accent) 8%, transparent)'
                        : 'transparent',
                    }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-sm font-bold">
                            {s.networkId}/{s.prefix}
                          </span>
                          <span
                            className="text-[10px] font-bold px-2 py-0.5 rounded-full"
                            style={{
                              backgroundColor: 'var(--md3-accent-container)',
                              color: 'var(--brand-accent)',
                            }}
                          >
                            {s.accessType}
                          </span>
                        </div>
                        <div className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                          {s.gatewayIp ? `GW ${s.gatewayIp} · ` : ''}
                          {s.vlan ? s.vlan.name : s.interface ? s.interface.name : ''}
                          {s.comment ? ` · ${s.comment}` : ''}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleDeleteSubnet(s);
                        }}
                        className="p-1.5 rounded-lg hover:opacity-80 cursor-pointer"
                        style={{ color: 'var(--brand-danger)' }}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="space-y-1">
                      <div
                        className="h-1.5 w-full rounded-full overflow-hidden"
                        style={{ backgroundColor: 'var(--bg-subtle)' }}
                      >
                        <div
                          className="h-full rounded-full transition-all"
                          style={{
                            width: `${s.stats.usagePct}%`,
                            backgroundColor:
                              s.stats.usagePct > 85 ? 'var(--brand-danger)' : 'var(--brand-accent)',
                          }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[11px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
                        <span>{s.stats.available} libres</span>
                        <span>
                          {s.stats.assigned} asig. · {s.stats.excluded} excl. ({s.stats.usagePct}%)
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Hosts */}
        <div
          className="xl:col-span-8 rounded-3xl border overflow-hidden"
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
        >
          <div
            className="px-5 py-3.5 border-b flex flex-col sm:flex-row sm:items-center justify-between gap-2"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <div className="text-sm font-semibold">
              Hosts {selectedSubnet ? `· ${selectedSubnet.networkId}/${selectedSubnet.prefix}` : ''} ({hostTotal})
            </div>
            {selectedSubnet && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setBulkFrom(selectedSubnet.networkId);
                    setBulkTo('');
                    setBulkOpen(true);
                  }}
                  className="h-8 px-3 rounded-full border text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <ShieldBan className="w-3.5 h-3.5" />
                  Excluir rango
                </button>
                <button
                  type="button"
                  disabled={syncing}
                  onClick={() => void handleSyncMikrotik(false)}
                  className="h-8 px-3 rounded-full text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                  style={{ backgroundColor: 'var(--md3-accent-container)', color: 'var(--brand-accent)' }}
                >
                  {syncing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                  Detectar conflictos MikroTik
                </button>
              </div>
            )}
          </div>

          {selectedSubnet && (
            <div className="p-3.5 border-b flex flex-col sm:flex-row gap-2" style={{ borderColor: 'var(--border-subtle)' }}>
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--text-muted)' }} />
                <input
                  value={hostSearch}
                  onChange={(e) => {
                    setHostSearch(e.target.value);
                    setHostPage(1);
                  }}
                  placeholder="Buscar IP, cliente, PPPoE, MAC o motivo..."
                  className="w-full h-9 pl-9 pr-3 rounded-xl border text-xs"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-canvas)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>
              <div className="flex flex-wrap gap-1">
                {(['ALL', 'AVAILABLE', 'ASSIGNED', 'EXCLUDED', 'RESERVED'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => {
                      setHostStatusFilter(st);
                      setHostPage(1);
                    }}
                    className="h-9 px-3 rounded-xl text-[11px] font-semibold cursor-pointer border"
                    style={{
                      borderColor: hostStatusFilter === st ? 'var(--brand-accent)' : 'var(--border-subtle)',
                      backgroundColor:
                        hostStatusFilter === st ? 'var(--md3-accent-container)' : 'transparent',
                      color: hostStatusFilter === st ? 'var(--brand-accent)' : 'var(--text-muted)',
                    }}
                  >
                    {st === 'ALL' ? 'Todos' : HOST_STATUS_META[st].label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {!selectedSubnet ? (
            <div className="p-10 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
              Selecciona una subred para inspeccionar y excluir direcciones IP.
            </div>
          ) : loadingHosts ? (
            <div className="p-10 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
              Cargando hosts...
            </div>
          ) : hosts.length === 0 ? (
            <div className="p-10 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
              No hay direcciones IP que coincidan con el filtro.
            </div>
          ) : (
            <div className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
              {hosts.map((h) => {
                const meta = HOST_STATUS_META[h.status];
                return (
                  <div key={h.id} className="px-5 py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0 flex items-center gap-3 flex-wrap">
                      <span className="font-mono text-xs font-bold w-32 shrink-0">{h.ipAddress}</span>
                      <span
                        className="text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0"
                        style={{ backgroundColor: meta.bg, color: meta.color }}
                      >
                        {meta.label}
                      </span>
                      {h.isNetworkOrBroadcast && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded border" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}>
                          Net/Bcast
                        </span>
                      )}
                      <span className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>
                        {h.customer?.fullName || h.pppoeUsername || h.excludeReason || h.label || '—'}
                        {h.macAddress ? ` · ${h.macAddress}` : ''}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => openEditHost(h)}
                      className="h-8 px-2.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                      style={{ borderColor: 'var(--border-subtle)' }}
                    >
                      <Pencil className="w-3 h-3" />
                      Editar
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {selectedSubnet && hostTotalPages > 1 && (
            <div
              className="px-5 py-3 border-t flex items-center justify-between text-xs"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <span style={{ color: 'var(--text-muted)' }}>
                Página {hostPage} de {hostTotalPages}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={hostPage <= 1}
                  onClick={() => setHostPage((p) => Math.max(1, p - 1))}
                  className="h-8 px-3 rounded-lg border cursor-pointer disabled:opacity-40"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  Anterior
                </button>
                <button
                  type="button"
                  disabled={hostPage >= hostTotalPages}
                  onClick={() => setHostPage((p) => Math.min(hostTotalPages, p + 1))}
                  className="h-8 px-3 rounded-lg border cursor-pointer disabled:opacity-40"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  Siguiente
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Modal: Registrar Subred */}
      <GlobalContentModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Registrar Subred IPAM"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-2">
            {(['PPPOE', 'ARP', 'STATIC'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setAccessType(t)}
                className="py-2 rounded-xl border text-xs font-semibold cursor-pointer"
                style={{
                  borderColor: accessType === t ? 'var(--brand-accent)' : 'var(--border-subtle)',
                  backgroundColor: accessType === t ? 'var(--md3-accent-container)' : 'transparent',
                  color: accessType === t ? 'var(--brand-accent)' : 'var(--text-muted)',
                }}
              >
                {t}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <GlobalInputField
                label="Network ID"
                value={networkId}
                onChange={setNetworkId}
                placeholder="192.168.101.0"
              />
            </div>
            <GlobalNumberField label="Prefijo (/)" value={prefix} min={20} max={32} onChange={setPrefix} />
          </div>

          {preview && (
            <div
              className="rounded-2xl border p-3 text-xs space-y-1"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
            >
              <div className="flex justify-between">
                <span style={{ color: 'var(--text-muted)' }}>Rango calculado:</span>
                <span className="font-mono font-semibold">
                  {preview.firstHost} – {preview.lastHost}
                </span>
              </div>
              <div className="flex justify-between">
                <span style={{ color: 'var(--text-muted)' }}>Máscara / Broadcast:</span>
                <span className="font-mono">
                  {preview.mask} · {preview.broadcastAddress}
                </span>
              </div>
              <div className="flex justify-between">
                <span style={{ color: 'var(--text-muted)' }}>Hosts disponibles:</span>
                <span className="font-bold" style={{ color: '#059669' }}>
                  {preview.usableCount} IPs
                </span>
              </div>
            </div>
          )}

          {accessType === 'PPPOE' && (
            <div
              className="rounded-2xl border p-3 flex items-center justify-between gap-3"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <div>
                <div className="text-xs font-semibold">Incluir Network ID y Broadcast</div>
                <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Habilita IPs como .0 y .255 como disponibles para clientes PPPoE.
                </div>
              </div>
              <Md3Switch label="Incluir Network ID y Broadcast" checked={includeNetBcast} onChange={setIncludeNetBcast} />
            </div>
          )}

          {accessType === 'ARP' && (
            <div className="space-y-3">
              <GlobalInputField
                label="Puerta de enlace (Gateway)"
                value={gatewayIp}
                onChange={setGatewayIp}
                placeholder="192.168.101.1 (se excluirá automáticamente)"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Interface</label>
                  <select
                    value={ifaceId}
                    onChange={(e) => {
                      setIfaceId(e.target.value);
                      setVlanId('');
                    }}
                    className="ui-select h-10 w-full px-3 rounded-xl border text-xs"
                    style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                  >
                    <option value="">Seleccionar interfaz...</option>
                    {interfaces.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.name} ({i.type})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">VLAN (opcional)</label>
                  <select
                    value={vlanId}
                    onChange={(e) => setVlanId(e.target.value)}
                    className="ui-select h-10 w-full px-3 rounded-xl border text-xs"
                    style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                  >
                    <option value="">Sin VLAN</option>
                    {availableVlans.map((v) => (
                      <option key={v.id} value={v.id}>
                        VLAN {v.vlanId} — {v.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          )}

          <GlobalInputField
            label="Comentario / Proveedor (opcional)"
            value={comment}
            onChange={setComment}
            placeholder="ej. Pool Fibra Zona Norte"
          />

          <div
            className="rounded-2xl border p-3 flex items-center justify-between gap-3"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <div>
              <div className="text-xs font-semibold">Auto-sincronizar con MikroTik</div>
              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Desactivado = Solo IPAM seguro en base de datos.
              </div>
            </div>
            <Md3Switch label="Auto-sincronizar con MikroTik" checked={autoSyncRouter} onChange={setAutoSyncRouter} />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="h-10 px-4 rounded-full border text-xs font-semibold cursor-pointer"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={savingSubnet}
              onClick={() => void handleCreateSubnet()}
              className="h-10 px-5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              style={{ backgroundColor: 'var(--brand-primary)', color: 'var(--brand-primary-foreground)' }}
            >
              {savingSubnet && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Registrar Subred
            </button>
          </div>
        </div>
      </GlobalContentModal>

      {/* Modal: Editar / Excluir Host */}
      <GlobalContentModal
        open={Boolean(editingHost)}
        onClose={() => setEditingHost(null)}
        title={`Editar IP ${editingHost?.ipAddress || ''}`}
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
            {(['AVAILABLE', 'EXCLUDED', 'RESERVED', 'ASSIGNED'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setEditStatus(st)}
                className="py-2 rounded-xl border text-[11px] font-semibold cursor-pointer"
                style={{
                  borderColor: editStatus === st ? HOST_STATUS_META[st].color : 'var(--border-subtle)',
                  backgroundColor: editStatus === st ? HOST_STATUS_META[st].bg : 'transparent',
                  color: editStatus === st ? HOST_STATUS_META[st].color : 'var(--text-muted)',
                }}
              >
                {HOST_STATUS_META[st].label}
              </button>
            ))}
          </div>

          {editStatus !== 'AVAILABLE' && (
            <div className="space-y-2">
              <div className="flex flex-wrap gap-1.5">
                {EXCLUDE_PRESETS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setEditReason(p)}
                    className="text-[11px] px-2.5 py-1 rounded-full border cursor-pointer"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    {p}
                  </button>
                ))}
              </div>
              <GlobalInputField
                label="Motivo de exclusión / reserva"
                value={editReason}
                onChange={setEditReason}
                placeholder="ej. Dirección local o usuario manual MikroTik"
              />
            </div>
          )}

          <GlobalInputField label="MAC (opcional)" value={editMac} onChange={setEditMac} placeholder="AA:BB:CC:DD:EE:FF" />
          <GlobalInputField label="Etiqueta / Nota" value={editLabel} onChange={setEditLabel} />

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditingHost(null)}
              className="h-10 px-4 rounded-full border text-xs font-semibold cursor-pointer"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={savingHost}
              onClick={() => void handleSaveHost()}
              className="h-10 px-5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              style={{ backgroundColor: 'var(--brand-primary)', color: 'var(--brand-primary-foreground)' }}
            >
              {savingHost && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Guardar
            </button>
          </div>
        </div>
      </GlobalContentModal>

      {/* Modal: Exclusión masiva */}
      <GlobalContentModal
        open={bulkOpen}
        onClose={() => setBulkOpen(false)}
        title="Excluir rango de direcciones IP"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <GlobalInputField label="IP Inicial" value={bulkFrom} onChange={setBulkFrom} placeholder="192.168.101.1" />
            <GlobalInputField label="IP Final" value={bulkTo} onChange={setBulkTo} placeholder="192.168.101.10" />
          </div>
          <GlobalInputField label="Motivo" value={bulkReason} onChange={setBulkReason} />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setBulkOpen(false)}
              className="h-10 px-4 rounded-full border text-xs font-semibold cursor-pointer"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={savingBulk}
              onClick={() => void handleBulkExclude()}
              className="h-10 px-5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              style={{ backgroundColor: 'var(--brand-danger)', color: '#fff' }}
            >
              {savingBulk && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Excluir rango
            </button>
          </div>
        </div>
      </GlobalContentModal>

      {/* Modal: Resultado de conflictos MikroTik */}
      <GlobalContentModal
        open={syncModalOpen}
        onClose={() => setSyncModalOpen(false)}
        title="Resultado de sincronización con MikroTik"
      >
        {syncResult && (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl border p-2.5" style={{ borderColor: 'var(--border-subtle)' }}>
                <div className="text-lg font-bold">{syncResult.detectedInRouterCount}</div>
                <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>En MikroTik</div>
              </div>
              <div className="rounded-xl border p-2.5" style={{ borderColor: 'var(--border-subtle)' }}>
                <div className="text-lg font-bold" style={{ color: '#059669' }}>{syncResult.matchedAssignedCount}</div>
                <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>Coinciden</div>
              </div>
              <div className="rounded-xl border p-2.5" style={{ borderColor: 'var(--border-subtle)' }}>
                <div className="text-lg font-bold" style={{ color: '#D97706' }}>{syncResult.conflictsCount}</div>
                <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>Conflictos</div>
              </div>
            </div>

            {syncResult.conflicts.length === 0 ? (
              <div className="flex items-center gap-2 text-xs p-3 rounded-xl" style={{ backgroundColor: 'color-mix(in srgb, #059669 12%, transparent)', color: '#059669' }}>
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                No se detectaron IPs ocupadas en MikroTik que figurasen como libres en FASTLINE.
              </div>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {syncResult.conflicts.map((c) => (
                  <div
                    key={c.hostId}
                    className="p-2.5 rounded-xl border flex items-center justify-between gap-2 text-xs"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" style={{ color: '#D97706' }} />
                      <span className="font-mono font-bold">{c.ipAddress}</span>
                      <span className="truncate" style={{ color: 'var(--text-muted)' }}>{c.suggestedReason}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSyncModalOpen(false)}
                className="h-10 px-4 rounded-full border text-xs font-semibold cursor-pointer"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                Cerrar
              </button>
              {syncResult.conflicts.length > 0 && syncResult.autoExcludedCount === 0 && (
                <button
                  type="button"
                  disabled={syncing}
                  onClick={() => void handleSyncMikrotik(true)}
                  className="h-10 px-5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  style={{ backgroundColor: 'var(--brand-primary)', color: 'var(--brand-primary-foreground)' }}
                >
                  {syncing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Excluir todas automáticamente
                </button>
              )}
            </div>
          </div>
        )}
      </GlobalContentModal>
    </div>
  );
}

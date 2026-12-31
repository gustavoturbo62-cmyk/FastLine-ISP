import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  Cable,
  CheckCircle2,
  Copy,
  Cpu,
  Loader2,
  Network,
  Play,
  Power,
  PowerOff,
  Radio,
  RefreshCw,
  Router,
  Server,
  Settings,
  ShieldAlert,
  Terminal,
  Wifi,
} from 'lucide-react';
import { apiFetch, getAccessToken, isSseSupported } from '../lib/api.js';
import { useAuth } from '../providers/AuthProvider.js';
import { useToast } from '../providers/GlobalToastProvider.js';
import { GlobalTabs, type GlobalTabItem } from '../components/GlobalTabs.js';
import { NetworkConnectionModal } from '../components/NetworkConnectionModal.js';
import { SmartOltPanel } from '../components/SmartOltPanel.js';
import { GlobalInputField } from '../components/GlobalInputField.js';
import { MikroTikScriptModal } from '../components/network/MikroTikScriptModal.js';
import { InterfacesVlanPanel } from '../components/network/InterfacesVlanPanel.js';
import { IpamSubnetsPanel } from '../components/network/IpamSubnetsPanel.js';
import { SuspensionPolicyModal } from '../components/network/SuspensionPolicyModal.js';

type NetTab = 'mikrotik' | 'interfaces' | 'ipam' | 'smartolt' | 'events';

interface NetDevice {
  id: string;
  slug: string;
  name: string;
  provider: string;
  baseUrl: string;
  isActive: boolean;
  lastCheckAt: string | null;
  lastStatus: string;
}

interface LiveEvent {
  id: string;
  source: 'smartolt' | 'mikrotik';
  type: string;
  title: string;
  details: string;
  severity: 'info' | 'warning' | 'danger' | 'success';
  at: string;
}

const ROUTEROS_COMMANDS = [
  { cmd: '/ppp/active/print', label: 'PPPoE Activos' },
  { cmd: '/ppp/secret/print', label: 'PPPoE Secrets' },
  { cmd: '/interface/print', label: 'Interfaces' },
  { cmd: '/queue/simple/print', label: 'Colas Simple' },
  { cmd: '/ip/address/print', label: 'Direcciones IP' },
  { cmd: '/ip/arp/print', label: 'Tabla ARP' },
  { cmd: '/system/resource/print', label: 'Recursos CPU/RAM' },
];

export function NetworkPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { showToast } = useToast();

  const [tab, setTab] = useState<NetTab>('mikrotik');
  const [mikrotiks, setMikrotiks] = useState<NetDevice[]>([]);
  const [smartolts, setSmartolts] = useState<NetDevice[]>([]);
  const [events, setEvents] = useState<LiveEvent[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedMkId, setSelectedMkId] = useState('');
  const [mkCommand, setMkCommand] = useState('/ppp/active/print');
  const [mkRows, setMkRows] = useState<Array<Record<string, string>>>([]);
  const [mkBusy, setMkBusy] = useState(false);
  const [mkTestInfo, setMkTestInfo] = useState<Record<string, any> | null>(null);
  const [pppoeUser, setPppoeUser] = useState('');
  const [scriptOpen, setScriptOpen] = useState(false);
  const [connModalOpen, setConnModalOpen] = useState(false);
  const [suspensionOpen, setSuspensionOpen] = useState(false);

  const [selectedOltId, setSelectedOltId] = useState('');
  const [oltBusy, setOltBusy] = useState(false);
  const [oltList, setOltList] = useState<any[]>([]);
  const [onuOverview, setOnuOverview] = useState<{
    stats: { total: number; online: number; los: number; powerFail: number; offline: number; criticalSignal: number };
    onus: any[];
  } | null>(null);
  const [unconfigured, setUnconfigured] = useState<any[]>([]);

  const loadDevices = useCallback(async () => {
    setLoading(true);
    const [devRes, evRes] = await Promise.all([
      apiFetch<{ mikrotik: NetDevice[]; smartolt: NetDevice[] }>('/admin/api/v1/network/devices'),
      apiFetch<{ events: LiveEvent[] }>('/admin/api/v1/network/events'),
    ]);
    if (devRes.ok) {
      setMikrotiks(devRes.data.mikrotik);
      setSmartolts(devRes.data.smartolt);
      setSelectedMkId((prev) => prev || devRes.data.mikrotik[0]?.id || '');
      setSelectedOltId((prev) => prev || devRes.data.smartolt[0]?.id || '');
    }
    if (evRes.ok) setEvents(evRes.data.events);
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadDevices();
  }, [loadDevices]);

  // SSE stream on VPS; skipped on cPanel/LiteSpeed HTTP/1.1 to prevent connection exhaustion
  useEffect(() => {
    let closed = false;
    let sseEnabled = false;
    let es: EventSource | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;

    const onEv = (e: MessageEvent) => {
      try {
        const parsed = JSON.parse(e.data) as LiveEvent;
        setEvents((prev) => [parsed, ...prev].slice(0, 50));
      } catch {
        // ignore
      }
    };

    const cleanupStream = () => {
      if (retryTimer) {
        clearTimeout(retryTimer);
        retryTimer = null;
      }
      if (es) {
        es.removeEventListener('network-event', onEv);
        es.close();
        es = null;
      }
    };

    const connect = () => {
      if (!sseEnabled || closed || document.visibilityState === 'hidden') return;
      const token = getAccessToken();
      if (!token) return;
      cleanupStream();
      es = new EventSource(`/admin/api/v1/network/stream?token=${encodeURIComponent(token)}`);
      es.addEventListener('connected', () => {
        attempt = 0;
      });
      es.addEventListener('network-event', onEv);
      es.onerror = () => {
        const permanentlyClosed = es?.readyState === EventSource.CLOSED;
        cleanupStream();
        if (permanentlyClosed || closed || attempt >= 5) return;
        const delay = Math.min(30_000, 3_000 * 2 ** attempt);
        attempt += 1;
        retryTimer = setTimeout(connect, delay);
      };
    };

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') cleanupStream();
      else {
        attempt = 0;
        connect();
      }
    };

    void isSseSupported().then((supported) => {
      if (closed) return;
      sseEnabled = supported;
      if (supported) connect();
    });

    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      closed = true;
      document.removeEventListener('visibilitychange', onVisibility);
      cleanupStream();
    };
  }, []);

  async function handleTestMk() {
    if (!selectedMkId) return;
    setMkBusy(true);
    try {
      const res = await apiFetch<any>(`/admin/api/v1/network/mikrotik/${selectedMkId}/test`, { method: 'POST' });
      if (res.ok) {
        setMkTestInfo(res.data);
        showToast({
          variant: res.data.success ? 'success' : 'error',
          title: res.data.success ? 'MikroTik en línea' : 'Sin conexión',
          description: res.data.message,
        });
        void loadDevices();
      } else {
        showToast({ variant: 'error', title: 'Error', description: res.error.message });
      }
    } finally {
      setMkBusy(false);
    }
  }

  async function handleRunMkQuery(cmd = mkCommand) {
    if (!selectedMkId) return;
    setMkCommand(cmd);
    setMkBusy(true);
    try {
      const res = await apiFetch<{ rows: Array<Record<string, string>>; count: number }>(
        `/admin/api/v1/network/mikrotik/${selectedMkId}/query`,
        {
          method: 'POST',
          body: JSON.stringify({ command: cmd }),
        },
      );
      if (res.ok) {
        setMkRows(res.data.rows);
        showToast({ variant: 'success', title: `${res.data.count} registro(s) obtenidos` });
      } else {
        setMkRows([]);
        showToast({ variant: 'error', title: 'Error RouterOS', description: res.error.message });
      }
    } finally {
      setMkBusy(false);
    }
  }

  async function handlePppoeAction(action: 'suspend' | 'reactivate') {
    if (!selectedMkId || !pppoeUser.trim()) return;
    setMkBusy(true);
    try {
      const res = await apiFetch<{ message: string }>(
        `/admin/api/v1/network/mikrotik/${selectedMkId}/pppoe/${action}`,
        {
          method: 'POST',
          body: JSON.stringify({ username: pppoeUser.trim() }),
        },
      );
      if (res.ok) {
        showToast({ variant: 'success', title: res.data.message });
      } else {
        showToast({ variant: 'error', title: 'Error PPPoE', description: res.error.message });
      }
    } finally {
      setMkBusy(false);
    }
  }

  async function handleTestSmartOlt() {
    if (!selectedOltId) return;
    setOltBusy(true);
    try {
      const res = await apiFetch<any>(`/admin/api/v1/network/smartolt/${selectedOltId}/test`, { method: 'POST' });
      if (res.ok) {
        setOltList(res.data.olts || []);
        showToast({ variant: 'success', title: 'SmartOLT conectado', description: res.data.message });
        void loadDevices();
      } else {
        showToast({ variant: 'error', title: 'Error SmartOLT', description: res.error.message });
      }
    } finally {
      setOltBusy(false);
    }
  }

  async function handleLoadOnus() {
    if (!selectedOltId) return;
    setOltBusy(true);
    try {
      const [onusRes, uncfgRes] = await Promise.all([
        apiFetch<any>(`/admin/api/v1/network/smartolt/${selectedOltId}/onus`),
        apiFetch<{ onus: any[] }>(`/admin/api/v1/network/smartolt/${selectedOltId}/unconfigured`),
      ]);
      if (onusRes.ok) setOnuOverview(onusRes.data);
      else showToast({ variant: 'error', title: 'Error ONUs', description: onusRes.error.message });
      if (uncfgRes.ok) setUnconfigured(uncfgRes.data.onus || []);
    } finally {
      setOltBusy(false);
    }
  }

  const TABS: ReadonlyArray<GlobalTabItem<NetTab>> = useMemo(
    () => [
      { id: 'mikrotik', label: 'MikroTik', icon: Router, badge: mikrotiks.length },
      { id: 'interfaces', label: 'Interfaces / VLAN', icon: Cable },
      { id: 'ipam', label: 'Subredes / IPAM', icon: Network },
      { id: 'smartolt', label: 'SmartOLT', icon: Server, badge: smartolts.length },
      { id: 'events', label: 'Eventos en vivo', icon: Radio, badge: events.length || undefined },
    ],
    [mikrotiks.length, smartolts.length, events.length],
  );

  const mkColumns = useMemo(() => {
    if (mkRows.length === 0) return [];
    const keys = new Set<string>();
    mkRows.slice(0, 10).forEach((r) => Object.keys(r).forEach((k) => k !== '.id' && keys.add(k)));
    return Array.from(keys).slice(0, 7);
  }, [mkRows]);

  const webhookUrl = `${window.location.origin}/admin/api/v1/network/smartolt/webhook/${user?.activeTenant?.slug || 'default'}`;

  return (
    <div className="space-y-5 min-w-0">
      {/* Tabs + Actions */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <GlobalTabs tabs={TABS} activeTab={tab} onChange={setTab} />
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setSuspensionOpen(true)}
            className="h-10 px-4 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            Corte / QoS
          </button>
          <button
            type="button"
            onClick={() => setScriptOpen(true)}
            className="h-10 px-4 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
          >
            <Terminal className="w-3.5 h-3.5" />
            Script Winbox
          </button>
          <button
            type="button"
            onClick={() => setConnModalOpen(true)}
            className="h-10 px-4 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            style={{
              backgroundColor: 'var(--brand-primary)',
              color: 'var(--brand-primary-foreground)',
            }}
          >
            <Settings className="w-3.5 h-3.5" />
            Conexiones API
          </button>
        </div>
      </div>

      {/* TAB: MIKROTIK */}
      {tab === 'mikrotik' && (
        <div className="space-y-4">
          {loading ? (
            <div className="text-sm py-8 text-center" style={{ color: 'var(--text-muted)' }}>
              Cargando equipos MikroTik...
            </div>
          ) : mikrotiks.length === 0 ? (
            <div
              className="rounded-3xl border p-8 text-center space-y-2"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
            >
              <div className="text-sm font-semibold">No hay routers MikroTik configurados</div>
              <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Agrega una conexión con slug o nombre "MikroTik" en <strong>Configuración → Conexiones API</strong> (URL: <code>IP:8728</code>, API Key: <code>usuario:clave</code>).
              </div>
            </div>
          ) : (
            <>
              <div
                className="rounded-3xl border p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
              >
                <div className="flex flex-wrap items-center gap-2 flex-1">
                  <select
                    value={selectedMkId}
                    onChange={(e) => setSelectedMkId(e.target.value)}
                    className="ui-select h-10 px-3 rounded-xl border text-sm min-w-[220px]"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-canvas)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    {mikrotiks.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} ({m.baseUrl})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={mkBusy}
                    onClick={() => void handleTestMk()}
                    className="h-10 px-4 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    {mkBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                    Probar enlace
                  </button>
                </div>

                {/* Corte / Reactivación rápida PPPoE */}
                <div className="flex flex-wrap items-center gap-2">
                  <div className="w-48">
                    <GlobalInputField
                      label=""
                      value={pppoeUser}
                      onChange={setPppoeUser}
                      placeholder="Usuario PPPoE..."
                    />
                  </div>
                  <button
                    type="button"
                    disabled={mkBusy || !pppoeUser.trim()}
                    onClick={() => void handlePppoeAction('suspend')}
                    className="h-10 px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    style={{ backgroundColor: 'var(--md3-danger-container)', color: 'var(--brand-danger)' }}
                  >
                    <PowerOff className="w-3.5 h-3.5" />
                    Cortar
                  </button>
                  <button
                    type="button"
                    disabled={mkBusy || !pppoeUser.trim()}
                    onClick={() => void handlePppoeAction('reactivate')}
                    className="h-10 px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    style={{
                      backgroundColor: 'color-mix(in srgb, #059669 14%, transparent)',
                      color: '#059669',
                    }}
                  >
                    <Power className="w-3.5 h-3.5" />
                    Reactivar
                  </button>
                </div>
              </div>

              {mkTestInfo?.details && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {[
                    { label: 'Identidad', value: mkTestInfo.details.identity || '—' },
                    { label: 'Modelo / RouterOS', value: `${mkTestInfo.details.boardName || ''} ${mkTestInfo.details.version || ''}`.trim() || '—' },
                    { label: 'CPU / RAM', value: `${mkTestInfo.details.cpuLoad ?? 0}% · ${mkTestInfo.details.usedMemPct ?? 0}%` },
                    { label: 'Uptime', value: mkTestInfo.details.uptime || '—' },
                  ].map((d) => (
                    <div
                      key={d.label}
                      className="rounded-2xl border p-3"
                      style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
                    >
                      <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        {d.label}
                      </div>
                      <div className="text-sm font-semibold tabular-nums truncate mt-0.5">{d.value}</div>
                    </div>
                  ))}
                </div>
              )}

              {/* Comandos RouterOS */}
              <div className="flex flex-wrap gap-2">
                {ROUTEROS_COMMANDS.map((c) => (
                  <button
                    key={c.cmd}
                    type="button"
                    disabled={mkBusy}
                    onClick={() => void handleRunMkQuery(c.cmd)}
                    className="h-9 px-3.5 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    style={{
                      borderColor: mkCommand === c.cmd ? 'var(--brand-accent)' : 'var(--border-subtle)',
                      backgroundColor: mkCommand === c.cmd ? 'var(--md3-accent-container)' : 'var(--bg-surface)',
                      color: mkCommand === c.cmd ? 'var(--brand-accent)' : 'var(--text-primary)',
                    }}
                  >
                    <Play className="w-3 h-3" />
                    {c.label}
                  </button>
                ))}
              </div>

              {mkRows.length > 0 && (
                <div
                  className="rounded-2xl border overflow-hidden"
                  style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
                >
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}>
                          {mkColumns.map((col) => (
                            <th key={col} className="text-left px-3 py-2.5 font-semibold" style={{ color: 'var(--text-muted)' }}>
                              {col}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {mkRows.slice(0, 100).map((row, idx) => (
                          <tr key={idx} className="border-b last:border-b-0" style={{ borderColor: 'var(--border-subtle)' }}>
                            {mkColumns.map((col) => (
                              <td key={col} className="px-3 py-2 font-mono whitespace-nowrap">
                                {row[col] || '—'}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* TAB: INTERFACES & VLAN */}
      {tab === 'interfaces' && (
        <InterfacesVlanPanel
          routers={mikrotiks}
          selectedRouterId={selectedMkId}
          onSelectRouter={setSelectedMkId}
        />
      )}

      {/* TAB: SUBNETS & IPAM */}
      {tab === 'ipam' && (
        <IpamSubnetsPanel
          routers={mikrotiks}
          selectedRouterId={selectedMkId}
          onSelectRouter={setSelectedMkId}
        />
      )}

      {/* TAB: SMARTOLT */}
      {tab === 'smartolt' && (
        <SmartOltPanel
          smartolts={smartolts}
          selectedOltId={selectedOltId}
          onSelectOltId={setSelectedOltId}
          onOpenConnectModal={() => setConnModalOpen(true)}
          onReloadDevices={() => void loadDevices()}
        />
      )}

      {/* TAB: LIVE EVENTS */}
      {tab === 'events' && (
        <div className="space-y-4">
          <div
            className="rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
          >
            <div className="min-w-0">
              <div className="text-xs font-semibold">Webhook público de SmartOLT</div>
              <div className="text-xs font-mono truncate mt-0.5" style={{ color: 'var(--text-muted)' }}>
                {webhookUrl}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard.writeText(webhookUrl);
                showToast({ variant: 'success', title: 'URL de webhook copiada' });
              }}
              className="h-9 px-3.5 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <Copy className="w-3.5 h-3.5" />
              Copiar URL
            </button>
          </div>

          {events.length === 0 ? (
            <div
              className="rounded-3xl border p-8 text-center text-sm"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-surface)',
                color: 'var(--text-muted)',
              }}
            >
              Esperando eventos en tiempo real de SmartOLT / MikroTik...
            </div>
          ) : (
            <div className="space-y-2">
              {events.map((ev) => (
                <div
                  key={ev.id}
                  className="rounded-2xl border p-3.5 flex items-start justify-between gap-3"
                  style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold">{ev.title}</div>
                    <div className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                      {ev.details}
                    </div>
                  </div>
                  <span className="text-[11px] tabular-nums shrink-0" style={{ color: 'var(--text-muted)' }}>
                    {new Date(ev.at).toLocaleTimeString('es-PE')}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <SuspensionPolicyModal
        open={suspensionOpen}
        onClose={() => setSuspensionOpen(false)}
        selectedRouterId={selectedMkId}
      />
      <MikroTikScriptModal open={scriptOpen} onClose={() => setScriptOpen(false)} />
      <NetworkConnectionModal
        open={connModalOpen}
        initialKind={tab === 'smartolt' ? 'smartolt' : 'mikrotik'}
        onClose={() => setConnModalOpen(false)}
        onCreated={(createdKind) => {
          setTab(createdKind);
          void loadDevices();
        }}
      />
    </div>
  );
}

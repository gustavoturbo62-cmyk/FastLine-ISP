import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  CheckCircle2,
  Copy,
  Cpu,
  Loader2,
  Play,
  Power,
  PowerOff,
  Radio,
  RefreshCw,
  Router,
  Server,
  Settings,
  Terminal,
  Wifi,
} from 'lucide-react';
import { apiFetch, getAccessToken } from '../lib/api.js';
import { useAuth } from '../providers/AuthProvider.js';
import { useToast } from '../providers/GlobalToastProvider.js';
import { GlobalTabs, type GlobalTabItem } from '../components/GlobalTabs.js';
import { GlobalInputField } from '../components/GlobalInputField.js';
import { MikroTikScriptModal } from '../components/network/MikroTikScriptModal.js';

type NetTab = 'mikrotik' | 'smartolt' | 'events';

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

  // SSE stream
  useEffect(() => {
    const token = getAccessToken();
    if (!token) return;
    const es = new EventSource(`/admin/api/v1/network/stream?token=${encodeURIComponent(token)}`);
    const onEv = (e: MessageEvent) => {
      try {
        const parsed = JSON.parse(e.data) as LiveEvent;
        setEvents((prev) => [parsed, ...prev].slice(0, 50));
      } catch {
        // ignore
      }
    };
    es.addEventListener('network-event', onEv);
    return () => {
      es.removeEventListener('network-event', onEv);
      es.close();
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
      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          {
            label: 'Routers MikroTik',
            value: String(mikrotiks.length),
            sub: 'Configurados en Conexiones API',
            icon: Router,
            color: 'var(--brand-accent)',
          },
          {
            label: 'Nodos SmartOLT',
            value: String(smartolts.length),
            sub: 'OLTs y monitoreo PON',
            icon: Server,
            color: '#7c3aed',
          },
          {
            label: 'ONUs Monitoreadas',
            value: onuOverview ? String(onuOverview.stats.total) : '—',
            sub: onuOverview ? `${onuOverview.stats.online} online · ${onuOverview.stats.los} LOS` : 'Consulta en pestaña SmartOLT',
            icon: Wifi,
            color: '#059669',
          },
          {
            label: 'Eventos en vivo',
            value: String(events.length),
            sub: 'Alertas webhook / SSE',
            icon: Activity,
            color: '#d97706',
          },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="rounded-2xl border p-4 flex items-start justify-between gap-3 min-w-0"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
          >
            <div className="min-w-0">
              <div className="text-xs font-medium truncate" style={{ color: 'var(--text-muted)' }}>
                {kpi.label}
              </div>
              <div className="text-xl font-bold tabular-nums mt-1 truncate">{kpi.value}</div>
              <div className="text-[11px] truncate mt-0.5" style={{ color: 'var(--text-muted)' }}>
                {kpi.sub}
              </div>
            </div>
            <div
              className="w-10 h-10 rounded-2xl flex items-center justify-center shrink-0"
              style={{
                backgroundColor: `color-mix(in srgb, ${kpi.color} 14%, transparent)`,
                color: kpi.color,
              }}
            >
              <kpi.icon className="w-5 h-5" />
            </div>
          </div>
        ))}
      </div>

      {/* Tabs + Actions */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <GlobalTabs tabs={TABS} activeTab={tab} onChange={setTab} />
        <div className="flex items-center gap-2 shrink-0">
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
            onClick={() => navigate('/settings')}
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

      {/* TAB: SMARTOLT */}
      {tab === 'smartolt' && (
        <div className="space-y-4">
          {smartolts.length === 0 ? (
            <div
              className="rounded-3xl border p-8 text-center space-y-2"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
            >
              <div className="text-sm font-semibold">No hay conexiones SmartOLT configuradas</div>
              <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Agrega una conexión con nombre "SmartOLT" en <strong>Configuración → Conexiones API</strong> con tu subdominio y X-Token.
              </div>
            </div>
          ) : (
            <>
              <div
                className="rounded-3xl border p-4 flex flex-wrap items-center gap-2"
                style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
              >
                <select
                  value={selectedOltId}
                  onChange={(e) => setSelectedOltId(e.target.value)}
                  className="ui-select h-10 px-3 rounded-xl border text-sm min-w-[220px]"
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
                  disabled={oltBusy}
                  onClick={() => void handleTestSmartOlt()}
                  className="h-10 px-4 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  {oltBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Cpu className="w-3.5 h-3.5" />}
                  Listar OLTs
                </button>
                <button
                  type="button"
                  disabled={oltBusy}
                  onClick={() => void handleLoadOnus()}
                  className="h-10 px-4 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  style={{
                    backgroundColor: 'var(--brand-primary)',
                    color: 'var(--brand-primary-foreground)',
                  }}
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${oltBusy ? 'animate-spin' : ''}`} />
                  Cargar ONUs y señales
                </button>
              </div>

              {oltList.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {oltList.map((o) => (
                    <div
                      key={o.id}
                      className="rounded-2xl border p-4 space-y-1"
                      style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
                    >
                      <div className="text-sm font-semibold">{o.name}</div>
                      <div className="text-xs font-mono" style={{ color: 'var(--text-muted)' }}>
                        IP: {o.ip || '—'} · {o.hardware_version || 'OLT'}
                      </div>
                      <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                        Uptime: {o.uptime || '—'} · Temp: {o.env_temp || '—'}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {unconfigured.length > 0 && (
                <div
                  className="rounded-2xl border p-4 space-y-2"
                  style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
                >
                  <div className="text-xs font-semibold">ONUs sin autorizar ({unconfigured.length})</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {unconfigured.map((u, idx) => (
                      <div
                        key={idx}
                        className="rounded-xl border p-2.5 text-xs"
                        style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                      >
                        <div className="font-mono font-semibold">{u.sn}</div>
                        <div style={{ color: 'var(--text-muted)' }}>
                          {u.pon_type} · Board {u.board}/Port {u.port} · {u.onu_type_name}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {onuOverview && (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
                  {onuOverview.onus.slice(0, 60).map((o, idx) => (
                    <div
                      key={idx}
                      className="rounded-2xl border p-3 flex items-center justify-between gap-2"
                      style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate">{o.name}</div>
                        <div className="text-[11px] font-mono truncate" style={{ color: 'var(--text-muted)' }}>
                          {o.sn} · PON {o.board}/{o.port}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-[11px] font-semibold">{o.status}</div>
                        <div className="text-[11px] font-mono" style={{ color: 'var(--text-muted)' }}>
                          {o.rxPower || '—'} ({o.signalLabel})
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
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

      <MikroTikScriptModal open={scriptOpen} onClose={() => setScriptOpen(false)} />
    </div>
  );
}

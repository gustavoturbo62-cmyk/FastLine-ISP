import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Cable,
  GitBranch,
  Link2,
  Loader2,
  Plus,
  Trash2,
  UserCheck,
  X,
  Zap,
} from 'lucide-react';
import {
  FTTH_NODE_TYPE_COLORS,
  FTTH_NODE_TYPE_LABELS,
  FTTH_PORT_STATUSES,
  FTTH_PORT_STATUS_LABELS,
  FTTH_SPLITTER_SPECS,
  FTTH_SPLITTER_TYPES,
  getFiberColor,
  getOpticalQuality,
  getTubeColor,
  getTubeNumber,
  parseOpticalPowerDbm,
  type FtthCustomerSummary,
  type FtthNodeDetailDto,
  type FtthPortDto,
  type FtthPortStatus,
  type FtthSpliceEndpointKind,
  type FtthSplitterType,
  type FtthTraceResult,
} from '@fastline/shared';
import { apiFetch } from '../../lib/api.js';
import { useToast } from '../../providers/GlobalToastProvider.js';

type TabKey = 'ports' | 'splitters' | 'splices' | 'trace';

const PORT_STATUS_COLORS: Record<FtthPortStatus, string> = {
  FREE: '#10b981',
  OCCUPIED: '#2563eb',
  RESERVED: '#f59e0b',
  FAULT: '#ef4444',
};

interface BoxDiagramModalProps {
  nodeId: string | null;
  onClose: () => void;
  onUpdated: () => void;
  onHighlightTrace?: (trace: FtthTraceResult | null) => void;
}

export function BoxDiagramModal({
  nodeId,
  onClose,
  onUpdated,
  onHighlightTrace,
}: BoxDiagramModalProps) {
  const { showToast: rawToast } = useToast();
  const showToast = useCallback(
    (title: string, variant: 'success' | 'error' | 'info' | 'warning' = 'info') =>
      rawToast({ variant: variant === 'warning' ? 'info' : variant, title }),
    [rawToast],
  );
  const [tab, setTab] = useState<TabKey>('ports');
  const [loading, setLoading] = useState(false);
  const [detail, setDetail] = useState<FtthNodeDetailDto | null>(null);
  const [customers, setCustomers] = useState<FtthCustomerSummary[]>([]);
  const [trace, setTrace] = useState<FtthTraceResult | null>(null);
  const [traceLoading, setTraceLoading] = useState(false);

  // Port editor state
  const [editingPortId, setEditingPortId] = useState<string | null>(null);
  const [portStatus, setPortStatus] = useState<FtthPortStatus>('FREE');
  const [portCustomerId, setPortCustomerId] = useState('');
  const [portPower, setPortPower] = useState('');
  const [portNotes, setPortNotes] = useState('');
  const [savingPort, setSavingPort] = useState(false);

  // Splitter form
  const [splitterName, setSplitterName] = useState('SPL-1');
  const [splitterType, setSplitterType] = useState<FtthSplitterType>('BALANCED_1_8');
  const [autoCreatePorts, setAutoCreatePorts] = useState(true);
  const [addingSplitter, setAddingSplitter] = useState(false);

  // Splice interactive selection
  const [spliceSource, setSpliceSource] = useState<{
    kind: FtthSpliceEndpointKind;
    ref: string;
    label: string;
  } | null>(null);
  const [spliceTarget, setSpliceTarget] = useState<{
    kind: FtthSpliceEndpointKind;
    ref: string;
    label: string;
  } | null>(null);
  const [spliceLossDb, setSpliceLossDb] = useState('0.1');

  const loadDetail = useCallback(async () => {
    if (!nodeId) return;
    setLoading(true);
    const res = await apiFetch<FtthNodeDetailDto>(`/admin/api/v1/ftth/nodes/${nodeId}`);
    if (res.ok && res.data) {
      setDetail(res.data);
      const nextIdx = res.data.splitters.length + 1;
      setSplitterName(`SPL-${nextIdx}`);
    } else {
      showToast('No se pudo cargar el detalle de la caja', 'error');
    }
    setLoading(false);
  }, [nodeId, showToast]);

  const loadCustomers = useCallback(async () => {
    const res = await apiFetch<{ items?: FtthCustomerSummary[] } | FtthCustomerSummary[]>(
      '/admin/api/v1/customers?limit=200',
    );
    if (res.ok && res.data) {
      const list = Array.isArray(res.data) ? res.data : res.data.items ?? [];
      setCustomers(list);
    }
  }, []);

  const loadTrace = useCallback(async () => {
    if (!nodeId) return;
    setTraceLoading(true);
    const res = await apiFetch<FtthTraceResult>(`/admin/api/v1/ftth/nodes/${nodeId}/trace`);
    if (res.ok && res.data) {
      setTrace(res.data);
      onHighlightTrace?.(res.data);
    }
    setTraceLoading(false);
  }, [nodeId, onHighlightTrace]);

  useEffect(() => {
    if (nodeId) {
      void loadDetail();
      void loadCustomers();
      setTrace(null);
      setEditingPortId(null);
      setSpliceSource(null);
      setSpliceTarget(null);
    }
  }, [nodeId, loadDetail, loadCustomers]);

  useEffect(() => {
    if (tab === 'trace' && nodeId && !trace && !traceLoading) {
      void loadTrace();
    }
  }, [tab, nodeId, trace, traceLoading, loadTrace]);

  if (!nodeId) return null;

  function openPortEditor(port: FtthPortDto) {
    setEditingPortId(port.id);
    setPortStatus(port.status);
    setPortCustomerId(port.customerId ?? '');
    setPortPower(port.measuredPowerDbm !== null ? String(port.measuredPowerDbm) : '');
    setPortNotes(port.notes ?? '');
  }

  async function handleSavePort() {
    if (!editingPortId) return;
    setSavingPort(true);
    const res = await apiFetch<FtthPortDto>(`/admin/api/v1/ftth/ports/${editingPortId}`, {
      method: 'PATCH',
      body: JSON.stringify({
        status: portStatus,
        customerId: portCustomerId || null,
        measuredPowerDbm: portPower.trim() ? Number(portPower) : null,
        notes: portNotes || null,
      }),
    });
    setSavingPort(false);
    if (res.ok) {
      showToast('Puerto actualizado', 'success');
      setEditingPortId(null);
      await loadDetail();
      onUpdated();
    } else {
      showToast(!res.ok ? res.error.message : 'Error al guardar puerto', 'error');
    }
  }

  async function handleBatchAddPorts(count: number) {
    if (!detail) return;
    const res = await apiFetch(`/admin/api/v1/ftth/nodes/${detail.id}/ports/batch`, {
      method: 'POST',
      body: JSON.stringify({ count, prefix: detail.type === 'POP' ? 'PON ' : 'P' }),
    });
    if (res.ok) {
      showToast(`${count} puertos agregados`, 'success');
      await loadDetail();
      onUpdated();
    } else {
      showToast(!res.ok ? res.error.message : 'Error al crear puertos', 'error');
    }
  }

  async function handleAddSplitter() {
    if (!detail || !splitterName.trim()) return;
    setAddingSplitter(true);
    const res = await apiFetch(`/admin/api/v1/ftth/nodes/${detail.id}/splitters`, {
      method: 'POST',
      body: JSON.stringify({
        name: splitterName.trim(),
        type: splitterType,
        createPortsFromOutputs: autoCreatePorts,
      }),
    });
    setAddingSplitter(false);
    if (res.ok) {
      showToast('Splitter agregado', 'success');
      await loadDetail();
      onUpdated();
    } else {
      showToast(!res.ok ? res.error.message : 'Error al crear splitter', 'error');
    }
  }

  async function handleDeleteSplitter(id: string) {
    const res = await apiFetch(`/admin/api/v1/ftth/splitters/${id}`, { method: 'DELETE' });
    if (res.ok) {
      showToast('Splitter eliminado', 'success');
      await loadDetail();
      onUpdated();
    }
  }

  async function handleCreateSplice() {
    if (!detail || !spliceSource || !spliceTarget) return;
    const loss = Number.parseFloat(spliceLossDb);
    const res = await apiFetch(`/admin/api/v1/ftth/nodes/${detail.id}/splices`, {
      method: 'POST',
      body: JSON.stringify({
        sourceKind: spliceSource.kind,
        sourceRef: spliceSource.ref,
        targetKind: spliceTarget.kind,
        targetRef: spliceTarget.ref,
        lossDb: Number.isFinite(loss) ? loss : 0.1,
        notes: `${spliceSource.label} → ${spliceTarget.label}`,
      }),
    });
    if (res.ok) {
      showToast('Fusión / conexión registrada', 'success');
      setSpliceSource(null);
      setSpliceTarget(null);
      await loadDetail();
      onUpdated();
    } else {
      showToast(!res.ok ? res.error.message : 'Error al crear fusión', 'error');
    }
  }

  async function handleDeleteSplice(id: string) {
    const res = await apiFetch(`/admin/api/v1/ftth/splices/${id}`, { method: 'DELETE' });
    if (res.ok) {
      showToast('Fusión eliminada', 'success');
      await loadDetail();
      onUpdated();
    }
  }

  const nodeColor = detail ? FTTH_NODE_TYPE_COLORS[detail.type] : '#0ea5e9';
  const portSummary = detail?.portSummary ?? { total: 0, free: 0, occupied: 0, reserved: 0, fault: 0 };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/55 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl rounded-2xl border shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
          color: 'var(--text-primary)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className="px-5 py-4 border-b flex items-center justify-between gap-3 shrink-0"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center text-white font-bold text-xs shrink-0"
              style={{ backgroundColor: nodeColor }}
            >
              {detail?.type === 'SPLICE_BOX' ? 'CE' : detail?.type?.slice(0, 3) ?? 'BOX'}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-base font-semibold truncate">
                  {detail ? detail.name : 'Cargando caja...'}
                </h2>
                {detail?.code && (
                  <span
                    className="text-[11px] font-mono px-2 py-0.5 rounded-md border"
                    style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                  >
                    {detail.code}
                  </span>
                )}
              </div>
              <p className="text-xs opacity-65">
                {detail ? FTTH_NODE_TYPE_LABELS[detail.type] : ''} ·{' '}
                {portSummary.occupied}/{portSummary.total} puertos ocupados ·{' '}
                {detail?.splitters.length ?? 0} splitters · {detail?.splices.length ?? 0} fusiones
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full inline-flex items-center justify-center border opacity-75 hover:opacity-100 cursor-pointer"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div
          className="px-5 pt-2 border-b flex items-center gap-1 overflow-x-auto shrink-0"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          {[
            { key: 'ports' as const, label: `Puertos (${portSummary.total})`, icon: UserCheck },
            {
              key: 'splitters' as const,
              label: `Splitters (${detail?.splitters.length ?? 0})`,
              icon: GitBranch,
            },
            {
              key: 'splices' as const,
              label: `Fusiones TIA-598 (${detail?.splices.length ?? 0})`,
              icon: Link2,
            },
            { key: 'trace' as const, label: 'Trazabilidad óptica', icon: Activity },
          ].map((t) => {
            const active = tab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key)}
                className={`px-3.5 py-2.5 text-xs font-medium inline-flex items-center gap-2 border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                  active ? 'opacity-100' : 'opacity-65 hover:opacity-100 border-transparent'
                }`}
                style={
                  active
                    ? { borderColor: 'var(--brand-accent)', color: 'var(--brand-accent)' }
                    : undefined
                }
              >
                <t.icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* Content */}
        <div className="p-5 overflow-y-auto flex-1 min-h-0">
          {loading || !detail ? (
            <div className="h-60 flex items-center justify-center opacity-60">
              <Loader2 className="w-5 h-5 animate-spin" />
            </div>
          ) : tab === 'ports' ? (
            <div className="space-y-4">
              {/* Summary + Batch actions */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {(['FREE', 'OCCUPIED', 'RESERVED', 'FAULT'] as FtthPortStatus[]).map((st) => (
                    <span
                      key={st}
                      className="px-2.5 py-1 rounded-full border inline-flex items-center gap-1.5"
                      style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                    >
                      <span
                        className="w-2 h-2 rounded-full"
                        style={{ backgroundColor: PORT_STATUS_COLORS[st] }}
                      />
                      {FTTH_PORT_STATUS_LABELS[st]}:{' '}
                      <strong>
                        {st === 'FREE'
                          ? portSummary.free
                          : st === 'OCCUPIED'
                            ? portSummary.occupied
                            : st === 'RESERVED'
                              ? portSummary.reserved
                              : portSummary.fault}
                      </strong>
                    </span>
                  ))}
                </div>
                <div className="flex items-center gap-1.5">
                  {[4, 8, 16].map((cnt) => (
                    <button
                      key={cnt}
                      type="button"
                      onClick={() => void handleBatchAddPorts(cnt)}
                      className="px-2.5 py-1.5 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer hover:border-[var(--brand-accent)]"
                      style={{ borderColor: 'var(--border-subtle)' }}
                    >
                      <Plus className="w-3 h-3" /> {cnt} puertos
                    </button>
                  ))}
                </div>
              </div>

              {/* Port grid */}
              {detail.ports.length === 0 ? (
                <div
                  className="rounded-xl border border-dashed p-8 text-center text-xs opacity-65"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  Esta caja aún no tiene puertos configurados. Usa los botones "+ 8 puertos" o
                  agrega un splitter con generación automática.
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {detail.ports.map((port) => {
                    const color = PORT_STATUS_COLORS[port.status];
                    const selected = editingPortId === port.id;
                    const measured =
                      port.measuredPowerDbm ??
                      parseOpticalPowerDbm(port.installation?.opticalPowerDbm);
                    const q = getOpticalQuality(measured);
                    return (
                      <button
                        key={port.id}
                        type="button"
                        onClick={() => openPortEditor(port)}
                        className="text-left p-3 rounded-xl border transition-all cursor-pointer"
                        style={{
                          backgroundColor: 'var(--bg-canvas)',
                          borderColor: selected ? 'var(--brand-accent)' : 'var(--border-subtle)',
                          boxShadow: selected ? '0 0 0 2px color-mix(in srgb, var(--brand-accent) 25%, transparent)' : undefined,
                        }}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-mono font-bold">{port.label}</span>
                          <span
                            className="px-1.5 py-0.5 rounded text-[10px] font-medium text-white"
                            style={{ backgroundColor: color }}
                          >
                            {FTTH_PORT_STATUS_LABELS[port.status]}
                          </span>
                        </div>
                        <div className="mt-1.5 text-[11px] truncate opacity-85 min-h-[16px]">
                          {port.customer ? port.customer.fullName : 'Sin cliente'}
                        </div>
                        <div className="mt-1 flex items-center justify-between text-[10px] opacity-65">
                          <span>{measured !== null ? `${measured.toFixed(1)} dBm` : '— dBm'}</span>
                          {measured !== null && (
                            <span style={{ color: q.color }}>{q.label}</span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Selected Port Editor */}
              {editingPortId && (
                <div
                  className="rounded-xl border p-4 space-y-3"
                  style={{ borderColor: 'var(--brand-accent)', backgroundColor: 'var(--bg-canvas)' }}
                >
                  <div className="flex items-center justify-between">
                    <div className="text-xs font-semibold">
                      Editar puerto{' '}
                      {detail.ports.find((p) => p.id === editingPortId)?.label}
                    </div>
                    <button
                      type="button"
                      onClick={() => setEditingPortId(null)}
                      className="text-xs opacity-65 hover:opacity-100 cursor-pointer"
                    >
                      Cancelar
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <label className="block text-[11px]">
                      <span className="opacity-70">Estado</span>
                      <select
                        value={portStatus}
                        onChange={(e) => setPortStatus(e.target.value as FtthPortStatus)}
                        className="mt-1 w-full h-9 px-2.5 rounded-lg border text-xs bg-transparent"
                        style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
                      >
                        {FTTH_PORT_STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {FTTH_PORT_STATUS_LABELS[s]}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block text-[11px]">
                      <span className="opacity-70">Cliente vinculado</span>
                      <select
                        value={portCustomerId}
                        onChange={(e) => {
                          setPortCustomerId(e.target.value);
                          if (e.target.value && portStatus === 'FREE') {
                            setPortStatus('OCCUPIED');
                          }
                        }}
                        className="mt-1 w-full h-9 px-2.5 rounded-lg border text-xs bg-transparent"
                        style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
                      >
                        <option value="">— Ninguno —</option>
                        {customers.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.fullName} {c.code ? `(${c.code})` : ''}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block text-[11px]">
                      <span className="opacity-70">Potencia medida (dBm)</span>
                      <input
                        type="number"
                        step="0.1"
                        placeholder="-19.5"
                        value={portPower}
                        onChange={(e) => setPortPower(e.target.value)}
                        className="mt-1 w-full h-9 px-2.5 rounded-lg border text-xs bg-transparent"
                        style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
                      />
                    </label>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <input
                      type="text"
                      placeholder="Notas técnicas del puerto (drop, etiqueta, color)..."
                      value={portNotes}
                      onChange={(e) => setPortNotes(e.target.value)}
                      className="flex-1 h-9 px-2.5 rounded-lg border text-xs bg-transparent"
                      style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
                    />
                    <button
                      type="button"
                      disabled={savingPort}
                      onClick={() => void handleSavePort()}
                      className="h-9 px-4 rounded-lg text-xs font-medium text-white cursor-pointer hover:opacity-90 disabled:opacity-50"
                      style={{ backgroundColor: 'var(--brand-accent)' }}
                    >
                      {savingPort ? 'Guardando...' : 'Guardar puerto'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : tab === 'splitters' ? (
            <div className="space-y-4">
              {/* Create splitter */}
              <div
                className="rounded-xl border p-4 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
                style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
              >
                <label className="block text-[11px]">
                  <span className="opacity-70">Nombre</span>
                  <input
                    value={splitterName}
                    onChange={(e) => setSplitterName(e.target.value)}
                    placeholder="SPL-1"
                    className="mt-1 w-full h-9 px-2.5 rounded-lg border text-xs"
                    style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
                  />
                </label>
                <label className="block text-[11px] sm:col-span-2">
                  <span className="opacity-70">Tipo de splitter</span>
                  <select
                    value={splitterType}
                    onChange={(e) => setSplitterType(e.target.value as FtthSplitterType)}
                    className="mt-1 w-full h-9 px-2.5 rounded-lg border text-xs"
                    style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
                  >
                    {FTTH_SPLITTER_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {FTTH_SPLITTER_SPECS[t].label}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  disabled={addingSplitter}
                  onClick={() => void handleAddSplitter()}
                  className="h-9 px-4 rounded-lg text-xs font-medium text-white inline-flex items-center justify-center gap-1.5 cursor-pointer hover:opacity-90"
                  style={{ backgroundColor: 'var(--brand-accent)' }}
                >
                  <Plus className="w-3.5 h-3.5" />
                  Agregar
                </button>
                <label className="sm:col-span-4 flex items-center gap-2 text-xs opacity-80 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoCreatePorts}
                    onChange={(e) => setAutoCreatePorts(e.target.checked)}
                  />
                  Crear automáticamente los puertos de salida en la caja (
                  {FTTH_SPLITTER_SPECS[splitterType].outputs} puertos)
                </label>
              </div>

              {/* List */}
              {detail.splitters.length === 0 ? (
                <div
                  className="rounded-xl border border-dashed p-8 text-center text-xs opacity-65"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  Aún no hay splitters instalados en esta caja.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {detail.splitters.map((sp) => {
                    const spec = FTTH_SPLITTER_SPECS[sp.type];
                    return (
                      <div
                        key={sp.id}
                        className="rounded-xl border p-4 space-y-2.5"
                        style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-sm font-semibold flex items-center gap-2">
                              <GitBranch className="w-4 h-4 text-sky-500" />
                              {sp.name}
                            </div>
                            <div className="text-xs opacity-70">{spec.label}</div>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleDeleteSplitter(sp.id)}
                            className="p-1.5 rounded-lg opacity-60 hover:opacity-100 hover:text-red-500 cursor-pointer"
                            title="Eliminar splitter"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {spec.lossByOutputDb.map((loss, idx) => (
                            <span
                              key={idx}
                              className="px-2 py-0.5 rounded-md border text-[10px] font-mono"
                              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
                            >
                              S{idx + 1}: -{loss} dB
                            </span>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : tab === 'splices' ? (
            <div className="space-y-4">
              {/* Interactive splice builder bar */}
              <div
                className="rounded-xl border p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2.5 py-1 rounded-lg border font-medium" style={{ borderColor: spliceSource ? 'var(--brand-accent)' : 'var(--border-subtle)' }}>
                    {spliceSource ? spliceSource.label : '1. Selecciona origen'}
                  </span>
                  <ArrowRight className="w-4 h-4 opacity-50" />
                  <span className="px-2.5 py-1 rounded-lg border font-medium" style={{ borderColor: spliceTarget ? 'var(--brand-accent)' : 'var(--border-subtle)' }}>
                    {spliceTarget ? spliceTarget.label : '2. Selecciona destino'}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <label className="flex items-center gap-1 text-[11px] opacity-80">
                    Pérdida:
                    <input
                      type="number"
                      step="0.05"
                      value={spliceLossDb}
                      onChange={(e) => setSpliceLossDb(e.target.value)}
                      className="w-16 h-8 px-2 rounded-lg border text-xs font-mono"
                      style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
                    />
                    dB
                  </label>
                  <button
                    type="button"
                    disabled={!spliceSource || !spliceTarget}
                    onClick={() => void handleCreateSplice()}
                    className="h-8 px-3.5 rounded-lg text-xs font-medium text-white cursor-pointer disabled:opacity-40"
                    style={{ backgroundColor: 'var(--brand-accent)' }}
                  >
                    Fusionar
                  </button>
                </div>
              </div>

              {/* 3-column OZmap-style Patch & Fiber Matrix */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                {/* Left: Cables & TIA-598 Fibers */}
                <div
                  className="rounded-xl border p-3 space-y-3 max-h-[340px] overflow-y-auto"
                  style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                >
                  <div className="text-[11px] font-semibold uppercase tracking-wide opacity-60 flex items-center gap-1.5">
                    <Cable className="w-3.5 h-3.5" /> Cables conectados (TIA-598)
                  </div>
                  {detail.connectedCables.length === 0 ? (
                    <div className="text-xs opacity-60 py-4 text-center">
                      No hay cables conectados a este nodo todavía.
                    </div>
                  ) : (
                    detail.connectedCables.map((cable) => {
                      const shownFibers = Math.min(cable.fiberCount, 24);
                      return (
                        <div key={cable.id} className="space-y-1.5">
                          <div className="text-xs font-semibold flex items-center justify-between">
                            <span className="truncate">{cable.name}</span>
                            <span className="text-[10px] font-mono opacity-65">
                              {cable.fiberCount}H
                            </span>
                          </div>
                          <div className="grid grid-cols-2 gap-1">
                            {Array.from({ length: shownFibers }, (_, idx) => {
                              const num = idx + 1;
                              const fc = getFiberColor(num);
                              const tc = getTubeColor(num);
                              const tube = getTubeNumber(num);
                              const ref = `${cable.id}:${num}`;
                              const label = `${cable.code ?? cable.name} T${tube}-H${num} (${fc.name})`;
                              const isPicked =
                                spliceSource?.ref === ref || spliceTarget?.ref === ref;
                              return (
                                <button
                                  key={ref}
                                  type="button"
                                  onClick={() => {
                                    if (!spliceSource) {
                                      setSpliceSource({ kind: 'CABLE_FIBER', ref, label });
                                    } else {
                                      setSpliceTarget({ kind: 'CABLE_FIBER', ref, label });
                                    }
                                  }}
                                  className="px-2 py-1 rounded-md border text-[10px] flex items-center gap-1.5 cursor-pointer transition-all"
                                  style={{
                                    borderColor: isPicked ? 'var(--brand-accent)' : 'var(--border-subtle)',
                                    backgroundColor: isPicked
                                      ? 'color-mix(in srgb, var(--brand-accent) 14%, transparent)'
                                      : 'var(--bg-surface)',
                                  }}
                                >
                                  <span
                                    className="w-2.5 h-2.5 rounded-full border shrink-0"
                                    style={{ backgroundColor: fc.hex, borderColor: tc.hex }}
                                  />
                                  <span className="truncate font-mono">
                                    T{tube}·H{num}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Middle: Splitters */}
                <div
                  className="rounded-xl border p-3 space-y-3 max-h-[340px] overflow-y-auto"
                  style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                >
                  <div className="text-[11px] font-semibold uppercase tracking-wide opacity-60 flex items-center gap-1.5">
                    <GitBranch className="w-3.5 h-3.5" /> Splitters internos
                  </div>
                  {detail.splitters.length === 0 ? (
                    <div className="text-xs opacity-60 py-4 text-center">
                      Agrega un splitter en la pestaña Splitters.
                    </div>
                  ) : (
                    detail.splitters.map((sp) => {
                      const spec = FTTH_SPLITTER_SPECS[sp.type];
                      const inRef = `${sp.id}:IN`;
                      return (
                        <div key={sp.id} className="space-y-1.5">
                          <div className="text-xs font-semibold">{sp.name}</div>
                          <button
                            type="button"
                            onClick={() => {
                              const payload = {
                                kind: 'SPLITTER_IN' as const,
                                ref: inRef,
                                label: `${sp.name} IN`,
                              };
                              if (!spliceSource) setSpliceSource(payload);
                              else setSpliceTarget(payload);
                            }}
                            className="w-full px-2.5 py-1.5 rounded-md border text-[11px] font-medium text-left cursor-pointer hover:border-[var(--brand-accent)]"
                            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
                          >
                            Entrada común (IN)
                          </button>
                          <div className="grid grid-cols-2 gap-1">
                            {spec.lossByOutputDb.map((loss, idx) => {
                              const outRef = `${sp.id}:OUT:${idx + 1}`;
                              return (
                                <button
                                  key={outRef}
                                  type="button"
                                  onClick={() => {
                                    const payload = {
                                      kind: 'SPLITTER_OUT' as const,
                                      ref: outRef,
                                      label: `${sp.name} OUT-${idx + 1}`,
                                    };
                                    if (!spliceSource) setSpliceSource(payload);
                                    else setSpliceTarget(payload);
                                  }}
                                  className="px-2 py-1 rounded-md border text-[10px] font-mono text-left cursor-pointer hover:border-[var(--brand-accent)]"
                                  style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
                                >
                                  OUT {idx + 1} (-{loss})
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Right: Active Splices */}
                <div
                  className="rounded-xl border p-3 space-y-2 max-h-[340px] overflow-y-auto"
                  style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                >
                  <div className="text-[11px] font-semibold uppercase tracking-wide opacity-60 flex items-center gap-1.5">
                    <Zap className="w-3.5 h-3.5" /> Fusiones activas ({detail.splices.length})
                  </div>
                  {detail.splices.length === 0 ? (
                    <div className="text-xs opacity-60 py-4 text-center">
                      Selecciona origen y destino para registrar fusiones.
                    </div>
                  ) : (
                    detail.splices.map((s) => (
                      <div
                        key={s.id}
                        className="p-2.5 rounded-lg border flex items-center justify-between gap-2 text-[11px]"
                        style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
                      >
                        <div className="min-w-0">
                          <div className="font-medium truncate">
                            {s.notes ?? `${s.sourceRef} → ${s.targetRef}`}
                          </div>
                          <div className="text-[10px] font-mono opacity-65">
                            Pérdida: -{s.lossDb.toFixed(2)} dB
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleDeleteSplice(s.id)}
                          className="p-1 opacity-60 hover:opacity-100 hover:text-red-500 cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs opacity-70">
                  Cálculo óptico automático desde el POP / OLT más cercano conectado a esta caja.
                </p>
                <button
                  type="button"
                  onClick={() => void loadTrace()}
                  className="px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer hover:border-[var(--brand-accent)]"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  Recalcular
                </button>
              </div>

              {traceLoading || !trace ? (
                <div className="h-40 flex items-center justify-center opacity-60">
                  <Loader2 className="w-5 h-5 animate-spin" />
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {[
                      {
                        label: 'Estado ruta',
                        value: trace.reachedOlt ? 'Conectada a OLT' : 'Aislada',
                        color: trace.reachedOlt ? '#10b981' : '#ef4444',
                      },
                      {
                        label: 'TX OLT',
                        value: trace.txPowerDbm !== null ? `${trace.txPowerDbm.toFixed(1)} dBm` : '—',
                      },
                      {
                        label: 'Pérdida total',
                        value: `-${trace.totalLossDb.toFixed(2)} dB`,
                      },
                      {
                        label: 'RX estimado',
                        value:
                          trace.estimatedRxDbm !== null
                            ? `${trace.estimatedRxDbm.toFixed(2)} dBm`
                            : '—',
                        color: getOpticalQuality(trace.estimatedRxDbm).color,
                      },
                    ].map((card) => (
                      <div
                        key={card.label}
                        className="rounded-xl border p-3"
                        style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                      >
                        <div className="text-[10px] uppercase tracking-wide opacity-60">
                          {card.label}
                        </div>
                        <div
                          className="mt-1 text-sm font-bold font-mono"
                          style={{ color: card.color }}
                        >
                          {card.value}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="space-y-2">
                    {trace.steps.map((step, i) => (
                      <div
                        key={`${step.kind}-${step.id}-${i}`}
                        className="p-3 rounded-xl border flex items-center justify-between gap-3 text-xs"
                        style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className="w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0"
                            style={{ backgroundColor: 'var(--bg-surface)' }}
                          >
                            {i + 1}
                          </span>
                          <div className="min-w-0">
                            <div className="font-semibold truncate">{step.label}</div>
                            <div className="opacity-65 truncate">{step.detail}</div>
                          </div>
                        </div>
                        <div className="text-right font-mono shrink-0">
                          {step.lossDb > 0 && (
                            <div className="text-red-500 text-[11px]">-{step.lossDb.toFixed(2)} dB</div>
                          )}
                          {step.cumulativeDbm !== null && (
                            <div className="font-semibold">{step.cumulativeDbm.toFixed(2)} dBm</div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

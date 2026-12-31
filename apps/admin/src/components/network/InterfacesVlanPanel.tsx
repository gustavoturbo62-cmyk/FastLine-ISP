import { useCallback, useEffect, useState } from 'react';
import {
  Cable,
  Download,
  Globe,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import type { NetworkInterfaceItem, NetworkVlanItem } from '@fastline/shared';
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

const IFACE_TYPES = ['ether', 'sfp', 'sfp-sfpplus', 'bridge', 'bonding', 'wlan', 'other'] as const;

export function InterfacesVlanPanel({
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

  const [interfaces, setInterfaces] = useState<NetworkInterfaceItem[]>([]);
  const [selectedIfaceId, setSelectedIfaceId] = useState('');
  const [loading, setLoading] = useState(false);
  const [importing, setImporting] = useState(false);

  const [ifaceModalOpen, setIfaceModalOpen] = useState(false);
  const [ifaceName, setIfaceName] = useState('');
  const [ifaceType, setIfaceType] = useState('ether');
  const [ifaceIsWan, setIfaceIsWan] = useState(false);
  const [ifaceComment, setIfaceComment] = useState('');
  const [savingIface, setSavingIface] = useState(false);

  const [vlanModalOpen, setVlanModalOpen] = useState(false);
  const [vlanId, setVlanId] = useState(100);
  const [vlanName, setVlanName] = useState('');
  const [vlanComment, setVlanComment] = useState('');
  const [applyToRouter, setApplyToRouter] = useState(false);
  const [savingVlan, setSavingVlan] = useState(false);

  const loadInterfaces = useCallback(async () => {
    if (!selectedRouterId) {
      setInterfaces([]);
      return;
    }
    setLoading(true);
    const res = await apiFetch<{ interfaces: NetworkInterfaceItem[] }>(
      `/admin/api/v1/network/routers/${selectedRouterId}/interfaces`,
    );
    if (res.ok) {
      setInterfaces(res.data.interfaces);
      setSelectedIfaceId((prev) =>
        res.data.interfaces.some((i) => i.id === prev) ? prev : res.data.interfaces[0]?.id || '',
      );
    } else {
      showToast({ variant: 'error', title: 'Error', description: res.error.message });
    }
    setLoading(false);
  }, [selectedRouterId, showToast]);

  useEffect(() => {
    void loadInterfaces();
  }, [loadInterfaces]);

  const selectedIface = interfaces.find((i) => i.id === selectedIfaceId) || null;

  useEffect(() => {
    if (selectedIface && vlanId >= 1 && vlanId <= 4094) {
      setVlanName(`vlan${vlanId}-${selectedIface.name}`);
    }
  }, [vlanId, selectedIface]);

  async function handleImportFromRouter() {
    if (!selectedRouterId) return;
    setImporting(true);
    try {
      const res = await apiFetch<{ importedInterfaces: number; importedVlans: number }>(
        `/admin/api/v1/network/routers/${selectedRouterId}/interfaces/import`,
        { method: 'POST' },
      );
      if (res.ok) {
        showToast({
          variant: 'success',
          title: 'Importación completada',
          description: `${res.data.importedInterfaces} interfaz(ces) y ${res.data.importedVlans} VLAN(s) sincronizadas.`,
        });
        void loadInterfaces();
      } else {
        showToast({ variant: 'error', title: 'Error MikroTik', description: res.error.message });
      }
    } finally {
      setImporting(false);
    }
  }

  async function handleCreateInterface() {
    if (!selectedRouterId || !ifaceName.trim()) return;
    setSavingIface(true);
    try {
      const res = await apiFetch<NetworkInterfaceItem>(
        `/admin/api/v1/network/routers/${selectedRouterId}/interfaces`,
        {
          method: 'POST',
          body: JSON.stringify({
            name: ifaceName.trim(),
            type: ifaceType,
            isWan: ifaceIsWan,
            comment: ifaceComment.trim() || null,
          }),
        },
      );
      if (res.ok) {
        showToast({ variant: 'success', title: 'Interfaz registrada' });
        setIfaceModalOpen(false);
        setIfaceName('');
        setIfaceComment('');
        setIfaceIsWan(false);
        void loadInterfaces();
      } else {
        showToast({ variant: 'error', title: 'Error', description: res.error.message });
      }
    } finally {
      setSavingIface(false);
    }
  }

  async function handleToggleWan(iface: NetworkInterfaceItem) {
    const res = await apiFetch(`/admin/api/v1/network/interfaces/${iface.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isWan: !iface.isWan }),
    });
    if (res.ok) {
      setInterfaces((prev) => prev.map((i) => (i.id === iface.id ? { ...i, isWan: !i.isWan } : i)));
    } else {
      showToast({ variant: 'error', title: 'Error', description: res.error.message });
    }
  }

  async function handleDeleteInterface(iface: NetworkInterfaceItem) {
    const ok = await confirm({
      title: `Eliminar interfaz ${iface.name}`,
      description: 'Se eliminarán también las VLANs asociadas en el registro de FASTLINE.',
      confirmLabel: 'Eliminar',
    });
    if (!ok) return;
    const res = await apiFetch(`/admin/api/v1/network/interfaces/${iface.id}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      showToast({ variant: 'success', title: 'Interfaz eliminada' });
      void loadInterfaces();
    } else {
      showToast({ variant: 'error', title: 'Error', description: res.error.message });
    }
  }

  async function handleCreateVlan() {
    if (!selectedIface || !vlanName.trim()) return;
    setSavingVlan(true);
    try {
      const res = await apiFetch<{ vlan: NetworkVlanItem; routerMessage: string | null }>(
        `/admin/api/v1/network/interfaces/${selectedIface.id}/vlans`,
        {
          method: 'POST',
          body: JSON.stringify({
            vlanId: Number(vlanId),
            name: vlanName.trim(),
            comment: vlanComment.trim() || null,
            applyToRouter,
          }),
        },
      );
      if (res.ok) {
        showToast({
          variant: 'success',
          title: 'VLAN registrada',
          description: res.data.routerMessage || 'Guardada en FASTLINE.',
        });
        setVlanModalOpen(false);
        setVlanComment('');
        setApplyToRouter(false);
        void loadInterfaces();
      } else {
        showToast({ variant: 'error', title: 'Error', description: res.error.message });
      }
    } finally {
      setSavingVlan(false);
    }
  }

  async function handleDeleteVlan(vlan: NetworkVlanItem) {
    const ok = await confirm({
      title: `Eliminar VLAN ${vlan.name}`,
      description: 'Esta acción solo elimina el registro en FASTLINE (no borra la VLAN en MikroTik).',
      confirmLabel: 'Eliminar',
    });
    if (!ok) return;
    const res = await apiFetch(`/admin/api/v1/network/vlans/${vlan.id}`, { method: 'DELETE' });
    if (res.ok) {
      showToast({ variant: 'success', title: 'VLAN eliminada' });
      void loadInterfaces();
    } else {
      showToast({ variant: 'error', title: 'Error', description: res.error.message });
    }
  }

  if (routers.length === 0) {
    return (
      <div
        className="rounded-3xl border p-8 text-center text-sm"
        style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)', color: 'var(--text-muted)' }}
      >
        Primero agrega un router MikroTik en <strong>Conexiones API</strong> para gestionar sus interfaces y VLANs.
      </div>
    );
  }

  return (
    <div className="space-y-4">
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
            disabled={importing}
            onClick={() => void handleImportFromRouter()}
            className="h-10 px-4 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            {importing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
            Importar desde MikroTik
          </button>
          <button
            type="button"
            onClick={() => void loadInterfaces()}
            className="h-10 w-10 rounded-full border inline-flex items-center justify-center cursor-pointer"
            style={{ borderColor: 'var(--border-subtle)' }}
            title="Recargar"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        <button
          type="button"
          onClick={() => setIfaceModalOpen(true)}
          className="h-10 px-4 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
          style={{ backgroundColor: 'var(--brand-primary)', color: 'var(--brand-primary-foreground)' }}
        >
          <Plus className="w-3.5 h-3.5" />
          Registrar Interface
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Interfaces */}
        <div
          className="rounded-3xl border overflow-hidden"
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
        >
          <div
            className="px-5 py-3.5 border-b flex items-center justify-between"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Cable className="w-4 h-4" style={{ color: 'var(--brand-accent)' }} />
              Interfaces ({interfaces.length})
            </div>
            <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Selecciona una para ver sus VLANs
            </span>
          </div>
          {loading ? (
            <div className="p-8 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
              Cargando interfaces...
            </div>
          ) : interfaces.length === 0 ? (
            <div className="p-8 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
              Sin interfaces registradas. Importa desde MikroTik o registra una manualmente.
            </div>
          ) : (
            <div className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
              {interfaces.map((iface) => {
                const active = iface.id === selectedIfaceId;
                return (
                  <div
                    key={iface.id}
                    onClick={() => setSelectedIfaceId(iface.id)}
                    className="px-5 py-3 flex items-center justify-between gap-3 cursor-pointer transition-colors"
                    style={{
                      backgroundColor: active
                        ? 'color-mix(in srgb, var(--brand-accent) 8%, transparent)'
                        : 'transparent',
                    }}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-sm font-semibold truncate">{iface.name}</span>
                        <span
                          className="text-[10px] font-semibold px-2 py-0.5 rounded-full uppercase"
                          style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
                        >
                          {iface.type}
                        </span>
                        {iface.isWan && (
                          <span
                            className="text-[10px] font-semibold px-2 py-0.5 rounded-full inline-flex items-center gap-1"
                            style={{ backgroundColor: 'var(--md3-accent-container)', color: 'var(--brand-accent)' }}
                          >
                            <Globe className="w-2.5 h-2.5" /> WAN
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] mt-0.5 truncate" style={{ color: 'var(--text-muted)' }}>
                        {iface.vlans.length} VLAN(s) · {iface._count?.subnets ?? 0} subred(es)
                        {iface.comment ? ` · ${iface.comment}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => void handleToggleWan(iface)}
                        className="text-[11px] px-2.5 py-1 rounded-full border font-medium cursor-pointer"
                        style={{ borderColor: 'var(--border-subtle)' }}
                        title="Marcar/desmarcar como salida WAN"
                      >
                        {iface.isWan ? 'LAN' : 'WAN'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteInterface(iface)}
                        className="p-1.5 rounded-lg hover:opacity-80 cursor-pointer"
                        style={{ color: 'var(--brand-danger)' }}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* VLANs */}
        <div
          className="rounded-3xl border overflow-hidden"
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
        >
          <div
            className="px-5 py-3.5 border-b flex items-center justify-between gap-2"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <div className="flex items-center gap-2 text-sm font-semibold min-w-0">
              <Layers className="w-4 h-4 shrink-0" style={{ color: 'var(--brand-accent)' }} />
              <span className="truncate">
                VLANs {selectedIface ? `en ${selectedIface.name}` : ''}
              </span>
            </div>
            {selectedIface && (
              <button
                type="button"
                onClick={() => setVlanModalOpen(true)}
                className="h-8 px-3 rounded-full text-xs font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                style={{ backgroundColor: 'var(--brand-primary)', color: 'var(--brand-primary-foreground)' }}
              >
                <Plus className="w-3.5 h-3.5" />
                Registrar VLAN
              </button>
            )}
          </div>

          {!selectedIface ? (
            <div className="p-8 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
              Selecciona una interfaz a la izquierda para administrar sus VLANs.
            </div>
          ) : selectedIface.vlans.length === 0 ? (
            <div className="p-8 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
              Esta interfaz no tiene VLANs registradas.
            </div>
          ) : (
            <div className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
              {selectedIface.vlans.map((v) => (
                <div key={v.id} className="px-5 py-3 flex items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span
                        className="text-[11px] font-bold px-2 py-0.5 rounded-md font-mono"
                        style={{ backgroundColor: 'var(--md3-accent-container)', color: 'var(--brand-accent)' }}
                      >
                        ID {v.vlanId}
                      </span>
                      <span className="font-mono text-sm font-semibold">{v.name}</span>
                      {v.syncedFromRouter && (
                        <span className="text-[10px] font-medium" style={{ color: '#059669' }}>
                          En MikroTik
                        </span>
                      )}
                    </div>
                    {v.comment && (
                      <div className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                        {v.comment}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDeleteVlan(v)}
                    className="p-1.5 rounded-lg hover:opacity-80 cursor-pointer"
                    style={{ color: 'var(--brand-danger)' }}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Modal: Registrar Interface */}
      <GlobalContentModal
        open={ifaceModalOpen}
        onClose={() => setIfaceModalOpen(false)}
        title="Registrar Interface"
      >
        <div className="space-y-4">
          <GlobalInputField
            label="Nombre en MikroTik"
            value={ifaceName}
            onChange={setIfaceName}
            placeholder="ej. ether2-LAN o sfp-sfpplus1"
          />
          <div>
            <label className="block text-xs font-medium mb-1.5">Tipo de interfaz</label>
            <select
              value={ifaceType}
              onChange={(e) => setIfaceType(e.target.value)}
              className="ui-select h-10 w-full px-3 rounded-xl border text-sm"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-canvas)',
                color: 'var(--text-primary)',
              }}
            >
              {IFACE_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
          <GlobalInputField
            label="Comentario (opcional)"
            value={ifaceComment}
            onChange={setIfaceComment}
            placeholder="ej. Troncal OLT Principal"
          />
          <div className="flex items-center justify-between pt-1">
            <div>
              <div className="text-xs font-semibold">Es interfaz WAN (salida a Internet)</div>
              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Ayuda a distinguir tus enlaces de proveedor vs. distribución.
              </div>
            </div>
            <Md3Switch label="Es interfaz WAN" checked={ifaceIsWan} onChange={setIfaceIsWan} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setIfaceModalOpen(false)}
              className="h-10 px-4 rounded-full border text-xs font-semibold cursor-pointer"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={savingIface || !ifaceName.trim()}
              onClick={() => void handleCreateInterface()}
              className="h-10 px-5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              style={{ backgroundColor: 'var(--brand-primary)', color: 'var(--brand-primary-foreground)' }}
            >
              {savingIface && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Registrar
            </button>
          </div>
        </div>
      </GlobalContentModal>

      {/* Modal: Registrar VLAN */}
      <GlobalContentModal
        open={vlanModalOpen}
        onClose={() => setVlanModalOpen(false)}
        title={`Registrar VLAN en ${selectedIface?.name || ''}`}
      >
        <div className="space-y-4">
          <GlobalNumberField
            label="VLAN ID (1–4094)"
            value={vlanId}
            min={1}
            max={4094}
            onChange={setVlanId}
          />
          <GlobalInputField
            label="Nombre de la interfaz VLAN"
            value={vlanName}
            onChange={setVlanName}
            placeholder="vlan100-ether2"
          />
          <GlobalInputField
            label="Comentario (opcional)"
            value={vlanComment}
            onChange={setVlanComment}
            placeholder="Clientes Zona Norte"
          />
          <div
            className="rounded-2xl border p-3.5 flex items-center justify-between gap-3"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
          >
            <div>
              <div className="text-xs font-semibold">Aplicar también en MikroTik</div>
              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Desactivado = solo registra en FASTLINE (seguro).
              </div>
            </div>
            <Md3Switch label="Aplicar en MikroTik" checked={applyToRouter} onChange={setApplyToRouter} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setVlanModalOpen(false)}
              className="h-10 px-4 rounded-full border text-xs font-semibold cursor-pointer"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={savingVlan || !vlanName.trim()}
              onClick={() => void handleCreateVlan()}
              className="h-10 px-5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              style={{ backgroundColor: 'var(--brand-primary)', color: 'var(--brand-primary-foreground)' }}
            >
              {savingVlan && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Registrar VLAN
            </button>
          </div>
        </div>
      </GlobalContentModal>
    </div>
  );
}

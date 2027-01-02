import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Activity,
  CheckCircle2,
  KeyRound,
  Plug,
  Plus,
  Save,
  ShieldCheck,
  Trash2,
  XCircle,
} from 'lucide-react';
import { API_CONNECTION_TYPES, type ApiConnectionType } from '@fastline/shared';
import { apiFetch } from '../lib/api.js';
import { useConfirm } from '../providers/ConfirmModalProvider.js';
import { useToast } from '../providers/GlobalToastProvider.js';
import { GlobalContentModal } from './GlobalContentModal.js';
import { GlobalDataTable, type TableColumn } from './GlobalDataTable.js';
import { GlobalInputField } from './GlobalInputField.js';
import { Md3Switch } from './Md3Switch.js';
import { OctuviaConnectionCard } from './OctuviaConnectionCard.js';
import { GeminiConnectionCard } from './GeminiConnectionCard.js';

interface ApiConnectionItem {
  id: string;
  slug: string;
  name: string;
  type: ApiConnectionType;
  baseUrl: string;
  authType: 'bearer' | 'api_key' | 'basic' | 'custom_header' | 'none';
  authHeaderName: string | null;
  hasApiKey: boolean;
  hasApiSecret: boolean;
  isEnabled: boolean;
  lastTestedAt: string | null;
  lastTestStatus: string | null;
  createdAt: string;
  updatedAt: string;
}

const FACTURALO_SLUG = 'facturalo-pe';
const FACTURALO_DEFAULT_URL = 'https://api.facturalo.pe/api/v3';

const CONNECTION_TYPE_LABELS: Record<ApiConnectionType, string> = {
  EMAIL_API: 'Correo / Email',
  PAYMENT: 'Pagos',
  WEBHOOK: 'Webhook',
  AI_PROVIDER: 'Proveedor IA',
  STORAGE: 'Almacenamiento',
  CUSTOM: 'Personalizada',
};

function formatDateTime(iso: string | null): string {
  if (!iso) return 'Sin probar';
  try {
    return new Intl.DateTimeFormat('es', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function ApiConnectionsSection() {
  const { showToast } = useToast();
  const { confirm } = useConfirm();

  const [connections, setConnections] = useState<ApiConnectionItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Dedicated Facturalo.pe form state
  const [facturaloId, setFacturaloId] = useState<string | null>(null);
  const [facturaloUrl, setFacturaloUrl] = useState(FACTURALO_DEFAULT_URL);
  const [facturaloToken, setFacturaloToken] = useState('');
  const [facturaloHasToken, setFacturaloHasToken] = useState(false);
  const [facturaloEnabled, setFacturaloEnabled] = useState(true);
  const [facturaloLastTested, setFacturaloLastTested] = useState<string | null>(null);
  const [facturaloLastStatus, setFacturaloLastStatus] = useState<string | null>(null);
  const [savingFacturalo, setSavingFacturalo] = useState(false);
  const [testingId, setTestingId] = useState<string | null>(null);

  // Generic modal for adding other API connections
  const [modalOpen, setModalOpen] = useState(false);
  const [creatingOther, setCreatingOther] = useState(false);
  const [newConn, setNewConn] = useState({
    name: '',
    slug: '',
    type: 'CUSTOM' as ApiConnectionType,
    baseUrl: '',
    authType: 'bearer' as ApiConnectionItem['authType'],
    authHeaderName: '',
    apiKey: '',
    isEnabled: true,
  });

  const loadConnections = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<ApiConnectionItem[]>('/admin/api/v1/settings/api-connections');
      if (res.ok) {
        setConnections(res.data);
        const f = res.data.find((c) => c.slug === FACTURALO_SLUG);
        if (f) {
          setFacturaloId(f.id);
          setFacturaloUrl(f.baseUrl || FACTURALO_DEFAULT_URL);
          setFacturaloHasToken(f.hasApiKey);
          setFacturaloEnabled(f.isEnabled);
          setFacturaloLastTested(f.lastTestedAt);
          setFacturaloLastStatus(f.lastTestStatus);
        } else {
          setFacturaloId(null);
          setFacturaloUrl(FACTURALO_DEFAULT_URL);
          setFacturaloHasToken(false);
          setFacturaloEnabled(true);
          setFacturaloLastTested(null);
          setFacturaloLastStatus(null);
        }
      } else {
        showToast({
          variant: 'error',
          title: 'Error al cargar conexiones API',
          description: res.error.message,
        });
      }
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadConnections();
  }, [loadConnections]);

  async function handleSaveFacturalo(e: FormEvent) {
    e.preventDefault();
    const cleanedUrl = facturaloUrl.trim() || FACTURALO_DEFAULT_URL;
    if (!/^https?:\/\//i.test(cleanedUrl)) {
      showToast({
        variant: 'error',
        title: 'URL base inválida',
        description:
          'El campo "URL base" debe iniciar con https:// (ej. https://api.facturalo.pe/api/v3). Pega tu token en el campo "API Token".',
      });
      return;
    }
    if (!facturaloId && !facturaloToken.trim()) {
      showToast({
        variant: 'error',
        title: 'Token requerido',
        description: 'Ingresa tu API token de Facturalo.pe para activar la integración.',
      });
      return;
    }

    setSavingFacturalo(true);
    try {
      const payload = {
        slug: FACTURALO_SLUG,
        name: 'Facturalo.pe (DNI / RUC)',
        type: 'CUSTOM' as const,
        baseUrl: cleanedUrl,
        authType: 'custom_header' as const,
        authHeaderName: 'Authorization',
        isEnabled: facturaloEnabled,
        ...(facturaloToken.trim() ? { apiKey: facturaloToken.trim() } : {}),
      };

      const res = facturaloId
        ? await apiFetch<ApiConnectionItem>(
            `/admin/api/v1/settings/api-connections/${facturaloId}`,
            {
              method: 'PUT',
              body: JSON.stringify(payload),
            },
          )
        : await apiFetch<ApiConnectionItem>('/admin/api/v1/settings/api-connections', {
            method: 'POST',
            body: JSON.stringify(payload),
          });

      if (res.ok) {
        setFacturaloToken('');
        showToast({
          variant: 'success',
          title: 'Configuración de Facturalo.pe guardada',
          description: 'El token fue cifrado de forma segura con AES-256-GCM.',
        });
        await loadConnections();
      } else {
        showToast({
          variant: 'error',
          title: 'No se pudo guardar Facturalo.pe',
          description: res.error.message,
        });
      }
    } finally {
      setSavingFacturalo(false);
    }
  }

  async function handleTestConnection(id: string) {
    setTestingId(id);
    try {
      const res = await apiFetch<{
        status: 'ok' | 'error';
        detail: string;
        connection: ApiConnectionItem;
      }>(`/admin/api/v1/settings/api-connections/${id}/test`, {
        method: 'POST',
      });
      if (res.ok) {
        showToast({
          variant: res.data.status === 'ok' ? 'success' : 'error',
          title: res.data.status === 'ok' ? 'Conexión operativa' : 'Error en la conexión',
          description: res.data.detail,
        });
        await loadConnections();
      } else {
        showToast({
          variant: 'error',
          title: 'Error al probar conexión',
          description: res.error.message,
        });
      }
    } finally {
      setTestingId(null);
    }
  }

  async function handleCreateOther(e: FormEvent) {
    e.preventDefault();
    if (!newConn.name.trim() || !newConn.slug.trim()) {
      showToast({
        variant: 'error',
        title: 'Campos obligatorios',
        description: 'Completa el nombre y el slug de la conexión.',
      });
      return;
    }

    setCreatingOther(true);
    try {
      const res = await apiFetch<ApiConnectionItem>('/admin/api/v1/settings/api-connections', {
        method: 'POST',
        body: JSON.stringify({
          name: newConn.name.trim(),
          slug: newConn.slug.trim().toLowerCase(),
          type: newConn.type,
          baseUrl: newConn.baseUrl.trim(),
          authType: newConn.authType,
          authHeaderName: newConn.authHeaderName.trim() || null,
          apiKey: newConn.apiKey.trim() || undefined,
          isEnabled: newConn.isEnabled,
        }),
      });
      if (res.ok) {
        showToast({ variant: 'success', title: 'Conexión API creada' });
        setModalOpen(false);
        setNewConn({
          name: '',
          slug: '',
          type: 'CUSTOM',
          baseUrl: '',
          authType: 'bearer',
          authHeaderName: '',
          apiKey: '',
          isEnabled: true,
        });
        await loadConnections();
      } else {
        showToast({
          variant: 'error',
          title: 'No se pudo crear la conexión',
          description: res.error.message,
        });
      }
    } finally {
      setCreatingOther(false);
    }
  }

  async function handleDelete(item: ApiConnectionItem) {
    const isSmartOlt =
      item.slug.toLowerCase().includes('smartolt') ||
      item.name.toLowerCase().includes('smartolt') ||
      item.baseUrl.toLowerCase().includes('smartolt');

    const ok = await confirm({
      title: isSmartOlt ? 'Desconectar OLT (SmartOLT)' : 'Eliminar conexión API',
      description: isSmartOlt
        ? `Se desconectará "${item.name}" (${item.slug}), se eliminarán sus credenciales y también se eliminarán del sistema los clientes sincronizados automáticamente desde esta OLT.`
        : `Se eliminará "${item.name}" (${item.slug}) junto con sus credenciales cifradas.`,
      confirmLabel: isSmartOlt ? 'Desconectar y limpiar' : 'Eliminar',
      cancelLabel: 'Cancelar',
      destructive: true,
    });
    if (!ok) return;

    const res = await apiFetch<{ deleted: boolean; deletedSyncedCustomers?: number }>(
      `/admin/api/v1/settings/api-connections/${item.id}`,
      {
        method: 'DELETE',
      },
    );
    if (res.ok) {
      const removed = res.data.deletedSyncedCustomers ?? 0;
      showToast({
        variant: 'success',
        title: isSmartOlt ? 'OLT desconectada' : 'Conexión eliminada',
        description:
          removed > 0
            ? `Se eliminaron ${removed} cliente${removed === 1 ? '' : 's'} sincronizado${removed === 1 ? '' : 's'} del sistema.`
            : undefined,
      });
      await loadConnections();
    } else {
      showToast({
        variant: 'error',
        title: 'Error al eliminar',
        description: res.error.message,
      });
    }
  }

  const otherConnections = useMemo(
    () => connections.filter((c) => c.slug !== FACTURALO_SLUG),
    [connections],
  );

  const columns = useMemo<TableColumn<ApiConnectionItem>[]>(
    () => [
      {
        key: 'name',
        label: 'Conexión',
        sortable: true,
        csvValue: (row) => `${row.name} (${row.slug})`,
        render: (row) => (
          <div className="min-w-0">
            <div className="text-sm font-semibold truncate">{row.name}</div>
            <div className="text-[11px] font-mono truncate" style={{ color: 'var(--text-muted)' }}>
              {row.slug}
            </div>
          </div>
        ),
      },
      {
        key: 'type',
        label: 'Tipo',
        csvValue: (row) => CONNECTION_TYPE_LABELS[row.type] ?? row.type,
        render: (row) => (
          <span
            className="inline-flex items-center text-[11px] font-medium px-2.5 py-1 rounded-full border whitespace-nowrap"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-canvas)',
            }}
          >
            {CONNECTION_TYPE_LABELS[row.type] ?? row.type}
          </span>
        ),
      },
      {
        key: 'baseUrl',
        label: 'Endpoint / URL',
        csvValue: (row) => row.baseUrl,
        render: (row) => (
          <span
            className="text-xs font-mono truncate block max-w-[260px]"
            title={row.baseUrl}
            style={{ color: 'var(--text-muted)' }}
          >
            {row.baseUrl || '—'}
          </span>
        ),
      },
      {
        key: 'status',
        label: 'Estado',
        csvValue: (row) => (row.isEnabled ? 'Activa' : 'Inactiva'),
        render: (row) => (
          <span
            className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-full border whitespace-nowrap"
            style={{
              backgroundColor: row.isEnabled
                ? 'var(--md3-accent-container)'
                : 'var(--bg-subtle)',
              color: row.isEnabled ? 'var(--brand-accent)' : 'var(--text-muted)',
              borderColor: row.isEnabled
                ? 'color-mix(in srgb, var(--brand-accent) 28%, transparent)'
                : 'var(--border-subtle)',
            }}
          >
            {row.isEnabled ? 'Activa' : 'Inactiva'}
          </span>
        ),
      },
      {
        key: 'actions',
        label: 'Acciones',
        csvValue: () => '',
        render: (row) => (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={testingId === row.id}
              onClick={() => void handleTestConnection(row.id)}
              title="Probar conexión"
              className="h-8 w-8 rounded-full border inline-flex items-center justify-center cursor-pointer hover:border-[var(--border-strong)] disabled:opacity-50"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-canvas)',
              }}
            >
              <Activity className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => void handleDelete(row)}
              title="Eliminar conexión"
              className="h-8 w-8 rounded-full border inline-flex items-center justify-center cursor-pointer hover:border-[var(--brand-danger)]"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-canvas)',
                color: 'var(--brand-danger)',
              }}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        ),
      },
    ],
    [testingId],
  );

  const otherFormId = 'new-api-connection-form';

  return (
    <div className="space-y-6 min-w-0">
      {/* Dedicated Gemini AI Card */}
      <GeminiConnectionCard />

      {/* Dedicated Octuvia Card */}
      <OctuviaConnectionCard />

      {/* Dedicated Facturalo.pe Card */}
      <form
        autoComplete="off"
        onSubmit={(e) => void handleSaveFacturalo(e)}
        className="rounded-3xl border overflow-hidden min-w-0"
        style={{
          borderColor: 'var(--border-subtle)',
          backgroundColor: 'var(--bg-surface)',
          boxShadow: 'var(--md3-elevation-1)',
        }}
      >
        <div
          className="px-5 py-4 border-b flex flex-wrap items-center justify-between gap-3"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <span
              className="w-10 h-10 rounded-2xl flex items-center justify-center shrink-0"
              style={{
                backgroundColor: 'var(--md3-accent-container)',
                color: 'var(--brand-accent)',
              }}
            >
              <Plug className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <div className="text-sm font-semibold truncate">Facturalo.pe — Consulta DNI / RUC</div>
              <div className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>
                Autocompleta los datos de clientes peruanos desde RENIEC y SUNAT al crear clientes.
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {facturaloHasToken ? (
              <span
                className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-3 py-1 rounded-full border"
                style={{
                  backgroundColor: facturaloEnabled
                    ? 'var(--md3-accent-container)'
                    : 'var(--bg-subtle)',
                  color: facturaloEnabled ? 'var(--brand-accent)' : 'var(--text-muted)',
                  borderColor: facturaloEnabled
                    ? 'color-mix(in srgb, var(--brand-accent) 28%, transparent)'
                    : 'var(--border-subtle)',
                }}
              >
                {facturaloEnabled ? (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                ) : (
                  <XCircle className="w-3.5 h-3.5" />
                )}
                {facturaloEnabled ? 'Configurada' : 'Deshabilitada'}
              </span>
            ) : (
              <span
                className="inline-flex items-center gap-1.5 text-[11px] font-medium px-3 py-1 rounded-full border"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  color: 'var(--text-muted)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                Pendiente de token
              </span>
            )}
          </div>
        </div>

        <div className="p-5 space-y-4 min-w-0">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 min-w-0">
            <GlobalInputField
              label="URL base de la API v3"
              placeholder={FACTURALO_DEFAULT_URL}
              value={facturaloUrl}
              onChange={setFacturaloUrl}
              hint="Por defecto: https://api.facturalo.pe/api/v3"
            />

            <GlobalInputField
              label={facturaloHasToken ? 'Nuevo API Token (dejar vacío para conservar)' : 'API Token'}
              type="password"
              leadingIcon={<KeyRound className="w-4 h-4" />}
              placeholder={facturaloHasToken ? '••••••••••••••••••••' : 'sk_live_... o sk_test_...'}
              value={facturaloToken}
              onChange={setFacturaloToken}
              hint="Se envía directamente en la cabecera Authorization (sin prefijo Bearer)."
            />
          </div>

          <Md3Switch
            checked={facturaloEnabled}
            onChange={setFacturaloEnabled}
            label="Activar consulta automática en el módulo Clientes"
            description="Permite buscar personas por DNI (8 dígitos) y empresas por RUC (11 dígitos) en el modal Nuevo cliente."
          />

          <div
            className="p-3.5 rounded-2xl border flex flex-wrap items-center justify-between gap-3 text-xs"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-canvas)',
            }}
          >
            <div className="flex items-center gap-2 min-w-0" style={{ color: 'var(--text-muted)' }}>
              <ShieldCheck className="w-4 h-4 shrink-0" style={{ color: 'var(--brand-accent)' }} />
              <span className="truncate">
                Credenciales cifradas con AES-256-GCM.
                {facturaloLastTested && (
                  <>
                    {' '}
                    · Última prueba: <strong className="tabular-nums">{formatDateTime(facturaloLastTested)}</strong>{' '}
                    ({facturaloLastStatus === 'ok' ? 'OK' : 'Error'})
                  </>
                )}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto justify-end">
              {facturaloId && (
                <button
                  type="button"
                  disabled={testingId === facturaloId}
                  onClick={() => void handleTestConnection(facturaloId)}
                  className="min-h-[2.75rem] md:min-h-0 md:h-9 px-4 rounded-full border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer hover:border-[var(--border-strong)] disabled:opacity-50"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-surface)',
                  }}
                >
                  <Activity className="w-3.5 h-3.5" />
                  <span>{testingId === facturaloId ? 'Probando...' : 'Probar'}</span>
                </button>
              )}
              <button
                type="submit"
                disabled={savingFacturalo}
                className="min-h-[2.75rem] md:min-h-0 md:h-9 px-5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-all active:scale-[0.98] disabled:opacity-50"
                style={{
                  backgroundColor: 'var(--brand-primary)',
                  color: 'var(--brand-primary-foreground)',
                }}
              >
                <Save className="w-3.5 h-3.5" />
                <span>{savingFacturalo ? 'Guardando...' : 'Guardar Facturalo.pe'}</span>
              </button>
            </div>
          </div>
        </div>
      </form>

      {/* Other API Connections */}
      <div className="space-y-3 min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold">Otras conexiones API</h3>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Registra integraciones externas adicionales (pagos, correo, webhooks, almacenamiento o IA).
            </p>
          </div>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="min-h-[2.75rem] md:min-h-0 md:h-9 px-4 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:border-[var(--border-strong)] transition-colors shrink-0"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-surface)',
            }}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Nueva conexión</span>
          </button>
        </div>

        <GlobalDataTable
          rows={otherConnections}
          columns={columns}
          loading={loading}
          emptyMessage="No hay conexiones API adicionales registradas."
          searchPlaceholder="Buscar conexión por nombre o URL..."
          csvFilename="conexiones-api.csv"
          pageSize={6}
        />
      </div>

      {/* Create Connection Modal */}
      <GlobalContentModal
        open={modalOpen}
        onClose={() => {
          if (!creatingOther) setModalOpen(false);
        }}
        title="Nueva conexión API"
        footer={
          <div className="flex items-center justify-end gap-2 w-full">
            <button
              type="button"
              disabled={creatingOther}
              onClick={() => setModalOpen(false)}
              className="min-h-[2.75rem] md:min-h-0 md:h-9 px-4 rounded-full border text-xs font-medium cursor-pointer"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-surface)',
              }}
            >
              Cancelar
            </button>
            <button
              type="submit"
              form={otherFormId}
              disabled={creatingOther}
              className="min-h-[2.75rem] md:min-h-0 md:h-9 px-5 rounded-full text-xs font-semibold cursor-pointer disabled:opacity-50"
              style={{
                backgroundColor: 'var(--brand-primary)',
                color: 'var(--brand-primary-foreground)',
              }}
            >
              {creatingOther ? 'Guardando...' : 'Crear conexión'}
            </button>
          </div>
        }
      >
        <form
          id={otherFormId}
          autoComplete="off"
          onSubmit={(e) => void handleCreateOther(e)}
          className="space-y-4 min-w-0"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
            <GlobalInputField
              label="Nombre"
              placeholder="Ej. Pasarela Wompi"
              value={newConn.name}
              onChange={(v) => setNewConn((p) => ({ ...p, name: v }))}
              required
            />
            <GlobalInputField
              label="Slug único"
              placeholder="ej. wompi-prod"
              value={newConn.slug}
              onChange={(v) => setNewConn((p) => ({ ...p, slug: v }))}
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
            <div className="space-y-1.5 min-w-0">
              <label className="block text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                Tipo
              </label>
              <select
                value={newConn.type}
                onChange={(e) =>
                  setNewConn((p) => ({ ...p, type: e.target.value as ApiConnectionType }))
                }
                className="ui-select w-full min-w-0 h-10 px-3 text-sm rounded-lg border outline-none focus:border-[var(--brand-accent)]"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                {API_CONNECTION_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {CONNECTION_TYPE_LABELS[t]}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5 min-w-0">
              <label className="block text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                Autenticación
              </label>
              <select
                value={newConn.authType}
                onChange={(e) =>
                  setNewConn((p) => ({
                    ...p,
                    authType: e.target.value as ApiConnectionItem['authType'],
                  }))
                }
                className="ui-select w-full min-w-0 h-10 px-3 text-sm rounded-lg border outline-none focus:border-[var(--brand-accent)]"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                <option value="bearer">Bearer Token</option>
                <option value="api_key">x-api-key</option>
                <option value="custom_header">Cabecera personalizada</option>
                <option value="basic">Basic Auth</option>
                <option value="none">Sin autenticación</option>
              </select>
            </div>
          </div>

          <GlobalInputField
            label="URL base"
            placeholder="https://api.servicio.com/v1"
            value={newConn.baseUrl}
            onChange={(v) => setNewConn((p) => ({ ...p, baseUrl: v }))}
          />

          {newConn.authType === 'custom_header' && (
            <GlobalInputField
              label="Nombre de cabecera"
              placeholder="Ej. Authorization"
              value={newConn.authHeaderName}
              onChange={(v) => setNewConn((p) => ({ ...p, authHeaderName: v }))}
            />
          )}

          {newConn.authType !== 'none' && (
            <GlobalInputField
              label="API Key / Token"
              type="password"
              placeholder="Se guardará cifrada con AES-256-GCM"
              value={newConn.apiKey}
              onChange={(v) => setNewConn((p) => ({ ...p, apiKey: v }))}
            />
          )}

          <Md3Switch
            checked={newConn.isEnabled}
            onChange={(next) => setNewConn((p) => ({ ...p, isEnabled: next }))}
            label="Conexión habilitada"
          />
        </form>
      </GlobalContentModal>
    </div>
  );
}

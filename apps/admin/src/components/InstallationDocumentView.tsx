import {
  Calendar,
  CheckCircle2,
  Circle,
  MapPin,
  Package,
  Phone,
  Router,
  ShieldCheck,
  Signal,
  User,
  Wifi,
} from 'lucide-react';
import type {
  InstallationChecklist,
  InstallationRecordItem,
  InstallationStatus,
  PublicInstallationBranding,
} from '@fastline/shared';

const STATUS_CONFIG: Record<
  InstallationStatus,
  { label: string; bg: string; text: string; border: string }
> = {
  DRAFT: {
    label: 'Borrador',
    bg: '#f4f4f5',
    text: '#52525b',
    border: '#d4d4d8',
  },
  SCHEDULED: {
    label: 'Programado',
    bg: '#fef3c7',
    text: '#b45309',
    border: '#fcd34d',
  },
  IN_PROGRESS: {
    label: 'En progreso',
    bg: '#fef3c7',
    text: '#b45309',
    border: '#fcd34d',
  },
  INSTALLED: {
    label: 'Instalado',
    bg: '#dcfce7',
    text: '#15803d',
    border: '#86efac',
  },
  COMPLETED: {
    label: 'Instalado',
    bg: '#dcfce7',
    text: '#15803d',
    border: '#86efac',
  },
  CANCELLED: {
    label: 'Cancelada',
    bg: '#fee2e2',
    text: '#b91c1c',
    border: '#fca5a5',
  },
};

const CHECKLIST_LABELS: ReadonlyArray<{ key: keyof InstallationChecklist; label: string }> = [
  { key: 'signalTested', label: 'Potencia y señal óptica verificadas' },
  { key: 'speedTested', label: 'Prueba de velocidad realizada' },
  { key: 'wifiConfigured', label: 'Red Wi-Fi configurada y entregada' },
  { key: 'cablesLabeled', label: 'Cableado ordenado y etiquetado' },
  { key: 'customerTrained', label: 'Cliente orientado sobre el servicio' },
];

function formatDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat('es', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

interface InstallationDocumentViewProps {
  record: InstallationRecordItem;
  branding: PublicInstallationBranding;
  compact?: boolean;
}

export function InstallationDocumentView({
  record,
  branding,
  compact = false,
}: InstallationDocumentViewProps) {
  const accent = branding.accentColor || '#0070F3';
  const statusMeta = STATUS_CONFIG[record.status];
  const logoSrc = branding.logoLightUrl || branding.logoDarkUrl || branding.faviconUrl || null;
  const isDarkOnlyLogo = !branding.logoLightUrl && Boolean(branding.logoDarkUrl);
  const completedChecks = CHECKLIST_LABELS.filter((c) => Boolean(record.checklist?.[c.key])).length;

  return (
    <article
      className={`bg-white text-zinc-900 rounded-3xl border border-zinc-200 overflow-hidden shadow-sm print:shadow-none print:border-zinc-300 print:rounded-none ${
        compact ? 'text-[12px]' : 'text-[13px]'
      }`}
    >
      {/* Top Accent Bar */}
      <div className="h-1.5 w-full" style={{ backgroundColor: accent }} />

      {/* Document Header */}
      <div
        className={`${compact ? 'p-4 sm:p-5' : 'p-6 sm:p-8'} border-b border-zinc-200 flex flex-col sm:flex-row sm:items-start sm:justify-between print-keep-row gap-4`}
      >
        <div className="flex items-start gap-3.5 min-w-0">
          {logoSrc ? (
            <div
              className={
                isDarkOnlyLogo
                  ? 'px-2.5 py-1.5 rounded-xl bg-zinc-900 inline-flex items-center shrink-0'
                  : 'inline-flex items-center shrink-0'
              }
            >
              <img
                src={logoSrc}
                alt={branding.tradeName}
                className={`${compact ? 'h-9 max-w-[140px]' : 'h-12 max-w-[180px]'} w-auto object-contain shrink-0`}
              />
            </div>
          ) : (
            <div
              className={`${compact ? 'w-10 h-10 text-sm' : 'w-12 h-12 text-base'} rounded-2xl flex items-center justify-center font-bold text-white shrink-0`}
              style={{ backgroundColor: accent }}
            >
              {(branding.tradeName || 'F').slice(0, 2).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <h2 className={`${compact ? 'text-base' : 'text-lg'} font-bold tracking-tight text-zinc-900 truncate`}>
              {branding.tradeName}
            </h2>
            <p className="text-xs text-zinc-500 truncate">{branding.legalName}</p>
            {(branding.supportEmail || branding.phone) && (
              <p className="text-[11px] text-zinc-500 mt-0.5 truncate">
                {[branding.supportEmail, branding.phone].filter(Boolean).join(' · ')}
              </p>
            )}
          </div>
        </div>

        <div className="sm:text-right print-keep-right shrink-0 space-y-1.5">
          <div className="text-[10px] font-semibold uppercase tracking-widest text-zinc-400">
            Acta de Instalación
          </div>
          <div className={`${compact ? 'text-base' : 'text-lg'} font-mono font-bold text-zinc-900`}>
            {record.code ?? 'ACTA'}
          </div>
          <div className="flex sm:justify-end print:justify-end items-center gap-2 flex-wrap">
            <span
              className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border"
              style={{
                backgroundColor: statusMeta.bg,
                color: statusMeta.text,
                borderColor: statusMeta.border,
              }}
            >
              {statusMeta.label}
            </span>
            <span className="inline-flex items-center gap-1 text-[11px] text-zinc-500">
              <Calendar className="w-3 h-3" />
              {formatDate(record.installedAt)}
            </span>
          </div>
        </div>
      </div>

      {/* Body */}
      <div className={`${compact ? 'p-4 sm:p-5 space-y-4' : 'p-6 sm:p-8 space-y-6'}`}>
        {/* Highlight Row */}
        <div className="grid grid-cols-1 sm:grid-cols-3 print:grid-cols-3 print-keep-3col gap-3">
          <div className="rounded-2xl bg-zinc-50 border border-zinc-200/80 p-3.5">
            <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
              <Wifi className="w-3 h-3" style={{ color: accent }} />
              Servicio / Plan
            </div>
            <div className="font-semibold text-zinc-900 mt-1 truncate">
              {record.service?.name ?? 'Sin plan asignado'}
            </div>
            {record.service?.downloadMbps ? (
              <div className="text-[11px] text-zinc-500 mt-0.5">
                {record.service.downloadMbps} Mbps máx. ·{' '}
                <span className="font-semibold text-zinc-700">
                  {Math.round(record.service.downloadMbps * 0.7)} Mbps mín. (70%)
                </span>
              </div>
            ) : null}
          </div>

          <div className="rounded-2xl bg-zinc-50 border border-zinc-200/80 p-3.5">
            <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
              <Signal className="w-3 h-3" style={{ color: accent }} />
              Potencia Óptica
            </div>
            <div className="font-semibold font-mono text-zinc-900 mt-1">
              {record.opticalPowerDbm || '—'}
            </div>
            <div className="text-[11px] text-zinc-500 mt-0.5 truncate">
              {record.vlanOrPppoe || 'Sin VLAN/PPPoE'}
            </div>
          </div>

          <div className="rounded-2xl bg-zinc-50 border border-zinc-200/80 p-3.5">
            <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
              <ShieldCheck className="w-3 h-3" style={{ color: accent }} />
              Verificación Técnica
            </div>
            <div className="font-semibold text-zinc-900 mt-1">
              {completedChecks} de {CHECKLIST_LABELS.length} items
            </div>
            <div className="text-[11px] text-zinc-500 mt-0.5">
              {record.customerSignature ? 'Firmada por cliente' : 'Pendiente de firma'}
            </div>
          </div>
        </div>

        {/* Client & Technical Details */}
        <div className="grid grid-cols-1 md:grid-cols-2 print:grid-cols-2 print-keep-2col gap-4">
          <div className="rounded-2xl border border-zinc-200 p-4 space-y-2.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
              <User className="w-3.5 h-3.5" style={{ color: accent }} />
              Datos del Cliente
            </div>
            <div className="space-y-1.5">
              <div>
                <span className="text-[10px] text-zinc-400 uppercase block">Nombre completo</span>
                <span className="font-semibold text-zinc-900">{record.customer.fullName}</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <span className="text-[10px] text-zinc-400 uppercase block">Documento</span>
                  <span className="font-medium text-zinc-800">
                    {[record.customer.documentType, record.customer.documentNumber]
                      .filter(Boolean)
                      .join(' ') || '—'}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-zinc-400 uppercase block">Teléfono</span>
                  <span className="font-medium text-zinc-800 inline-flex items-center gap-1">
                    {record.customer.phone ? (
                      <>
                        <Phone className="w-3 h-3 text-zinc-400" />
                        {record.customer.phone}
                      </>
                    ) : (
                      '—'
                    )}
                  </span>
                </div>
              </div>
              <div>
                <span className="text-[10px] text-zinc-400 uppercase block">Dirección</span>
                <span className="font-medium text-zinc-800 inline-flex items-start gap-1">
                  <MapPin className="w-3 h-3 text-zinc-400 mt-0.5 shrink-0" />
                  <span>
                    {[record.address ?? record.customer.address, record.zone, record.city]
                      .filter(Boolean)
                      .join(', ') || '—'}
                  </span>
                </span>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-zinc-200 p-4 space-y-2.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
              <Router className="w-3.5 h-3.5" style={{ color: accent }} />
              Equipo y Red
            </div>
            <div className="space-y-1.5">
              <div>
                <span className="text-[10px] text-zinc-400 uppercase block">Técnico responsable</span>
                <span className="font-semibold text-zinc-900">
                  {record.technicianName ?? record.technician?.fullName ?? '—'}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <span className="text-[10px] text-zinc-400 uppercase block">Modelo ONU / Router</span>
                  <span className="font-medium text-zinc-800">{record.routerModel || '—'}</span>
                </div>
                <div>
                  <span className="text-[10px] text-zinc-400 uppercase block">Serie / MAC / PON</span>
                  <span className="font-medium font-mono text-zinc-800 break-all">
                    {record.routerSerial || '—'}
                  </span>
                </div>
              </div>
              <div>
                <span className="text-[10px] text-zinc-400 uppercase block">Coordenadas GPS</span>
                <span className="font-medium font-mono text-zinc-800">
                  {record.coordinates || '—'}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Equipos Utilizados Table */}
        {record.materials && record.materials.some((m) => m.kind === 'equipment') && (
          <div className="rounded-2xl border border-zinc-200 overflow-hidden">
            <div className="px-4 py-2.5 bg-zinc-50 border-b border-zinc-200 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
              <Router className="w-3.5 h-3.5" style={{ color: accent }} />
              Equipos y Accesorios Instalados
            </div>
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-zinc-200 text-[10px] uppercase tracking-wider text-zinc-400">
                  <th className="py-2 px-4 font-semibold">Equipo</th>
                  <th className="py-2 px-4 font-semibold">Marca</th>
                  {!compact && <th className="py-2 px-4 font-semibold">MAC</th>}
                  <th className="py-2 px-4 font-semibold">Serie (SN)</th>
                  <th className="py-2 px-4 font-semibold text-right w-20">Cant.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {record.materials
                  .filter((m) => m.kind === 'equipment')
                  .map((m, i) => (
                    <tr key={`eq-${m.name}-${i}`}>
                      <td className="py-2 px-4 font-medium text-zinc-800">{m.name}</td>
                      <td className="py-2 px-4 text-zinc-600">{m.brand || '—'}</td>
                      {!compact && (
                        <td className="py-2 px-4 font-mono text-zinc-500">{m.mac || '—'}</td>
                      )}
                      <td className="py-2 px-4 font-mono text-zinc-500">{m.serial || '—'}</td>
                      <td className="py-2 px-4 text-right text-zinc-600">{m.quantity}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Materiales Utilizados Table */}
        <div className="rounded-2xl border border-zinc-200 overflow-hidden">
          <div className="px-4 py-2.5 bg-zinc-50 border-b border-zinc-200 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
            <Package className="w-3.5 h-3.5" style={{ color: accent }} />
            Materiales Utilizados
          </div>
          {record.materials && record.materials.some((m) => (m.kind ?? 'material') === 'material') ? (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-zinc-200 text-[10px] uppercase tracking-wider text-zinc-400">
                  <th className="py-2 px-4 font-semibold">Descripción</th>
                  <th className="py-2 px-4 font-semibold text-right w-28">Cantidad</th>
                  {!compact && <th className="py-2 px-4 font-semibold w-40">Serie / Obs.</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {record.materials
                  .filter((m) => (m.kind ?? 'material') === 'material')
                  .map((m, i) => (
                    <tr key={`mat-${m.name}-${i}`}>
                      <td className="py-2 px-4 font-medium text-zinc-800">{m.name}</td>
                      <td className="py-2 px-4 text-right text-zinc-600">
                        {m.quantity} {m.unit}
                      </td>
                      {!compact && (
                        <td className="py-2 px-4 font-mono text-zinc-500">{m.serial || '—'}</td>
                      )}
                    </tr>
                  ))}
              </tbody>
            </table>
          ) : (
            <div className="px-4 py-4 text-xs text-zinc-400 text-center">
              No se registraron materiales adicionales.
            </div>
          )}
        </div>

        {/* Checklist */}
        <div className="rounded-2xl border border-zinc-200 p-4 space-y-2.5 print-avoid-break">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
            Lista de Verificación Técnica
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 print:grid-cols-2 print-keep-2col gap-2">
            {CHECKLIST_LABELS.map((item) => {
              const checked = Boolean(record.checklist?.[item.key]);
              return (
                <div
                  key={item.key}
                  className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs ${
                    checked
                      ? 'bg-zinc-50 border-zinc-300 text-zinc-900 font-medium'
                      : 'bg-white border-zinc-200/70 text-zinc-400'
                  }`}
                >
                  {checked ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0" style={{ color: accent }} />
                  ) : (
                    <Circle className="w-4 h-4 shrink-0 text-zinc-300" />
                  )}
                  <span>{item.label}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Evidencias fotográficas y videos */}
        {Array.isArray(record.evidencePhotos) && record.evidencePhotos.length > 0 && (
          <div className="rounded-2xl border border-zinc-200 p-4 space-y-2.5 print-avoid-break">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
              Evidencias de Instalación ({record.evidencePhotos.length})
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 print:grid-cols-3 print-keep-3col gap-2.5">
              {record.evidencePhotos.map((url, idx) => {
                const lower = url.toLowerCase().split('?')[0] ?? '';
                const isVideo =
                  lower.startsWith('data:video/') ||
                  lower.endsWith('.mp4') ||
                  lower.endsWith('.webm') ||
                  lower.endsWith('.mov') ||
                  lower.endsWith('.3gp') ||
                  lower.endsWith('.mkv');
                if (isVideo) {
                  return (
                    <div
                      key={`ev-${idx}`}
                      className="rounded-xl border border-zinc-200 overflow-hidden bg-zinc-950"
                    >
                      <video
                        src={url}
                        controls
                        playsInline
                        preload="metadata"
                        className="w-full h-32 object-cover print:hidden"
                      />
                      <div className="hidden print:flex h-24 items-center justify-center bg-zinc-100 text-[10px] text-zinc-600 p-2 text-center">
                        Video de evidencia #{idx + 1} (ver en enlace digital)
                      </div>
                    </div>
                  );
                }
                return (
                  <div
                    key={`ev-${idx}`}
                    className="rounded-xl border border-zinc-200 overflow-hidden bg-zinc-50"
                  >
                    <img
                      src={url}
                      alt={`Evidencia ${idx + 1}`}
                      className="w-full h-32 object-cover"
                    />
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Observations */}
        {record.observations && (
          <div className="rounded-2xl border border-zinc-200 bg-zinc-50/70 p-4 space-y-1 print-avoid-break">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
              Observaciones
            </div>
            <p className="text-zinc-700 whitespace-pre-wrap leading-relaxed">
              {record.observations}
            </p>
          </div>
        )}

        {/* Official Service Rules Footer Box (matching Hoja de Instalación) */}
        <div className="rounded-2xl border border-zinc-200 bg-zinc-50 p-4 space-y-1.5 text-[11px] text-zinc-600 print-avoid-break">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
            Condiciones del servicio
          </div>
          <ul className="list-disc pl-4 space-y-0.5">
            <li>Todo reporte por falla de su servicio tiene un plazo de <strong>12 a 24 horas</strong> para solucionarlo.</li>
            <li>Al cancelar el servicio, se procede al retiro de todos los equipos en comodato (ONU/módem, router, etc.) en un plazo de hasta 15 días calendario.</li>
            <li>La velocidad mínima garantizada es el <strong>70%</strong> de la velocidad máxima contratada (medición por cable Ethernet).</li>
            <li>Con la firma del presente documento el cliente manifiesta su conformidad con la atención e instalación realizada.</li>
          </ul>
        </div>

        {/* Signatures */}
        <div className="grid grid-cols-1 sm:grid-cols-2 print:grid-cols-2 print-keep-2col gap-4 pt-2 print-avoid-break">
          <div className="rounded-2xl border border-zinc-200 p-4 text-center bg-white">
            {record.customerSignature ? (
              <img
                src={record.customerSignature}
                alt="Firma del cliente"
                className={`${compact ? 'h-16' : 'h-24'} mx-auto object-contain`}
              />
            ) : (
              <div
                className={`${compact ? 'h-16' : 'h-24'} flex items-center justify-center text-xs text-zinc-300`}
              >
                Pendiente de firma
              </div>
            )}
            <div className="border-t border-zinc-300 mt-2 pt-2">
              <div className="font-semibold text-zinc-900 text-xs">
                {record.signedByName ?? record.customer.fullName}
              </div>
              <div className="text-[11px] text-zinc-500">
                Cliente · Doc: {record.signedByDocument ?? record.customer.documentNumber ?? '—'}
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-zinc-200 p-4 text-center bg-white">
            {record.technicianSignature ? (
              <img
                src={record.technicianSignature}
                alt="Firma del técnico"
                className={`${compact ? 'h-16' : 'h-24'} mx-auto object-contain`}
              />
            ) : (
              <div
                className={`${compact ? 'h-16' : 'h-24'} flex items-center justify-center text-xs text-zinc-300`}
              >
                Pendiente de firma
              </div>
            )}
            <div className="border-t border-zinc-300 mt-2 pt-2">
              <div className="font-semibold text-zinc-900 text-xs">
                {record.technicianName ?? record.technician?.fullName ?? 'Técnico Instalador'}
              </div>
              <div className="text-[11px] text-zinc-500">Técnico Instalador</div>
            </div>
          </div>
        </div>
      </div>

      {/* Document Footer */}
      <div className="px-6 py-3.5 bg-zinc-50 border-t border-zinc-200 flex flex-col sm:flex-row sm:items-center sm:justify-between print-keep-row gap-1 text-[11px] text-zinc-500">
        <span>
          {branding.legalName}
          {branding.address ? ` · ${branding.address}` : ''}
        </span>
        <span className="font-mono">Documento digital · {record.code ?? record.id}</span>
      </div>
    </article>
  );
}

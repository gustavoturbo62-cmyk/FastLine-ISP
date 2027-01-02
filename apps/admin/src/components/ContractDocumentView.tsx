import {
  ArrowDown,
  ArrowUp,
  Ban,
  Check,
  FileText,
  Phone,
  Receipt,
  Search,
  ShieldAlert,
  Smartphone,
  ThumbsDown,
  User,
  UserCheck,
  Wrench,
} from 'lucide-react';

export interface ContractDocumentBranding {
  tradeName: string;
  legalName: string;
  taxId?: string | null;
  address?: string | null;
  supportEmail?: string | null;
  supportPhone?: string | null;
  website?: string | null;
  logoLightUrl?: string | null;
  logoDarkUrl?: string | null;
  faviconUrl?: string | null;
  accentColor?: string;
}

export interface ContractDocumentCustomer {
  code?: string | null;
  fullName: string;
  documentType?: string | null;
  documentNumber?: string | null;
  nationality?: string | null;
  legalRepName?: string | null;
  legalRepDocument?: string | null;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  city?: string | null;
  zone?: string | null;
}

export interface ContractDocumentService {
  name: string;
  priceCents: number;
  currency?: string | null;
  downloadMbps?: number | null;
  uploadMbps?: number | null;
  promotionName?: string | null;
  isMigration?: boolean;
}

export interface ContractDocumentMeta {
  title?: string;
  versionLabel?: string;
  installationFee?: string | number | null;
  billingDays?: number;
  signedAt?: string | Date | null;
  customerSignature?: string | null;
  companySignature?: string | null;
  contentFilterEnabled?: boolean;
}

export interface ContractDocumentViewProps {
  id?: string;
  compact?: boolean;
  branding: ContractDocumentBranding;
  customer: ContractDocumentCustomer;
  service?: ContractDocumentService | null;
  meta?: ContractDocumentMeta;
}

function formatPriceAmount(cents: number): string {
  return (cents / 100).toFixed(2).replace(/\.00$/, '');
}

function formatDateParts(raw?: string | Date | null): { date: string; time: string } {
  const dt = raw ? new Date(raw) : new Date();
  if (Number.isNaN(dt.getTime())) {
    return { date: '—', time: '—' };
  }
  const dd = String(dt.getDate()).padStart(2, '0');
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const yyyy = dt.getFullYear();
  const hh = String(dt.getHours()).padStart(2, '0');
  const min = String(dt.getMinutes()).padStart(2, '0');
  return { date: `${dd}/${mm}/${yyyy}`, time: `${hh}:${min}` };
}

function SectionBar({
  icon: Icon,
  title,
  accent,
  solid = false,
}: {
  icon: typeof FileText;
  title: string;
  accent: string;
  solid?: boolean;
}) {
  if (solid) {
    return (
      <div
        className="flex items-center gap-2 px-3 py-1.5 rounded-r-full rounded-l-md text-white font-bold text-[11px] uppercase tracking-wide mb-2.5"
        style={{ backgroundColor: accent }}
      >
        <Icon className="w-3.5 h-3.5 shrink-0" />
        <span>{title}</span>
      </div>
    );
  }
  return (
    <div className="flex items-center gap-2 mb-2.5">
      <span
        className="w-6 h-6 rounded-md inline-flex items-center justify-center text-white shrink-0"
        style={{ backgroundColor: accent }}
      >
        <Icon className="w-3.5 h-3.5" />
      </span>
      <div
        className="flex-1 px-3 py-1 rounded-r-full text-[11px] font-bold uppercase tracking-wide"
        style={{
          backgroundColor: '#e4e4e7',
          color: accent,
        }}
      >
        {title}
      </div>
    </div>
  );
}

function CheckMarkBox({ checked, label }: { checked: boolean; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] text-zinc-800">
      <span
        className="w-3.5 h-3.5 inline-flex items-center justify-center rounded-[3px] border border-zinc-300 text-[10px] font-bold"
        style={{ backgroundColor: '#f4f4f5', color: '#18181b' }}
      >
        {checked ? 'X' : ''}
      </span>
      <span>{label}</span>
    </span>
  );
}

export function ContractDocumentView({
  id = 'contract-document-view',
  compact = false,
  branding,
  customer,
  service,
  meta,
}: ContractDocumentViewProps) {
  const accent = branding.accentColor || '#094F98';
  const tradeName = branding.tradeName || 'FASTLINE';
  const legalName = branding.legalName || tradeName;
  const taxId = branding.taxId || '—';
  const companyAddress = branding.address || 'Domicilio fiscal registrado';
  const website = branding.website || 'fastline.pe';
  const phone = branding.supportPhone || '—';
  const versionLabel = meta?.versionLabel || 'Contrato tipo versión: 1.0';
  const title =
    meta?.title || 'CONTRATO DE PRESTACIÓN DEL SERVICIO DE ACCESO A INTERNET FIJO PREPAGO';

  const downMax = service?.downloadMbps ?? 100;
  const downMin = Math.round(downMax * 0.7);
  const upMax = service?.uploadMbps ?? downMax;
  const upMin = Math.round(upMax * 0.7);
  const priceDisplay = service ? formatPriceAmount(service.priceCents) : '0';
  const billingDays = meta?.billingDays || 30;
  const installFeeNum = Number(meta?.installationFee ?? 0);
  const hasInstallFee = Number.isFinite(installFeeNum) && installFeeNum > 0;
  const fullAddress = [customer.address, customer.zone, customer.city].filter(Boolean).join(' · ');
  const { date: signedDate, time: signedTime } = formatDateParts(meta?.signedAt);
  const logoSrc = branding.logoLightUrl || branding.logoDarkUrl || branding.faviconUrl || null;
  const isDarkOnlyLogo = !branding.logoLightUrl && Boolean(branding.logoDarkUrl);

  return (
    <div id={id} className="space-y-6 text-zinc-900 select-text">
      {/* ==================== PÁGINA 1 ==================== */}
      <article
        className={`bg-white rounded-2xl border border-zinc-200 shadow-sm print:shadow-none print:border-0 print:rounded-none print:p-4 ${
          compact ? 'p-4 sm:p-5' : 'p-5 sm:p-8'
        }`}
      >
        <div className={`grid grid-cols-1 md:grid-cols-2 print:grid-cols-2 print-keep-2col ${compact ? 'gap-4 sm:gap-5' : 'gap-6 sm:gap-8'}`}>
          {/* COLUMNA IZQUIERDA — PÁGINA 1 */}
          <div className="space-y-4">
            {/* Header Logo + Título */}
            <div className="flex items-start gap-3 pb-2">
              {logoSrc ? (
                <div
                  className={
                    isDarkOnlyLogo
                      ? 'px-2.5 py-1.5 rounded-lg bg-zinc-900 inline-flex items-center justify-center shrink-0 mt-0.5'
                      : 'inline-flex items-center shrink-0 mt-0.5'
                  }
                >
                  <img
                    src={logoSrc}
                    alt={tradeName}
                    className="h-9 max-w-[125px] w-auto object-contain shrink-0"
                  />
                </div>
              ) : (
                <div
                  className="px-2.5 py-1.5 rounded-lg font-extrabold text-sm tracking-tight text-white shrink-0"
                  style={{ backgroundColor: accent }}
                >
                  {tradeName}
                </div>
              )}
              <h2 className="text-[12.5px] leading-snug font-extrabold uppercase tracking-tight text-zinc-900">
                {title}
              </h2>
            </div>

            {/* 1) ¿QUÉ ESTÁS CONTRATANDO? */}
            <section>
              <SectionBar icon={FileText} title="1) ¿Qué estás contratando?" accent={accent} />
              <p className="text-[11px] leading-relaxed text-zinc-700">
                <strong>{legalName}</strong> ({tradeName})
                {taxId !== '—' ? `, con RUC ${taxId}` : ''}, con domicilio en {companyAddress}, se
                obliga a brindarte el servicio de acceso a Internet fijo prepago bajo las
                condiciones establecidas en el presente contrato.
              </p>
            </section>

            {/* 2) DATOS DEL ABONADO */}
            <section>
              <SectionBar icon={User} title="2) Datos del abonado" accent={accent} />
              <div className="space-y-2 text-[11px]">
                <div>
                  <div className="text-zinc-500 text-[10px]">Nombre / Razón social:</div>
                  <div className="font-semibold text-zinc-900 border-b border-zinc-300 pb-0.5 min-h-[18px]">
                    {customer.fullName || ' '}
                  </div>
                </div>
                <div>
                  <div className="text-zinc-500 text-[10px]">
                    Tipo y número de documento de identidad:
                  </div>
                  <div className="font-semibold text-zinc-900 border-b border-zinc-300 pb-0.5 min-h-[18px]">
                    {customer.documentType || 'DNI'}: {customer.documentNumber || '—'}
                  </div>
                </div>
                <div>
                  <div className="text-zinc-500 text-[10px]">Nacionalidad:</div>
                  <div className="font-semibold text-zinc-900 border-b border-zinc-300 pb-0.5 min-h-[18px]">
                    {customer.nationality || 'PERUANA'}
                  </div>
                </div>
                <div>
                  <div className="text-zinc-500 text-[10px]">Representante legal o apoderado:</div>
                  <div className="font-medium text-zinc-900 border-b border-zinc-300 pb-0.5 min-h-[18px]">
                    {customer.legalRepName || '\u00A0'}
                  </div>
                </div>
                <div>
                  <div className="text-zinc-500 text-[10px]">
                    Documento del representante legal o apoderado:
                  </div>
                  <div className="font-medium text-zinc-900 border-b border-zinc-300 pb-0.5 min-h-[18px]">
                    {customer.legalRepDocument || '\u00A0'}
                  </div>
                </div>
                <div>
                  <div className="text-zinc-500 text-[10px]">
                    Correo electrónico para comunicaciones y recibos:
                  </div>
                  <div className="font-medium text-zinc-900 border-b border-zinc-300 pb-0.5 min-h-[18px] break-all">
                    {customer.email || '\u00A0'}
                  </div>
                </div>
                <div>
                  <div className="text-zinc-500 text-[10px]">Número de contacto:</div>
                  <div className="font-medium text-zinc-900 border-b border-zinc-300 pb-0.5 min-h-[18px]">
                    {customer.phone || '\u00A0'}
                  </div>
                </div>
                <div>
                  <div className="text-zinc-500 text-[10px]">Dirección de instalación:</div>
                  <div className="font-medium text-zinc-900 border-b border-zinc-300 pb-0.5 min-h-[18px]">
                    {fullAddress || '\u00A0'}
                  </div>
                </div>
              </div>
            </section>

            {/* 3) SERVICIO CONTRATADO */}
            <section>
              <SectionBar icon={Smartphone} title="3) Servicio contratado" accent={accent} />
              <div className="space-y-1 text-[11px] text-zinc-800">
                <div>
                  <span className="text-zinc-500">Código de cliente: </span>
                  <span className="font-semibold font-mono">{customer.code || '—'}</span>
                </div>
                <div>
                  <span className="text-zinc-500">Plan tarifario contratado: </span>
                  <span className="font-semibold">{service?.name || 'Plan Fibra Óptica'}</span>
                </div>
                <div>
                  <span className="text-zinc-500">Promoción aplicable: </span>
                  <span className="font-medium">{service?.promotionName || '—'}</span>
                </div>
                <div className="flex items-center gap-5 pt-1.5">
                  <CheckMarkBox checked={!service?.isMigration} label="Nuevo servicio" />
                  <CheckMarkBox checked={Boolean(service?.isMigration)} label="Migración" />
                </div>
              </div>
            </section>

            {/* 4) ¿QUÉ DEBES SABER DE TU PLAN? */}
            <section>
              <SectionBar icon={Search} title="4) ¿Qué debes saber de tu plan?" accent={accent} />
              <div className="space-y-1.5 text-[11px] text-zinc-800">
                <div>
                  Tarifa del Plan:{' '}
                  <span className="font-bold border-b border-zinc-400 px-1.5">
                    S/ {priceDisplay}
                  </span>{' '}
                  por {billingDays} días
                </div>
                <div>
                  Tecnología: <strong>FTTH (Fibra Óptica)</strong>
                </div>
                <div>
                  Descarga: <strong>Ilimitada</strong>
                </div>

                <div className="pt-1.5 space-y-1">
                  <div className="font-semibold text-zinc-700">Tarifa de instalación:</div>
                  <div className="flex items-center gap-2">
                    <CheckMarkBox
                      checked={hasInstallFee}
                      label={`Al contado: S/ ${hasInstallFee ? installFeeNum.toFixed(2) : '________'}`}
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <CheckMarkBox checked={false} label="Financiado: S/ ________ en ___ cuotas." />
                  </div>
                </div>

                <div className="pt-1">
                  Detalle de la instalación:{' '}
                  <strong>{hasInstallFee ? `S/ ${installFeeNum.toFixed(2)}` : 'Sin costo'}</strong>
                </div>
                <div className="text-[10.5px] font-medium text-zinc-600 pt-1">
                  Todos los importes detallados incluyen IGV.
                </div>
              </div>
            </section>
          </div>

          {/* COLUMNA DERECHA — PÁGINA 1 */}
          <div className="space-y-4 flex flex-col">
            {/* 5) ¿QUÉ INCLUYE TU PLAN? */}
            <section className="space-y-3">
              <SectionBar icon={Check} title="5) ¿Qué incluye tu plan?" accent={accent} solid />
              <div className="text-[11px] leading-snug text-zinc-700">
                <div className="font-semibold text-zinc-900">Velocidad del Internet fijo:</div>
                <p>
                  Garantizamos una velocidad mínima equivalente al 70% de la velocidad máxima del
                  plan contratado.
                </p>
              </div>

              {/* Tabla de velocidades Bajada / Subida */}
              <div className="rounded-xl overflow-hidden border border-zinc-200 text-center text-[11px]">
                <div
                  className="grid grid-cols-2 text-white font-bold"
                  style={{ backgroundColor: accent }}
                >
                  <div className="py-2 px-2 flex items-center justify-center gap-1.5 border-r border-white/25">
                    <span>Bajada (Descarga) Mbps</span>
                    <ArrowDown className="w-4 h-4 shrink-0" />
                  </div>
                  <div className="py-2 px-2 flex items-center justify-center gap-1.5">
                    <span>Subida (Carga) Mbps</span>
                    <ArrowUp className="w-4 h-4 shrink-0" />
                  </div>
                </div>
                <div
                  className="grid grid-cols-4 text-[9.5px] font-semibold text-zinc-700 border-b border-zinc-200"
                  style={{ backgroundColor: '#e0f2fe' }}
                >
                  <div className="py-1.5 px-1">Máxima</div>
                  <div className="py-1.5 px-1 border-r border-zinc-200">Mín. 70%</div>
                  <div className="py-1.5 px-1">Máxima</div>
                  <div className="py-1.5 px-1">Mín. 70%</div>
                </div>
                <div
                  className="grid grid-cols-4 font-bold text-zinc-900 tabular-nums"
                  style={{ backgroundColor: '#f0f9ff' }}
                >
                  <div className="py-2 px-1">{downMax}</div>
                  <div className="py-2 px-1 border-r border-zinc-200">{downMin}</div>
                  <div className="py-2 px-1">{upMax}</div>
                  <div className="py-2 px-1">{upMin}</div>
                </div>
              </div>

              {/* Viñetas parafraseadas */}
              <ul className="space-y-1.5 text-[11px] leading-relaxed text-zinc-700 list-disc pl-4">
                <li>
                  La medición de la velocidad mínima garantizada deberá efectuarse conectando tu
                  equipo directamente al router mediante cable Ethernet.
                </li>
                <li>
                  La calidad de la señal inalámbrica Wi-Fi depende del entorno físico donde se
                  ubique el equipo terminal, posibles interferencias y la distancia hacia tus
                  dispositivos.
                </li>
                <li>
                  El desempeño también estará sujeto a la capacidad técnica de los equipos y red
                  interna utilizados por el abonado.
                </li>
                <li>
                  Los equipos instalados son propiedad de <strong>{tradeName}</strong> y se
                  entregan en calidad de comodato únicamente mientras el servicio se mantenga
                  vigente; al concluir el contrato deberás restituirlos.
                </li>
                <li>
                  Tanto la renta del plan como la tarifa de instalación, de corresponder, se
                  facturan en soles (PEN).
                </li>
              </ul>

              {/* EQUIPOS */}
              <div className="pt-1 space-y-1 text-[11px] leading-relaxed text-zinc-700">
                <div className="font-bold text-zinc-900 uppercase">Equipos en comodato.-</div>
                <p>
                  La ONT indispensable para brindar el servicio se entrega en comodato, quedando el
                  abonado obligado a devolverla al término del presente contrato en condiciones
                  adecuadas, salvo el desgaste natural por uso regular, dentro de un plazo máximo de
                  quince (15) días calendario. Si deseas incorporar cobertura Wi-Fi adicional,
                  podrás solicitar el equipo terminal correspondiente a {tradeName}.
                </p>
              </div>
            </section>

            <div className="mt-auto pt-4 text-[10.5px] text-zinc-600">
              • Consulta el detalle de promociones y condiciones vigentes en:{' '}
              <span className="font-semibold text-zinc-900">{website}</span>
            </div>
          </div>
        </div>

        <div className="mt-5 pt-2 border-t border-zinc-200 text-right text-[10px] text-zinc-400">
          {versionLabel}
        </div>
      </article>

      {/* ==================== PÁGINA 2 ==================== */}
      <article
        className={`bg-white rounded-2xl border border-zinc-200 shadow-sm print:shadow-none print:border-0 print:rounded-none print:p-4 print:break-before-page print-page-break ${
          compact ? 'p-4 sm:p-5' : 'p-5 sm:p-8'
        }`}
      >
        <div className={`grid grid-cols-1 md:grid-cols-2 print:grid-cols-2 print-keep-2col ${compact ? 'gap-4 sm:gap-5' : 'gap-6 sm:gap-8'}`}>
          {/* COLUMNA IZQUIERDA — PÁGINA 2 */}
          <div className="space-y-4">
            {/* 6) INSTALACIÓN DEL SERVICIO */}
            <section>
              <SectionBar icon={Wrench} title="6) Instalación del servicio" accent={accent} />
              <ul className="space-y-1.5 text-[11px] leading-relaxed text-zinc-700 list-disc pl-4">
                <li>
                  Cuando el servicio requiera instalación técnica, se ejecutará en un plazo máximo de
                  dos (2) días hábiles desde la contratación, previa coordinación de fecha y horario
                  contigo.
                </li>
                <li>
                  Si la instalación no pudiera completarse en la cita acordada por causas ajenas a
                  la empresa, se programará un nuevo plazo de hasta dos (2) días hábiles.
                </li>
                <li>
                  De no concretarse la instalación dentro del plazo previsto, el contrato quedará
                  resuelto sin obligación alguna para ti, devolviéndose cualquier pago efectuado por
                  adelantado en un plazo máximo de siete (7) días hábiles.
                </li>
              </ul>
            </section>

            {/* 7) RECIBO Y PAGO DEL SERVICIO */}
            <section>
              <SectionBar icon={Receipt} title="7) Recibo y pago del servicio" accent={accent} />
              <ul className="space-y-1.5 text-[11px] leading-relaxed text-zinc-700 list-disc pl-4">
                <li>
                  Tu comprobante mensual comprende: a) el cargo fijo del plan contratado, b)
                  consumos adicionales, y/o c) servicios complementarios o equipos adquiridos, de
                  corresponder.
                </li>
                <li>
                  Los recibos se remiten cada mes al correo electrónico declarado en el numeral 2.
                  Si no registraste correo, se enviará notificación vía SMS o mensajería digital al
                  número de contacto, salvo que solicites entrega física en tu domicilio.
                </li>
                <li>
                  Deberás cancelar los importes facturados por la prestación del servicio como
                  máximo hasta la fecha de vencimiento indicada en el recibo.
                </li>
              </ul>
            </section>

            {/* 8) DERECHOS Y OBLIGACIONES */}
            <section>
              <SectionBar icon={ShieldAlert} title="8) Derechos y obligaciones" accent={accent} />
              <ul className="space-y-1.5 text-[11px] leading-relaxed text-zinc-700 list-disc pl-4">
                <li>
                  En la sección de información a abonados y usuarios de nuestra web ({website})
                  dispones de tus derechos, procedimiento de reclamos, supuestos de uso indebido e
                  indicadores de calidad.
                </li>
                <li>
                  Eres responsable del uso adecuado del servicio; está prohibido comercializarlo,
                  revenderlo a terceros o destinarlo a actividades no autorizadas.
                </li>
                <li>
                  Ante indicios de uso con fines ilícitos o falsedad en la información declarada,{' '}
                  <strong>{tradeName}</strong> podrá suspender el servicio y/o resolver este
                  contrato.
                </li>
                <li>
                  {tradeName} podrá deshabilitar conexiones adicionales no autorizadas o requerir su
                  contratación formal.
                </li>
                <li>
                  Deberás brindar facilidades de ingreso al personal técnico identificado de{' '}
                  {tradeName} para labores de instalación, verificación, mantenimiento o retiro de
                  equipos.
                </li>
                <li>
                  Te comprometes a conservar los equipos suministrados sin más desgaste que el uso
                  normal, evitando manipulaciones, traslados o disposiciones no autorizadas. Para
                  cualquier reubicación, comunícate con {tradeName}.
                </li>
                <li>
                  Asumes el costo de reposición o reparación ante daños o pérdida de los equipos y/o
                  infraestructura de propiedad de {tradeName} instalada en tu inmueble.
                </li>
              </ul>
            </section>

            {/* 9) MODIFICACIÓN DEL CONTRATO */}
            <section>
              <SectionBar icon={FileText} title="9) Modificación del contrato" accent={accent} />
              <p className="text-[11px] leading-relaxed text-zinc-700">
                {tradeName} solo podrá modificar las condiciones de este contrato por: a) ajuste al
                alza o reducción de tarifas debidamente informado; o b) incremento de beneficios
                como mayor velocidad, capacidad o prestaciones del plan.
              </p>
            </section>
          </div>

          {/* COLUMNA DERECHA — PÁGINA 2 */}
          <div className="space-y-4 flex flex-col">
            {/* 10) BAJA DE TU SERVICIO */}
            <section>
              <SectionBar icon={ThumbsDown} title="10) Baja de tu servicio" accent={accent} />
              <p className="text-[11px] leading-relaxed text-zinc-700">
                Si deseas concluir el contrato, podrás solicitar la baja a {tradeName} y se hará
                efectiva en un plazo máximo de cinco (5) días hábiles. También podrás programar la
                fecha exacta de baja con hasta un (1) mes de anticipación.
              </p>
            </section>

            {/* 11) BLOQUEO DE PÁGINAS WEB */}
            <section>
              <SectionBar icon={Ban} title="11) Bloqueo de páginas web" accent={accent} />
              <div className="space-y-2 text-[11px] text-zinc-700">
                <p>
                  ¿Deseas activar un filtro para restringir el acceso a páginas web con contenido
                  pornográfico o violento?
                </p>
                <div className="flex items-center gap-6">
                  <CheckMarkBox checked={Boolean(meta?.contentFilterEnabled)} label="Sí" />
                  <CheckMarkBox checked={!meta?.contentFilterEnabled} label="No" />
                </div>
                <p className="text-[10.5px]">
                  Consulta la Política de Uso de Internet en:{' '}
                  <strong className="text-zinc-900">{website}</strong>
                </p>
                <div className="flex items-center gap-4 text-[10.5px]">
                  <CheckMarkBox checked={true} label="Gratuito" />
                  <span>o</span>
                  <span>
                    Tarifa adicional: <span className="border-b border-zinc-400 px-2">S/ 0</span>
                  </span>
                </div>
              </div>
            </section>

            {/* 12) COMUNÍCATE CON LA EMPRESA */}
            <section>
              <SectionBar icon={Phone} title="12) Comunícate con la empresa" accent={accent} />
              <div
                className="rounded-lg overflow-hidden border border-zinc-200 text-[11px]"
                style={{ backgroundColor: '#e0f2fe' }}
              >
                {[
                  { label: 'Canal telefónico', value: phone },
                  { label: 'Página web', value: website },
                  { label: 'Centros de atención', value: website },
                  { label: 'WhatsApp', value: phone },
                ].map((row, idx) => (
                  <div
                    key={row.label}
                    className={`grid grid-cols-[120px_1fr] ${
                      idx > 0 ? 'border-t border-white/80' : ''
                    }`}
                  >
                    <div className="px-2.5 py-1.5 font-semibold text-zinc-800 border-r border-white/80">
                      {row.label}
                    </div>
                    <div className="px-2.5 py-1.5 text-zinc-900 font-medium break-all">
                      {row.value}
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* 13) USO DE TUS DATOS PERSONALES */}
            <section>
              <SectionBar icon={UserCheck} title="13) Uso de tus datos personales" accent={accent} />
              <p className="text-[11px] leading-relaxed text-zinc-700">
                <strong>{tradeName}</strong> realiza el tratamiento de tus datos personales con la
                finalidad exclusiva de ejecutar y gestionar el servicio contratado. Asimismo, te
                informa las condiciones de dicho tratamiento y requerirá tu consentimiento expreso
                antes de remitirte comunicaciones publicitarias, promociones u otros fines
                comerciales.
              </p>
            </section>

            {/* 14) ACEPTACIÓN DEL CONTRATO */}
            <section>
              <SectionBar icon={Check} title="14) Aceptación del contrato" accent={accent} />
              <p className="text-[11px] leading-relaxed text-zinc-700">
                La conformidad con este contrato se formaliza mediante firma manuscrita, validación
                biométrica de huella dactilar o firma electrónica en su versión digital. La cartilla
                informativa y acta de instalación adjuntas forman parte integrante del presente
                documento.
              </p>
            </section>

            {/* BLOQUE DE FIRMAS */}
            <div className="mt-auto pt-4 space-y-4">
              <div className="grid grid-cols-2 gap-5 text-center">
                <div>
                  <div className="h-14 flex items-end justify-center pb-1">
                    {meta?.companySignature ? (
                      <img
                        src={meta.companySignature}
                        alt="Firma empresa"
                        className="max-h-12 object-contain"
                      />
                    ) : null}
                  </div>
                  <div className="border-t border-zinc-400 pt-1 text-[10.5px] font-bold uppercase text-zinc-800 truncate">
                    {legalName}
                  </div>
                </div>
                <div>
                  <div className="h-14 flex items-end justify-center pb-1">
                    {meta?.customerSignature ? (
                      <img
                        src={meta.customerSignature}
                        alt="Firma abonado"
                        className="max-h-12 object-contain"
                      />
                    ) : null}
                  </div>
                  <div className="border-t border-zinc-400 pt-1 text-[10.5px] font-bold uppercase text-zinc-800">
                    ABONADO
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-4 text-[10.5px] text-zinc-700 pt-1">
                <div>
                  Fecha:{' '}
                  <span className="border-b border-zinc-400 px-3 font-medium">{signedDate}</span>
                </div>
                <div>
                  Hora:{' '}
                  <span className="border-b border-zinc-400 px-3 font-medium">{signedTime}</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-5 pt-2 border-t border-zinc-200 text-right text-[10px] text-zinc-400">
          {versionLabel}
        </div>
      </article>
    </div>
  );
}

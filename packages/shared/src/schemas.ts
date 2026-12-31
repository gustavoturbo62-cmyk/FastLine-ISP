import { z } from 'zod';
import {
  BILLING_CYCLES,
  CABLE_SERVICE_TYPES,
  CALENDAR_STYLES,
  CONTENT_MODAL_STYLES,
  CONVERSATION_CHANNELS,
  CONVERSATION_STATUSES,
  CPE_OWNERSHIP_TYPES,
  CUSTOMER_STATUSES,
  CUSTOMER_TYPES,
  DATE_STYLES,
  INPUT_STYLES,
  INSTALLATION_STATUSES,
  MESSAGE_SENDER_TYPES,
  MODAL_POSITIONS,
  MODAL_STYLES,
  NETWORK_ACCESS_TYPES,
  NUMBER_INPUT_STYLES,
  OFFCANVAS_STYLES,
  SERVICE_CATEGORIES,
  SERVICE_QOS_MODES,
  SERVICE_STATUSES,
  TABLE_STYLES,
  THEME_MODES,
  TOAST_POSITIONS,
  TOAST_STYLES,
} from './enums.js';

export const hexColorSchema = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, 'Color hexadecimal inválido (ej. #000000)');

export const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, 'El correo es obligatorio')
    .email('Ingresa un correo electrónico válido'),
  password: z
    .string()
    .min(8, 'La contraseña debe tener al menos 8 caracteres'),
  rememberMe: z.boolean().optional().default(true),
});

export type LoginInput = z.infer<typeof loginSchema>;

export const pinFormatSchema = z
  .string()
  .trim()
  .regex(/^(\d{6}|\d{8})$/, 'El PIN debe tener exactamente 6 u 8 dígitos numéricos.');

export const loginPinSchema = z.object({
  pin: pinFormatSchema,
  rememberMe: z.boolean().optional().default(true),
});

export type LoginPinInput = z.infer<typeof loginPinSchema>;

export const customerLoginSchema = z.object({
  dni: z
    .string()
    .trim()
    .min(6, 'Ingresa un DNI válido')
    .max(20, 'El DNI es demasiado largo')
    .regex(/^[a-zA-Z0-9-]+$/, 'El DNI solo debe contener números o letras'),
  verificationCode: z.string().trim().max(40, 'Código de verificación demasiado largo').optional().default(''),
  rememberMe: z.boolean().optional().default(true),
});

export type CustomerLoginInput = z.infer<typeof customerLoginSchema>;

export const appearanceSchema = z.object({
  presetName: z.string().default('vercel-minimal'),
  defaultThemeMode: z.enum(THEME_MODES).default('SYSTEM'),
  allowUserThemeToggle: z.boolean().default(true),

  lightPrimaryColor: hexColorSchema.default('#000000'),
  lightPrimaryForeground: hexColorSchema.default('#FFFFFF'),
  lightSecondaryColor: hexColorSchema.default('#18181B'),
  lightAccentColor: hexColorSchema.default('#0070F3'),
  lightDangerColor: hexColorSchema.default('#EE0000'),
  lightBackgroundColor: hexColorSchema.default('#FAFAFA'),
  lightSurfaceColor: hexColorSchema.default('#FFFFFF'),

  darkPrimaryColor: hexColorSchema.default('#FFFFFF'),
  darkPrimaryForeground: hexColorSchema.default('#000000'),
  darkSecondaryColor: hexColorSchema.default('#E4E4E7'),
  darkAccentColor: hexColorSchema.default('#3291FF'),
  darkDangerColor: hexColorSchema.default('#FF4545'),
  darkBackgroundColor: hexColorSchema.default('#000000'),
  darkSurfaceColor: hexColorSchema.default('#0A0A0A'),

  borderRadius: z.string().default('0.5rem'),
  fontFamily: z.string().default('Geist'),
  fontScale: z.enum(['compact', 'normal', 'comfortable']).default('normal'),

  toastStyle: z.enum(TOAST_STYLES).default('MINIMAL'),
  toastPosition: z.enum(TOAST_POSITIONS).default('TOP_RIGHT'),
  toastDurationMs: z.number().int().min(1500).max(15000).default(4000),
  toastShowProgress: z.boolean().default(true),

  modalStyle: z.enum(MODAL_STYLES).default('CLEAN'),
  modalPosition: z.enum(MODAL_POSITIONS).default('CENTER'),
  modalBackdrop: z.enum(['blur', 'dim']).default('blur'),
  modalAnimation: z.enum(['scale', 'slide-up', 'fade']).default('scale'),

  tableStyle: z.enum(TABLE_STYLES).default('MINIMAL_CLEAN'),
  tableMobileLayout: z
    .enum(['stacked-cards', 'collapsible-rows'])
    .default('stacked-cards'),

  calendarStyle: z.enum(CALENDAR_STYLES).default('MINIMAL_CLEAN'),
  dateStyle: z.enum(DATE_STYLES).default('INPUT_ICON'),
  numberInputStyle: z.enum(NUMBER_INPUT_STYLES).default('STEPPER_SIDE'),

  inputStyle: z.enum(INPUT_STYLES).default('OUTLINED_CLEAN'),
  contentModalStyle: z.enum(CONTENT_MODAL_STYLES).default('CENTERED_CLEAN'),
  offCanvasStyle: z.enum(OFFCANVAS_STYLES).default('SLIDE_CLEAN'),
});

export type SystemAppearanceConfig = z.infer<typeof appearanceSchema>;

const optionalTrimmedString = (max = 200) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null));

export const createCustomerSchema = z.object({
  code: optionalTrimmedString(40),
  type: z.enum(CUSTOMER_TYPES).default('RESIDENTIAL'),
  fullName: z.string().trim().min(2, 'El nombre es obligatorio (mínimo 2 caracteres).').max(160),
  documentType: optionalTrimmedString(16),
  documentNumber: optionalTrimmedString(40),
  email: z
    .string()
    .trim()
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v.toLowerCase() : null))
    .refine((v) => v === null || z.string().email().safeParse(v).success, {
      message: 'Correo electrónico inválido.',
    }),
  phone: optionalTrimmedString(40),
  secondaryPhone: optionalTrimmedString(40),
  address: optionalTrimmedString(240),
  city: optionalTrimmedString(80),
  zone: optionalTrimmedString(80),
  status: z.enum(CUSTOMER_STATUSES).default('ACTIVE'),
  serviceId: optionalTrimmedString(64),
  autoBillingEnabled: z.boolean().optional().default(false),
  billingDay: z.number().int().min(1).max(28).nullable().optional(),
  billingDueDays: z.number().int().min(1).max(60).optional().default(15),
  notes: optionalTrimmedString(2000),
  pppoeUsername: optionalTrimmedString(120),
  pppoePassword: optionalTrimmedString(120),
  onuSerial: optionalTrimmedString(120),
  mikrotikConnectionId: optionalTrimmedString(64),
  smartoltConnectionId: optionalTrimmedString(64),
  networkAccessType: z.enum(NETWORK_ACCESS_TYPES).nullable().optional(),
  subnetId: optionalTrimmedString(64),
  ipAddress: optionalTrimmedString(64),
  macAddress: optionalTrimmedString(32),
  cpeModel: optionalTrimmedString(120),
  cpeOwnership: z.enum(CPE_OWNERSHIP_TYPES).nullable().optional(),
  installationPriceCents: z.number().int().min(0).max(100_000_000).nullable().optional(),
  routerIp: optionalTrimmedString(64),
  wifiSsid: optionalTrimmedString(120),
  wifiPassword: optionalTrimmedString(120),
  ttlChange: z.boolean().optional(),
  dnsFilter: z.boolean().optional(),
  accessPorts: z
    .object({
      http: z.number().int().min(1).max(65535).nullable().optional(),
      https: z.number().int().min(1).max(65535).nullable().optional(),
      ssh: z.number().int().min(1).max(65535).nullable().optional(),
      winbox: z.number().int().min(1).max(65535).nullable().optional(),
      telnet: z.number().int().min(1).max(65535).nullable().optional(),
      api: z.number().int().min(1).max(65535).nullable().optional(),
      apiSsl: z.number().int().min(1).max(65535).nullable().optional(),
      ftp: z.number().int().min(1).max(65535).nullable().optional(),
    })
    .nullable()
    .optional(),
  autoProvisionMikrotik: z.boolean().optional(),
});

export type CreateCustomerInput = z.infer<typeof createCustomerSchema>;

export const updateCustomerSchema = createCustomerSchema.partial();

export type UpdateCustomerInput = z.infer<typeof updateCustomerSchema>;

export const createServiceSchema = z.object({
  code: optionalTrimmedString(40),
  name: z.string().trim().min(2, 'El nombre del servicio es obligatorio.').max(140),
  description: optionalTrimmedString(1000),
  category: z.enum(SERVICE_CATEGORIES).default('INTERNET'),
  categories: z.array(z.enum(SERVICE_CATEGORIES)).min(1, 'Selecciona al menos una categoría.').optional(),
  priceCents: z.number().int().min(0, 'El precio no puede ser negativo.').default(0),
  basePriceCents: z.number().int().min(0).nullable().optional(),
  taxPercent: z.number().min(0).max(100).nullable().optional(),
  currency: z.string().trim().min(3).max(5).default('PEN'),
  billingCycle: z.enum(BILLING_CYCLES).default('MONTHLY'),
  downloadMbps: z.number().int().min(0).max(100000).nullable().optional(),
  uploadMbps: z.number().int().min(0).max(100000).nullable().optional(),
  qosMode: z.enum(SERVICE_QOS_MODES).optional().default('NONE'),
  downloadKbps: z.number().int().min(0).max(100_000_000).nullable().optional(),
  uploadKbps: z.number().int().min(0).max(100_000_000).nullable().optional(),
  burstLimitDownKbps: z.number().int().min(0).max(100_000_000).nullable().optional(),
  burstLimitUpKbps: z.number().int().min(0).max(100_000_000).nullable().optional(),
  burstThresholdDownKbps: z.number().int().min(0).max(100_000_000).nullable().optional(),
  burstThresholdUpKbps: z.number().int().min(0).max(100_000_000).nullable().optional(),
  burstTimeDownSec: z.number().int().min(0).max(3600).nullable().optional(),
  burstTimeUpSec: z.number().int().min(0).max(3600).nullable().optional(),
  speedtestControlEnabled: z.boolean().optional().default(false),
  speedtestDownKbps: z.number().int().min(0).max(100_000_000).nullable().optional(),
  speedtestUpKbps: z.number().int().min(0).max(100_000_000).nullable().optional(),
  smartoltDownProfile: optionalTrimmedString(120),
  smartoltUpProfile: optionalTrimmedString(120),
  cableType: z.enum(CABLE_SERVICE_TYPES).nullable().optional(),
  channelCount: z.number().int().min(0).max(10000).nullable().optional(),
  mikrotikProfileName: optionalTrimmedString(120),
  applyToAllRouters: z.boolean().optional().default(false),
  features: z.array(z.string().trim().min(1).max(120)).max(20).default([]),
  isFeatured: z.boolean().default(false),
  status: z.enum(SERVICE_STATUSES).default('ACTIVE'),
});

export type CreateServiceInput = z.infer<typeof createServiceSchema>;

export const updateServiceSchema = createServiceSchema.partial();

export type UpdateServiceInput = z.infer<typeof updateServiceSchema>;

export const installationMaterialSchema = z.object({
  kind: z.enum(['material', 'equipment']).optional().default('material'),
  name: z.string().trim().min(1, 'El nombre es obligatorio.').max(120),
  brand: optionalTrimmedString(80),
  mac: optionalTrimmedString(80),
  quantity: z.number().min(0.01, 'La cantidad debe ser mayor a 0.').max(100000),
  unit: z.string().trim().min(1).max(24).default('und'),
  serial: optionalTrimmedString(80),
});

export const installationChecklistSchema = z.object({
  signalTested: z.boolean().default(false),
  speedTested: z.boolean().default(false),
  wifiConfigured: z.boolean().default(false),
  cablesLabeled: z.boolean().default(false),
  customerTrained: z.boolean().default(false),
});

const optionalSignatureString = z
  .string()
  .max(400_000, 'La firma es demasiado grande.')
  .optional()
  .nullable()
  .transform((v) => (v && v.trim().length > 0 ? v : null));

export const createInstallationSchema = z.object({
  code: optionalTrimmedString(40),
  customerId: z.string().trim().min(1, 'Debes seleccionar un cliente.'),
  serviceId: optionalTrimmedString(64),
  technicianId: optionalTrimmedString(64),
  technicianName: optionalTrimmedString(140),
  status: z.enum(INSTALLATION_STATUSES).default('DRAFT'),
  installedAt: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}/)).optional(),
  address: optionalTrimmedString(240),
  city: optionalTrimmedString(80),
  zone: optionalTrimmedString(80),
  coordinates: optionalTrimmedString(80),
  routerModel: optionalTrimmedString(100),
  routerSerial: optionalTrimmedString(100),
  opticalPowerDbm: optionalTrimmedString(32),
  vlanOrPppoe: optionalTrimmedString(120),
  materials: z.array(installationMaterialSchema).max(50).optional().default([]),
  evidencePhotos: z.array(z.string().max(10_000_000)).max(20).optional(),
  checklist: installationChecklistSchema.optional(),
  customerSignature: optionalSignatureString,
  technicianSignature: optionalSignatureString,
  signedByName: optionalTrimmedString(140),
  signedByDocument: optionalTrimmedString(40),
  observations: optionalTrimmedString(3000),
});

export type CreateInstallationInput = z.infer<typeof createInstallationSchema>;

export const updateInstallationSchema = createInstallationSchema.partial();

export type UpdateInstallationInput = z.infer<typeof updateInstallationSchema>;

export const createConversationSchema = z.object({
  customerId: optionalTrimmedString(64),
  contactName: z.string().trim().min(2, 'El nombre de contacto es obligatorio.').max(140),
  contactPhone: optionalTrimmedString(40),
  contactEmail: optionalTrimmedString(140),
  subject: optionalTrimmedString(180),
  channel: z.enum(CONVERSATION_CHANNELS).default('WHATSAPP'),
  initialMessage: z.string().trim().min(1, 'Escribe el primer mensaje.').max(4000),
  senderType: z.enum(MESSAGE_SENDER_TYPES).optional().default('AGENT'),
});

export const MESSAGE_MEDIA_TYPES = ['TEXT', 'IMAGE', 'VIDEO', 'AUDIO', 'DOCUMENT', 'STICKER', 'LOCATION'] as const;

export const createMessageSchema = z.object({
  body: z.string().trim().max(4000).optional().default(''),
  messageType: z.enum(MESSAGE_MEDIA_TYPES).optional().default('TEXT'),
  mediaUrl: z.string().max(15_000_000, 'El archivo es demasiado grande.').optional().nullable(),
  mediaName: optionalTrimmedString(240),
  mediaMime: optionalTrimmedString(120),
  mediaSize: z.number().int().min(0).optional().nullable(),
  metadata: z.record(z.string(), z.unknown()).optional().nullable(),
  senderType: z.enum(MESSAGE_SENDER_TYPES).optional().default('AGENT'),
  replyToId: optionalTrimmedString(64),
}).refine((data) => (data.body && data.body.length > 0) || Boolean(data.mediaUrl) || Boolean(data.metadata), {
  message: 'El mensaje no puede estar vacío.',
});

export const updateMessageSchema = z.object({
  body: z.string().trim().min(1, 'El mensaje no puede estar vacío.').max(4000),
});

export const reactMessageSchema = z.object({
  emoji: z.string().trim().min(1).max(16),
});

export const forwardMessageSchema = z.object({
  targetConversationId: z.string().trim().min(1, 'Selecciona una conversación destino.'),
});

export const updateConversationStatusSchema = z.object({
  status: z.enum(CONVERSATION_STATUSES),
});

export const updateConversationMetaSchema = z.object({
  status: z.enum(CONVERSATION_STATUSES).optional(),
  isPinned: z.boolean().optional(),
  isArchived: z.boolean().optional(),
  botPausedBy: z.string().trim().max(120).nullable().optional(),
  unreadCount: z.number().int().min(0).max(999).optional(),
});

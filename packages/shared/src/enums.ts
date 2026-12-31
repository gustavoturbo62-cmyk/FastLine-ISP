export const THEME_MODES = ['LIGHT', 'DARK', 'SYSTEM'] as const;
export type ThemeMode = (typeof THEME_MODES)[number];

export const TOAST_STYLES = [
  'MINIMAL',
  'FILLED',
  'GLASS',
  'BORDERED',
  'PILL_FLOATING',
  'ACCENT_BAR',
] as const;
export type ToastStyle = (typeof TOAST_STYLES)[number];

export const TOAST_POSITIONS = [
  'TOP_RIGHT',
  'TOP_CENTER',
  'BOTTOM_RIGHT',
  'BOTTOM_CENTER',
] as const;
export type ToastPosition = (typeof TOAST_POSITIONS)[number];

export const MODAL_STYLES = [
  'CLEAN',
  'CENTERED_ICON',
  'DESTRUCTIVE_BANNER',
  'GLASS',
  'MINIMAL_BORDER',
  'SPLIT_ACTION',
] as const;
export type ModalStyle = (typeof MODAL_STYLES)[number];

export const MODAL_POSITIONS = [
  'CENTER',
  'TOP_CENTER',
  'BOTTOM_CENTER',
  'TOP_RIGHT',
  'BOTTOM_RIGHT',
] as const;
export type ModalPosition = (typeof MODAL_POSITIONS)[number];

export const TABLE_STYLES = [
  'MINIMAL_CLEAN',
  'STRIPED_SOFT',
  'BORDERED_GRID',
  'CARD_ROWS',
  'COMPACT_DENSE',
  'ELEVATED_MODERN',
  'MODERN_GLASS',
  'ACCENT_HEADER',
  'SOFT_ROUNDED',
] as const;
export type TableStyle = (typeof TABLE_STYLES)[number];

export const INPUT_STYLES = [
  'OUTLINED_CLEAN',
  'FILLED_TONAL',
  'UNDERLINE_MINIMAL',
  'PILL_SOFT',
  'FLOATING_LABEL',
  'SHADOW_CARD',
] as const;
export type InputStyle = (typeof INPUT_STYLES)[number];

export const CONTENT_MODAL_STYLES = [
  'CENTERED_CLEAN',
  'ELEVATED_HEADER',
  'GLASS_MODERN',
  'TOP_ACCENT_BAR',
  'FULL_MOBILE_SHEET',
  'MINIMAL_FRAMED',
] as const;
export type ContentModalStyle = (typeof CONTENT_MODAL_STYLES)[number];

export const OFFCANVAS_STYLES = [
  'SLIDE_CLEAN',
  'FLOATING_DETACHED',
  'GLASS_BLUR',
  'ACCENT_BORDER',
  'HEADER_TONAL',
  'COMPACT_NARROW',
] as const;
export type OffCanvasStyle = (typeof OFFCANVAS_STYLES)[number];

export const CALENDAR_STYLES = [
  'MINIMAL_CLEAN',
  'BORDERED_GRID',
  'SOFT_PILL',
  'ELEVATED_CARD',
  'COMPACT_DENSE',
  'ACCENT_RANGE',
] as const;
export type CalendarStyle = (typeof CALENDAR_STYLES)[number];

export const DATE_STYLES = [
  'INPUT_ICON',
  'FLOATING_LABEL',
  'UNDERLINE_CLEAN',
  'PILL_SOFT',
  'SPLIT_BADGE',
  'MONO_COMPACT',
] as const;
export type DateStyle = (typeof DATE_STYLES)[number];

export const NUMBER_INPUT_STYLES = [
  'STANDARD_CLEAN',
  'STEPPER_SIDE',
  'STEPPER_INLINE',
  'PILL_COUNTER',
  'BORDERED_UNIT',
  'MINIMAL_UNDERLINE',
] as const;
export type NumberInputStyle = (typeof NUMBER_INPUT_STYLES)[number];

export const API_CONNECTION_TYPES = [
  'EMAIL_API',
  'PAYMENT',
  'WEBHOOK',
  'AI_PROVIDER',
  'STORAGE',
  'CUSTOM',
] as const;
export type ApiConnectionType = (typeof API_CONNECTION_TYPES)[number];

export const UPDATE_STATUSES = [
  'PENDING',
  'RUNNING',
  'SUCCESS',
  'FAILED',
  'ROLLED_BACK',
] as const;
export type UpdateStatus = (typeof UPDATE_STATUSES)[number];

export const CUSTOMER_STATUSES = [
  'ACTIVE',
  'SUSPENDED',
  'PENDING',
  'INACTIVE',
] as const;
export type CustomerStatus = (typeof CUSTOMER_STATUSES)[number];

export const CUSTOMER_TYPES = ['RESIDENTIAL', 'BUSINESS'] as const;
export type CustomerType = (typeof CUSTOMER_TYPES)[number];

export const DOCUMENT_TYPES = ['CC', 'NIT', 'CE', 'PAS', 'DNI', 'RUC'] as const;
export type DocumentType = (typeof DOCUMENT_TYPES)[number];

export const SERVICE_CATEGORIES = ['INTERNET', 'TV', 'BUNDLE', 'ADDON', 'OTHER'] as const;
export type ServiceCategory = (typeof SERVICE_CATEGORIES)[number];

export const BILLING_CYCLES = ['MONTHLY', 'QUARTERLY', 'SEMIANNUAL', 'ANNUAL', 'ONE_TIME'] as const;
export type BillingCycle = (typeof BILLING_CYCLES)[number];

export const SERVICE_STATUSES = ['ACTIVE', 'INACTIVE', 'DRAFT'] as const;
export type ServiceStatus = (typeof SERVICE_STATUSES)[number];

export const INSTALLATION_STATUSES = [
  'DRAFT',
  'SCHEDULED',
  'IN_PROGRESS',
  'INSTALLED',
  'COMPLETED',
  'CANCELLED',
] as const;
export type InstallationStatus = (typeof INSTALLATION_STATUSES)[number];

export const CONVERSATION_CHANNELS = ['WHATSAPP', 'WEB', 'EMAIL', 'INTERNAL'] as const;
export type ConversationChannel = (typeof CONVERSATION_CHANNELS)[number];

export const CONVERSATION_STATUSES = ['OPEN', 'PENDING', 'RESOLVED'] as const;
export type ConversationStatus = (typeof CONVERSATION_STATUSES)[number];

export const MESSAGE_SENDER_TYPES = ['AGENT', 'CUSTOMER', 'SYSTEM'] as const;
export type MessageSenderType = (typeof MESSAGE_SENDER_TYPES)[number];

export const MAIL_FOLDERS = [
  'INBOX',
  'SENT',
  'DRAFTS',
  'STARRED',
  'ARCHIVE',
  'TRASH',
] as const;
export type MailFolder = (typeof MAIL_FOLDERS)[number];

export const MAIL_ACCOUNT_PROVIDERS = [
  'INTERNAL',
  'SMTP_IMAP',
  'GMAIL',
  'OUTLOOK',
  'CUSTOM',
] as const;
export type MailAccountProvider = (typeof MAIL_ACCOUNT_PROVIDERS)[number];

export const MAIL_SYNC_STATUSES = ['IDLE', 'SYNCING', 'OK', 'ERROR'] as const;
export type MailSyncStatus = (typeof MAIL_SYNC_STATUSES)[number];

export const NETWORK_ACCESS_TYPES = ['PPPOE', 'ARP', 'STATIC'] as const;
export type NetworkAccessType = (typeof NETWORK_ACCESS_TYPES)[number];

export const NETWORK_HOST_STATUSES = ['AVAILABLE', 'ASSIGNED', 'EXCLUDED', 'RESERVED'] as const;
export type NetworkHostStatus = (typeof NETWORK_HOST_STATUSES)[number];

export const SERVICE_QOS_MODES = ['NONE', 'SIMPLE_QUEUE', 'QUEUE_TREE', 'OLT_PROFILE'] as const;
export type ServiceQosMode = (typeof SERVICE_QOS_MODES)[number];

export const CABLE_SERVICE_TYPES = ['CATV', 'IPTV'] as const;
export type CableServiceType = (typeof CABLE_SERVICE_TYPES)[number];

export const CPE_OWNERSHIP_TYPES = ['ISP', 'CLIENT'] as const;
export type CpeOwnershipType = (typeof CPE_OWNERSHIP_TYPES)[number];

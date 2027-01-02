import type {
  BillingCycle,
  CableServiceType,
  ConversationChannel,
  ConversationStatus,
  CpeOwnershipType,
  CustomerStatus,
  CustomerType,
  InstallationStatus,
  MessageSenderType,
  NetworkAccessType,
  NetworkHostStatus,
  ServiceCategory,
  ServiceQosMode,
  ServiceStatus,
} from './enums.js';
import type { SystemAppearanceConfig } from './schemas.js';

export interface ApiMeta {
  page?: number;
  limit?: number;
  total?: number;
}

export interface ApiErrorBody {
  code: string;
  message: string;
  details?: unknown;
}

export interface ApiSuccessResponse<T> {
  ok: true;
  data: T;
  meta?: ApiMeta;
}

export interface ApiErrorResponse {
  ok: false;
  error: ApiErrorBody;
}

export type ApiResponse<T> = ApiSuccessResponse<T> | ApiErrorResponse;

export interface CompanyBranding {
  legalName: string;
  tradeName: string;
  logoLightUrl: string | null;
  logoDarkUrl: string | null;
  faviconUrl: string | null;
  supportEmail: string | null;
  locale: string;
}

export interface BootstrapConfig {
  company: CompanyBranding;
  appearance: SystemAppearanceConfig;
  needsSetup: boolean;
  version: string;
}

export interface CustomerItem {
  id: string;
  tenantId: string | null;
  code: string | null;
  type: CustomerType;
  fullName: string;
  documentType: string | null;
  documentNumber: string | null;
  email: string | null;
  phone: string | null;
  secondaryPhone: string | null;
  address: string | null;
  city: string | null;
  zone: string | null;
  status: CustomerStatus;
  serviceId: string | null;
  autoBillingEnabled?: boolean;
  billingDay?: number | null;
  billingDueDays?: number;
  debtCents?: number;
  debtCurrency?: string;
  debtMonths?: number;
  overdueMonths?: number;
  service?: {
    id: string;
    code: string | null;
    name: string;
    category: ServiceCategory;
    categories: ServiceCategory[];
    priceCents: number;
    currency: string;
    billingCycle: BillingCycle;
    downloadMbps: number | null;
    uploadMbps: number | null;
    status: ServiceStatus;
  } | null;
  notes: string | null;
  pppoeUsername?: string | null;
  hasPppoePassword?: boolean;
  onuSerial?: string | null;
  mikrotikConnectionId?: string | null;
  smartoltConnectionId?: string | null;
  networkAccessType?: NetworkAccessType | null;
  subnetId?: string | null;
  ipAddress?: string | null;
  macAddress?: string | null;
  cpeModel?: string | null;
  cpeOwnership?: CpeOwnershipType | null;
  installationPriceCents?: number | null;
  routerIp?: string | null;
  wifiSsid?: string | null;
  hasWifiPassword?: boolean;
  ttlChange?: boolean;
  dnsFilter?: boolean;
  accessPorts?: {
    http?: number | null;
    https?: number | null;
    ssh?: number | null;
    winbox?: number | null;
    telnet?: number | null;
    api?: number | null;
    apiSsl?: number | null;
    ftp?: number | null;
  } | null;
  createdAt: string;
  updatedAt: string;
}

export type CustomerDiagVerdict =
  | 'HEALTHY'
  | 'POWER_FAIL'
  | 'FIBER_LOS'
  | 'LOW_SIGNAL'
  | 'SUSPENDED'
  | 'PPPOE_OFFLINE'
  | 'NOT_CONFIGURED'
  | 'UNREACHABLE';

export interface CustomerNetworkDiagnostics {
  customerId: string;
  checkedAt: string;
  source: 'customer' | 'installation' | 'none';
  verdict: {
    code: CustomerDiagVerdict;
    severity: 'success' | 'warning' | 'danger' | 'neutral';
    title: string;
    detail: string;
  };
  olt: {
    configured: boolean;
    deviceName: string | null;
    onuSerial: string | null;
    status: string | null;
    rxDbm: string | null;
    txDbm: string | null;
    signalQuality: 'optimal' | 'warning' | 'critical' | 'unknown';
    signalLabel: string | null;
    oltName: string | null;
    ponPort: string | null;
    error: string | null;
  };
  mikrotik: {
    configured: boolean;
    deviceName: string | null;
    pppoeUsername: string | null;
    online: boolean | null;
    disabled: boolean | null;
    ipAddress: string | null;
    uptime: string | null;
    profile: string | null;
    callerId: string | null;
    error: string | null;
  };
}

export interface CustomerSummaryStats {
  total: number;
  active: number;
  suspended: number;
  pending: number;
  inactive: number;
  business: number;
}

export interface CustomerLookupResult {
  documentType: 'DNI' | 'RUC';
  documentNumber: string;
  customerType: CustomerType;
  fullName: string;
  address: string | null;
  city: string | null;
  zone: string | null;
  statusLabel: string | null;
  conditionLabel: string | null;
  provider: 'facturalo.pe';
}

export interface ServiceItem {
  id: string;
  tenantId: string | null;
  code: string | null;
  name: string;
  description: string | null;
  category: ServiceCategory;
  categories: ServiceCategory[];
  priceCents: number;
  basePriceCents?: number | null;
  taxPercent?: number | null;
  currency: string;
  billingCycle: BillingCycle;
  downloadMbps: number | null;
  uploadMbps: number | null;
  qosMode?: ServiceQosMode;
  downloadKbps?: number | null;
  uploadKbps?: number | null;
  burstLimitDownKbps?: number | null;
  burstLimitUpKbps?: number | null;
  burstThresholdDownKbps?: number | null;
  burstThresholdUpKbps?: number | null;
  burstTimeDownSec?: number | null;
  burstTimeUpSec?: number | null;
  speedtestControlEnabled?: boolean;
  speedtestDownKbps?: number | null;
  speedtestUpKbps?: number | null;
  smartoltDownProfile?: string | null;
  smartoltUpProfile?: string | null;
  cableType?: CableServiceType | null;
  channelCount?: number | null;
  mikrotikProfileName?: string | null;
  applyToAllRouters?: boolean;
  features: string[];
  isFeatured: boolean;
  status: ServiceStatus;
  createdAt: string;
  updatedAt: string;
}

export interface NetworkInterfaceItem {
  id: string;
  routerConnectionId: string;
  name: string;
  type: string;
  isWan: boolean;
  comment: string | null;
  syncedFromRouter: boolean;
  vlans: NetworkVlanItem[];
  _count?: { subnets: number };
}

export interface NetworkVlanItem {
  id: string;
  routerConnectionId: string;
  interfaceId: string;
  vlanId: number;
  name: string;
  comment: string | null;
  syncedFromRouter: boolean;
}

export interface NetworkSubnetItem {
  id: string;
  routerConnectionId: string;
  accessType: NetworkAccessType;
  networkId: string;
  prefix: number;
  includeNetworkAndBroadcast: boolean;
  gatewayIp: string | null;
  interfaceId: string | null;
  interface?: { id: string; name: string; type: string } | null;
  vlanId: string | null;
  vlan?: { id: string; name: string; vlanId: number } | null;
  comment: string | null;
  autoSyncRouter: boolean;
  stats: {
    total: number;
    available: number;
    assigned: number;
    excluded: number;
    reserved: number;
    usagePct: number;
  };
  createdAt: string;
  updatedAt: string;
}

export interface NetworkHostItem {
  id: string;
  subnetId: string;
  ipAddress: string;
  ipInt: number;
  status: NetworkHostStatus;
  customerId: string | null;
  customer?: { id: string; fullName: string; code: string | null; status: CustomerStatus } | null;
  macAddress: string | null;
  pppoeUsername: string | null;
  label: string | null;
  excludeReason: string | null;
  isNetworkOrBroadcast: boolean;
  syncedWithRouter: boolean;
}

export interface NetworkSuspensionPolicyItem {
  id?: string;
  uploadLimitKbps: number;
  downloadLimitKbps: number;
  redirectUrl: string | null;
  pageTitleHtml: string;
  pageMessageHtml: string;
  autoSuspendEnabled: boolean;
  graceDays: number;
  qosControlEnabled: boolean;
  speedtestSpeedtest: boolean;
  speedtestNperf: boolean;
  speedtestFast: boolean;
}

export interface BankAccountItem {
  id: string;
  bankName: string;
  shortName: string | null;
  accountType: string;
  currency: string;
  accountNumber: string;
  cci: string | null;
  holderName: string;
  isWallet: boolean;
  logoUrl: string | null;
  qrImageUrl: string | null;
  isActive: boolean;
  sortOrder: number;
}

export interface BackupScheduleItem {
  isEnabled: boolean;
  intervalDays: number;
  runHour: number;
  runMinute: number;
  retentionCount: number;
  sendByEmail: boolean;
  recipientEmail: string | null;
  mailAccountId: string | null;
  customSmtpHost: string | null;
  customSmtpPort: number | null;
  customSmtpTls: boolean;
  customSmtpUser: string | null;
  hasCustomSmtpPass: boolean;
  lastRunAt: string | null;
  lastStatus: string | null;
}

export interface ServiceSummaryStats {
  total: number;
  active: number;
  inactive: number;
  draft: number;
  featured: number;
  avgPriceCents: number;
  byCategory: Record<ServiceCategory, number>;
}

export interface InstallationMaterial {
  kind?: 'material' | 'equipment';
  name: string;
  brand?: string | null;
  mac?: string | null;
  quantity: number;
  unit: string;
  serial?: string | null;
}

export interface InstallationChecklist {
  signalTested: boolean;
  speedTested: boolean;
  wifiConfigured: boolean;
  cablesLabeled: boolean;
  customerTrained: boolean;
}

export interface InstallationRecordItem {
  id: string;
  tenantId: string | null;
  code: string | null;
  shareToken: string | null;
  customerId: string;
  customer: {
    id: string;
    code: string | null;
    fullName: string;
    documentType: string | null;
    documentNumber: string | null;
    phone: string | null;
    email: string | null;
    address: string | null;
    city: string | null;
    zone: string | null;
  };
  serviceId: string | null;
  service: {
    id: string;
    code: string | null;
    name: string;
    category: ServiceCategory;
    priceCents: number;
    currency: string;
    downloadMbps: number | null;
    uploadMbps: number | null;
  } | null;
  technicianId: string | null;
  technician: {
    id: string;
    fullName: string;
    email: string;
  } | null;
  technicianName: string | null;
  status: InstallationStatus;
  installedAt: string;
  address: string | null;
  city: string | null;
  zone: string | null;
  coordinates: string | null;
  routerModel: string | null;
  routerSerial: string | null;
  opticalPowerDbm: string | null;
  vlanOrPppoe: string | null;
  materials: InstallationMaterial[];
  evidencePhotos: string[];
  checklist: InstallationChecklist;
  customerSignature: string | null;
  technicianSignature: string | null;
  signedByName: string | null;
  signedByDocument: string | null;
  observations: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface InstallationSummaryStats {
  total: number;
  draft: number;
  scheduled: number;
  inProgress: number;
  installed: number;
  completed: number;
  cancelled: number;
  signed: number;
}

export interface PublicInstallationBranding {
  tradeName: string;
  legalName: string;
  logoLightUrl: string | null;
  logoDarkUrl: string | null;
  faviconUrl?: string | null;
  supportEmail: string | null;
  phone: string | null;
  address: string | null;
  accentColor: string;
}

export interface PublicInstallationView {
  record: InstallationRecordItem;
  branding: PublicInstallationBranding;
}

export interface MessageInteractiveButton {
  id: string;
  title: string;
}

export interface MessageInteractiveListOption {
  id: string;
  title: string;
  description?: string;
}

export interface MessageLocationData {
  lat: number;
  lng: number;
  name?: string | null;
  address?: string | null;
  url?: string | null;
}

export interface MessageMetadata {
  interactive?: {
    type: 'buttons' | 'list' | 'cta_url' | 'template';
    header?: string | null;
    footer?: string | null;
    buttons?: MessageInteractiveButton[];
    listButtonText?: string | null;
    listOptions?: MessageInteractiveListOption[];
    cta?: { label: string; url: string } | null;
    template?: { id: string; body_parameters?: string[] } | null;
  } | null;
  interactiveReply?: {
    id?: string | null;
    title?: string | null;
    type?: string | null;
    contextMessageBody?: string | null;
  } | null;
  location?: MessageLocationData | null;
  delivery?: {
    status: 'queued' | 'failed';
    error?: string | null;
    octuviaMessageId?: string | null;
  } | null;
}

export type MessageMediaType =
  | 'TEXT'
  | 'IMAGE'
  | 'VIDEO'
  | 'AUDIO'
  | 'DOCUMENT'
  | 'STICKER'
  | 'LOCATION';

export interface MessageItem {
  id: string;
  conversationId: string;
  senderType: MessageSenderType;
  senderUserId: string | null;
  senderName: string;
  body: string;
  messageType?: MessageMediaType;
  mediaUrl?: string | null;
  mediaName?: string | null;
  mediaMime?: string | null;
  mediaSize?: number | null;
  replyToId: string | null;
  replyToBody: string | null;
  replyToSender: string | null;
  forwardedFrom: string | null;
  reactions: Record<string, string[]>;
  metadata?: MessageMetadata | null;
  isPinned: boolean;
  editedAt: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface ConversationItem {
  id: string;
  tenantId: string | null;
  customerId: string | null;
  customer: {
    id: string;
    code: string | null;
    fullName: string;
    phone: string | null;
    email: string | null;
  } | null;
  contactName: string;
  contactPhone: string | null;
  contactEmail: string | null;
  subject: string | null;
  channel: ConversationChannel;
  status: ConversationStatus;
  isPinned: boolean;
  isArchived: boolean;
  botPausedBy?: string | null;
  unreadCount: number;
  lastMessage: string | null;
  lastMessageAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface MessageSummaryStats {
  total: number;
  open: number;
  pending: number;
  resolved: number;
  archived: number;
  unread: number;
}

export type DashboardRange = '7d' | '30d' | '90d' | '12m';

export interface DashboardKpiMetric {
  value: number;
  previousValue: number;
  deltaPercent: number | null;
}

export interface DashboardRevenuePoint {
  dateKey: string;
  label: string;
  paidCents: number;
  pendingCents: number;
  overdueCents: number;
}

export interface DashboardInstallationsPoint {
  dateKey: string;
  label: string;
  completed: number;
  scheduled: number;
  inProgress: number;
}

export interface DashboardStatusCount {
  status: string;
  count: number;
}

export interface DashboardChannelCount {
  channel: string;
  count: number;
  openCount: number;
}

export interface DashboardFunnelStage {
  key: 'conversations' | 'scheduled' | 'completed' | 'active_customers';
  label: string;
  value: number;
}

export interface DashboardFtthSummary {
  totalNodes: number;
  activeNodes: number;
  faultNodes: number;
  totalPorts: number;
  freePorts: number;
  occupiedPorts: number;
  reservedPorts: number;
  faultPorts: number;
}

export interface DashboardModulesSummary {
  servicesTotal: number;
  servicesActive: number;
  mrrCents: number;
  inventoryTotal: number;
  inventoryLowStock: number;
  inventoryOutOfStock: number;
  backpackPendingRequests: number;
  mailAccountsTotal: number;
  mailUnreadCount: number;
  apiConnectionsTotal: number;
  apiConnectionsEnabled: number;
  usersActive: number;
  usersTotal: number;
  lastBackupAt: string | null;
  lastBackupFilename: string | null;
}

export interface DashboardCompanyInfo {
  tradeName: string;
  legalName: string;
  taxId: string | null;
  currency: string;
  locale: string;
}

export interface DashboardMetricsResponse {
  range: DashboardRange;
  generatedAt: string;
  currency: string;
  company?: DashboardCompanyInfo;
  kpis: {
    customersActive: DashboardKpiMetric;
    customersTotal: number;
    revenuePaidCents: DashboardKpiMetric;
    revenuePendingCents: number;
    revenueOverdueCents: number;
    installationsCompleted: DashboardKpiMetric;
    installationsPending: number;
    conversationsOpen: DashboardKpiMetric;
    conversationsTotal: number;
  };
  revenueSeries: DashboardRevenuePoint[];
  installationsSeries: DashboardInstallationsPoint[];
  customersByStatus: DashboardStatusCount[];
  conversationsByChannel: DashboardChannelCount[];
  funnel: DashboardFunnelStage[];
  ftth: DashboardFtthSummary;
  modules?: DashboardModulesSummary;
}

export interface PaginatedResult<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

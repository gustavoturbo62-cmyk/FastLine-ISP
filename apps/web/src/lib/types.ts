export type ServiceCategory = 'INTERNET' | 'TV' | 'BUNDLE' | 'ADDON' | 'OTHER';
export type BillingCycle = 'MONTHLY' | 'QUARTERLY' | 'YEARLY' | 'ONE_TIME';

export interface PublicCompany {
  legalName: string;
  tradeName: string;
  logoLightUrl: string | null;
  logoDarkUrl: string | null;
  faviconUrl: string | null;
  supportEmail: string | null;
  phone: string | null;
  website: string | null;
  address: string | null;
  currency: string;
  locale: string;
}

export interface PublicSeo {
  metaTitle?: string;
  metaDescription?: string;
  keywords?: string;
  canonicalUrl?: string;
  robots?: string;
  ogTitle?: string;
  ogDescription?: string;
  ogImageUrl?: string;
  ogType?: string;
  ogSiteName?: string;
  ogLocale?: string;
  twitterCard?: string;
  twitterHandle?: string;
  themeColor?: string;
  googleSiteVerification?: string;
  googleAnalyticsId?: string;
  schemaOrgType?: string;
  schemaOrgAreaServed?: string;
  schemaOrgPriceRange?: string;
  sitemapEnabled?: boolean;
  robotsTxt?: string;
  promoEnabled?: boolean;
  promoBadge?: string;
  promoText?: string;
  promoCtaLabel?: string;
  promoCtaHref?: string;
}

export interface PublicAppearance {
  presetName?: string;
  defaultThemeMode?: 'LIGHT' | 'DARK' | 'SYSTEM';
  allowUserThemeToggle?: boolean;
  lightPrimaryColor?: string;
  lightPrimaryForeground?: string;
  lightSecondaryColor?: string;
  lightAccentColor?: string;
  lightDangerColor?: string;
  lightBackgroundColor?: string;
  lightSurfaceColor?: string;
  darkPrimaryColor?: string;
  darkPrimaryForeground?: string;
  darkSecondaryColor?: string;
  darkAccentColor?: string;
  darkDangerColor?: string;
  darkBackgroundColor?: string;
  darkSurfaceColor?: string;
  fontFamily?: string;
  fontScale?: string;
  borderRadius?: string;
  inputStyle?: string;
}

export interface PublicService {
  id: string;
  code: string | null;
  name: string;
  description: string | null;
  category: ServiceCategory;
  categories: ServiceCategory[];
  priceCents: number;
  currency: string;
  billingCycle: BillingCycle;
  downloadMbps: number | null;
  uploadMbps: number | null;
  features: string[];
  isFeatured: boolean;
}

export interface PublicCatalog {
  tenant: { slug: string; name: string } | null;
  services: PublicService[];
  zones: string[];
  stats: {
    activePlans: number;
    coverageZones: number;
  };
}

export interface ConsultaResult {
  customer: {
    id: string;
    code: string | null;
    fullName: string;
    documentType: string;
    documentNumber: string | null;
    email: string | null;
    phone: string | null;
    address: string | null;
    city: string | null;
    zone: string | null;
    status: string;
  };
  service: {
    id: string;
    name: string;
    category: ServiceCategory;
    priceCents: number;
    currency: string;
    billingCycle: BillingCycle;
    downloadMbps: number | null;
    uploadMbps: number | null;
  } | null;
  installations: Array<{
    id: string;
    code: string | null;
    status: string;
    installedAt: string;
    address: string | null;
    city: string | null;
    zone: string | null;
    routerModel: string | null;
    customerSignature: string | null;
    technicianSignature: string | null;
    shareToken: string | null;
  }>;
  receipts: Array<{
    id: string;
    number: string;
    status: string;
    amountCents: number;
    currency: string;
    periodLabel: string | null;
    issuedAt: string;
    dueDate: string | null;
    paidAt: string | null;
    shareToken: string | null;
  }>;
}

export function formatMoney(cents: number, currency = 'PEN'): string {
  const value = cents / 100;
  try {
    return new Intl.NumberFormat('es-PE', {
      style: 'currency',
      currency: currency.toUpperCase(),
      minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(value);
  } catch {
    return `${currency} ${value.toFixed(2)}`;
  }
}

export function formatBillingCycle(cycle: BillingCycle): string {
  switch (cycle) {
    case 'MONTHLY':
      return '/mes';
    case 'QUARTERLY':
      return '/trim';
    case 'YEARLY':
      return '/año';
    case 'ONE_TIME':
      return 'pago único';
    default:
      return '/mes';
  }
}

export function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('es-PE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(d);
}

export function getAdminBaseUrl(): string {
  if (typeof window !== 'undefined' && window.location.port === '5173') {
    return 'http://localhost:5174/admin';
  }
  return '/admin';
}

export function buildWhatsAppUrl(phone: string | null | undefined, message: string): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 7) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

export const CATEGORY_LABELS: Record<ServiceCategory | 'ALL', string> = {
  ALL: 'Todos',
  INTERNET: 'Internet',
  TV: 'TV',
  BUNDLE: 'Combos',
  ADDON: 'Adicionales',
  OTHER: 'Otros',
};

export interface RawCompanyLike {
  legalName?: string | null;
  tradeName?: string | null;
  taxId?: string | null;
  logoLightUrl?: string | null;
  logoDarkUrl?: string | null;
  faviconUrl?: string | null;
  supportEmail?: string | null;
  phone?: string | null;
  website?: string | null;
  address?: string | null;
  currency?: string | null;
  locale?: string | null;
}

function nonEmptyString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Extracts flat + nested `company` override fields from a Tenant's `brandingOverride` JSON.
 */
export function extractTenantCompanyOverride(brandingOverride: unknown): Record<string, unknown> {
  const root =
    brandingOverride && typeof brandingOverride === 'object' && !Array.isArray(brandingOverride)
      ? (brandingOverride as Record<string, unknown>)
      : {};
  const nested =
    root.company && typeof root.company === 'object' && !Array.isArray(root.company)
      ? (root.company as Record<string, unknown>)
      : {};
  return { ...nested, ...root };
}

/**
 * Resolves logo assets cleanly without letting empty strings or null tenant overrides
 * wipe out the global company logo, and includes faviconUrl as a reliable fallback.
 */
export function resolveBrandingLogos(
  brandingOverride: unknown,
  globalCompany?: RawCompanyLike | null,
): {
  logoLightUrl: string | null;
  logoDarkUrl: string | null;
  faviconUrl: string | null;
} {
  const ov = extractTenantCompanyOverride(brandingOverride);
  const logoLightUrl =
    nonEmptyString(ov.logoLightUrl) || nonEmptyString(globalCompany?.logoLightUrl) || null;
  const logoDarkUrl =
    nonEmptyString(ov.logoDarkUrl) || nonEmptyString(globalCompany?.logoDarkUrl) || null;
  const faviconUrl =
    nonEmptyString(ov.faviconUrl) || nonEmptyString(globalCompany?.faviconUrl) || null;

  return { logoLightUrl, logoDarkUrl, faviconUrl };
}

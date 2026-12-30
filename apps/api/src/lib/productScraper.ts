import dns from 'node:dns/promises';
import net from 'node:net';

export interface ScrapedProductResult {
  kind: 'image' | 'product';
  url: string;
  sourceDomain: string;
  name?: string;
  description?: string;
  brand?: string;
  model?: string;
  sku?: string;
  price?: number | null;
  currency?: 'PEN' | 'USD' | 'EUR';
  images: string[];
}

function isPrivateIp(ip: string): boolean {
  const lower = ip.toLowerCase().trim();
  // Unwrap IPv4-mapped IPv6 (e.g. ::ffff:127.0.0.1)
  if (lower.startsWith('::ffff:')) {
    const mapped = lower.slice(7);
    if (net.isIPv4(mapped)) return isPrivateIp(mapped);
    return true;
  }
  if (net.isIPv4(lower)) {
    const parts = lower.split('.').map(Number);
    if (parts[0] === 10 || parts[0] === 127 || parts[0] === 0) return true;
    if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return true; // CGNAT
    if (parts[0] === 169 && parts[1] === 254) return true; // link-local / metadata
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] >= 224) return true; // multicast & reserved
    return false;
  }
  return (
    lower === '::1' ||
    lower === '::' ||
    lower.startsWith('fe80:') ||
    lower.startsWith('fc') ||
    lower.startsWith('fd') ||
    lower.startsWith('ff')
  );
}

async function assertSafeUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('La URL no tiene un formato válido.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Solo se permiten URLs http:// o https://.');
  }
  const host = parsed.hostname.toLowerCase();
  if (host === 'localhost' || host.endsWith('.local')) {
    throw new Error('Host no permitido.');
  }
  if (net.isIP(host)) {
    if (isPrivateIp(host)) throw new Error('Dirección IP privada no permitida.');
  } else {
    const addrs = await dns.lookup(host, { all: true }).catch(() => []);
    if (addrs.length === 0) throw new Error('No se pudo resolver el dominio de la URL.');
    for (const a of addrs) {
      if (isPrivateIp(a.address)) throw new Error('Dirección IP privada no permitida.');
    }
  }
  return parsed;
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function toAbsoluteUrl(candidate: string | undefined, base: string): string | null {
  if (!candidate || typeof candidate !== 'string') return null;
  const trimmed = candidate.trim();
  if (!trimmed || trimmed.startsWith('data:')) return null;
  try {
    const abs = new URL(trimmed, base);
    if (abs.protocol === 'http:' || abs.protocol === 'https:') return abs.href;
    return null;
  } catch {
    return null;
  }
}

function extractMeta(html: string, attrName: string, attrVal: string): string | null {
  const re1 = new RegExp(
    `<meta[^>]*${attrName}=["']${attrVal}["'][^>]*content=["']([^"']*)["'][^>]*>`,
    'i',
  );
  const re2 = new RegExp(
    `<meta[^>]*content=["']([^"']*)["'][^>]*${attrName}=["']${attrVal}["'][^>]*>`,
    'i',
  );
  const m = html.match(re1) || html.match(re2);
  return m?.[1] ? decodeHtmlEntities(m[1]) : null;
}

function extractJsonLdProducts(html: string): any[] {
  const products: any[] = [];
  const scriptRe = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match: RegExpExecArray | null;
  while ((match = scriptRe.exec(html)) !== null) {
    try {
      const parsed = JSON.parse(match[1].trim());
      const collect = (node: any) => {
        if (!node || typeof node !== 'object') return;
        if (Array.isArray(node)) {
          node.forEach(collect);
          return;
        }
        const t = node['@type'];
        const isProduct = t === 'Product' || (Array.isArray(t) && t.includes('Product'));
        if (isProduct) products.push(node);
        if (node['@graph']) collect(node['@graph']);
      };
      collect(parsed);
    } catch {
      // ignore invalid JSON-LD
    }
  }
  return products;
}

function mapCurrency(raw?: string | null): 'PEN' | 'USD' | 'EUR' | undefined {
  if (!raw) return undefined;
  const upper = raw.toUpperCase();
  if (upper.includes('PEN') || upper.includes('S/') || upper.includes('SOL')) return 'PEN';
  if (upper.includes('USD') || upper.includes('$')) return 'USD';
  if (upper.includes('EUR') || upper.includes('€')) return 'EUR';
  return undefined;
}

export async function scrapeProductUrl(rawUrl: string): Promise<ScrapedProductResult> {
  let currentUrl = await assertSafeUrl(rawUrl.trim());
  const sourceDomain = currentUrl.hostname.replace(/^www\./i, '');

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);

  let response!: Response;
  try {
    const MAX_REDIRECTS = 4;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      response = await fetch(currentUrl.href, {
        method: 'GET',
        redirect: 'manual',
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          Accept: 'text/html,application/xhtml+xml,image/*,*/*;q=0.8',
          'Accept-Language': 'es-PE,es;q=0.9,en;q=0.8',
        },
        signal: controller.signal,
      });
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location || hop === MAX_REDIRECTS) {
          throw new Error('Demasiadas redirecciones al consultar la URL.');
        }
        const nextHref = new URL(location, currentUrl.href).href;
        currentUrl = await assertSafeUrl(nextHref);
        continue;
      }
      break;
    }
  } finally {
    clearTimeout(timeout);
  }

  const parsed = currentUrl;

  if (!response.ok) {
    throw new Error(`El sitio respondió con HTTP ${response.status}.`);
  }

  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  if (contentType.startsWith('image/')) {
    return {
      kind: 'image',
      url: response.url || parsed.href,
      sourceDomain,
      images: [response.url || parsed.href],
    };
  }

  const html = await response.text();
  const baseUrl = response.url || parsed.href;
  const ldProducts = extractJsonLdProducts(html);
  const ld = ldProducts[0] || null;

  const h1Match = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const ogTitle = extractMeta(html, 'property', 'og:title');
  const rawName =
    (typeof ld?.name === 'string' && decodeHtmlEntities(ld.name)) ||
    ogTitle ||
    (h1Match?.[1] && decodeHtmlEntities(h1Match[1])) ||
    (titleMatch?.[1] && decodeHtmlEntities(titleMatch[1]).split('|')[0].trim()) ||
    '';

  const ogDesc = extractMeta(html, 'property', 'og:description');
  const metaDesc = extractMeta(html, 'name', 'description');
  const rawDesc =
    (typeof ld?.description === 'string' && decodeHtmlEntities(ld.description)) ||
    ogDesc ||
    metaDesc ||
    '';

  const rawBrand =
    (typeof ld?.brand === 'string' && decodeHtmlEntities(ld.brand)) ||
    (typeof ld?.brand?.name === 'string' && decodeHtmlEntities(ld.brand.name)) ||
    extractMeta(html, 'property', 'product:brand') ||
    '';

  const rawModel =
    (typeof ld?.model === 'string' && decodeHtmlEntities(ld.model)) ||
    (typeof ld?.mpn === 'string' && decodeHtmlEntities(ld.mpn)) ||
    '';
  const rawSku =
    (typeof ld?.sku === 'string' && decodeHtmlEntities(ld.sku)) ||
    (typeof ld?.productID === 'string' && decodeHtmlEntities(ld.productID)) ||
    '';

  const offers = Array.isArray(ld?.offers) ? ld.offers[0] : ld?.offers;
  const rawPriceStr =
    offers?.price ??
    offers?.lowPrice ??
    extractMeta(html, 'property', 'product:price:amount') ??
    extractMeta(html, 'property', 'og:price:amount') ??
    null;
  const parsedPrice =
    rawPriceStr !== null && rawPriceStr !== undefined
      ? Number(String(rawPriceStr).replace(/[^\d.,]/g, '').replace(',', '.'))
      : NaN;
  const price = Number.isFinite(parsedPrice) && parsedPrice > 0 ? parsedPrice : null;

  const currency = mapCurrency(
    offers?.priceCurrency ||
      extractMeta(html, 'property', 'product:price:currency') ||
      extractMeta(html, 'property', 'og:price:currency') ||
      null,
  );

  const imageCandidates: string[] = [];
  const pushImg = (v: unknown) => {
    if (typeof v === 'string') {
      const abs = toAbsoluteUrl(v, baseUrl);
      if (abs && !imageCandidates.includes(abs)) imageCandidates.push(abs);
    } else if (Array.isArray(v)) {
      v.forEach(pushImg);
    } else if (v && typeof v === 'object' && 'url' in v) {
      pushImg((v as any).url);
    }
  };

  pushImg(ld?.image);
  pushImg(extractMeta(html, 'property', 'og:image:secure_url'));
  pushImg(extractMeta(html, 'property', 'og:image'));
  pushImg(extractMeta(html, 'name', 'twitter:image'));

  if (imageCandidates.length === 0) {
    const imgMatch = html.match(
      /<img[^>]*class=["'][^"']*(?:js-qv-product-cover|product-image|wp-post-image)[^"']*["'][^>]*src=["']([^"']+)["']/i,
    );
    if (imgMatch?.[1]) pushImg(imgMatch[1]);
  }

  return {
    kind: 'product',
    url: baseUrl,
    sourceDomain,
    name: rawName.slice(0, 180),
    description: rawDesc.slice(0, 1000),
    brand: rawBrand.slice(0, 80),
    model: rawModel.slice(0, 80),
    sku: rawSku.slice(0, 60),
    price,
    currency,
    images: imageCandidates.slice(0, 6),
  };
}

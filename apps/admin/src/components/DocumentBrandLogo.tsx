import { useEffect, useMemo, useState } from 'react';

interface DocumentBrandLogoProps {
  logoLightUrl?: string | null;
  logoDarkUrl?: string | null;
  faviconUrl?: string | null;
  tradeName: string;
  accentColor?: string;
  imgClassName?: string;
  fallbackBadgeClassName?: string;
  fallbackText?: string;
}

/**
 * Inspects an already-loaded image on a tiny offscreen canvas to determine whether
 * its visible (non-transparent) pixels are mostly white/very light, which would be
 * invisible on white document paper (Contract, Receipt, Acta).
 * Returns null if pixel reading is blocked by CORS.
 */
function detectIsVeryLightImage(img: HTMLImageElement): boolean | null {
  try {
    const w = 48;
    const h = 24;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    const { data } = ctx.getImageData(0, 0, w, h);
    let visibleCount = 0;
    let totalLum = 0;
    let darkPixelCount = 0;

    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3];
      if (a < 28) continue;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      visibleCount += 1;
      totalLum += lum;
      if (lum < 190) darkPixelCount += 1;
    }

    if (visibleCount === 0) return true;
    const avgLum = totalLum / visibleCount;
    const darkRatio = darkPixelCount / visibleCount;
    return avgLum > 220 && darkRatio < 0.12;
  } catch {
    return null;
  }
}

/**
 * Renders the tenant/company logo on white documents (Contract, Receipt, Acta):
 * - Tries logoLightUrl -> logoDarkUrl -> faviconUrl -> styled text badge
 * - If a logo is white/near-white on transparent background, checks remaining candidates
 *   for a dark/colored version; if only a white logo exists, darkens its pixels cleanly
 *   with CSS filter (brightness(0)) directly on the white page — NO black background box.
 */
export function DocumentBrandLogo({
  logoLightUrl,
  logoDarkUrl,
  faviconUrl,
  tradeName,
  accentColor = '#094F98',
  imgClassName = 'h-9 max-w-[140px] w-auto object-contain shrink-0',
  fallbackBadgeClassName = 'px-2.5 py-1.5 rounded-lg font-extrabold text-sm tracking-tight text-white shrink-0',
  fallbackText,
}: DocumentBrandLogoProps) {
  const candidates = useMemo(() => {
    const raw = [
      { url: logoLightUrl?.trim() || '', kind: 'light' as const },
      { url: logoDarkUrl?.trim() || '', kind: 'dark' as const },
      { url: faviconUrl?.trim() || '', kind: 'favicon' as const },
    ].filter((c) => c.url.length > 0);

    const seen = new Set<string>();
    return raw.filter((c) => {
      if (seen.has(c.url)) return false;
      seen.add(c.url);
      return true;
    });
  }, [logoLightUrl, logoDarkUrl, faviconUrl]);

  const [index, setIndex] = useState(0);
  const [darkenWhiteLogo, setDarkenWhiteLogo] = useState(false);

  const candidatesKey = candidates.map((c) => c.url).join('|');
  useEffect(() => {
    setIndex(0);
    setDarkenWhiteLogo(false);
  }, [candidatesKey]);

  const current = candidates[index];

  if (!current) {
    return (
      <div className={fallbackBadgeClassName} style={{ backgroundColor: accentColor }}>
        {fallbackText ?? tradeName}
      </div>
    );
  }

  return (
    <img
      key={current.url}
      src={current.url}
      alt={tradeName}
      className={imgClassName}
      style={darkenWhiteLogo ? { filter: 'brightness(0)' } : undefined}
      onLoad={(e) => {
        const isTooLight = detectIsVeryLightImage(e.currentTarget);
        if (isTooLight === true) {
          if (index + 1 < candidates.length) {
            setDarkenWhiteLogo(false);
            setIndex((prev) => prev + 1);
          } else {
            // Only white logo available: render crisp dark version directly on white paper (no black box)
            setDarkenWhiteLogo(true);
          }
        } else if (isTooLight === false) {
          setDarkenWhiteLogo(false);
        }
      }}
      onError={() => {
        setDarkenWhiteLogo(false);
        setIndex((prev) => prev + 1);
      }}
    />
  );
}

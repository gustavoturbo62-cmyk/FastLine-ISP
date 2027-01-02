import { isNativeApp } from './nativeBridge.js';

const PRINT_STAGE_ID = 'fastline-print-stage';
const PRINT_STYLE_ID = 'fastline-print-stage-style';
const PDF_STAGE_ID = 'fastline-pdf-capture-stage';
const PDF_TOAST_ID = 'fastline-pdf-toast';

function isMobileOrNative(): boolean {
  if (isNativeApp()) return true;
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /Android|iPhone|iPad|iPod|Mobile|wv/i.test(ua);
}

function slugifyFilename(title: string): string {
  const clean = title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80);
  return `${clean || 'documento'}.pdf`;
}

function ensurePrintStageStyles() {
  if (document.getElementById(PRINT_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = PRINT_STYLE_ID;
  style.textContent = `
    #${PRINT_STAGE_ID} {
      display: none;
    }
    #${PDF_STAGE_ID} {
      position: fixed !important;
      left: -12000px !important;
      top: 0 !important;
      width: 794px !important;
      max-width: 794px !important;
      background: #ffffff !important;
      color: #18181b !important;
      padding: 16px !important;
      box-sizing: border-box !important;
      pointer-events: none !important;
      z-index: -1 !important;
      overflow: visible !important;
    }
    #${PDF_STAGE_ID} .print-keep-2col {
      display: grid !important;
      grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
    }
    #${PDF_STAGE_ID} .print-keep-3col {
      display: grid !important;
      grid-template-columns: repeat(3, minmax(0, 1fr)) !important;
    }
    #${PDF_STAGE_ID} .print-keep-row {
      display: flex !important;
      flex-direction: row !important;
      align-items: flex-start !important;
      justify-content: space-between !important;
    }
    #${PDF_STAGE_ID} .print-keep-right {
      text-align: right !important;
    }
    #${PDF_STAGE_ID} .print\\:hidden {
      display: none !important;
    }
    #${PDF_STAGE_ID} .print\\:shadow-none {
      box-shadow: none !important;
    }
    #${PDF_STAGE_ID} .print\\:border-0 {
      border: 0 !important;
    }
    @media print {
      @page {
        size: A4 portrait;
        margin: 10mm;
      }
      html, body {
        background: #ffffff !important;
        color: #18181b !important;
        margin: 0 !important;
        padding: 0 !important;
        width: 100% !important;
        height: auto !important;
        overflow: visible !important;
      }
      body.fastline-printing > *:not(#${PRINT_STAGE_ID}) {
        display: none !important;
      }
      body.fastline-printing > #${PRINT_STAGE_ID} {
        display: block !important;
        position: static !important;
        width: 100% !important;
        max-width: 100% !important;
        background: #ffffff !important;
        color: #18181b !important;
        margin: 0 !important;
        padding: 0 !important;
      }
      #${PRINT_STAGE_ID},
      #${PRINT_STAGE_ID} * {
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
        color-adjust: exact !important;
      }
      #${PRINT_STAGE_ID} .print-keep-2col {
        display: grid !important;
        grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
      }
      #${PRINT_STAGE_ID} .print-keep-3col {
        display: grid !important;
        grid-template-columns: repeat(3, minmax(0, 1fr)) !important;
      }
      #${PRINT_STAGE_ID} .print-keep-row {
        display: flex !important;
        flex-direction: row !important;
        align-items: flex-start !important;
        justify-content: space-between !important;
      }
      #${PRINT_STAGE_ID} .print-keep-right {
        text-align: right !important;
      }
      #${PRINT_STAGE_ID} .print-page-break {
        break-before: page !important;
        page-break-before: always !important;
      }
      #${PRINT_STAGE_ID} .print-avoid-break {
        break-inside: avoid !important;
        page-break-inside: avoid !important;
      }
    }
  `;
  document.head.appendChild(style);
}

function prepareClone(el: HTMLElement): HTMLElement {
  const clone = el.cloneNode(true) as HTMLElement;
  clone.classList.remove('hidden');
  clone.removeAttribute('aria-hidden');

  const imgs = clone.querySelectorAll('img');
  imgs.forEach((img) => {
    const rawSrc = img.getAttribute('src');
    if (rawSrc && !rawSrc.startsWith('data:') && !rawSrc.startsWith('blob:')) {
      try {
        img.setAttribute('src', new URL(rawSrc, window.location.href).href);
      } catch {
        // leave as-is
      }
    }
    img.removeAttribute('loading');
    img.setAttribute('decoding', 'sync');
  });

  return clone;
}

function waitForImages(container: HTMLElement): Promise<void[]> {
  const stageImgs = Array.from(container.querySelectorAll('img'));
  return Promise.all(
    stageImgs.map(
      (img) =>
        new Promise<void>((resolve) => {
          if (img.complete && img.naturalWidth > 0) {
            resolve();
            return;
          }
          const done = () => resolve();
          img.addEventListener('load', done, { once: true });
          img.addEventListener('error', done, { once: true });
          setTimeout(done, 2500);
        }),
    ),
  );
}

function loadImageDimensions(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = dataUrl;
  });
}

function showPdfToast(message: string, actions?: Array<{ label: string; primary?: boolean; onClick: () => void }>) {
  document.getElementById(PDF_TOAST_ID)?.remove();
  const toast = document.createElement('div');
  toast.id = PDF_TOAST_ID;
  toast.setAttribute(
    'style',
    [
      'position:fixed',
      'left:12px',
      'right:12px',
      'bottom:16px',
      'z-index:2147483646',
      'max-width:440px',
      'margin:0 auto',
      'background:#0f172a',
      'color:#f8fafc',
      'border:1px solid rgba(255,255,255,0.14)',
      'border-radius:16px',
      'padding:12px 14px',
      'box-shadow:0 16px 40px rgba(0,0,0,0.35)',
      'font-family:system-ui,-apple-system,sans-serif',
      'font-size:13px',
      'display:flex',
      'flex-direction:column',
      'gap:10px',
    ].join(';'),
  );

  const headerRow = document.createElement('div');
  headerRow.setAttribute('style', 'display:flex;align-items:center;justify-content:space-between;gap:8px;');

  const text = document.createElement('span');
  text.textContent = message;
  text.setAttribute('style', 'font-weight:600;line-height:1.3;');
  headerRow.appendChild(text);

  if (actions && actions.length > 0) {
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.textContent = '✕';
    closeBtn.setAttribute(
      'style',
      'background:transparent;border:none;color:#94a3b8;font-size:16px;padding:2px 6px;cursor:pointer;',
    );
    closeBtn.onclick = () => toast.remove();
    headerRow.appendChild(closeBtn);
  }

  toast.appendChild(headerRow);

  if (actions && actions.length > 0) {
    const btnRow = document.createElement('div');
    btnRow.setAttribute('style', 'display:flex;flex-wrap:wrap;gap:8px;');
    for (const act of actions) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = act.label;
      btn.setAttribute(
        'style',
        act.primary
          ? 'flex:1;min-width:110px;background:#2563eb;color:#ffffff;border:none;border-radius:10px;padding:9px 12px;font-weight:700;font-size:12px;cursor:pointer;'
          : 'flex:1;min-width:96px;background:rgba(255,255,255,0.12);color:#f8fafc;border:1px solid rgba(255,255,255,0.16);border-radius:10px;padding:9px 12px;font-weight:600;font-size:12px;cursor:pointer;',
      );
      btn.onclick = act.onClick;
      btnRow.appendChild(btn);
    }
    toast.appendChild(btnRow);
  }

  document.body.appendChild(toast);
  return toast;
}

async function captureNodeJpeg(
  node: HTMLElement,
  toJpeg: typeof import('html-to-image').toJpeg,
): Promise<string> {
  const opts = {
    pixelRatio: 2,
    quality: 0.92,
    backgroundColor: '#ffffff',
    cacheBust: false,
  };
  try {
    return await toJpeg(node, opts);
  } catch {
    // Fallback if a cross-origin stylesheet blocks font embedding
    return await toJpeg(node, { ...opts, skipFonts: true });
  }
}

async function uploadPdfForMobile(dataUrl: string, filename: string): Promise<string | null> {
  try {
    const res = await fetch('/admin/api/v1/public/export-pdf', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dataUrl, filename }),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { ok?: boolean; data?: { url?: string } };
    const relUrl = json?.data?.url;
    if (!relUrl) return null;
    return new URL(relUrl, window.location.origin).href;
  } catch {
    return null;
  }
}

function triggerAnchorDownload(href: string, filename: string, openBlank = false) {
  const a = document.createElement('a');
  a.href = href;
  if (!openBlank) {
    a.download = filename;
  } else {
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
  }
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => a.remove(), 500);
}

/**
 * Mobile & Android APK PDF generator:
 * Renders the document in a desktop-width (794px) offscreen stage so 2-column layouts
 * and logos are preserved identically to A4 paper, converts it to a multi-page A4 PDF
 * with html-to-image + jsPDF, uploads it to /admin/api/v1/public/export-pdf for a real
 * HTTPS download/share URL (required by Android WebView DownloadManager & FastlineNative.share),
 * and presents immediate download + open + share actions.
 */
async function exportElementAsPdfMobile(el: HTMLElement, title: string): Promise<void> {
  ensurePrintStageStyles();
  showPdfToast('Generando PDF A4...');

  document.getElementById(PDF_STAGE_ID)?.remove();
  const stage = document.createElement('div');
  stage.id = PDF_STAGE_ID;
  const clone = prepareClone(el);
  stage.appendChild(clone);

  const wasDark = document.documentElement.classList.contains('dark');
  if (wasDark) {
    document.documentElement.classList.remove('dark');
  }
  document.body.appendChild(stage);

  try {
    await waitForImages(stage);
    // Allow browser layout & filter styles to settle
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

    const [{ toJpeg }, { jsPDF }] = await Promise.all([import('html-to-image'), import('jspdf')]);

    // Check if document has explicit multi-page <article> sections (e.g. Contract Page 1 & Page 2)
    const articles = Array.from(clone.querySelectorAll('article')).filter(
      (a) => a.getBoundingClientRect().height > 80,
    );
    const targets: HTMLElement[] = articles.length > 1 ? articles : [articles[0] ?? clone];

    const doc = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
      compress: true,
    });

    const pageW = 210;
    const pageH = 297;
    const margin = 8;
    const usableW = pageW - margin * 2;
    const usableH = pageH - margin * 2;
    let pageAdded = false;

    for (const target of targets) {
      const jpegDataUrl = await captureNodeJpeg(target, toJpeg);
      const img = await loadImageDimensions(jpegDataUrl);
      const imgW = img.naturalWidth || 1;
      const imgH = img.naturalHeight || 1;
      const renderH = (imgH * usableW) / imgW;

      if (renderH <= usableH + 4) {
        // Fits on a single A4 page (scale slightly if within 4mm tolerance)
        if (pageAdded) doc.addPage();
        pageAdded = true;
        const scale = Math.min(usableW / imgW, usableH / imgH);
        const wMm = imgW * scale;
        const hMm = imgH * scale;
        const xOffset = margin + (usableW - wMm) / 2;
        doc.addImage(jpegDataUrl, 'JPEG', xOffset, margin, wMm, hMm, undefined, 'FAST');
      } else {
        // Tall single document (e.g. Acta with photos): slice cleanly across A4 pages
        const slicePxHeight = Math.floor((usableH * imgW) / usableW);
        let offsetY = 0;
        while (offsetY < imgH) {
          const currentSliceH = Math.min(slicePxHeight, imgH - offsetY);
          const sliceCanvas = document.createElement('canvas');
          sliceCanvas.width = imgW;
          sliceCanvas.height = currentSliceH;
          const ctx = sliceCanvas.getContext('2d');
          if (ctx) {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, imgW, currentSliceH);
            ctx.drawImage(img, 0, offsetY, imgW, currentSliceH, 0, 0, imgW, currentSliceH);
            const sliceUrl = sliceCanvas.toDataURL('image/jpeg', 0.92);
            if (pageAdded) doc.addPage();
            pageAdded = true;
            const sliceHmm = (currentSliceH * usableW) / imgW;
            doc.addImage(sliceUrl, 'JPEG', margin, margin, usableW, sliceHmm, undefined, 'FAST');
          }
          offsetY += currentSliceH;
        }
      }
    }

    const filename = slugifyFilename(title);
    const pdfDataUrl = doc.output('datauristring');
    const pdfBlob = doc.output('blob');
    const blobUrl = URL.createObjectURL(pdfBlob);

    // Upload to backend so Android WebView & mobile browsers get a real HTTPS PDF URL
    const remotePdfUrl = await uploadPdfForMobile(pdfDataUrl, filename);
    const downloadUrl = remotePdfUrl
      ? `${remotePdfUrl}?download=1&name=${encodeURIComponent(filename)}`
      : blobUrl;

    const handleDownload = () => {
      triggerAnchorDownload(downloadUrl, filename, false);
    };

    const handleOpen = () => {
      if (remotePdfUrl) {
        triggerAnchorDownload(remotePdfUrl, filename, true);
      } else {
        triggerAnchorDownload(blobUrl, filename, true);
      }
    };

    const handleShare = async () => {
      if (isNativeApp() && window.FastlineNative?.share && remotePdfUrl) {
        window.FastlineNative.share(title, title, remotePdfUrl);
        return;
      }
      try {
        const pdfFile = new File([pdfBlob], filename, { type: 'application/pdf' });
        if (navigator.canShare?.({ files: [pdfFile] })) {
          await navigator.share({ title, files: [pdfFile] });
          return;
        }
      } catch {
        // User cancelled or unsupported
      }
      if (navigator.share && remotePdfUrl) {
        try {
          await navigator.share({ title, url: remotePdfUrl });
          return;
        } catch {
          // ignore
        }
      }
      handleDownload();
    };

    // Immediately trigger download so the user gets the PDF with one tap
    handleDownload();

    const actions: Array<{ label: string; primary?: boolean; onClick: () => void }> = [
      { label: 'Descargar PDF', primary: true, onClick: handleDownload },
      { label: 'Abrir / Imprimir', onClick: handleOpen },
    ];
    if (
      (isNativeApp() && typeof window.FastlineNative?.share === 'function' && remotePdfUrl) ||
      typeof navigator.share === 'function'
    ) {
      actions.push({ label: 'Compartir', onClick: () => void handleShare() });
    }

    const toast = showPdfToast(`PDF listo: ${filename}`, actions);
    setTimeout(() => {
      toast.remove();
      URL.revokeObjectURL(blobUrl);
    }, 25000);
  } catch (err) {
    console.error('[FastLine] Error generando PDF en móvil:', err);
    const toast = showPdfToast('No se pudo generar el PDF. Intenta nuevamente.', [
      { label: 'Entendido', onClick: () => document.getElementById(PDF_TOAST_ID)?.remove() },
    ]);
    setTimeout(() => toast.remove(), 6000);
  } finally {
    document.getElementById(PDF_STAGE_ID)?.remove();
    if (wasDark) {
      document.documentElement.classList.add('dark');
    }
  }
}

/**
 * Prints / saves as PDF a specific DOM element (Contract, Receipt, or Acta).
 * - On Desktop: uses a clean main-window print stage + window.print() (instant native print dialog).
 * - On Mobile browsers & Android APK/WebView: generates a real A4 PDF via html-to-image + jsPDF
 *   and delivers it via HTTPS download + Open/Print + native Share.
 */
export function printHtmlElement(el: HTMLElement | null, title = 'Documento'): boolean {
  if (!el) return false;

  if (isMobileOrNative()) {
    void exportElementAsPdfMobile(el, title);
    return true;
  }

  ensurePrintStageStyles();

  // Remove any previous print stage
  document.getElementById(PRINT_STAGE_ID)?.remove();

  const stage = document.createElement('div');
  stage.id = PRINT_STAGE_ID;
  stage.appendChild(prepareClone(el));
  document.body.appendChild(stage);

  const prevTitle = document.title;
  const wasDark = document.documentElement.classList.contains('dark');
  document.title = title;
  if (wasDark) {
    document.documentElement.classList.remove('dark');
  }
  document.body.classList.add('fastline-printing');

  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    document.body.classList.remove('fastline-printing');
    document.getElementById(PRINT_STAGE_ID)?.remove();
    document.title = prevTitle;
    if (wasDark) {
      document.documentElement.classList.add('dark');
    }
    window.removeEventListener('afterprint', cleanup);
  };

  window.addEventListener('afterprint', cleanup, { once: true });

  void waitForImages(stage).then(() => {
    requestAnimationFrame(() => {
      try {
        window.print();
      } finally {
        setTimeout(cleanup, 3000);
      }
    });
  });

  return true;
}

export function printElementById(elementId: string, title = 'Documento'): boolean {
  const el = document.getElementById(elementId);
  return printHtmlElement(el, title);
}

const PRINT_STAGE_ID = 'fastline-print-stage';
const PRINT_STYLE_ID = 'fastline-print-stage-style';

function ensurePrintStageStyles() {
  if (document.getElementById(PRINT_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = PRINT_STYLE_ID;
  style.textContent = `
    #${PRINT_STAGE_ID} {
      display: none;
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

/**
 * Prints / saves as PDF a specific DOM element (Contract, Receipt, or Acta) using a
 * main-window print stage so it works reliably on Desktop, Mobile browsers, AND Android APK/WebView
 * (where hidden iframe.contentWindow.print() and window.open() often fail).
 */
export function printHtmlElement(el: HTMLElement | null, title = 'Documento'): boolean {
  if (!el) return false;

  ensurePrintStageStyles();

  // Remove any previous print stage
  document.getElementById(PRINT_STAGE_ID)?.remove();

  const stage = document.createElement('div');
  stage.id = PRINT_STAGE_ID;

  const clone = el.cloneNode(true) as HTMLElement;
  clone.classList.remove('hidden');
  clone.removeAttribute('aria-hidden');

  // Absolutize relative image URLs & ensure synchronous decoding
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

  stage.appendChild(clone);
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

  const stageImgs = Array.from(stage.querySelectorAll('img'));
  const waitImages = stageImgs.map(
    (img) =>
      new Promise<void>((resolve) => {
        if (img.complete && img.naturalWidth > 0) {
          resolve();
          return;
        }
        const done = () => resolve();
        img.addEventListener('load', done, { once: true });
        img.addEventListener('error', done, { once: true });
        setTimeout(done, 2000);
      }),
  );

  void Promise.all(waitImages).then(() => {
    requestAnimationFrame(() => {
      try {
        window.print();
      } finally {
        // Fallback cleanup in case a mobile WebView doesn't emit 'afterprint'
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

/**
 * Prints a specific DOM element (Contract, Receipt, or Acta) with full design fidelity:
 * - Preserves two-column / three-column grids on A4 portrait
 * - Preserves exact colors, backgrounds, borders, and badges
 * - Resolves relative image URLs (company logos, signatures, evidence photos) to absolute URLs
 * - Waits for stylesheets and images to finish loading before invoking print()
 * - Uses a hidden same-origin iframe so popup blockers never block printing
 */
export function printHtmlElement(el: HTMLElement | null, title = 'Documento'): boolean {
  if (!el) return false;

  const clone = el.cloneNode(true) as HTMLElement;

  // Absolutize all image URLs so logos, signatures & evidence never break when printed
  const imgs = clone.querySelectorAll('img');
  imgs.forEach((img) => {
    const rawSrc = img.getAttribute('src');
    if (rawSrc && !rawSrc.startsWith('data:') && !rawSrc.startsWith('blob:')) {
      try {
        img.setAttribute('src', new URL(rawSrc, window.location.href).href);
      } catch {
        // leave as-is if invalid URL
      }
    }
    img.removeAttribute('loading');
    img.setAttribute('decoding', 'sync');
  });

  // Collect inline <style> tags and absolutized <link rel="stylesheet"> tags
  const headStyles: string[] = [];
  document.querySelectorAll('style, link[rel="stylesheet"]').forEach((node) => {
    if (node.tagName === 'LINK') {
      const link = node as HTMLLinkElement;
      const href = link.getAttribute('href');
      if (href) {
        try {
          const absHref = new URL(href, window.location.href).href;
          headStyles.push(`<link rel="stylesheet" href="${absHref}" />`);
        } catch {
          headStyles.push(link.outerHTML);
        }
      }
    } else {
      headStyles.push(node.outerHTML);
    }
  });

  const safeTitle = title.replace(/[<>&"]/g, (c) =>
    c === '<' ? '&lt;' : c === '>' ? '&gt;' : c === '&' ? '&amp;' : '&quot;',
  );

  const printOverrideCss = `
    @page {
      size: A4 portrait;
      margin: 10mm;
    }
    *, *::before, *::after {
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
      color-adjust: exact !important;
      box-sizing: border-box;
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
    .print-doc-root {
      width: 100% !important;
      max-width: 100% !important;
      margin: 0 auto !important;
    }
    .print-keep-2col {
      display: grid !important;
      grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
    }
    .print-keep-3col {
      display: grid !important;
      grid-template-columns: repeat(3, minmax(0, 1fr)) !important;
    }
    .print-keep-row {
      display: flex !important;
      flex-direction: row !important;
      align-items: flex-start !important;
      justify-content: space-between !important;
    }
    .print-keep-right {
      text-align: right !important;
    }
    .print-page-break {
      break-before: page !important;
      page-break-before: always !important;
    }
    .print-avoid-break {
      break-inside: avoid !important;
      page-break-inside: avoid !important;
    }
    .print\\:hidden {
      display: none !important;
    }
    img {
      max-width: 100%;
    }
  `;

  const html = `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <base href="${window.location.origin}/" />
  <title>${safeTitle}</title>
  ${headStyles.join('\n  ')}
  <style>${printOverrideCss}</style>
</head>
<body>
  <div class="print-doc-root">${clone.outerHTML}</div>
</body>
</html>`;

  // Remove any previous print iframe
  const existing = document.getElementById('fastline-print-iframe');
  existing?.remove();

  const iframe = document.createElement('iframe');
  iframe.id = 'fastline-print-iframe';
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '210mm';
  iframe.style.height = '297mm';
  iframe.style.border = '0';
  iframe.style.opacity = '0';
  iframe.style.pointerEvents = 'none';
  iframe.style.zIndex = '-1';
  document.body.appendChild(iframe);

  const win = iframe.contentWindow;
  const doc = iframe.contentDocument;
  if (!win || !doc) {
    iframe.remove();
    window.print();
    return true;
  }

  doc.open();
  doc.write(html);
  doc.close();

  const triggerPrintWhenReady = () => {
    const docImgs = Array.from(doc.querySelectorAll('img'));
    const waitImages = docImgs.map(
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
    );

    const waitLinks = Array.from(doc.querySelectorAll('link[rel="stylesheet"]')).map(
      (link) =>
        new Promise<void>((resolve) => {
          const elLink = link as HTMLLinkElement;
          if (elLink.sheet) {
            resolve();
            return;
          }
          const done = () => resolve();
          elLink.addEventListener('load', done, { once: true });
          elLink.addEventListener('error', done, { once: true });
          setTimeout(done, 2000);
        }),
    );

    void Promise.all([...waitImages, ...waitLinks]).then(() => {
      setTimeout(() => {
        try {
          win.focus();
          win.print();
        } finally {
          setTimeout(() => {
            iframe.remove();
          }, 1500);
        }
      }, 150);
    });
  };

  if (doc.readyState === 'complete') {
    triggerPrintWhenReady();
  } else {
    iframe.addEventListener('load', triggerPrintWhenReady, { once: true });
    setTimeout(triggerPrintWhenReady, 800);
  }

  return true;
}

export function printElementById(elementId: string, title = 'Documento'): boolean {
  const el = document.getElementById(elementId);
  return printHtmlElement(el, title);
}

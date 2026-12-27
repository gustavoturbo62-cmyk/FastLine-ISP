export type MailSignatureStyleId =
  | 'minimal'
  | 'corporate_bar'
  | 'card_modern'
  | 'split_avatar'
  | 'compact_pill'
  | 'banner_brand';

export interface MailSignatureData {
  style: MailSignatureStyleId;
  fullName: string;
  role: string;
  company: string;
  email: string;
  phone: string;
  website: string;
  address: string;
  accentColor: string;
  note: string;
}

export const MAIL_SIGNATURE_STYLES: ReadonlyArray<{
  id: MailSignatureStyleId;
  name: string;
  description: string;
}> = [
  {
    id: 'minimal',
    name: 'Minimalista',
    description: 'Limpia y ejecutiva con divisor inferior fino.',
  },
  {
    id: 'corporate_bar',
    name: 'Barra corporativa',
    description: 'Borde vertical de acento y jerarquía clásica.',
  },
  {
    id: 'card_modern',
    name: 'Tarjeta MD3',
    description: 'Contenedor tonal redondeado de estilo moderno.',
  },
  {
    id: 'split_avatar',
    name: 'Avatar dividido',
    description: 'Iniciales circulares a la izquierda y datos a la derecha.',
  },
  {
    id: 'compact_pill',
    name: 'Compacta Pill',
    description: 'Diseño ligero con insignia de cargo tipo píldora.',
  },
  {
    id: 'banner_brand',
    name: 'Banner de marca',
    description: 'Franja superior de color corporativo con nota legal.',
  },
];

export const DEFAULT_SIGNATURE_DATA: MailSignatureData = {
  style: 'corporate_bar',
  fullName: '',
  role: '',
  company: 'FASTLINE',
  email: '',
  phone: '',
  website: '',
  address: '',
  accentColor: '#0070F3',
  note: '',
};

const SIG_MARKER_PREFIX = '<!--FL_SIG:';
const SIG_MARKER_SUFFIX = '-->';

function esc(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return 'FL';
}

function safeHex(color: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(color) ? color : '#0070F3';
}

function normalizeUrl(url: string): string {
  const t = url.trim();
  if (!t) return '';
  return /^https?:\/\//i.test(t) ? t : `https://${t}`;
}

export function renderMailSignatureHtml(raw: MailSignatureData): string {
  const accent = safeHex(raw.accentColor);
  const name = esc(raw.fullName.trim() || 'Tu Nombre');
  const role = esc(raw.role.trim());
  const company = esc(raw.company.trim());
  const email = esc(raw.email.trim());
  const phone = esc(raw.phone.trim());
  const websiteRaw = raw.website.trim();
  const website = esc(websiteRaw);
  const websiteHref = esc(normalizeUrl(websiteRaw));
  const address = esc(raw.address.trim());
  const note = esc(raw.note.trim());
  const initials = esc(getInitials(raw.fullName || raw.company || 'FL'));

  const subtitle = [role, company].filter(Boolean).join(' · ');
  const contactParts: string[] = [];
  if (email) contactParts.push(`<a href="mailto:${email}" style="color:${accent};text-decoration:none;">${email}</a>`);
  if (phone) contactParts.push(`<span style="color:#475569;">${phone}</span>`);
  if (website) contactParts.push(`<a href="${websiteHref}" target="_blank" style="color:${accent};text-decoration:none;">${website}</a>`);

  const noteHtml = note
    ? `<div style="margin-top:8px;font-size:11px;line-height:1.4;color:#94a3b8;">${note}</div>`
    : '';

  if (raw.style === 'minimal') {
    return `<table cellpadding="0" cellspacing="0" border="0" style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0f172a;max-width:480px;">
  <tr>
    <td style="padding-bottom:8px;border-bottom:1px solid #e2e8f0;">
      <div style="font-size:15px;font-weight:700;letter-spacing:-0.01em;color:#0f172a;">${name}</div>
      ${subtitle ? `<div style="font-size:12px;color:#64748b;margin-top:2px;">${subtitle}</div>` : ''}
    </td>
  </tr>
  <tr>
    <td style="padding-top:8px;font-size:12px;line-height:1.6;">
      ${contactParts.join(' &nbsp;·&nbsp; ')}
      ${address ? `<div style="color:#64748b;font-size:11px;margin-top:2px;">${address}</div>` : ''}
      ${noteHtml}
    </td>
  </tr>
</table>`;
  }

  if (raw.style === 'corporate_bar') {
    return `<table cellpadding="0" cellspacing="0" border="0" style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0f172a;max-width:480px;">
  <tr>
    <td style="border-left:4px solid ${accent};padding:2px 0 2px 14px;">
      <div style="font-size:15px;font-weight:700;color:#0f172a;line-height:1.25;">${name}</div>
      ${role ? `<div style="font-size:12px;font-weight:600;color:${accent};margin-top:2px;">${role}${company ? ` &nbsp;|&nbsp; <span style="color:#475569;font-weight:500;">${company}</span>` : ''}</div>` : company ? `<div style="font-size:12px;color:#475569;margin-top:2px;">${company}</div>` : ''}
      <div style="font-size:12px;line-height:1.65;color:#334155;margin-top:6px;">
        ${contactParts.join(' &nbsp;•&nbsp; ')}
      </div>
      ${address ? `<div style="font-size:11px;color:#64748b;margin-top:2px;">${address}</div>` : ''}
      ${noteHtml}
    </td>
  </tr>
</table>`;
  }

  if (raw.style === 'card_modern') {
    return `<table cellpadding="0" cellspacing="0" border="0" style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:460px;width:100%;">
  <tr>
    <td style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:16px;padding:14px 16px;">
      <table cellpadding="0" cellspacing="0" border="0" width="100%">
        <tr>
          <td style="vertical-align:top;padding-right:12px;width:44px;">
            <div style="width:40px;height:40px;border-radius:12px;background:${accent};color:#ffffff;font-size:14px;font-weight:700;line-height:40px;text-align:center;">${initials}</div>
          </td>
          <td style="vertical-align:top;">
            <div style="font-size:14px;font-weight:700;color:#0f172a;line-height:1.25;">${name}</div>
            ${subtitle ? `<div style="font-size:12px;color:#64748b;margin-top:2px;">${subtitle}</div>` : ''}
            <div style="margin-top:8px;font-size:12px;line-height:1.6;color:#334155;">
              ${email ? `<div><a href="mailto:${email}" style="color:${accent};text-decoration:none;">${email}</a></div>` : ''}
              ${phone || website ? `<div>${[phone ? `<span>${phone}</span>` : '', website ? `<a href="${websiteHref}" target="_blank" style="color:${accent};text-decoration:none;">${website}</a>` : ''].filter(Boolean).join(' &nbsp;·&nbsp; ')}</div>` : ''}
              ${address ? `<div style="font-size:11px;color:#64748b;margin-top:2px;">${address}</div>` : ''}
            </div>
            ${noteHtml}
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>`;
  }

  if (raw.style === 'split_avatar') {
    return `<table cellpadding="0" cellspacing="0" border="0" style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:480px;">
  <tr>
    <td style="vertical-align:middle;padding-right:14px;">
      <div style="width:52px;height:52px;border-radius:999px;background:${accent};color:#ffffff;font-size:18px;font-weight:700;line-height:52px;text-align:center;">${initials}</div>
    </td>
    <td style="border-left:1px solid #cbd5e1;padding-left:14px;vertical-align:middle;">
      <div style="font-size:15px;font-weight:700;color:#0f172a;">${name}</div>
      ${subtitle ? `<div style="font-size:12px;color:${accent};font-weight:500;margin-top:1px;">${subtitle}</div>` : ''}
      <div style="font-size:12px;color:#475569;line-height:1.6;margin-top:5px;">
        ${contactParts.join(' &nbsp;|&nbsp; ')}
      </div>
      ${address ? `<div style="font-size:11px;color:#64748b;margin-top:2px;">${address}</div>` : ''}
      ${noteHtml}
    </td>
  </tr>
</table>`;
  }

  if (raw.style === 'compact_pill') {
    return `<table cellpadding="0" cellspacing="0" border="0" style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:480px;">
  <tr>
    <td>
      <div style="line-height:1.4;">
        <span style="font-size:14px;font-weight:700;color:#0f172a;">${name}</span>
        ${role ? `&nbsp;<span style="display:inline-block;background:${accent}1a;color:${accent};font-size:10px;font-weight:700;padding:2px 8px;border-radius:999px;vertical-align:middle;">${role}</span>` : ''}
      </div>
      <div style="font-size:12px;color:#475569;margin-top:4px;line-height:1.6;">
        ${[company ? `<strong>${company}</strong>` : '', ...contactParts].filter(Boolean).join(' &nbsp;·&nbsp; ')}
      </div>
      ${address ? `<div style="font-size:11px;color:#94a3b8;margin-top:2px;">${address}</div>` : ''}
      ${noteHtml}
    </td>
  </tr>
</table>`;
  }

  // banner_brand
  return `<table cellpadding="0" cellspacing="0" border="0" style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:480px;width:100%;border:1px solid #e2e8f0;border-radius:14px;overflow:hidden;">
  <tr>
    <td style="background:${accent};padding:8px 16px;color:#ffffff;font-size:12px;font-weight:700;letter-spacing:0.04em;text-transform:uppercase;">
      ${company || 'FASTLINE'}
    </td>
  </tr>
  <tr>
    <td style="background:#ffffff;padding:12px 16px;">
      <div style="font-size:15px;font-weight:700;color:#0f172a;">${name}</div>
      ${role ? `<div style="font-size:12px;color:#475569;margin-top:1px;">${role}</div>` : ''}
      <div style="font-size:12px;line-height:1.65;margin-top:8px;color:#334155;">
        ${contactParts.join(' &nbsp;·&nbsp; ')}
      </div>
      ${address ? `<div style="font-size:11px;color:#64748b;margin-top:3px;">${address}</div>` : ''}
      ${note ? `<div style="margin-top:10px;padding-top:8px;border-top:1px solid #f1f5f9;font-size:10px;line-height:1.4;color:#94a3b8;">${note}</div>` : ''}
    </td>
  </tr>
</table>`;
}

export function renderMailSignatureText(raw: MailSignatureData): string {
  const lines: string[] = [];
  if (raw.fullName.trim()) lines.push(raw.fullName.trim());
  const subtitle = [raw.role.trim(), raw.company.trim()].filter(Boolean).join(' · ');
  if (subtitle) lines.push(subtitle);
  const contact = [raw.email.trim(), raw.phone.trim(), raw.website.trim()].filter(Boolean).join(' | ');
  if (contact) lines.push(contact);
  if (raw.address.trim()) lines.push(raw.address.trim());
  if (raw.note.trim()) lines.push(raw.note.trim());
  return lines.join('\n');
}

export function encodeMailSignature(data: MailSignatureData): string {
  const json = JSON.stringify(data);
  const html = renderMailSignatureHtml(data);
  return `${SIG_MARKER_PREFIX}${json}${SIG_MARKER_SUFFIX}\n${html}`;
}

export function decodeMailSignature(
  raw: string | null | undefined,
  fallback?: Partial<MailSignatureData>,
): { data: MailSignatureData; html: string; text: string; isStructured: boolean } {
  const base: MailSignatureData = { ...DEFAULT_SIGNATURE_DATA, ...fallback };
  if (!raw || !raw.trim()) {
    return { data: base, html: '', text: '', isStructured: false };
  }

  if (raw.startsWith(SIG_MARKER_PREFIX)) {
    const endIdx = raw.indexOf(SIG_MARKER_SUFFIX);
    if (endIdx !== -1) {
      try {
        const parsed = JSON.parse(
          raw.slice(SIG_MARKER_PREFIX.length, endIdx),
        ) as Partial<MailSignatureData>;
        const merged: MailSignatureData = { ...base, ...parsed };
        return {
          data: merged,
          html: renderMailSignatureHtml(merged),
          text: renderMailSignatureText(merged),
          isStructured: true,
        };
      } catch {
        // Fallback below
      }
    }
  }

  const trimmed = raw.trim();
  const safeHtml = trimmed
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\r?\n/g, '<br />');
  return {
    data: base,
    html: `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;font-size:12px;color:#475569;line-height:1.5;">${safeHtml}</div>`,
    text: trimmed,
    isStructured: false,
  };
}

export function stripSignatureMarker(raw: string | null | undefined): string {
  if (!raw) return '';
  if (raw.startsWith(SIG_MARKER_PREFIX)) {
    const endIdx = raw.indexOf(SIG_MARKER_SUFFIX);
    if (endIdx !== -1) return raw.slice(endIdx + SIG_MARKER_SUFFIX.length).trim();
  }
  return raw.trim();
}

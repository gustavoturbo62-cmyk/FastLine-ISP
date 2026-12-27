import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  Loader2,
  Paperclip,
  Save,
  Send,
  Trash2,
  User,
  Users,
  X,
} from 'lucide-react';
import type {
  MailAccountItem,
  MailContactSuggestion,
  MailPreferenceItem,
  MailRecipient,
} from '@fastline/shared';
import { apiFetch } from '../../lib/api.js';
import {
  decodeMailSignature,
} from '../../lib/mailSignatures.js';
import { NO_AUTOFILL_INPUT_PROPS, NO_AUTOFILL_SECRET_PROPS } from '../../lib/noAutofill.js';
import { useToast } from '../../providers/GlobalToastProvider.js';

export interface ComposeSeed {
  draftId?: string | null;
  accountId?: string | null;
  threadKey?: string | null;
  inReplyTo?: string | null;
  to?: MailRecipient[];
  cc?: MailRecipient[];
  subject?: string;
  bodyText?: string;
}

interface PendingFile {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  dataUrl: string;
}

interface MailComposeModalProps {
  open: boolean;
  onClose: () => void;
  accounts: MailAccountItem[];
  preference: MailPreferenceItem;
  userEmail: string;
  seed?: ComposeSeed | null;
  onSent: () => void;
  onDraftSaved: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function isValidEmail(val: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val.trim());
}

export function MailComposeModal({
  open,
  onClose,
  accounts,
  preference,
  userEmail,
  seed,
  onSent,
  onDraftSaved,
}: MailComposeModalProps) {
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const defaultAccount = accounts.find((a) => a.isDefault && a.isEnabled)?.id ?? '';
  const [accountId, setAccountId] = useState<string>('');
  const [draftId, setDraftId] = useState<string | null>(null);
  const [toList, setToList] = useState<MailRecipient[]>([]);
  const [ccList, setCcList] = useState<MailRecipient[]>([]);
  const [bccList, setBccList] = useState<MailRecipient[]>([]);
  const [showCc, setShowCc] = useState(false);
  const [showBcc, setShowBcc] = useState(false);
  const [toInput, setToInput] = useState('');
  const [ccInput, setCcInput] = useState('');
  const [bccInput, setBccInput] = useState('');
  const [subject, setSubject] = useState('');
  const [bodyText, setBodyText] = useState('');
  const [includeSignature, setIncludeSignature] = useState(true);
  const [attachments, setAttachments] = useState<PendingFile[]>([]);
  const [sending, setSending] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);

  const [suggestions, setSuggestions] = useState<MailContactSuggestion[]>([]);
  const [activeField, setActiveField] = useState<'to' | 'cc' | 'bcc' | null>(null);

  useEffect(() => {
    if (!open) return;
    setAccountId(seed?.accountId ?? defaultAccount);
    setDraftId(seed?.draftId ?? null);
    setToList(seed?.to ?? []);
    setCcList(seed?.cc ?? []);
    setBccList([]);
    setShowCc(Boolean(seed?.cc && seed.cc.length > 0));
    setShowBcc(false);
    setToInput('');
    setCcInput('');
    setBccInput('');
    setSubject(seed?.subject ?? '');
    setBodyText(seed?.bodyText ?? '');
    setIncludeSignature(true);
    setAttachments([]);
    setSuggestions([]);
    setActiveField(null);
  }, [open, seed, defaultAccount]);

  const queryTerm =
    activeField === 'to'
      ? toInput
      : activeField === 'cc'
        ? ccInput
        : activeField === 'bcc'
          ? bccInput
          : '';

  useEffect(() => {
    if (!open || !activeField) return;
    const timer = setTimeout(async () => {
      const res = await apiFetch<MailContactSuggestion[]>(
        `/admin/api/v1/mail/contacts?q=${encodeURIComponent(queryTerm.trim())}`,
      );
      if (res.ok) setSuggestions(res.data);
    }, 180);
    return () => clearTimeout(timer);
  }, [open, activeField, queryTerm]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  function addRecipient(target: 'to' | 'cc' | 'bcc', recipient: MailRecipient) {
    const email = recipient.email.trim().toLowerCase();
    if (!isValidEmail(email)) return;
    const setter =
      target === 'to' ? setToList : target === 'cc' ? setCcList : setBccList;
    setter((prev) => {
      if (prev.some((r) => r.email.toLowerCase() === email)) return prev;
      return [...prev, { ...recipient, email }];
    });
    if (target === 'to') setToInput('');
    if (target === 'cc') setCcInput('');
    if (target === 'bcc') setBccInput('');
    setSuggestions([]);
  }

  function removeRecipient(target: 'to' | 'cc' | 'bcc', email: string) {
    const setter =
      target === 'to' ? setToList : target === 'cc' ? setCcList : setBccList;
    setter((prev) => prev.filter((r) => r.email !== email));
  }

  function handleChipKeyDown(
    e: KeyboardEvent<HTMLInputElement>,
    target: 'to' | 'cc' | 'bcc',
    rawValue: string,
  ) {
    if (e.key === 'Enter' || e.key === ',' || e.key === 'Tab') {
      const cleaned = rawValue.replace(/,+$/, '').trim();
      if (cleaned && isValidEmail(cleaned)) {
        e.preventDefault();
        addRecipient(target, { email: cleaned });
      }
    }
  }

  async function handleFilesSelected(files: FileList | null) {
    if (!files || files.length === 0) return;
    const next: PendingFile[] = [];
    for (const file of Array.from(files)) {
      if (file.size > 10 * 1024 * 1024) {
        showToast({
          variant: 'info',
          title: 'Archivo demasiado grande',
          description: `${file.name} supera el límite de 10 MB.`,
        });
        continue;
      }
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      });
      next.push({
        fileName: file.name,
        mimeType: file.type || 'application/octet-stream',
        sizeBytes: file.size,
        dataUrl,
      });
    }
    setAttachments((prev) => [...prev, ...next].slice(0, 10));
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  function collectRecipients(): {
    to: MailRecipient[];
    cc: MailRecipient[];
    bcc: MailRecipient[];
  } {
    const to = [...toList];
    const cc = [...ccList];
    const bcc = [...bccList];
    if (toInput.trim() && isValidEmail(toInput)) to.push({ email: toInput.trim().toLowerCase() });
    if (ccInput.trim() && isValidEmail(ccInput)) cc.push({ email: ccInput.trim().toLowerCase() });
    if (bccInput.trim() && isValidEmail(bccInput)) bcc.push({ email: bccInput.trim().toLowerCase() });
    return { to, cc, bcc };
  }

  async function handleSaveDraft() {
    setSavingDraft(true);
    const { to, cc, bcc } = collectRecipients();
    const res = await apiFetch<{ id: string }>('/admin/api/v1/mail/messages/draft', {
      method: 'POST',
      body: JSON.stringify({
        draftId,
        accountId: accountId || null,
        threadKey: seed?.threadKey || null,
        inReplyTo: seed?.inReplyTo || null,
        to,
        cc,
        bcc,
        subject,
        bodyText,
      }),
    });
    setSavingDraft(false);
    if (res.ok) {
      setDraftId(res.data.id);
      showToast({ variant: 'success', title: 'Borrador guardado' });
      onDraftSaved();
    } else {
      showToast({ variant: 'error', title: 'No se pudo guardar', description: res.error?.message });
    }
  }

  async function handleSend() {
    const { to, cc, bcc } = collectRecipients();
    if (to.length === 0) {
      showToast({
        variant: 'info',
        title: 'Falta destinatario',
        description: 'Agrega al menos un correo válido en "Para".',
      });
      return;
    }

    const selectedAccount = accounts.find((a) => a.id === accountId);
    const rawSig = accountId
      ? selectedAccount?.signatureHtml
      : preference.internalSignature;
    const decodedSig = decodeMailSignature(rawSig, { email: selectedAccount?.emailAddress || userEmail });
    const hasSig = includeSignature && Boolean(decodedSig.html || decodedSig.text);

    const escapedBodyHtml = bodyText
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/\r?\n/g, '<br />');

    const finalBodyText =
      hasSig && decodedSig.text && !bodyText.includes(decodedSig.text)
        ? `${bodyText.trimEnd()}\n\n--\n${decodedSig.text}`
        : bodyText;

    const finalBodyHtml = hasSig
      ? `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;font-size:14px;line-height:1.6;color:#0f172a;">${escapedBodyHtml}</div><div style="margin-top:20px;padding-top:12px;">${decodedSig.html}</div>`
      : `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;font-size:14px;line-height:1.6;color:#0f172a;">${escapedBodyHtml}</div>`;

    setSending(true);
    const res = await apiFetch('/admin/api/v1/mail/messages/send', {
      method: 'POST',
      body: JSON.stringify({
        accountId: accountId || null,
        draftId,
        threadKey: seed?.threadKey || null,
        inReplyTo: seed?.inReplyTo || null,
        to,
        cc,
        bcc,
        subject: subject.trim() || '(Sin asunto)',
        bodyText: finalBodyText,
        bodyHtml: finalBodyHtml,
        attachments,
      }),
    });
    setSending(false);
    if (res.ok) {
      showToast({
        variant: 'success',
        title: accountId ? 'Correo enviado por SMTP' : 'Correo enviado',
      });
      onSent();
      onClose();
    } else {
      showToast({
        variant: 'error',
        title: 'Error al enviar',
        description: res.error?.message || 'Revisa los datos y vuelve a intentar.',
      });
    }
  }

  const renderChipRow = (
    label: string,
    target: 'to' | 'cc' | 'bcc',
    list: MailRecipient[],
    value: string,
    setValue: (v: string) => void,
    rightSlot?: React.ReactNode,
  ) => (
    <div
      className="relative flex items-start gap-2 px-4 py-2 border-b min-w-0"
      style={{ borderColor: 'var(--border-subtle)' }}
    >
      <span
        className="text-xs font-medium w-10 pt-1.5 shrink-0"
        style={{ color: 'var(--text-muted)' }}
      >
        {label}
      </span>
      <div className="flex-1 flex flex-wrap items-center gap-1.5 min-w-0">
        {list.map((r) => (
          <span
            key={r.email}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs border max-w-full"
            style={{
              backgroundColor: 'var(--md3-accent-container)',
              borderColor: 'color-mix(in srgb, var(--brand-accent) 24%, transparent)',
              color: 'var(--text-primary)',
            }}
          >
            <span className="truncate max-w-[200px]">{r.name || r.email}</span>
            <button
              type="button"
              onClick={() => removeRecipient(target, r.email)}
              className="opacity-65 hover:opacity-100 cursor-pointer shrink-0"
              aria-label={`Quitar ${r.email}`}
            >
              <X className="w-3 h-3" />
            </button>
          </span>
        ))}
        <input
          type="text"
          inputMode="email"
          name={`fl_rcpt_search_${target}`}
          aria-autocomplete="list"
          value={value}
          {...NO_AUTOFILL_SECRET_PROPS}
          spellCheck={false}
          onFocus={() => setActiveField(target)}
          onBlur={() => setTimeout(() => setActiveField((cur) => (cur === target ? null : cur)), 180)}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => handleChipKeyDown(e, target, value)}
          placeholder={list.length === 0 ? 'Escribe un nombre o dirección...' : ''}
          className="flex-1 min-w-[140px] bg-transparent text-sm py-1 outline-none"
          style={{ color: 'var(--text-primary)' }}
        />
      </div>
      {rightSlot}

      {activeField === target && suggestions.length > 0 && (
        <div
          className="absolute left-14 right-4 top-full mt-1 z-40 rounded-2xl border overflow-hidden max-h-56 overflow-y-auto"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--bg-surface)',
            boxShadow: 'var(--md3-elevation-3)',
          }}
        >
          {suggestions.map((c) => (
            <button
              key={`${c.kind}-${c.id}`}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                addRecipient(target, { email: c.email, name: c.fullName, userId: c.kind === 'USER' ? c.id : null });
              }}
              className="w-full px-3.5 py-2.5 flex items-center gap-2.5 text-left hover:bg-[var(--bg-subtle)] cursor-pointer transition-colors"
            >
              <div
                className="w-7 h-7 rounded-full flex items-center justify-center shrink-0"
                style={{
                  backgroundColor:
                    c.kind === 'USER' ? 'var(--md3-accent-container)' : 'var(--bg-subtle)',
                  color: c.kind === 'USER' ? 'var(--brand-accent)' : 'var(--text-muted)',
                }}
              >
                {c.kind === 'USER' ? <User className="w-3.5 h-3.5" /> : <Users className="w-3.5 h-3.5" />}
              </div>
              <div className="min-w-0 flex-1 leading-tight">
                <div className="text-xs font-semibold truncate">{c.fullName}</div>
                <div className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                  {c.email}
                  {c.subtitle ? ` · ${c.subtitle}` : ''}
                </div>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );

  return createPortal(
    <div
      className="fixed inset-0 z-[999] flex items-end sm:items-center justify-center sm:p-4 bg-black/45 backdrop-blur-sm animate-md3-backdrop"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Redactar correo"
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-2xl h-[92dvh] sm:h-auto sm:max-h-[88dvh] flex flex-col rounded-t-3xl sm:rounded-3xl border overflow-hidden animate-md3-dialog"
        style={{
          borderColor: 'var(--border-subtle)',
          backgroundColor: 'var(--bg-surface)',
          boxShadow: 'var(--md3-elevation-3)',
        }}
      >
        {/* Header */}
        <div
          className="px-5 py-3.5 flex items-center justify-between gap-3 border-b shrink-0"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--bg-subtle)',
          }}
        >
          <span className="text-sm font-semibold truncate">
            {seed?.inReplyTo ? 'Responder correo' : 'Nuevo correo'}
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => void handleSaveDraft()}
              disabled={savingDraft}
              title="Guardar borrador"
              className="h-8 px-3 rounded-full text-xs font-medium inline-flex items-center gap-1.5 border cursor-pointer hover:bg-[var(--bg-surface)] transition-colors"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              {savingDraft ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">Borrador</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar"
              className="h-8 w-8 rounded-full inline-flex items-center justify-center hover:bg-[var(--bg-surface)] cursor-pointer transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Sender Selector */}
        <div
          className="px-4 py-2 border-b flex items-center gap-2 min-w-0 shrink-0"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <span className="text-xs font-medium w-10 shrink-0" style={{ color: 'var(--text-muted)' }}>
            De
          </span>
          <select
            value={accountId}
            onChange={(e) => setAccountId(e.target.value)}
            className="ui-select flex-1 min-w-0 h-9 text-xs"
          >
            <option value="">
              Buzón interno ({userEmail})
            </option>
            {accounts
              .filter((a) => a.isEnabled)
              .map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.label} — {acc.emailAddress} (SMTP)
                </option>
              ))}
          </select>
        </div>

        {/* Recipients */}
        {renderChipRow(
          'Para',
          'to',
          toList,
          toInput,
          setToInput,
          <div className="flex items-center gap-1 pt-1 shrink-0">
            {!showCc && (
              <button
                type="button"
                onClick={() => setShowCc(true)}
                className="text-[11px] font-medium px-2 py-0.5 rounded-full hover:bg-[var(--bg-subtle)] cursor-pointer"
                style={{ color: 'var(--text-muted)' }}
              >
                CC
              </button>
            )}
            {!showBcc && (
              <button
                type="button"
                onClick={() => setShowBcc(true)}
                className="text-[11px] font-medium px-2 py-0.5 rounded-full hover:bg-[var(--bg-subtle)] cursor-pointer"
                style={{ color: 'var(--text-muted)' }}
              >
                CCO
              </button>
            )}
          </div>,
        )}
        {showCc && renderChipRow('CC', 'cc', ccList, ccInput, setCcInput)}
        {showBcc && renderChipRow('CCO', 'bcc', bccList, bccInput, setBccInput)}

        {/* Subject */}
        <div
          className="px-4 py-2 border-b shrink-0"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <input
            type="text"
            value={subject}
            {...NO_AUTOFILL_INPUT_PROPS}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Asunto"
            className="w-full bg-transparent text-sm font-medium py-1 outline-none"
            style={{ color: 'var(--text-primary)' }}
          />
        </div>

        {/* Body */}
        <div className="flex-1 flex flex-col min-h-[180px] overflow-y-auto px-4 py-3">
          <textarea
            value={bodyText}
            onChange={(e) => setBodyText(e.target.value)}
            placeholder="Escribe tu mensaje aquí..."
            className="flex-1 w-full bg-transparent text-sm leading-relaxed outline-none resize-none min-h-[180px]"
            style={{ color: 'var(--text-primary)' }}
          />

          {/* Signature HTML preview */}
          {(() => {
            const selAcc = accounts.find((a) => a.id === accountId);
            const rawSig = accountId ? selAcc?.signatureHtml : preference.internalSignature;
            const decoded = decodeMailSignature(rawSig, {
              email: selAcc?.emailAddress || userEmail,
            });
            if (!decoded.html) return null;
            return (
              <div
                className="mt-4 pt-3 border-t"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
                    Firma de correo
                  </span>
                  <button
                    type="button"
                    onClick={() => setIncludeSignature((v) => !v)}
                    className="text-[11px] font-medium px-2.5 py-0.5 rounded-full border cursor-pointer transition-colors"
                    style={{
                      borderColor: includeSignature ? 'var(--brand-accent)' : 'var(--border-subtle)',
                      backgroundColor: includeSignature ? 'var(--md3-accent-container)' : 'transparent',
                      color: includeSignature ? 'var(--brand-accent)' : 'var(--text-muted)',
                    }}
                  >
                    {includeSignature ? 'Incluida' : 'Omitida'}
                  </button>
                </div>
                {includeSignature && (
                  <div
                    className="rounded-2xl border p-3 bg-white overflow-x-auto"
                    style={{ borderColor: 'var(--border-subtle)' }}
                    dangerouslySetInnerHTML={{ __html: decoded.html }}
                  />
                )}
              </div>
            );
          })()}

          {/* Attachments preview */}
          {attachments.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {attachments.map((att, idx) => (
                <div
                  key={`${att.fileName}-${idx}`}
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full border text-xs max-w-full"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-subtle)',
                  }}
                >
                  <Paperclip className="w-3.5 h-3.5 shrink-0 opacity-70" />
                  <span className="truncate max-w-[160px]">{att.fileName}</span>
                  <span className="text-[10px] opacity-60 tabular-nums shrink-0">
                    {formatBytes(att.sizeBytes)}
                  </span>
                  <button
                    type="button"
                    onClick={() => setAttachments((prev) => prev.filter((_, i) => i !== idx))}
                    className="opacity-60 hover:opacity-100 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div
          className="px-4 py-3 border-t flex items-center justify-between gap-2 shrink-0"
          style={{
            borderColor: 'var(--border-subtle)',
            paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom, 0px))',
          }}
        >
          <div className="flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              className="hidden"
              onChange={(e) => void handleFilesSelected(e.target.files)}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="h-10 w-10 rounded-full border inline-flex items-center justify-center hover:bg-[var(--bg-subtle)] cursor-pointer transition-colors"
              style={{ borderColor: 'var(--border-subtle)' }}
              title="Adjuntar archivos"
              aria-label="Adjuntar archivos"
            >
              <Paperclip className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="h-10 w-10 rounded-full inline-flex items-center justify-center hover:bg-[var(--md3-danger-container)] cursor-pointer transition-colors"
              style={{ color: 'var(--brand-danger)' }}
              title="Descartar"
              aria-label="Descartar"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => void handleSend()}
            disabled={sending}
            className="h-10 px-6 rounded-full text-xs font-semibold inline-flex items-center gap-2 cursor-pointer active:scale-[0.98] transition-all disabled:opacity-60"
            style={{
              backgroundColor: 'var(--brand-primary)',
              color: 'var(--brand-primary-foreground)',
            }}
          >
            {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            <span>Enviar</span>
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

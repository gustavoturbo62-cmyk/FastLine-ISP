import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Archive,
  ArrowLeft,
  CheckSquare,
  Download,
  FileEdit,
  Forward,
  Inbox,
  Loader2,
  Mail,
  MailOpen,
  Menu,
  Paperclip,
  PenSquare,
  Plus,
  RefreshCw,
  Reply,
  ReplyAll,
  RotateCcw,
  Search,
  Send,
  Settings,
  Square,
  Star,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import type {
  MailAccountItem,
  MailFolder,
  MailFolderCounts,
  MailLabelItem,
  MailMessageDetail,
  MailMessageSummary,
  MailPreferenceItem,
} from '@fastline/shared';
import { apiFetch } from '../lib/api.js';
import { NO_AUTOFILL_INPUT_PROPS } from '../lib/noAutofill.js';
import { useAuth } from '../providers/AuthProvider.js';
import { useConfirm } from '../providers/ConfirmModalProvider.js';
import { useToast } from '../providers/GlobalToastProvider.js';
import {
  MailComposeModal,
  type ComposeSeed,
} from '../components/mail/MailComposeModal.js';
import { MailSettingsModal } from '../components/mail/MailSettingsModal.js';
import { MailLabelsModal } from '../components/mail/MailLabelsModal.js';

const FOLDERS: ReadonlyArray<{
  id: MailFolder;
  label: string;
  icon: typeof Inbox;
}> = [
  { id: 'INBOX', label: 'Recibidos', icon: Inbox },
  { id: 'STARRED', label: 'Destacados', icon: Star },
  { id: 'SENT', label: 'Enviados', icon: Send },
  { id: 'DRAFTS', label: 'Borradores', icon: FileEdit },
  { id: 'ARCHIVE', label: 'Archivados', icon: Archive },
  { id: 'TRASH', label: 'Papelera', icon: Trash2 },
];

const EMPTY_COUNTS: MailFolderCounts = {
  INBOX: 0,
  unreadInbox: 0,
  SENT: 0,
  DRAFTS: 0,
  STARRED: 0,
  ARCHIVE: 0,
  TRASH: 0,
};

function getInitials(nameOrEmail?: string | null): string {
  const s = (nameOrEmail || 'CR').trim();
  const parts = s.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return s.slice(0, 2).toUpperCase();
}

function formatMailDate(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const sameDay =
    d.getDate() === now.getDate() &&
    d.getMonth() === now.getMonth() &&
    d.getFullYear() === now.getFullYear();
  if (sameDay) {
    return d.toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' });
  }
  const sameYear = d.getFullYear() === now.getFullYear();
  return d.toLocaleDateString('es', {
    day: '2-digit',
    month: 'short',
    ...(sameYear ? {} : { year: '2-digit' }),
  });
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function buildSafeEmailSrcDoc(rawHtml: string): string {
  if (typeof DOMParser === 'undefined') return rawHtml;
  const parser = new DOMParser();
  const parsed = parser.parseFromString(rawHtml, 'text/html');

  // Remove executable or potentially disruptive elements
  parsed
    .querySelectorAll(
      'script, noscript, iframe, frame, frameset, object, embed, applet, base, meta[http-equiv="refresh"]',
    )
    .forEach((el) => el.remove());

  // Remove inline event handlers and unsafe URLs; harden links
  parsed.querySelectorAll('*').forEach((el) => {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      const val = attr.value.trim().toLowerCase();
      if (name.startsWith('on')) {
        el.removeAttribute(attr.name);
      } else if (
        (name === 'href' || name === 'src' || name === 'action' || name === 'formaction') &&
        (val.startsWith('javascript:') || val.startsWith('vbscript:'))
      ) {
        el.removeAttribute(attr.name);
      }
    }
    if (el.tagName.toLowerCase() === 'a' && el.hasAttribute('href')) {
      el.setAttribute('target', '_blank');
      el.setAttribute('rel', 'noopener noreferrer');
    }
  });

  const headStyles = Array.from(parsed.head.querySelectorAll('style'))
    .map((s) => s.outerHTML)
    .join('\n');

  const bodyHtml = parsed.body.innerHTML || rawHtml;

  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><base target="_blank">${headStyles}<style>
html, body {
  margin: 0;
  padding: 0;
  background: #ffffff;
  color: #111827;
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  font-size: 14px;
  line-height: 1.55;
  word-wrap: break-word;
  overflow-wrap: break-word;
}
body {
  padding: 12px;
  box-sizing: border-box;
  overflow-x: auto;
}
img {
  max-width: 100%;
  height: auto;
}
table {
  max-width: 100%;
}
pre, code {
  white-space: pre-wrap;
  word-break: break-word;
}
a {
  color: #1d4ed8;
}
</style></head><body>${bodyHtml}</body></html>`;
}

function EmailHtmlFrame({ html, title }: { html: string; title: string }) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [height, setHeight] = useState(200);
  const srcDoc = useMemo(() => buildSafeEmailSrcDoc(html), [html]);

  const measureHeight = useCallback(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;
    try {
      const doc = iframe.contentDocument;
      if (!doc) return;
      const body = doc.body;
      const docEl = doc.documentElement;
      if (!body || !docEl) return;

      const bodyHeight = Math.ceil(body.getBoundingClientRect().height);
      const scrollHeight = Math.max(body.scrollHeight, docEl.scrollHeight, bodyHeight);
      const hasHorizontalScroll = body.scrollWidth > body.clientWidth + 1;
      const nextHeight = Math.max(120, scrollHeight + (hasHorizontalScroll ? 18 : 6));
      setHeight((prev) => (Math.abs(prev - nextHeight) > 2 ? nextHeight : prev));
    } catch {
      // Ignore cross-origin access errors if any
    }
  }, []);

  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;

    let observer: ResizeObserver | null = null;
    const imgCleanups: Array<() => void> = [];

    const setupObservers = () => {
      measureHeight();
      try {
        const doc = iframe.contentDocument;
        if (!doc) return;
        if (typeof ResizeObserver !== 'undefined' && doc.body) {
          observer?.disconnect();
          observer = new ResizeObserver(() => measureHeight());
          observer.observe(doc.body);
        }
        doc.querySelectorAll('img').forEach((img) => {
          if (!img.complete) {
            const onImg = () => measureHeight();
            img.addEventListener('load', onImg);
            img.addEventListener('error', onImg);
            imgCleanups.push(() => {
              img.removeEventListener('load', onImg);
              img.removeEventListener('error', onImg);
            });
          }
        });
      } catch {
        // Ignore
      }
      // Follow-up pass after styles/fonts settle
      window.setTimeout(measureHeight, 120);
      window.setTimeout(measureHeight, 400);
    };

    iframe.addEventListener('load', setupObservers);
    window.addEventListener('resize', measureHeight);

    return () => {
      iframe.removeEventListener('load', setupObservers);
      window.removeEventListener('resize', measureHeight);
      observer?.disconnect();
      imgCleanups.forEach((fn) => fn());
    };
  }, [srcDoc, measureHeight]);

  return (
    <div
      className="w-full rounded-xl border bg-white overflow-hidden"
      style={{ borderColor: 'var(--border-subtle)' }}
    >
      <iframe
        ref={iframeRef}
        title={title}
        sandbox="allow-same-origin"
        srcDoc={srcDoc}
        scrolling="no"
        onLoad={measureHeight}
        className="w-full block border-0 bg-white"
        style={{ height: `${height}px` }}
      />
    </div>
  );
}

export function MailPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const { confirm } = useConfirm();
  const activeTenantId = user?.activeTenant?.id ?? null;

  const [activeFolder, setActiveFolder] = useState<MailFolder>('INBOX');
  const [activeLabelId, setActiveLabelId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [sourceFilter, setSourceFilter] = useState<'ALL' | 'INTERNAL' | 'EXTERNAL'>('ALL');

  const [counts, setCounts] = useState<MailFolderCounts>(EMPTY_COUNTS);
  const [labels, setLabels] = useState<MailLabelItem[]>([]);
  const [accounts, setAccounts] = useState<MailAccountItem[]>([]);
  const [preference, setPreference] = useState<MailPreferenceItem>({
    displayName: null,
    internalSignature: null,
    autoMarkRead: true,
  });

  const [messages, setMessages] = useState<MailMessageSummary[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activeDetail, setActiveDetail] = useState<MailMessageDetail | null>(null);
  const [activeThread, setActiveThread] = useState<MailMessageDetail[]>([]);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [checkedIds, setCheckedIds] = useState<string[]>([]);

  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [composeOpen, setComposeOpen] = useState(false);
  const [composeSeed, setComposeSeed] = useState<ComposeSeed | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [labelsOpen, setLabelsOpen] = useState(false);
  const [labelMenuOpen, setLabelMenuOpen] = useState(false);
  const [syncingAll, setSyncingAll] = useState(false);

  // Debounce search
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search.trim()), 260);
    return () => clearTimeout(t);
  }, [search]);

  // Reset selection when switching tenant or user (strict isolation!)
  useEffect(() => {
    setSelectedId(null);
    setActiveDetail(null);
    setActiveThread([]);
    setCheckedIds([]);
    setActiveLabelId(null);
    setActiveFolder('INBOX');
  }, [activeTenantId, user?.id]);

  const loadMeta = useCallback(async () => {
    const [cRes, lRes, aRes, pRes] = await Promise.all([
      apiFetch<MailFolderCounts>('/admin/api/v1/mail/counts'),
      apiFetch<MailLabelItem[]>('/admin/api/v1/mail/labels'),
      apiFetch<MailAccountItem[]>('/admin/api/v1/mail/accounts'),
      apiFetch<MailPreferenceItem>('/admin/api/v1/mail/preferences'),
    ]);
    if (cRes.ok) setCounts(cRes.data);
    if (lRes.ok) setLabels(lRes.data);
    if (aRes.ok) setAccounts(aRes.data);
    if (pRes.ok) setPreference(pRes.data);
  }, []);

  const loadMessages = useCallback(async () => {
    setLoadingList(true);
    const params = new URLSearchParams();
    params.set('folder', activeFolder);
    if (activeLabelId) params.set('labelId', activeLabelId);
    if (debouncedSearch) params.set('q', debouncedSearch);
    if (unreadOnly) params.set('unreadOnly', 'true');
    if (sourceFilter !== 'ALL') params.set('source', sourceFilter);

    const res = await apiFetch<{ items: MailMessageSummary[] }>(
      `/admin/api/v1/mail/messages?${params.toString()}`,
    );
    setLoadingList(false);
    if (res.ok) {
      setMessages(res.data.items);
    } else {
      showToast({ variant: 'error', title: 'Error cargando correos', description: res.error?.message });
    }
  }, [activeFolder, activeLabelId, debouncedSearch, unreadOnly, sourceFilter, showToast]);

  useEffect(() => {
    void loadMeta();
  }, [loadMeta, activeTenantId, user?.id]);

  useEffect(() => {
    void loadMessages();
  }, [loadMessages, activeTenantId, user?.id]);

  const openMessage = useCallback(
    async (msg: MailMessageSummary) => {
      if (msg.isDraft) {
        const res = await apiFetch<{ message: MailMessageDetail }>(
          `/admin/api/v1/mail/messages/${msg.id}`,
        );
        if (res.ok) {
          setComposeSeed({
            draftId: res.data.message.id,
            accountId: res.data.message.accountId,
            threadKey: res.data.message.threadKey,
            inReplyTo: res.data.message.inReplyTo,
            to: res.data.message.toRecipients,
            cc: res.data.message.ccRecipients,
            subject: res.data.message.subject,
            bodyText: res.data.message.bodyText,
          });
          setComposeOpen(true);
        }
        return;
      }

      setSelectedId(msg.id);
      setLabelMenuOpen(false);
      setLoadingDetail(true);
      const res = await apiFetch<{
        message: MailMessageDetail;
        thread: MailMessageDetail[];
      }>(`/admin/api/v1/mail/messages/${msg.id}`);
      setLoadingDetail(false);
      if (res.ok) {
        setActiveDetail(res.data.message);
        setActiveThread(res.data.thread);

        if (!res.data.message.isRead && preference.autoMarkRead) {
          await apiFetch(`/admin/api/v1/mail/messages/${msg.id}`, {
            method: 'PATCH',
            body: JSON.stringify({ isRead: true }),
          });
          setMessages((prev) =>
            prev.map((m) => (m.id === msg.id ? { ...m, isRead: true } : m)),
          );
          void loadMeta();
        }
      }
    },
    [preference.autoMarkRead, loadMeta],
  );

  async function toggleStar(msg: MailMessageSummary | MailMessageDetail, e?: React.MouseEvent) {
    e?.stopPropagation();
    const next = !msg.isStarred;
    const res = await apiFetch(`/admin/api/v1/mail/messages/${msg.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isStarred: next }),
    });
    if (res.ok) {
      setMessages((prev) =>
        prev.map((m) => (m.id === msg.id ? { ...m, isStarred: next } : m)),
      );
      if (activeDetail?.id === msg.id) {
        setActiveDetail({ ...activeDetail, isStarred: next });
      }
      setActiveThread((prev) =>
        prev.map((m) => (m.id === msg.id ? { ...m, isStarred: next } : m)),
      );
      void loadMeta();
    }
  }

  async function updateFolder(id: string, folder: MailFolder) {
    const res = await apiFetch(`/admin/api/v1/mail/messages/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ folder }),
    });
    if (res.ok) {
      setMessages((prev) => prev.filter((m) => m.id !== id));
      if (selectedId === id) {
        setSelectedId(null);
        setActiveDetail(null);
        setActiveThread([]);
      }
      void loadMeta();
    }
  }

  async function toggleRead(id: string, nextRead: boolean) {
    const res = await apiFetch(`/admin/api/v1/mail/messages/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isRead: nextRead }),
    });
    if (res.ok) {
      setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, isRead: nextRead } : m)));
      if (activeDetail?.id === id) setActiveDetail({ ...activeDetail, isRead: nextRead });
      void loadMeta();
    }
  }

  async function handleDelete(msg: MailMessageDetail) {
    const isPermanent = msg.folder === 'TRASH';
    if (isPermanent) {
      const ok = await confirm({
        title: 'Eliminar definitivamente',
        description: 'Este correo se borrará de forma permanente y no podrá recuperarse.',
        confirmLabel: 'Eliminar',
        destructive: true,
      });
      if (!ok) return;
    }
    const res = await apiFetch(
      `/admin/api/v1/mail/messages/${msg.id}${isPermanent ? '?permanent=true' : ''}`,
      { method: 'DELETE' },
    );
    if (res.ok) {
      showToast({
        variant: 'success',
        title: isPermanent ? 'Correo eliminado' : 'Movido a la papelera',
      });
      setSelectedId(null);
      setActiveDetail(null);
      setActiveThread([]);
      void loadMessages();
      void loadMeta();
    }
  }

  async function toggleLabelOnActive(labelId: string) {
    if (!activeDetail) return;
    const has = activeDetail.labels.some((l) => l.id === labelId);
    const nextIds = has
      ? activeDetail.labels.filter((l) => l.id !== labelId).map((l) => l.id)
      : [...activeDetail.labels.map((l) => l.id), labelId];

    const res = await apiFetch<MailMessageSummary>(
      `/admin/api/v1/mail/messages/${activeDetail.id}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ labelIds: nextIds }),
      },
    );
    if (res.ok) {
      setActiveDetail({ ...activeDetail, labels: res.data.labels });
      setMessages((prev) =>
        prev.map((m) => (m.id === activeDetail.id ? { ...m, labels: res.data.labels } : m)),
      );
      void loadMeta();
    }
  }

  async function handleBulk(
    action: 'read' | 'unread' | 'archive' | 'trash' | 'restore' | 'deleteForever',
  ) {
    if (checkedIds.length === 0) return;
    if (action === 'deleteForever') {
      const ok = await confirm({
        title: `Eliminar ${checkedIds.length} correo(s)`,
        description: 'Esta acción no se puede deshacer.',
        confirmLabel: 'Eliminar',
        destructive: true,
      });
      if (!ok) return;
    }
    const res = await apiFetch('/admin/api/v1/mail/messages/bulk', {
      method: 'POST',
      body: JSON.stringify({ ids: checkedIds, action }),
    });
    if (res.ok) {
      setCheckedIds([]);
      if (selectedId && checkedIds.includes(selectedId)) {
        setSelectedId(null);
        setActiveDetail(null);
        setActiveThread([]);
      }
      void loadMessages();
      void loadMeta();
    }
  }

  async function handleSyncAllImap() {
    const imapAccounts = accounts.filter((a) => a.isEnabled && a.imapEnabled);
    if (imapAccounts.length === 0) {
      void loadMessages();
      void loadMeta();
      return;
    }
    setSyncingAll(true);
    let totalNew = 0;
    for (const acc of imapAccounts) {
      const res = await apiFetch<{ imported: number }>(
        `/admin/api/v1/mail/accounts/${acc.id}/sync`,
        { method: 'POST' },
      );
      if (res.ok) totalNew += res.data.imported;
    }
    setSyncingAll(false);
    showToast({
      variant: 'success',
      title: 'Buzón actualizado',
      description: totalNew > 0 ? `${totalNew} correo(s) nuevo(s) recibido(s).` : 'Sin correos nuevos.',
    });
    void loadMessages();
    void loadMeta();
  }

  function openComposeNew() {
    setComposeSeed(null);
    setComposeOpen(true);
  }

  function openReply(msg: MailMessageDetail, mode: 'reply' | 'replyAll' | 'forward') {
    if (mode === 'forward') {
      setComposeSeed({
        accountId: msg.accountId,
        subject: msg.subject.startsWith('Fwd:') ? msg.subject : `Fwd: ${msg.subject}`,
        bodyText: `\n\n--- Mensaje reenviado ---\nDe: ${msg.fromName || msg.fromEmail} <${msg.fromEmail}>\nAsunto: ${msg.subject}\n\n${msg.bodyText}`,
      });
    } else {
      const replyTo = [{ email: msg.fromEmail, name: msg.fromName }];
      const cc =
        mode === 'replyAll'
          ? [...msg.toRecipients, ...msg.ccRecipients].filter(
              (r) =>
                r.email.toLowerCase() !== (user?.email ?? '').toLowerCase() &&
                r.email.toLowerCase() !== msg.fromEmail.toLowerCase(),
            )
          : [];
      setComposeSeed({
        accountId: msg.accountId,
        threadKey: msg.threadKey,
        inReplyTo: msg.messageIdHeader || msg.id,
        to: replyTo,
        cc,
        subject: msg.subject.startsWith('Re:') ? msg.subject : `Re: ${msg.subject}`,
        bodyText: `\n\n--- ${msg.fromName || msg.fromEmail} escribió ---\n${msg.bodyText}`,
      });
    }
    setComposeOpen(true);
  }

  const activeFolderLabel = useMemo(() => {
    if (activeLabelId) {
      return labels.find((l) => l.id === activeLabelId)?.name || 'Etiqueta';
    }
    return FOLDERS.find((f) => f.id === activeFolder)?.label || 'Recibidos';
  }, [activeFolder, activeLabelId, labels]);

  const folderCount = (id: MailFolder) => {
    if (id === 'INBOX') return counts.unreadInbox;
    return counts[id];
  };

  const renderSidebarContent = (onPicked?: () => void) => (
    <div className="flex flex-col h-full p-3 gap-3 min-h-0">
      {/* Compose FAB */}
      <button
        type="button"
        onClick={() => {
          openComposeNew();
          onPicked?.();
        }}
        className="w-full h-12 px-4 rounded-2xl text-xs font-semibold inline-flex items-center justify-center gap-2.5 cursor-pointer active:scale-[0.98] transition-all shadow-sm shrink-0"
        style={{
          backgroundColor: 'var(--brand-primary)',
          color: 'var(--brand-primary-foreground)',
        }}
      >
        <PenSquare className="w-4 h-4 shrink-0" />
        <span>Redactar</span>
      </button>

      {/* Folders */}
      <div className="flex-1 overflow-y-auto space-y-1 min-h-0">
        {FOLDERS.map((folder) => {
          const Icon = folder.icon;
          const isActive = !activeLabelId && activeFolder === folder.id;
          const count = folderCount(folder.id);
          return (
            <button
              key={folder.id}
              type="button"
              onClick={() => {
                setActiveLabelId(null);
                setActiveFolder(folder.id);
                setCheckedIds([]);
                setSelectedId(null);
                setActiveDetail(null);
                onPicked?.();
              }}
              className="w-full h-10 px-3.5 rounded-full flex items-center justify-between gap-2 text-xs transition-all cursor-pointer"
              style={{
                backgroundColor: isActive ? 'var(--md3-accent-container)' : 'transparent',
                color: isActive ? 'var(--brand-accent)' : 'var(--text-primary)',
                fontWeight: isActive ? 600 : 500,
              }}
            >
              <span className="inline-flex items-center gap-2.5 min-w-0">
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{folder.label}</span>
              </span>
              {count > 0 && (
                <span
                  className="text-[11px] font-semibold tabular-nums px-2 py-0.5 rounded-full shrink-0"
                  style={{
                    backgroundColor: isActive ? 'var(--bg-surface)' : 'var(--bg-subtle)',
                    color: isActive ? 'var(--brand-accent)' : 'var(--text-muted)',
                  }}
                >
                  {count}
                </span>
              )}
            </button>
          );
        })}

        {/* Labels */}
        <div className="pt-4 pb-1 px-3 flex items-center justify-between">
          <span
            className="text-[11px] font-semibold uppercase tracking-wider"
            style={{ color: 'var(--text-muted)' }}
          >
            Etiquetas
          </span>
          <button
            type="button"
            onClick={() => setLabelsOpen(true)}
            className="h-6 w-6 rounded-full inline-flex items-center justify-center hover:bg-[var(--bg-subtle)] cursor-pointer"
            title="Gestionar etiquetas"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>

        {labels.length === 0 ? (
          <button
            type="button"
            onClick={() => setLabelsOpen(true)}
            className="w-full px-3 py-2 text-[11px] text-left rounded-xl hover:bg-[var(--bg-subtle)] cursor-pointer"
            style={{ color: 'var(--text-muted)' }}
          >
            + Crear primera etiqueta
          </button>
        ) : (
          labels.map((label) => {
            const isActive = activeLabelId === label.id;
            return (
              <button
                key={label.id}
                type="button"
                onClick={() => {
                  setActiveLabelId(label.id);
                  setCheckedIds([]);
                  setSelectedId(null);
                  setActiveDetail(null);
                  onPicked?.();
                }}
                className="w-full h-9 px-3.5 rounded-full flex items-center justify-between gap-2 text-xs transition-all cursor-pointer"
                style={{
                  backgroundColor: isActive ? 'var(--md3-accent-container)' : 'transparent',
                  color: isActive ? 'var(--brand-accent)' : 'var(--text-primary)',
                  fontWeight: isActive ? 600 : 500,
                }}
              >
                <span className="inline-flex items-center gap-2.5 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: label.color }}
                  />
                  <span className="truncate">{label.name}</span>
                </span>
                {(label.messageCount ?? 0) > 0 && (
                  <span className="text-[10px] opacity-60 tabular-nums shrink-0">
                    {label.messageCount}
                  </span>
                )}
              </button>
            );
          })
        )}
      </div>

      {/* Bottom mailbox identity & actions */}
      <div
        className="rounded-2xl border p-2.5 space-y-2 shrink-0"
        style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
      >
        <div className="px-1 leading-tight">
          <div className="text-[11px] font-semibold truncate">
            {user?.activeTenant?.name || 'Buzón global'}
          </div>
          <div className="text-[10px] truncate mt-0.5" style={{ color: 'var(--text-muted)' }}>
            {user?.email} · {accounts.length} SMTP
          </div>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => void handleSyncAllImap()}
            disabled={syncingAll}
            className="h-8 rounded-xl border text-[11px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer hover:bg-[var(--bg-surface)]"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <RefreshCw className={`w-3 h-3 ${syncingAll ? 'animate-spin' : ''}`} />
            <span>Sync</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setSettingsOpen(true);
              onPicked?.();
            }}
            className="h-8 rounded-xl border text-[11px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer hover:bg-[var(--bg-surface)]"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <Settings className="w-3 h-3" />
            <span>Cuentas</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="w-full min-w-0">
      <div
        className="w-full rounded-3xl border overflow-hidden flex min-w-0 h-[calc(100dvh-7.5rem)] md:h-[calc(100dvh-4rem)]"
        style={{
          borderColor: 'var(--border-subtle)',
          backgroundColor: 'var(--bg-surface)',
          boxShadow: 'var(--md3-elevation-1)',
        }}
      >
        {/* Desktop Folder Rail */}
        <aside
          className="hidden lg:flex w-56 xl:w-60 border-r shrink-0 flex-col min-h-0"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          {renderSidebarContent()}
        </aside>

        {/* Message List Pane */}
        <section
          className={`${
            selectedId ? 'hidden md:flex' : 'flex'
          } w-full md:w-[340px] lg:w-[360px] xl:w-[390px] border-r flex-col min-w-0 min-h-0 shrink-0`}
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          {/* Search + Filters */}
          <div
            className="p-3 border-b space-y-2.5 shrink-0"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(true)}
                aria-label="Abrir carpetas"
                className="lg:hidden h-10 w-10 rounded-full border inline-flex items-center justify-center shrink-0 cursor-pointer"
                style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
              >
                <Menu className="w-4 h-4" />
              </button>

              <div
                className="flex-1 min-w-0 h-10 px-3.5 rounded-full border flex items-center gap-2"
                style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
              >
                <Search className="w-4 h-4 shrink-0 opacity-55" />
                <input
                  type="text"
                  value={search}
                  {...NO_AUTOFILL_INPUT_PROPS}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={`Buscar en ${activeFolderLabel.toLowerCase()}...`}
                  className="flex-1 min-w-0 bg-transparent text-xs outline-none"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    className="opacity-60 hover:opacity-100 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => void handleSyncAllImap()}
                disabled={syncingAll}
                title="Actualizar correos"
                aria-label="Actualizar correos"
                className="h-10 w-10 rounded-full border inline-flex items-center justify-center shrink-0 cursor-pointer hover:bg-[var(--bg-subtle)]"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <RefreshCw className={`w-4 h-4 ${syncingAll ? 'animate-spin' : ''}`} />
              </button>
            </div>

            {/* Filter pills */}
            <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none">
              <button
                type="button"
                onClick={() => {
                  setUnreadOnly(false);
                  setSourceFilter('ALL');
                }}
                className="h-7 px-3 rounded-full text-[11px] font-medium whitespace-nowrap border cursor-pointer"
                style={{
                  backgroundColor: !unreadOnly && sourceFilter === 'ALL' ? 'var(--md3-accent-container)' : 'transparent',
                  borderColor: !unreadOnly && sourceFilter === 'ALL' ? 'var(--brand-accent)' : 'var(--border-subtle)',
                  color: !unreadOnly && sourceFilter === 'ALL' ? 'var(--brand-accent)' : 'var(--text-muted)',
                }}
              >
                Todos
              </button>
              <button
                type="button"
                onClick={() => setUnreadOnly((v) => !v)}
                className="h-7 px-3 rounded-full text-[11px] font-medium whitespace-nowrap border cursor-pointer"
                style={{
                  backgroundColor: unreadOnly ? 'var(--md3-accent-container)' : 'transparent',
                  borderColor: unreadOnly ? 'var(--brand-accent)' : 'var(--border-subtle)',
                  color: unreadOnly ? 'var(--brand-accent)' : 'var(--text-muted)',
                }}
              >
                No leídos
              </button>
              <button
                type="button"
                onClick={() => setSourceFilter((s) => (s === 'INTERNAL' ? 'ALL' : 'INTERNAL'))}
                className="h-7 px-3 rounded-full text-[11px] font-medium whitespace-nowrap border cursor-pointer"
                style={{
                  backgroundColor: sourceFilter === 'INTERNAL' ? 'var(--md3-accent-container)' : 'transparent',
                  borderColor: sourceFilter === 'INTERNAL' ? 'var(--brand-accent)' : 'var(--border-subtle)',
                  color: sourceFilter === 'INTERNAL' ? 'var(--brand-accent)' : 'var(--text-muted)',
                }}
              >
                Internos
              </button>
              <button
                type="button"
                onClick={() => setSourceFilter((s) => (s === 'EXTERNAL' ? 'ALL' : 'EXTERNAL'))}
                className="h-7 px-3 rounded-full text-[11px] font-medium whitespace-nowrap border cursor-pointer"
                style={{
                  backgroundColor: sourceFilter === 'EXTERNAL' ? 'var(--md3-accent-container)' : 'transparent',
                  borderColor: sourceFilter === 'EXTERNAL' ? 'var(--brand-accent)' : 'var(--border-subtle)',
                  color: sourceFilter === 'EXTERNAL' ? 'var(--brand-accent)' : 'var(--text-muted)',
                }}
              >
                Externos
              </button>
            </div>

            {/* Bulk toolbar */}
            {checkedIds.length > 0 && (
              <div
                className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-2xl border"
                style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--md3-accent-container)' }}
              >
                <span className="text-[11px] font-semibold tabular-nums" style={{ color: 'var(--brand-accent)' }}>
                  {checkedIds.length} sel.
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => void handleBulk('read')}
                    title="Marcar leídos"
                    className="h-7 w-7 rounded-full inline-flex items-center justify-center hover:bg-[var(--bg-surface)] cursor-pointer"
                  >
                    <MailOpen className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleBulk('archive')}
                    title="Archivar"
                    className="h-7 w-7 rounded-full inline-flex items-center justify-center hover:bg-[var(--bg-surface)] cursor-pointer"
                  >
                    <Archive className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void handleBulk(activeFolder === 'TRASH' ? 'deleteForever' : 'trash')
                    }
                    title={activeFolder === 'TRASH' ? 'Eliminar definitivamente' : 'Mover a papelera'}
                    className="h-7 w-7 rounded-full inline-flex items-center justify-center hover:bg-[var(--md3-danger-container)] cursor-pointer"
                    style={{ color: 'var(--brand-danger)' }}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setCheckedIds([])}
                    className="h-7 w-7 rounded-full inline-flex items-center justify-center hover:bg-[var(--bg-surface)] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* List rows */}
          <div className="flex-1 overflow-y-auto min-h-0">
            {loadingList ? (
              <div className="flex items-center justify-center py-16">
                <Loader2 className="w-5 h-5 animate-spin opacity-50" />
              </div>
            ) : messages.length === 0 ? (
              <div className="flex flex-col items-center justify-center text-center px-6 py-16">
                <div
                  className="w-14 h-14 rounded-3xl flex items-center justify-center mb-3"
                  style={{ backgroundColor: 'var(--bg-subtle)' }}
                >
                  <Mail className="w-6 h-6 opacity-45" />
                </div>
                <p className="text-sm font-semibold">Sin correos en {activeFolderLabel.toLowerCase()}</p>
                <p className="text-xs mt-1 max-w-[220px]" style={{ color: 'var(--text-muted)' }}>
                  Los correos nuevos de tu usuario y tenant aparecerán aquí.
                </p>
                <button
                  type="button"
                  onClick={openComposeNew}
                  className="mt-4 h-9 px-4 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  style={{
                    backgroundColor: 'var(--brand-primary)',
                    color: 'var(--brand-primary-foreground)',
                  }}
                >
                  <PenSquare className="w-3.5 h-3.5" />
                  <span>Redactar correo</span>
                </button>
              </div>
            ) : (
              messages.map((msg) => {
                const isSelected = selectedId === msg.id;
                const isChecked = checkedIds.includes(msg.id);
                const displayName =
                  activeFolder === 'SENT' || activeFolder === 'DRAFTS'
                    ? msg.toRecipients.map((r) => r.name || r.email).join(', ') || 'Sin destinatario'
                    : msg.fromName || msg.fromEmail;

                return (
                  <div
                    key={msg.id}
                    onClick={() => void openMessage(msg)}
                    className="group px-3.5 py-3 border-b flex items-start gap-2.5 cursor-pointer transition-colors"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: isSelected
                        ? 'var(--md3-accent-container)'
                        : !msg.isRead
                          ? 'color-mix(in srgb, var(--brand-accent) 4%, var(--bg-surface))'
                          : 'transparent',
                    }}
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setCheckedIds((prev) =>
                          prev.includes(msg.id)
                            ? prev.filter((id) => id !== msg.id)
                            : [...prev, msg.id],
                        );
                      }}
                      className="mt-1 shrink-0 opacity-60 hover:opacity-100 cursor-pointer"
                      aria-label="Seleccionar correo"
                    >
                      {isChecked ? (
                        <CheckSquare className="w-4 h-4" style={{ color: 'var(--brand-accent)' }} />
                      ) : (
                        <Square className="w-4 h-4" />
                      )}
                    </button>

                    <div
                      className="w-9 h-9 rounded-full shrink-0 flex items-center justify-center text-[11px] font-semibold mt-0.5 select-none"
                      style={{
                        backgroundColor: !msg.isRead
                          ? 'var(--brand-primary)'
                          : 'var(--bg-subtle)',
                        color: !msg.isRead
                          ? 'var(--brand-primary-foreground)'
                          : 'var(--text-primary)',
                      }}
                    >
                      {getInitials(displayName)}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-xs truncate ${!msg.isRead ? 'font-bold' : 'font-medium'}`}
                        >
                          {displayName}
                        </span>
                        <span
                          className="text-[10px] tabular-nums shrink-0"
                          style={{ color: !msg.isRead ? 'var(--brand-accent)' : 'var(--text-muted)' }}
                        >
                          {formatMailDate(msg.receivedAt)}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 mt-0.5 min-w-0">
                        <span
                          className={`text-xs truncate ${!msg.isRead ? 'font-semibold' : ''}`}
                        >
                          {msg.subject}
                        </span>
                        {msg.hasAttachments && (
                          <Paperclip className="w-3 h-3 shrink-0 opacity-55" />
                        )}
                      </div>

                      <p
                        className="text-[11px] truncate mt-0.5"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {msg.snippet || 'Sin contenido de vista previa'}
                      </p>

                      <div className="flex items-center justify-between gap-2 mt-1.5">
                        <div className="flex items-center gap-1 flex-wrap min-w-0">
                          <span
                            className="text-[9px] font-semibold px-1.5 py-0.5 rounded-full uppercase"
                            style={{
                              backgroundColor: 'var(--bg-subtle)',
                              color: 'var(--text-muted)',
                            }}
                          >
                            {msg.source === 'EXTERNAL' ? 'SMTP' : 'Interno'}
                          </span>
                          {msg.labels.slice(0, 2).map((l) => (
                            <span
                              key={l.id}
                              className="text-[9px] font-medium px-1.5 py-0.5 rounded-full truncate max-w-[80px]"
                              style={{
                                backgroundColor: `${l.color}20`,
                                color: l.color,
                              }}
                            >
                              {l.name}
                            </span>
                          ))}
                        </div>
                        <button
                          type="button"
                          onClick={(e) => void toggleStar(msg, e)}
                          className="shrink-0 cursor-pointer"
                          aria-label={msg.isStarred ? 'Quitar destacado' : 'Destacar'}
                        >
                          <Star
                            className={`w-3.5 h-3.5 ${
                              msg.isStarred ? 'fill-amber-400 text-amber-400' : 'opacity-35 hover:opacity-80'
                            }`}
                          />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Reading Pane */}
        <section
          className={`${
            selectedId ? 'flex' : 'hidden md:flex'
          } flex-1 flex-col min-w-0 min-h-0`}
          style={{ backgroundColor: 'var(--bg-canvas)' }}
        >
          {!selectedId ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-8">
              <div
                className="w-16 h-16 rounded-3xl flex items-center justify-center mb-4 border"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                  boxShadow: 'var(--md3-elevation-1)',
                }}
              >
                <Inbox className="w-7 h-7 opacity-40" />
              </div>
              <p className="text-sm font-semibold">Selecciona un correo para leerlo</p>
              <p className="text-xs mt-1 max-w-xs" style={{ color: 'var(--text-muted)' }}>
                Tu bandeja está completamente aislada para tu usuario y el tenant activo.
              </p>
            </div>
          ) : loadingDetail || !activeDetail ? (
            <div className="flex-1 flex items-center justify-center">
              <Loader2 className="w-5 h-5 animate-spin opacity-50" />
            </div>
          ) : (
            <>
              {/* Sticky Reading Toolbar */}
              <div
                className="px-4 py-2.5 border-b flex items-center justify-between gap-2 shrink-0"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-surface)',
                }}
              >
                <div className="flex items-center gap-1 min-w-0">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedId(null);
                      setActiveDetail(null);
                    }}
                    className="md:hidden h-9 w-9 rounded-full inline-flex items-center justify-center hover:bg-[var(--bg-subtle)] cursor-pointer shrink-0"
                    aria-label="Volver"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>

                  {activeDetail.folder === 'TRASH' ? (
                    <button
                      type="button"
                      onClick={() => void updateFolder(activeDetail.id, 'INBOX')}
                      title="Restaurar a Recibidos"
                      className="h-9 px-3 rounded-full text-xs font-medium inline-flex items-center gap-1.5 hover:bg-[var(--bg-subtle)] cursor-pointer"
                    >
                      <RotateCcw className="w-4 h-4" />
                      <span className="hidden sm:inline">Restaurar</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void updateFolder(activeDetail.id, 'ARCHIVE')}
                      title="Archivar"
                      className="h-9 w-9 rounded-full inline-flex items-center justify-center hover:bg-[var(--bg-subtle)] cursor-pointer"
                    >
                      <Archive className="w-4 h-4" />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => void handleDelete(activeDetail)}
                    title={activeDetail.folder === 'TRASH' ? 'Eliminar definitivamente' : 'Mover a papelera'}
                    className="h-9 w-9 rounded-full inline-flex items-center justify-center hover:bg-[var(--md3-danger-container)] cursor-pointer"
                    style={{ color: 'var(--brand-danger)' }}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => void toggleRead(activeDetail.id, !activeDetail.isRead)}
                    title={activeDetail.isRead ? 'Marcar como no leído' : 'Marcar como leído'}
                    className="h-9 w-9 rounded-full inline-flex items-center justify-center hover:bg-[var(--bg-subtle)] cursor-pointer"
                  >
                    {activeDetail.isRead ? <Mail className="w-4 h-4" /> : <MailOpen className="w-4 h-4" />}
                  </button>

                  <button
                    type="button"
                    onClick={() => void toggleStar(activeDetail)}
                    title={activeDetail.isStarred ? 'Quitar destacado' : 'Destacar'}
                    className="h-9 w-9 rounded-full inline-flex items-center justify-center hover:bg-[var(--bg-subtle)] cursor-pointer"
                  >
                    <Star
                      className={`w-4 h-4 ${activeDetail.isStarred ? 'fill-amber-400 text-amber-400' : ''}`}
                    />
                  </button>

                  {/* Labels dropdown */}
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setLabelMenuOpen((v) => !v)}
                      title="Etiquetas"
                      className="h-9 w-9 rounded-full inline-flex items-center justify-center hover:bg-[var(--bg-subtle)] cursor-pointer"
                    >
                      <Tag className="w-4 h-4" />
                    </button>
                    {labelMenuOpen && (
                      <div
                        className="absolute left-0 top-full mt-1 z-30 w-52 rounded-2xl border p-2 space-y-1"
                        style={{
                          borderColor: 'var(--border-subtle)',
                          backgroundColor: 'var(--bg-surface)',
                          boxShadow: 'var(--md3-elevation-3)',
                        }}
                      >
                        {labels.length === 0 ? (
                          <button
                            type="button"
                            onClick={() => {
                              setLabelMenuOpen(false);
                              setLabelsOpen(true);
                            }}
                            className="w-full px-3 py-2 text-xs text-left rounded-xl hover:bg-[var(--bg-subtle)] cursor-pointer"
                          >
                            + Crear etiqueta
                          </button>
                        ) : (
                          labels.map((l) => {
                            const active = activeDetail.labels.some((x) => x.id === l.id);
                            return (
                              <button
                                key={l.id}
                                type="button"
                                onClick={() => void toggleLabelOnActive(l.id)}
                                className="w-full px-3 py-1.5 rounded-xl flex items-center justify-between text-xs hover:bg-[var(--bg-subtle)] cursor-pointer"
                              >
                                <span className="inline-flex items-center gap-2 truncate">
                                  <span
                                    className="w-2.5 h-2.5 rounded-full shrink-0"
                                    style={{ backgroundColor: l.color }}
                                  />
                                  <span className="truncate">{l.name}</span>
                                </span>
                                {active && (
                                  <span className="text-[10px] font-bold" style={{ color: 'var(--brand-accent)' }}>
                                    ✓
                                  </span>
                                )}
                              </button>
                            );
                          })
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => openReply(activeDetail, 'reply')}
                    className="h-9 px-3 rounded-full text-xs font-medium inline-flex items-center gap-1.5 border hover:bg-[var(--bg-subtle)] cursor-pointer"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <Reply className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Responder</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openReply(activeDetail, 'replyAll')}
                    title="Responder a todos"
                    className="h-9 w-9 rounded-full inline-flex items-center justify-center hover:bg-[var(--bg-subtle)] cursor-pointer"
                  >
                    <ReplyAll className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => openReply(activeDetail, 'forward')}
                    title="Reenviar"
                    className="h-9 w-9 rounded-full inline-flex items-center justify-center hover:bg-[var(--bg-subtle)] cursor-pointer"
                  >
                    <Forward className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Subject + Thread messages */}
              <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 min-h-0">
                <div className="space-y-2">
                  <h2 className="text-lg sm:text-xl font-semibold tracking-tight break-words">
                    {activeDetail.subject}
                  </h2>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span
                      className="text-[10px] font-semibold px-2 py-0.5 rounded-full uppercase"
                      style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--text-muted)', border: '1px solid var(--border-subtle)' }}
                    >
                      {activeDetail.source === 'EXTERNAL' ? 'Externo · SMTP/IMAP' : 'Interno · Tenant'}
                    </span>
                    {activeDetail.labels.map((l) => (
                      <span
                        key={l.id}
                        className="text-[10px] font-semibold px-2 py-0.5 rounded-full"
                        style={{ backgroundColor: `${l.color}20`, color: l.color }}
                      >
                        {l.name}
                      </span>
                    ))}
                  </div>
                </div>

                {(activeThread.length > 0 ? activeThread : [activeDetail]).map((item) => (
                  <article
                    key={item.id}
                    className="rounded-3xl border overflow-hidden"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-surface)',
                      boxShadow: 'var(--md3-elevation-1)',
                    }}
                  >
                    <div className="px-3.5 py-3.5 sm:px-5 sm:py-4 flex items-start justify-between gap-3 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
                      <div className="flex items-start gap-3 min-w-0">
                        <div
                          className="w-10 h-10 rounded-full shrink-0 flex items-center justify-center text-xs font-semibold"
                          style={{
                            backgroundColor: 'var(--md3-accent-container)',
                            color: 'var(--brand-accent)',
                          }}
                        >
                          {getInitials(item.fromName || item.fromEmail)}
                        </div>
                        <div className="min-w-0 leading-tight">
                          <div className="text-sm font-semibold truncate">
                            {item.fromName || item.fromEmail}
                          </div>
                          <div className="text-xs truncate mt-0.5" style={{ color: 'var(--text-muted)' }}>
                            &lt;{item.fromEmail}&gt;
                          </div>
                          <div className="text-[11px] truncate mt-1" style={{ color: 'var(--text-muted)' }}>
                            Para: {item.toRecipients.map((r) => r.name || r.email).join(', ')}
                            {item.ccRecipients.length > 0
                              ? ` · CC: ${item.ccRecipients.map((r) => r.name || r.email).join(', ')}`
                              : ''}
                          </div>
                        </div>
                      </div>
                      <span className="text-[11px] tabular-nums shrink-0" style={{ color: 'var(--text-muted)' }}>
                        {new Date(item.receivedAt).toLocaleString('es', {
                          day: '2-digit',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>

                    <div className="p-3 sm:p-5">
                      {item.bodyHtml ? (
                        <EmailHtmlFrame
                          key={item.id}
                          html={item.bodyHtml}
                          title={`Contenido ${item.subject}`}
                        />
                      ) : (
                        <div className="text-sm leading-relaxed whitespace-pre-wrap break-words">
                          {item.bodyText}
                        </div>
                      )}

                      {item.attachments.length > 0 && (
                        <div className="mt-5 pt-4 border-t flex flex-wrap gap-2" style={{ borderColor: 'var(--border-subtle)' }}>
                          {item.attachments.map((att) => (
                            <a
                              key={att.id}
                              href={att.storageUrl || '#'}
                              download={att.fileName}
                              className="inline-flex items-center gap-2 px-3 py-2 rounded-2xl border text-xs hover:bg-[var(--bg-subtle)] transition-colors"
                              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                            >
                              <Paperclip className="w-3.5 h-3.5 shrink-0 opacity-65" />
                              <span className="truncate max-w-[180px] font-medium">{att.fileName}</span>
                              <span className="text-[10px] opacity-60 tabular-nums">{formatBytes(att.sizeBytes)}</span>
                              <Download className="w-3.5 h-3.5 shrink-0 opacity-65" />
                            </a>
                          ))}
                        </div>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            </>
          )}
        </section>
      </div>

      {/* Mobile Folder Drawer */}
      {mobileDrawerOpen &&
        createPortal(
          <div
            className="lg:hidden fixed inset-0 z-[995] bg-black/45 backdrop-blur-sm flex animate-md3-backdrop"
            onClick={() => setMobileDrawerOpen(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-72 max-w-[85vw] h-full border-r flex flex-col animate-md3-drawer"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
            >
              {renderSidebarContent(() => setMobileDrawerOpen(false))}
            </div>
          </div>,
          document.body,
        )}

      {/* Compose / Reply Modal */}
      <MailComposeModal
        open={composeOpen}
        onClose={() => setComposeOpen(false)}
        accounts={accounts}
        preference={preference}
        userEmail={user?.email ?? ''}
        seed={composeSeed}
        onSent={() => {
          void loadMessages();
          void loadMeta();
        }}
        onDraftSaved={() => {
          void loadMessages();
          void loadMeta();
        }}
      />

      {/* SMTP/IMAP & Signature Settings Modal */}
      <MailSettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        accounts={accounts}
        preference={preference}
        onChanged={() => {
          void loadMeta();
          void loadMessages();
        }}
      />

      {/* Labels Modal */}
      <MailLabelsModal
        open={labelsOpen}
        onClose={() => setLabelsOpen(false)}
        labels={labels}
        onChanged={() => {
          void loadMeta();
          void loadMessages();
        }}
      />
    </div>
  );
}

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  Activity,
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Bot,
  Calendar,
  Check,
  CheckCheck,
  ChevronDown,
  Copy,
  Download,
  FileText,
  Film,
  Forward,
  Globe,
  Image as ImageIcon,
  Inbox,
  Loader2,
  Mail,
  MailOpen,
  MessageCircle,
  MessageSquare,
  Mic,
  MoreVertical,
  Paperclip,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Reply,
  Router,
  Search,
  Send,
  Settings2,
  Smile,
  Sparkles,
  Sticker,
  Tag,
  Trash2,
  User,
  Users,
  Wifi,
  X,
  Zap,
} from 'lucide-react';
import type {
  ConversationChannel,
  ConversationItem,
  ConversationStatus,
  CustomerItem,
  MessageItem,
  MessageSummaryStats,
} from '@fastline/shared';
import { apiFetch, getAccessToken, isSseSupported, setAccessToken } from '../lib/api.js';
import {
  DEFAULT_CHAT_STYLE,
  getChatBubbleStyle,
  getChatRadiusClass,
  getChatSurfaceStyle,
  type ChatStyleConfig,
} from '../lib/chatStyles.js';
import { useAuth } from '../providers/AuthProvider.js';
import { useConfirm } from '../providers/ConfirmModalProvider.js';
import { useSystemConfig } from '../providers/SystemConfigProvider.js';
import { useToast } from '../providers/GlobalToastProvider.js';
import { GlobalContentModal } from '../components/GlobalContentModal.js';
import { GlobalInputField } from '../components/GlobalInputField.js';
import { CustomerDocumentsSection } from '../components/CustomerDocumentsSection.js';
import { EmojiPickerPopover } from '../components/EmojiPickerPopover.js';
import { ModernAudioCard } from '../components/ModernAudioCard.js';
import {
  InteractiveMessageAddon,
  InteractiveReplyBadge,
  ModernDocumentCard,
  ModernLocationCard,
  ModernStickerCard,
  ModernVideoCard,
} from '../components/ModernMessageCards.js';
import { StickerPickerPopover } from '../components/StickerPickerPopover.js';

interface PendingAttachment {
  type: 'IMAGE' | 'VIDEO' | 'DOCUMENT';
  dataUrl: string;
  name: string;
  mime: string;
  size: number;
}

function formatBytes(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatTimer(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

type FilterMode = 'ALL' | 'OPEN' | 'PENDING' | 'RESOLVED' | 'ARCHIVED';
type RightTab = 'profile' | 'diagnostics' | 'soon';

interface QuickReplyItem {
  id: string;
  shortcut: string;
  title: string;
  body: string;
}

const DEFAULT_QUICK_REPLIES: QuickReplyItem[] = [
  {
    id: 'qr-saludo',
    shortcut: '/saludo',
    title: 'Saludo inicial',
    body: 'Hola {{nombre}}, gracias por comunicarte con nosotros. ¿En qué podemos ayudarte hoy?',
  },
  {
    id: 'qr-instalacion',
    shortcut: '/instalacion',
    title: 'Confirmación de instalación',
    body: 'Hola {{nombre}}, nuestro equipo técnico está en camino para realizar tu instalación. Por favor mantén tu teléfono atento.',
  },
  {
    id: 'qr-pago',
    shortcut: '/pago',
    title: 'Recordatorio de pago',
    body: 'Hola {{nombre}}, te recordamos que tu mensualidad se encuentra próxima a vencer. ¿Deseas que te enviemos los medios de pago?',
  },
  {
    id: 'qr-soporte',
    shortcut: '/soporte',
    title: 'Revisión técnica',
    body: 'Hola {{nombre}}, estamos revisando tu línea y potencia óptica desde nuestro centro de soporte. En breve te confirmamos.',
  },
];

const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '🙏', '🔥'] as const;

const EMPTY_STATS: MessageSummaryStats = {
  total: 0,
  open: 0,
  pending: 0,
  resolved: 0,
  archived: 0,
  unread: 0,
};

const CHANNEL_META: Record<
  ConversationChannel,
  { label: string; icon: typeof MessageCircle; color: string; bg: string }
> = {
  WHATSAPP: {
    label: 'WhatsApp',
    icon: MessageCircle,
    color: '#059669',
    bg: 'color-mix(in srgb, #10b981 14%, transparent)',
  },
  WEB: {
    label: 'Web',
    icon: Globe,
    color: '#0070f3',
    bg: 'color-mix(in srgb, #0070f3 14%, transparent)',
  },
  EMAIL: {
    label: 'Correo',
    icon: Mail,
    color: '#d97706',
    bg: 'color-mix(in srgb, #f59e0b 14%, transparent)',
  },
  INTERNAL: {
    label: 'Interno',
    icon: MessageSquare,
    color: '#6366f1',
    bg: 'color-mix(in srgb, #6366f1 14%, transparent)',
  },
};

const DEFAULT_STATUS_BADGES: Record<ConversationStatus, { label: string; color: string }> = {
  OPEN: { label: 'Abierta', color: '#0070F3' },
  PENDING: { label: 'Pendiente', color: '#D97706' },
  RESOLVED: { label: 'Resuelta', color: '#059669' },
};

const BADGE_PRESET_COLORS = [
  '#0070F3',
  '#059669',
  '#D97706',
  '#7C3AED',
  '#DB2777',
  '#0891B2',
  '#DC2626',
  '#3F3F46',
] as const;

function renderStatusBadge(label: string, color: string, compact = false) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full font-semibold border transition-colors ${
        compact ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-0.5 text-[10.5px]'
      }`}
      style={{
        backgroundColor: `color-mix(in srgb, ${color} 13%, transparent)`,
        borderColor: `color-mix(in srgb, ${color} 28%, transparent)`,
        color,
      }}
    >
      <span
        className="w-1.5 h-1.5 rounded-full shrink-0"
        style={{ backgroundColor: color }}
      />
      <span>{label}</span>
    </span>
  );
}

function formatRowTime(iso: string): string {
  try {
    const date = new Date(iso);
    const now = new Date();
    const sameDay = date.toDateString() === now.toDateString();
    const time = new Intl.DateTimeFormat('es', { hour: '2-digit', minute: '2-digit' }).format(date);
    if (sameDay) return `Hoy, ${time}`;
    const day = new Intl.DateTimeFormat('es', { day: '2-digit', month: 'short' }).format(date);
    return `${day}, ${time}`;
  } catch {
    return '';
  }
}

function formatMessageTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('es', { hour: '2-digit', minute: '2-digit' }).format(
      new Date(iso),
    );
  } catch {
    return '';
  }
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'MS';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

const AVATAR_TONES = ['#0070F3', '#10B981', '#F59E0B', '#6366F1', '#EC4899', '#0EA5E9'];

function getAvatarTone(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return AVATAR_TONES[Math.abs(hash) % AVATAR_TONES.length];
}

function clampMenuPos(x: number, y: number, menuW = 220, menuH = 290) {
  const maxX = Math.max(8, window.innerWidth - menuW - 8);
  const maxY = Math.max(8, window.innerHeight - menuH - 8);
  return { x: Math.min(x, maxX), y: Math.min(y, maxY) };
}

function playNotificationChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.12);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.26);
  } catch {
    // ignore autoplay restriction errors
  }
}

export function MessagesPage() {
  const { user } = useAuth();
  const { isDark } = useSystemConfig();
  const { showToast } = useToast();
  const { confirm } = useConfirm();

  const activeTenantId = user?.activeTenant?.id ?? null;
  const perms = user?.role.permissions ?? [];
  const isSuperadmin = user?.role.slug === 'superadmin';
  const canCreate = isSuperadmin || perms.includes('messages.create');
  const canUpdate = isSuperadmin || perms.includes('messages.update');
  const canDelete = isSuperadmin || perms.includes('messages.delete');

  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [customers, setCustomers] = useState<CustomerItem[]>([]);
  const [stats, setStats] = useState<MessageSummaryStats>(EMPTY_STATS);
  const [octuviaEnabled, setOctuviaEnabled] = useState(false);
  const [aiEnabled, setAiEnabled] = useState(false);
  const [aiSuggesting, setAiSuggesting] = useState(false);
  const [botEnabled, setBotEnabled] = useState(false);
  const [botName, setBotName] = useState('FASTLINE Bot');
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);
  const [sseOnline, setSseOnline] = useState(false);
  const [wsLoaded, setWsLoaded] = useState(false);
  const chatStyleStorageKey = `fastline.chat_style.${activeTenantId ?? 'default'}`;
  const [chatStyle, setChatStyle] = useState<ChatStyleConfig>(() => {
    try {
      const raw = localStorage.getItem(`fastline.chat_style.${activeTenantId ?? 'default'}`);
      if (raw) return { ...DEFAULT_CHAT_STYLE, ...(JSON.parse(raw) as Partial<ChatStyleConfig>) };
    } catch {
      // ignore
    }
    return DEFAULT_CHAT_STYLE;
  });
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<FilterMode>('ALL');
  const [search, setSearch] = useState('');
  const [showDetails, setShowDetails] = useState(true);
  const [mobileDetailsOpen, setMobileDetailsOpen] = useState(false);
  const [rightTab, setRightTab] = useState<RightTab>('profile');

  // Quick Replies & Manager (persisted per tenant)
  const qrStorageKey = `fastline.quick_replies.${activeTenantId ?? 'default'}`;
  const [quickReplies, setQuickReplies] = useState<QuickReplyItem[]>(() => {
    try {
      const raw = localStorage.getItem(`fastline.quick_replies.${activeTenantId ?? 'default'}`);
      if (raw) {
        const parsed = JSON.parse(raw) as QuickReplyItem[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore
    }
    return DEFAULT_QUICK_REPLIES;
  });
  const [qrPickerOpen, setQrPickerOpen] = useState(false);
  const [qrManagerOpen, setQrManagerOpen] = useState(false);
  const [qrEditingId, setQrEditingId] = useState<string | null>(null);
  const [qrForm, setQrForm] = useState({ shortcut: '', title: '', body: '' });

  useEffect(() => {
    try {
      localStorage.setItem(qrStorageKey, JSON.stringify(quickReplies));
    } catch {
      // ignore
    }
    if (!wsLoaded) return;
    const t = setTimeout(() => {
      void apiFetch('/admin/api/v1/settings/workspace-config', {
        method: 'PUT',
        body: JSON.stringify({ quickReplies }),
      });
    }, 500);
    return () => clearTimeout(t);
  }, [quickReplies, qrStorageKey, wsLoaded]);

  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [unreadDividerCount, setUnreadDividerCount] = useState(0);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);

  // Reply / Edit / Forward state
  const [replyingTo, setReplyingTo] = useState<MessageItem | null>(null);
  const [editingMsg, setEditingMsg] = useState<MessageItem | null>(null);
  const [forwardMsg, setForwardMsg] = useState<MessageItem | null>(null);
  const [forwardTargetId, setForwardTargetId] = useState('');

  // Customizable modern status badges (persisted per tenant)
  const badgeStorageKey = `fastline.messages_badges.${activeTenantId ?? 'default'}`;
  const [badges, setBadges] = useState<Record<ConversationStatus, { label: string; color: string }>>(
    () => {
      try {
        const raw = localStorage.getItem(`fastline.messages_badges.${activeTenantId ?? 'default'}`);
        if (raw) {
          return { ...DEFAULT_STATUS_BADGES, ...(JSON.parse(raw) as Partial<typeof DEFAULT_STATUS_BADGES>) };
        }
      } catch {
        // ignore
      }
      return { ...DEFAULT_STATUS_BADGES };
    },
  );
  const [badgeModalOpen, setBadgeModalOpen] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(badgeStorageKey, JSON.stringify(badges));
    } catch {
      // ignore
    }
    if (!wsLoaded) return;
    const t = setTimeout(() => {
      void apiFetch('/admin/api/v1/settings/workspace-config', {
        method: 'PUT',
        body: JSON.stringify({ messageBadges: badges }),
      });
    }, 500);
    return () => clearTimeout(t);
  }, [badges, badgeStorageKey, wsLoaded]);

  // Load workspace config (badges & quick replies) from PostgreSQL per tenant
  useEffect(() => {
    let cancelled = false;
    setWsLoaded(false);
    void apiFetch<{
      messageBadges?: Partial<typeof DEFAULT_STATUS_BADGES> | null;
      quickReplies?: QuickReplyItem[] | null;
      chatStyle?: Partial<ChatStyleConfig> | null;
      automationConfig?: { enabled?: boolean; botName?: string } | null;
    }>('/admin/api/v1/settings/workspace-config').then((res) => {
      if (cancelled) return;
      if (res.ok && res.data) {
        if (res.data.messageBadges && typeof res.data.messageBadges === 'object') {
          setBadges((prev) => ({ ...prev, ...res.data.messageBadges }));
        }
        if (Array.isArray(res.data.quickReplies) && res.data.quickReplies.length > 0) {
          setQuickReplies(res.data.quickReplies);
        }
        if (res.data.chatStyle && typeof res.data.chatStyle === 'object') {
          const mergedStyle = { ...DEFAULT_CHAT_STYLE, ...res.data.chatStyle };
          setChatStyle(mergedStyle);
          try {
            localStorage.setItem(chatStyleStorageKey, JSON.stringify(mergedStyle));
          } catch {
            // ignore
          }
        }
        if (res.data.automationConfig && typeof res.data.automationConfig === 'object') {
          setBotEnabled(Boolean(res.data.automationConfig.enabled));
          if (res.data.automationConfig.botName) {
            setBotName(res.data.automationConfig.botName);
          }
        }
      }
      setWsLoaded(true);
    });
    return () => {
      cancelled = true;
    };
  }, [activeTenantId]);

  // Real-time Server-Sent Events (SSE) for instant inbound Octuvia & team updates
  const activeIdRef = useRef<string | null>(null);
  useEffect(() => {
    activeIdRef.current = activeId;
  }, [activeId]);

  useEffect(() => {
    let closed = false;
    let sseEnabled = false;
    let es: EventSource | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let refreshing = false;
    let attempt = 0;

    const closeStream = () => {
      if (retryTimer) {
        clearTimeout(retryTimer);
        retryTimer = null;
      }
      if (es) {
        es.close();
        es = null;
      }
      if (!closed) setSseOnline(false);
    };

    const attach = (token: string) => {
      if (!sseEnabled || closed || document.visibilityState === 'hidden') return;
      closeStream();
      const url = `/admin/api/v1/messages/events?token=${encodeURIComponent(token)}`;
      es = new EventSource(url);

      es.addEventListener('connected', () => {
        attempt = 0;
        if (!closed) setSseOnline(true);
      });

      es.onerror = () => {
        if (closed) return;
        const permanentlyClosed = es?.readyState === EventSource.CLOSED;
        closeStream();
        if (permanentlyClosed || refreshing || attempt >= 5 || document.visibilityState === 'hidden') return;
        refreshing = true;
        const delay = Math.min(30_000, 2_500 * 2 ** attempt);
        attempt += 1;
        retryTimer = setTimeout(() => {
          void apiFetch<{ accessToken: string }>('/admin/api/v1/auth/refresh', {
            method: 'POST',
          })
            .then((res) => {
              if (closed) return;
              if (res.ok && res.data?.accessToken) {
                setAccessToken(res.data.accessToken);
                attach(res.data.accessToken);
              }
            })
            .finally(() => {
              refreshing = false;
            });
        }, delay);
      };

    es.addEventListener('conversation.created', (ev) => {
      try {
        const parsed = JSON.parse((ev as MessageEvent).data) as { payload?: ConversationItem };
        const conv = parsed.payload;
        if (!conv) return;
        setConversations((prev) => {
          if (prev.some((c) => c.id === conv.id)) return prev;
          return [conv, ...prev];
        });
        if (conv.unreadCount > 0) playNotificationChime();
        void apiFetch<MessageSummaryStats>('/admin/api/v1/messages/stats').then((s) => {
          if (s.ok) setStats(s.data);
        });
      } catch {
        // ignore malformed SSE frame
      }
    });

    es.addEventListener('conversation.updated', (ev) => {
      try {
        const parsed = JSON.parse((ev as MessageEvent).data) as { payload?: ConversationItem };
        const conv = parsed.payload;
        if (!conv) return;
        setConversations((prev) => prev.map((c) => (c.id === conv.id ? conv : c)));
      } catch {
        // ignore
      }
    });

    es.addEventListener('message.updated', (ev) => {
      try {
        const parsed = JSON.parse((ev as MessageEvent).data) as { payload?: MessageItem };
        const updatedMsg = parsed.payload;
        if (!updatedMsg) return;
        setMessages((prev) => prev.map((m) => (m.id === updatedMsg.id ? { ...m, ...updatedMsg } : m)));
      } catch {
        // ignore malformed SSE frame
      }
    });

    es.addEventListener('message.created', (ev) => {
      try {
        const parsed = JSON.parse((ev as MessageEvent).data) as { payload?: MessageItem };
        const incoming = parsed.payload;
        if (!incoming) return;

        const isViewing = activeIdRef.current === incoming.conversationId;
        if (isViewing) {
          setMessages((prev) =>
            prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming],
          );
        }
        if (incoming.senderType === 'CUSTOMER') {
          playNotificationChime();
        }
        setConversations((prev) => {
          const exists = prev.some((c) => c.id === incoming.conversationId);
          if (!exists) {
            void apiFetch<ConversationItem[]>('/admin/api/v1/messages/conversations').then((r) => {
              if (r.ok) setConversations(r.data);
            });
            return prev;
          }
          return prev
            .map((c) =>
              c.id === incoming.conversationId
                ? {
                    ...c,
                    lastMessage: incoming.body,
                    lastMessageAt: incoming.createdAt,
                    unreadCount:
                      incoming.senderType === 'CUSTOMER' && !isViewing
                        ? c.unreadCount + 1
                        : c.unreadCount,
                  }
                : c,
            )
            .sort((a, b) => {
              if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
              return new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime();
            });
        });
        void apiFetch<MessageSummaryStats>('/admin/api/v1/messages/stats').then((s) => {
          if (s.ok) setStats(s.data);
        });
      } catch {
        // ignore malformed SSE frame
      }
    });

    };

    void isSseSupported().then((supported) => {
      if (closed) return;
      sseEnabled = supported;
      if (supported) {
        const initialToken = getAccessToken();
        if (initialToken) attach(initialToken);
      }
    });

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        closeStream();
      } else {
        attempt = 0;
        const tok = getAccessToken();
        if (tok) attach(tok);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      closed = true;
      document.removeEventListener('visibilitychange', onVisibility);
      closeStream();
    };
  }, [activeTenantId]);

  const STATUS_META = useMemo(
    () => ({
      OPEN: {
        label: badges.OPEN.label,
        color: badges.OPEN.color,
        solidBg: badges.OPEN.color,
        bg: `color-mix(in srgb, ${badges.OPEN.color} 13%, transparent)`,
      },
      PENDING: {
        label: badges.PENDING.label,
        color: badges.PENDING.color,
        solidBg: badges.PENDING.color,
        bg: `color-mix(in srgb, ${badges.PENDING.color} 13%, transparent)`,
      },
      RESOLVED: {
        label: badges.RESOLVED.label,
        color: badges.RESOLVED.color,
        solidBg: badges.RESOLVED.color,
        bg: `color-mix(in srgb, ${badges.RESOLVED.color} 13%, transparent)`,
      },
    }),
    [badges],
  );

  // Context menus
  const [msgMenu, setMsgMenu] = useState<{ msg: MessageItem; x: number; y: number } | null>(null);
  const [chatMenu, setChatMenu] = useState<{ conv: ConversationItem; x: number; y: number } | null>(
    null,
  );

  const [newOpen, setNewOpen] = useState(false);
  const [newSubmitting, setNewSubmitting] = useState(false);
  const [newForm, setNewForm] = useState({
    customerId: '',
    contactName: '',
    contactPhone: '',
    contactEmail: '',
    subject: '',
    channel: 'WHATSAPP' as ConversationChannel,
    initialMessage: '',
  });

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const docInputRef = useRef<HTMLInputElement | null>(null);

  // Emoji, stickers, attachments, lightbox & modern audio recorder state
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [stickerOpen, setStickerOpen] = useState(false);
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const dragCounterRef = useRef(0);
  const [lightboxImage, setLightboxImage] = useState<{ url: string; name: string } | null>(null);
  const [attachment, setAttachment] = useState<PendingAttachment | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const cancelRecordRef = useRef(false);

  const refreshStats = useCallback(() => {
    void apiFetch<MessageSummaryStats>('/admin/api/v1/messages/stats').then((s) => {
      if (s.ok) setStats(s.data);
    });
  }, []);

  const loadConversations = useCallback(async () => {
    setLoading(true);
    try {
      const [convRes, statsRes, custRes, octRes, aiRes] = await Promise.all([
        apiFetch<ConversationItem[]>('/admin/api/v1/messages/conversations'),
        apiFetch<MessageSummaryStats>('/admin/api/v1/messages/stats'),
        apiFetch<CustomerItem[]>('/admin/api/v1/customers?limit=200'),
        apiFetch<{ enabled: boolean }>('/admin/api/v1/messages/octuvia/status'),
        apiFetch<{ enabled: boolean }>('/admin/api/v1/messages/ai/status'),
      ]);
      if (convRes.ok) setConversations(convRes.data);
      else
        showToast({
          variant: 'error',
          title: 'No se pudo cargar la bandeja',
          description: convRes.error.message,
        });
      if (statsRes.ok) setStats(statsRes.data);
      if (custRes.ok) setCustomers(custRes.data);
      if (octRes.ok) setOctuviaEnabled(Boolean(octRes.data.enabled));
      if (aiRes.ok) setAiEnabled(Boolean(aiRes.data.enabled));
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadConversations();
  }, [loadConversations, activeTenantId]);

  useEffect(() => {
    const close = () => {
      setMsgMenu(null);
      setChatMenu(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        const hasOverlay = Boolean(
          msgMenu ||
            chatMenu ||
            lightboxImage ||
            newOpen ||
            forwardMsg ||
            badgeModalOpen ||
            qrManagerOpen ||
            mobileDetailsOpen ||
            emojiOpen ||
            stickerOpen ||
            attachMenuOpen ||
            qrPickerOpen,
        );
        close();
        setLightboxImage(null);
        setEmojiOpen(false);
        setStickerOpen(false);
        setAttachMenuOpen(false);
        setQrPickerOpen(false);
        if (!hasOverlay && activeIdRef.current) {
          setActiveId(null);
        }
      }
    };
    window.addEventListener('click', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [
    msgMenu,
    chatMenu,
    lightboxImage,
    newOpen,
    forwardMsg,
    badgeModalOpen,
    qrManagerOpen,
    mobileDetailsOpen,
    emojiOpen,
    stickerOpen,
    attachMenuOpen,
    qrPickerOpen,
  ]);

  function scrollToMessage(msgId: string) {
    const el = document.querySelector(`[data-msg-id="${CSS.escape(msgId)}"]`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setHighlightedMsgId(msgId);
      setTimeout(() => {
        setHighlightedMsgId((cur) => (cur === msgId ? null : cur));
      }, 1900);
    }
  }

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeId) ?? null,
    [conversations, activeId],
  );

  // Resolve full CustomerItem for linked Acta & Contract cards in the Profile tab
  const linkedCustomer = useMemo<CustomerItem | null>(() => {
    if (!activeConversation) return null;
    if (activeConversation.customerId) {
      const byId = customers.find((c) => c.id === activeConversation.customerId);
      if (byId) return byId;
    }
    if (activeConversation.contactPhone) {
      const cleanPhone = activeConversation.contactPhone.replace(/\D/g, '');
      const byPhone = customers.find(
        (c) => c.phone && c.phone.replace(/\D/g, '') === cleanPhone,
      );
      if (byPhone) return byPhone;
    }
    if (activeConversation.contactEmail) {
      const lower = activeConversation.contactEmail.toLowerCase();
      const byEmail = customers.find((c) => c.email && c.email.toLowerCase() === lower);
      if (byEmail) return byEmail;
    }
    return null;
  }, [activeConversation, customers]);

  function applyQuickReply(item: QuickReplyItem) {
    const firstName = (activeConversation?.contactName ?? 'cliente').trim().split(/\s+/)[0];
    const resolved = item.body.replaceAll('{{nombre}}', firstName);
    setDraft(resolved);
    setQrPickerOpen(false);
    setTimeout(() => composerRef.current?.focus(), 30);
  }

  function handleSaveQuickReply(e: FormEvent) {
    e.preventDefault();
    const title = qrForm.title.trim();
    const body = qrForm.body.trim();
    let shortcut = qrForm.shortcut.trim() || `/${title.toLowerCase().replace(/\s+/g, '-')}`;
    if (!shortcut.startsWith('/')) shortcut = `/${shortcut}`;
    if (!title || !body) return;

    if (qrEditingId) {
      setQuickReplies((prev) =>
        prev.map((q) => (q.id === qrEditingId ? { ...q, shortcut, title, body } : q)),
      );
      showToast({ variant: 'success', title: 'Respuesta rápida actualizada' });
    } else {
      setQuickReplies((prev) => [...prev, { id: `qr-${Date.now()}`, shortcut, title, body }]);
      showToast({ variant: 'success', title: 'Respuesta rápida agregada' });
    }
    setQrEditingId(null);
    setQrForm({ shortcut: '', title: '', body: '' });
  }

  const pinnedMessages = useMemo(() => messages.filter((m) => m.isPinned), [messages]);

  const loadMessages = useCallback(async (conversationId: string) => {
    setMessagesLoading(true);
    try {
      const res = await apiFetch<MessageItem[]>(
        `/admin/api/v1/messages/conversations/${conversationId}/messages`,
      );
      if (res.ok) {
        const unreadInBatch = res.data.filter((m) => !m.isRead).length;
        setUnreadDividerCount(unreadInBatch);
        setMessages(res.data);

        // Keep left-list preview & timestamp strictly synced with actual last message
        const latestMsg = res.data[res.data.length - 1] ?? null;
        setConversations((prev) =>
          prev.map((c) =>
            c.id === conversationId
              ? {
                  ...c,
                  unreadCount: 0,
                  lastMessage: latestMsg ? latestMsg.body : null,
                  ...(latestMsg ? { lastMessageAt: latestMsg.createdAt } : {}),
                }
              : c,
          ),
        );
      }
    } finally {
      setMessagesLoading(false);
    }
  }, []);

  useEffect(() => {
    setReplyingTo(null);
    setEditingMsg(null);
    setAttachment(null);
    setEmojiOpen(false);
    setStickerOpen(false);
    setAttachMenuOpen(false);
    setMobileDetailsOpen(false);
    if (!activeId) {
      setMessages([]);
      return;
    }
    void loadMessages(activeId);
  }, [activeId, loadMessages]);

  function handleDropFile(file?: File | null) {
    if (!file || !activeConversation) return;
    if (botEnabled && !activeConversation.botPausedBy) {
      showToast({
        variant: 'info',
        title: 'Bot activo en este chat',
        description: 'Toma el control primero para enviar archivos manualmente.',
      });
      return;
    }
    const detectedType: 'IMAGE' | 'VIDEO' | 'DOCUMENT' = file.type.startsWith('image/')
      ? 'IMAGE'
      : file.type.startsWith('video/')
        ? 'VIDEO'
        : 'DOCUMENT';
    handleFilePicked(detectedType, file);
  }

  function handleFilePicked(type: 'IMAGE' | 'VIDEO' | 'DOCUMENT', file?: File | null) {
    setAttachMenuOpen(false);
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      showToast({
        variant: 'error',
        title: 'Archivo demasiado grande',
        description: 'El tamaño máximo permitido es 10 MB.',
      });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setAttachment({
          type,
          dataUrl: reader.result,
          name: file.name,
          mime: file.type || 'application/octet-stream',
          size: file.size,
        });
      }
    };
    reader.readAsDataURL(file);
  }

  function cleanupRecorder() {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setIsRecording(false);
    setRecordingSeconds(0);
  }

  async function startRecording() {
    if (!activeId || isRecording) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      showToast({
        variant: 'error',
        title: 'Grabación no disponible',
        description: 'Tu navegador no soporta grabación de audio.',
      });
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      cancelRecordRef.current = false;

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) audioChunksRef.current.push(event.data);
      };

      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const wasCancelled = cancelRecordRef.current;
        const mime = recorder.mimeType || 'audio/webm';
        const blob = new Blob(audioChunksRef.current, { type: mime });
        cleanupRecorder();
        if (wasCancelled || blob.size === 0 || !activeId) return;

        const reader = new FileReader();
        reader.onload = async () => {
          if (typeof reader.result !== 'string') return;
          setSending(true);
          try {
            const res = await apiFetch<MessageItem>(
              `/admin/api/v1/messages/conversations/${activeId}/messages`,
              {
                method: 'POST',
                body: JSON.stringify({
                  body: '🎤 Nota de voz',
                  messageType: 'AUDIO',
                  mediaUrl: reader.result,
                  mediaName: `audio-${Date.now()}.webm`,
                  mediaMime: mime,
                  mediaSize: blob.size,
                  senderType: 'AGENT',
                  replyToId: replyingTo?.id ?? null,
                }),
              },
            );
            if (res.ok) {
              setMessages((prev) =>
                prev.some((m) => m.id === res.data.id) ? prev : [...prev, res.data],
              );
              setReplyingTo(null);
              setConversations((prev) =>
                prev
                  .map((c) =>
                    c.id === activeId
                      ? { ...c, lastMessage: '🎤 Nota de voz', lastMessageAt: res.data.createdAt }
                      : c,
                  )
                  .sort((a, b) => {
                    if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
                    return new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime();
                  }),
              );
            } else {
              showToast({
                variant: 'error',
                title: 'Error enviando audio',
                description: res.error.message,
              });
            }
          } finally {
            setSending(false);
          }
        };
        reader.readAsDataURL(blob);
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
      setRecordingSeconds(0);
      setEmojiOpen(false);
      setQrPickerOpen(false);
      setAttachMenuOpen(false);
      timerRef.current = setInterval(() => {
        setRecordingSeconds((s) => s + 1);
      }, 1000);
    } catch {
      showToast({
        variant: 'error',
        title: 'Permiso de micrófono denegado',
        description: 'Activa el acceso al micrófono para enviar notas de voz.',
      });
    }
  }

  function stopRecording(cancel = false) {
    cancelRecordRef.current = cancel;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    } else {
      cleanupRecorder();
    }
  }

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const filteredConversations = useMemo(() => {
    const q = search.trim().toLowerCase();
    return conversations
      .filter((c) => {
        if (filter === 'ARCHIVED') {
          if (!c.isArchived) return false;
        } else {
          if (c.isArchived) return false;
          if (filter === 'OPEN' && c.status !== 'OPEN') return false;
          if (filter === 'PENDING' && c.status !== 'PENDING') return false;
          if (filter === 'RESOLVED' && c.status !== 'RESOLVED') return false;
        }
        if (!q) return true;
        return (
          c.contactName.toLowerCase().includes(q) ||
          (c.contactPhone ?? '').toLowerCase().includes(q) ||
          (c.subject ?? '').toLowerCase().includes(q) ||
          (c.lastMessage ?? '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
        return new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime();
      });
  }, [conversations, filter, search]);

  const pinnedConvs = useMemo(
    () => filteredConversations.filter((c) => c.isPinned),
    [filteredConversations],
  );
  const regularConvs = useMemo(
    () => filteredConversations.filter((c) => !c.isPinned),
    [filteredConversations],
  );

  // Conversation meta update (pin / archive / unread / status)
  async function updateConvMeta(
    convId: string,
    patch: Partial<{
      isPinned: boolean;
      isArchived: boolean;
      botPausedBy: string | null;
      unreadCount: number;
      status: ConversationStatus;
    }>,
    toastTitle?: string,
  ) {
    const res = await apiFetch<ConversationItem>(
      `/admin/api/v1/messages/conversations/${convId}`,
      {
        method: 'PATCH',
        body: JSON.stringify(patch),
      },
    );
    if (res.ok) {
      setConversations((prev) => prev.map((c) => (c.id === convId ? res.data : c)));
      if (patch.isArchived && activeId === convId && filter !== 'ARCHIVED') {
        setActiveId(null);
      }
      refreshStats();
      if (toastTitle) showToast({ variant: 'success', title: toastTitle });
    }
  }

  async function handleSuggestAi() {
    if (!activeId || aiSuggesting) return;
    setAiSuggesting(true);
    try {
      const res = await apiFetch<{ reply: string; model: string }>(
        '/admin/api/v1/messages/ai/suggest',
        {
          method: 'POST',
          body: JSON.stringify({ conversationId: activeId }),
        },
      );
      if (res.ok) {
        setDraft(res.data.reply);
        setTimeout(() => composerRef.current?.focus(), 30);
      } else {
        showToast({
          variant: 'error',
          title: 'Sugerencia IA no disponible',
          description: res.error.message,
        });
      }
    } finally {
      setAiSuggesting(false);
    }
  }

  async function handleSend(e?: FormEvent) {
    e?.preventDefault();
    if (!activeId || (!draft.trim() && !attachment) || sending) return;
    const body = draft.trim();
    const currentAttachment = attachment;
    setSending(true);
    setDraft('');
    setAttachment(null);
    setEmojiOpen(false);
    setStickerOpen(false);
    setAttachMenuOpen(false);
    setMobileDetailsOpen(false);

    try {
      // Edit mode
      if (editingMsg) {
        const res = await apiFetch<MessageItem>(`/admin/api/v1/messages/messages/${editingMsg.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ body }),
        });
        if (res.ok) {
          setMessages((prev) => prev.map((m) => (m.id === editingMsg.id ? res.data : m)));
          setEditingMsg(null);
          showToast({ variant: 'success', title: 'Mensaje editado' });
        } else {
          setDraft(body);
          showToast({ variant: 'error', title: 'Error editando', description: res.error.message });
        }
        return;
      }

      // Send new message (text and/or media attachment)
      const res = await apiFetch<MessageItem>(
        `/admin/api/v1/messages/conversations/${activeId}/messages`,
        {
          method: 'POST',
          body: JSON.stringify({
            body,
            messageType: currentAttachment ? currentAttachment.type : 'TEXT',
            mediaUrl: currentAttachment?.dataUrl ?? null,
            mediaName: currentAttachment?.name ?? null,
            mediaMime: currentAttachment?.mime ?? null,
            mediaSize: currentAttachment?.size ?? null,
            senderType: 'AGENT',
            replyToId: replyingTo?.id ?? null,
          }),
        },
      );
      if (res.ok) {
        setMessages((prev) =>
          prev.some((m) => m.id === res.data.id) ? prev : [...prev, res.data],
        );
        setReplyingTo(null);
        const preview = res.data.body || body;
        setConversations((prev) =>
          prev
            .map((c) =>
              c.id === activeId
                ? { ...c, lastMessage: preview, lastMessageAt: res.data.createdAt, unreadCount: 0 }
                : c,
            )
            .sort((a, b) => {
              if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
              return new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime();
            }),
        );
      } else {
        setDraft(body);
        setAttachment(currentAttachment);
        showToast({ variant: 'error', title: 'Error enviando mensaje', description: res.error.message });
      }
    } finally {
      setSending(false);
    }
  }

  async function handleSendSticker(dataUrl: string, name: string, mime: string, size: number) {
    if (!activeId || sending) return;
    setSending(true);
    try {
      const res = await apiFetch<MessageItem>(
        `/admin/api/v1/messages/conversations/${activeId}/messages`,
        {
          method: 'POST',
          body: JSON.stringify({
            body: '🧩 Sticker',
            messageType: 'STICKER',
            mediaUrl: dataUrl,
            mediaName: name,
            mediaMime: mime,
            mediaSize: size,
            senderType: 'AGENT',
            replyToId: replyingTo?.id ?? null,
          }),
        },
      );
      if (res.ok) {
        setMessages((prev) =>
          prev.some((m) => m.id === res.data.id) ? prev : [...prev, res.data],
        );
        setReplyingTo(null);
        setConversations((prev) =>
          prev
            .map((c) =>
              c.id === activeId
                ? { ...c, lastMessage: '🧩 Sticker', lastMessageAt: res.data.createdAt, unreadCount: 0 }
                : c,
            )
            .sort((a, b) => {
              if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
              return new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime();
            }),
        );
      }
    } finally {
      setSending(false);
    }
  }

  function isAutoFallbackBody(msg: MessageItem): boolean {
    const b = msg.body.trim();
    if (!b) return true;
    if (msg.messageType === 'LOCATION') return true;
    return (
      b === '📷 Imagen' ||
      b === '🎬 Video' ||
      b === '🎤 Nota de voz' ||
      b === '🧩 Sticker' ||
      b === '✨ Sticker' ||
      b === '📍 Ubicación' ||
      b.startsWith('📄 ')
    );
  }

  async function handleReact(msg: MessageItem, emoji: string) {
    setMsgMenu(null);
    const res = await apiFetch<MessageItem>(`/admin/api/v1/messages/messages/${msg.id}/react`, {
      method: 'POST',
      body: JSON.stringify({ emoji }),
    });
    if (res.ok) {
      setMessages((prev) => prev.map((m) => (m.id === msg.id ? res.data : m)));
    }
  }

  async function handlePinMessage(msg: MessageItem) {
    setMsgMenu(null);
    const res = await apiFetch<MessageItem>(`/admin/api/v1/messages/messages/${msg.id}/pin`, {
      method: 'POST',
    });
    if (res.ok) {
      setMessages((prev) => prev.map((m) => (m.id === msg.id ? res.data : m)));
      showToast({
        variant: 'success',
        title: res.data.isPinned ? 'Mensaje fijado' : 'Mensaje desfijado',
      });
    }
  }

  async function handleCopyMessage(msg: MessageItem) {
    setMsgMenu(null);
    try {
      await navigator.clipboard.writeText(msg.body);
      showToast({ variant: 'success', title: 'Mensaje copiado' });
    } catch {
      showToast({ variant: 'info', title: 'No se pudo copiar el texto' });
    }
  }

  async function handleDeleteMessage(msg: MessageItem) {
    setMsgMenu(null);
    const ok = await confirm({
      title: 'Eliminar mensaje',
      description: '¿Deseas eliminar este mensaje de la conversación?',
      confirmLabel: 'Eliminar',
      cancelLabel: 'Cancelar',
      destructive: true,
    });
    if (!ok) return;

    const res = await apiFetch<{
      deleted: boolean;
      conversationId?: string;
      lastMessage?: string | null;
      lastMessageAt?: string | null;
    }>(`/admin/api/v1/messages/messages/${msg.id}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      setMessages((prev) => {
        const next = prev.filter((m) => m.id !== msg.id);
        const latestLocal = next[next.length - 1] ?? null;
        setConversations((convs) =>
          convs.map((c) =>
            c.id === msg.conversationId
              ? {
                  ...c,
                  lastMessage: res.data.lastMessage ?? latestLocal?.body ?? null,
                  ...(res.data.lastMessageAt
                    ? { lastMessageAt: res.data.lastMessageAt }
                    : latestLocal
                      ? { lastMessageAt: latestLocal.createdAt }
                      : {}),
                }
              : c,
          ),
        );
        return next;
      });
      showToast({ variant: 'success', title: 'Mensaje eliminado' });
    }
  }

  async function handleConfirmForward() {
    if (!forwardMsg || !forwardTargetId) return;
    const res = await apiFetch<MessageItem>(
      `/admin/api/v1/messages/messages/${forwardMsg.id}/forward`,
      {
        method: 'POST',
        body: JSON.stringify({ targetConversationId: forwardTargetId }),
      },
    );
    if (res.ok) {
      showToast({ variant: 'success', title: 'Mensaje reenviado' });
      setForwardMsg(null);
      setForwardTargetId('');
      void loadConversations();
    } else {
      showToast({ variant: 'error', title: 'Error al reenviar', description: res.error.message });
    }
  }

  async function handleDeleteConversation(conv: ConversationItem) {
    setChatMenu(null);
    const ok = await confirm({
      title: 'Eliminar conversación',
      description: `¿Seguro que deseas eliminar la conversación con "${conv.contactName}"?`,
      confirmLabel: 'Eliminar',
      cancelLabel: 'Cancelar',
      destructive: true,
    });
    if (!ok) return;

    const res = await apiFetch(`/admin/api/v1/messages/conversations/${conv.id}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      setConversations((prev) => prev.filter((c) => c.id !== conv.id));
      if (activeId === conv.id) setActiveId(null);
      refreshStats();
      showToast({ variant: 'success', title: 'Conversación eliminada' });
    }
  }

  function startReply(msg: MessageItem) {
    setMsgMenu(null);
    setEditingMsg(null);
    setReplyingTo(msg);
    setTimeout(() => composerRef.current?.focus(), 30);
  }

  function startEdit(msg: MessageItem) {
    setMsgMenu(null);
    setReplyingTo(null);
    setEditingMsg(msg);
    setDraft(msg.body);
    setTimeout(() => composerRef.current?.focus(), 30);
  }

  function openMsgContextMenu(e: MouseEvent, msg: MessageItem) {
    e.preventDefault();
    e.stopPropagation();
    setChatMenu(null);
    const pos = clampMenuPos(e.clientX, e.clientY, 232, 310);
    setMsgMenu({ msg, x: pos.x, y: pos.y });
  }

  function openChatContextMenu(e: MouseEvent, conv: ConversationItem) {
    e.preventDefault();
    e.stopPropagation();
    setMsgMenu(null);
    const pos = clampMenuPos(e.clientX, e.clientY, 215, 200);
    setChatMenu({ conv, x: pos.x, y: pos.y });
  }

  function handleSelectCustomer(customerId: string) {
    const cust = customers.find((c) => c.id === customerId);
    setNewForm((prev) => ({
      ...prev,
      customerId,
      contactName: cust ? cust.fullName : prev.contactName,
      contactPhone: cust?.phone ?? prev.contactPhone,
      contactEmail: cust?.email ?? prev.contactEmail,
    }));
  }

  async function handleCreateConversation(e: FormEvent) {
    e.preventDefault();
    if (!newForm.contactName.trim() || !newForm.initialMessage.trim()) return;
    setNewSubmitting(true);
    try {
      const res = await apiFetch<ConversationItem>('/admin/api/v1/messages/conversations', {
        method: 'POST',
        body: JSON.stringify({
          customerId: newForm.customerId || null,
          contactName: newForm.contactName.trim(),
          contactPhone: newForm.contactPhone.trim() || null,
          contactEmail: newForm.contactEmail.trim() || null,
          subject: newForm.subject.trim() || null,
          channel: newForm.channel,
          initialMessage: newForm.initialMessage.trim(),
          senderType: 'AGENT',
        }),
      });
      if (res.ok) {
        setConversations((prev) => [res.data, ...prev]);
        setActiveId(res.data.id);
        setNewOpen(false);
        setNewForm({
          customerId: '',
          contactName: '',
          contactPhone: '',
          contactEmail: '',
          subject: '',
          channel: 'WHATSAPP',
          initialMessage: '',
        });
        showToast({ variant: 'success', title: 'Conversación iniciada' });
        refreshStats();
      } else {
        showToast({
          variant: 'error',
          title: 'No se pudo iniciar la conversación',
          description: res.error.message,
        });
      }
    } finally {
      setNewSubmitting(false);
    }
  }

  function renderThreadRow(conv: ConversationItem) {
    const isSelected = conv.id === activeId;
    const channel = CHANNEL_META[conv.channel];
    const ChannelIcon = channel.icon;
    const status = STATUS_META[conv.status];
    const avatarBg = getAvatarTone(conv.id + conv.contactName);

    return (
      <div
        key={conv.id}
        onContextMenu={(e) => openChatContextMenu(e, conv)}
        className="group relative flex items-start gap-2.5 px-3.5 py-3 cursor-pointer transition-colors border-b"
        style={{
          borderColor: 'var(--border-subtle)',
          backgroundColor: isSelected
            ? 'color-mix(in srgb, var(--brand-accent) 8%, var(--bg-surface))'
            : 'transparent',
          borderLeft: isSelected ? '3px solid var(--brand-accent)' : '3px solid transparent',
        }}
        onClick={() => setActiveId(conv.id)}
      >
        <div
          className="w-9 h-9 rounded-full flex items-center justify-center text-[11px] font-semibold text-white shrink-0 select-none mt-0.5"
          style={{ backgroundColor: avatarBg }}
        >
          {getInitials(conv.contactName)}
        </div>

        <div className="flex-1 min-w-0 space-y-1">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[12.5px] font-semibold truncate flex items-center gap-1">
              {conv.isPinned && <Pin className="w-3 h-3 shrink-0" style={{ color: 'var(--brand-accent)' }} />}
              <span className="truncate">{conv.contactName}</span>
            </span>
            <div className="flex items-center gap-1 shrink-0">
              {conv.unreadCount > 0 && (
                <span
                  className="min-w-[16px] h-[16px] px-1 rounded-full text-[9px] font-bold text-white flex items-center justify-center"
                  style={{ backgroundColor: 'var(--brand-accent)' }}
                >
                  {conv.unreadCount}
                </span>
              )}
              <button
                type="button"
                title="Opciones del chat"
                onClick={(e) => openChatContextMenu(e, conv)}
                className="w-5 h-5 rounded-md inline-flex items-center justify-center opacity-0 group-hover:opacity-80 hover:!opacity-100 hover:bg-[var(--bg-subtle)] cursor-pointer"
              >
                <MoreVertical className="w-3 h-3" />
              </button>
            </div>
          </div>

          <p
            className={`text-[11px] truncate leading-snug ${conv.unreadCount > 0 ? 'font-semibold' : ''}`}
            style={{ color: conv.unreadCount > 0 ? 'var(--text-primary)' : 'var(--text-muted)' }}
          >
            {conv.subject || conv.lastMessage || 'Sin mensajes'}
          </p>

          <div className="flex items-center justify-between gap-1.5 pt-0.5">
            <span
              className="text-[10px] inline-flex items-center gap-1 truncate"
              style={{ color: 'var(--text-muted)' }}
            >
              <Calendar className="w-2.5 h-2.5 shrink-0 opacity-70" />
              {formatRowTime(conv.lastMessageAt)}
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              {renderStatusBadge(status.label, status.color, true)}
              <span
                className="w-5 h-5 rounded-full flex items-center justify-center"
                style={{ backgroundColor: channel.bg, color: channel.color }}
                title={channel.label}
              >
                <ChannelIcon className="w-3 h-3" />
              </span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-w-0 -mx-4 -my-5 sm:-mx-6 sm:-my-6 lg:m-0">
      {/* 3-Column Inbox — edge-to-edge native app feel on mobile, rounded 3-column on desktop */}
      <div
        className="overflow-hidden grid grid-cols-1 lg:grid-cols-12 h-[100dvh] lg:h-[calc(100vh-4.5rem)] lg:min-h-[560px] rounded-none border-0 lg:rounded-3xl lg:border"
        style={{
          borderColor: 'var(--border-subtle)',
          backgroundColor: 'var(--bg-surface)',
          boxShadow: 'var(--md3-elevation-1)',
        }}
      >
        {/* Column 1: Inbox Thread List */}
        <aside
          className={`lg:col-span-4 xl:col-span-3 lg:border-r flex flex-col min-h-0 h-full ${
            activeId ? 'hidden lg:flex' : 'flex'
          }`}
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
        >
          <div
            className="px-3.5 pt-3.5 pb-2.5 space-y-2.5 border-b shrink-0"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-sm font-semibold tracking-tight">Bandeja</span>
                <span
                  className="text-[9.5px] font-semibold px-1.5 py-0.5 rounded-full inline-flex items-center gap-1"
                  style={{
                    backgroundColor: sseOnline
                      ? 'color-mix(in srgb, #10b981 14%, transparent)'
                      : 'var(--bg-canvas)',
                    color: sseOnline ? '#059669' : 'var(--text-muted)',
                  }}
                  title={sseOnline ? 'Conectado en tiempo real (SSE)' : 'Reconectando...'}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      sseOnline ? 'bg-emerald-500 animate-pulse' : 'bg-zinc-400'
                    }`}
                  />
                  {sseOnline ? 'En línea' : 'Offline'}
                </span>
                {octuviaEnabled && (
                  <span
                    className="text-[9.5px] font-semibold px-1.5 py-0.5 rounded-full inline-flex items-center gap-1"
                    style={{
                      backgroundColor: 'color-mix(in srgb, #10b981 14%, transparent)',
                      color: '#059669',
                    }}
                    title="Octuvia conectado"
                  >
                    Octuvia
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  title="Administrador de badges"
                  aria-label="Administrador de badges"
                  onClick={() => setBadgeModalOpen(true)}
                  className="w-8 h-8 rounded-full border inline-flex items-center justify-center cursor-pointer transition-all duration-150 active:scale-90 hover:border-[var(--border-strong)]"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-canvas)',
                    color: 'var(--brand-accent)',
                  }}
                >
                  <Tag className="w-3.5 h-3.5" />
                </button>
                {canCreate && (
                  <button
                    type="button"
                    title="Nuevo mensaje"
                    aria-label="Nuevo mensaje"
                    onClick={() => setNewOpen(true)}
                    className="h-8 px-3 rounded-full inline-flex items-center gap-1.5 text-[11px] font-semibold cursor-pointer transition-all duration-150 active:scale-95 hover:opacity-90"
                    style={{
                      backgroundColor: 'var(--brand-primary)',
                      color: 'var(--brand-primary-foreground)',
                    }}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Nuevo</span>
                  </button>
                )}
              </div>
            </div>

            <div className="relative">
              <Search
                className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                style={{ color: 'var(--text-muted)' }}
              />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar..."
                className="w-full h-8 rounded-xl border pl-8 pr-10 text-xs outline-none"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-canvas)',
                  color: 'var(--text-primary)',
                }}
              />
              <kbd
                className="text-[9px] font-mono px-1.5 py-0.5 rounded border absolute right-2 top-1/2 -translate-y-1/2 opacity-60 pointer-events-none"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                ⌘K
              </kbd>
            </div>

            <div
              className="flex items-center gap-1 p-1 rounded-full border overflow-x-auto"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-canvas)',
              }}
            >
              {(
                [
                  { id: 'ALL', label: 'Todas' },
                  { id: 'OPEN', label: badges.OPEN.label },
                  { id: 'PENDING', label: badges.PENDING.label },
                  { id: 'RESOLVED', label: badges.RESOLVED.label },
                  { id: 'ARCHIVED', label: `Archivadas${stats.archived ? ` (${stats.archived})` : ''}` },
                ] as const
              ).map((tab) => {
                const active = filter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilter(tab.id)}
                    className="h-7 px-3 rounded-full text-[11px] font-semibold cursor-pointer shrink-0 transition-all duration-150 active:scale-95"
                    style={{
                      backgroundColor: active ? 'var(--md3-accent-container)' : 'transparent',
                      color: active ? 'var(--brand-accent)' : 'var(--text-muted)',
                      boxShadow: active ? 'var(--md3-elevation-1)' : undefined,
                    }}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto pb-24 lg:pb-0">
            {loading ? (
              <div className="h-44 flex items-center justify-center">
                <Loader2 className="w-5 h-5 animate-spin opacity-50" />
              </div>
            ) : filteredConversations.length === 0 ? (
              <div className="p-8 text-center space-y-2">
                <Inbox className="w-8 h-8 mx-auto opacity-30" />
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  No hay conversaciones en esta vista.
                </p>
              </div>
            ) : (
              <>
                {pinnedConvs.length > 0 && (
                  <div>
                    <div
                      className="px-3.5 py-1.5 text-[10px] font-semibold uppercase tracking-wider border-b flex items-center gap-1"
                      style={{
                        borderColor: 'var(--border-subtle)',
                        backgroundColor: 'var(--bg-canvas)',
                        color: 'var(--text-muted)',
                      }}
                    >
                      <Pin className="w-2.5 h-2.5" />
                      <span>Fijadas · {pinnedConvs.length}</span>
                    </div>
                    {pinnedConvs.map(renderThreadRow)}
                  </div>
                )}

                <div>
                  <div
                    className="px-3.5 py-1.5 text-[10px] font-semibold uppercase tracking-wider border-b"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-canvas)',
                      color: 'var(--text-muted)',
                    }}
                  >
                    {filter === 'ARCHIVED' ? 'Archivadas' : 'Todas las conversaciones'} ·{' '}
                    {regularConvs.length}
                  </div>
                  {regularConvs.map(renderThreadRow)}
                </div>
              </>
            )}
          </div>
        </aside>

        {/* Column 2: Chat Bubbles Thread & Composer (fullscreen over mobile navbar when active) */}
        <section
          onDragEnter={(e) => {
            if (!activeConversation) return;
            if (!e.dataTransfer.types.includes('Files')) return;
            e.preventDefault();
            e.stopPropagation();
            dragCounterRef.current += 1;
            setIsDraggingFile(true);
          }}
          onDragOver={(e) => {
            if (!activeConversation) return;
            if (!e.dataTransfer.types.includes('Files')) return;
            e.preventDefault();
            e.stopPropagation();
          }}
          onDragLeave={(e) => {
            if (!activeConversation) return;
            e.preventDefault();
            e.stopPropagation();
            dragCounterRef.current = Math.max(0, dragCounterRef.current - 1);
            if (dragCounterRef.current === 0) setIsDraggingFile(false);
          }}
          onDrop={(e) => {
            e.preventDefault();
            e.stopPropagation();
            dragCounterRef.current = 0;
            setIsDraggingFile(false);
            const dropped = e.dataTransfer.files?.[0];
            if (dropped) handleDropFile(dropped);
          }}
          className={`relative ${
            showDetails && activeConversation
              ? 'lg:col-span-8 xl:col-span-6'
              : 'lg:col-span-8 xl:col-span-9'
          } flex flex-col min-h-0 ${
            !activeId
              ? 'hidden lg:flex'
              : 'flex fixed inset-0 z-50 h-[100dvh] w-full lg:static lg:z-auto lg:h-auto lg:w-auto'
          }`}
          style={getChatSurfaceStyle(chatStyle, isDark)}
        >
          {isDraggingFile && activeConversation && (
            <div
              className="pointer-events-none absolute inset-3 z-40 rounded-3xl border-2 border-dashed flex flex-col items-center justify-center gap-2 backdrop-blur-sm"
              style={{
                borderColor: 'var(--brand-accent)',
                backgroundColor: 'color-mix(in srgb, var(--bg-surface) 88%, transparent)',
              }}
            >
              <Paperclip className="w-8 h-8" style={{ color: 'var(--brand-accent)' }} />
              <div className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                Suelta aquí tu archivo
              </div>
              <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Imágenes, videos o documentos (máx. 10 MB)
              </div>
            </div>
          )}
          {!activeConversation ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3">
              <div
                className="w-14 h-14 rounded-3xl flex items-center justify-center"
                style={{
                  backgroundColor: 'var(--md3-accent-container)',
                  color: 'var(--brand-accent)',
                }}
              >
                <MessageSquare className="w-7 h-7" />
              </div>
              <div>
                <h2 className="text-base font-semibold">Selecciona una conversación</h2>
                <p className="text-xs mt-1 max-w-xs" style={{ color: 'var(--text-muted)' }}>
                  Elige un hilo o haz clic derecho en un mensaje para reaccionar, responder, reenviar o fijar.
                </p>
              </div>
            </div>
          ) : (
            <>
              {/* Thread Toolbar */}
              <div
                className="px-4 py-2.5 border-b flex items-center justify-between gap-2 shrink-0"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-surface)',
                }}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => setActiveId(null)}
                    className="w-8 h-8 rounded-full border inline-flex items-center justify-center cursor-pointer shrink-0 transition-all duration-150 active:scale-90 hover:border-[var(--border-strong)]"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-canvas)',
                      color: 'var(--text-primary)',
                    }}
                    title="Cerrar hilo"
                    aria-label="Cerrar hilo"
                  >
                    <ArrowLeft className="w-4 h-4 lg:hidden" />
                    <X className="w-4 h-4 hidden lg:block" />
                  </button>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-[13px] font-semibold truncate">
                        {activeConversation.subject || activeConversation.contactName}
                      </span>
                      <span
                        className="hidden sm:inline-flex px-2 py-0.5 rounded-md text-[10px] font-medium shrink-0"
                        style={{
                          backgroundColor: CHANNEL_META[activeConversation.channel].bg,
                          color: CHANNEL_META[activeConversation.channel].color,
                        }}
                      >
                        #{CHANNEL_META[activeConversation.channel].label.toLowerCase()}
                      </span>
                    </div>
                    <div className="text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
                      {messages.length} {messages.length === 1 ? 'mensaje' : 'mensajes'}
                    </div>
                  </div>
                </div>

                <div
                  className="flex items-center gap-1 p-1 rounded-full border shrink-0"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-canvas)',
                  }}
                >
                  <button
                    type="button"
                    onClick={() =>
                      void updateConvMeta(
                        activeConversation.id,
                        { isPinned: !activeConversation.isPinned },
                        !activeConversation.isPinned ? 'Chat fijado' : 'Chat desfijado',
                      )
                    }
                    title={activeConversation.isPinned ? 'Desfijar chat' : 'Fijar chat'}
                    aria-label={activeConversation.isPinned ? 'Desfijar chat' : 'Fijar chat'}
                    className="w-8 h-8 rounded-full inline-flex items-center justify-center cursor-pointer transition-all duration-150 active:scale-90"
                    style={{
                      backgroundColor: activeConversation.isPinned
                        ? 'var(--md3-accent-container)'
                        : 'transparent',
                      color: activeConversation.isPinned
                        ? 'var(--brand-accent)'
                        : 'var(--text-muted)',
                    }}
                  >
                    <Pin className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void updateConvMeta(
                        activeConversation.id,
                        { isArchived: !activeConversation.isArchived },
                        !activeConversation.isArchived ? 'Chat archivado' : 'Chat desarchivado',
                      )
                    }
                    title={activeConversation.isArchived ? 'Desarchivar chat' : 'Archivar chat'}
                    aria-label={activeConversation.isArchived ? 'Desarchivar chat' : 'Archivar chat'}
                    className="w-8 h-8 rounded-full inline-flex items-center justify-center cursor-pointer transition-all duration-150 active:scale-90"
                    style={{
                      backgroundColor: activeConversation.isArchived
                        ? 'var(--md3-accent-container)'
                        : 'transparent',
                      color: activeConversation.isArchived
                        ? 'var(--brand-accent)'
                        : 'var(--text-muted)',
                    }}
                  >
                    {activeConversation.isArchived ? (
                      <ArchiveRestore className="w-4 h-4" />
                    ) : (
                      <Archive className="w-4 h-4" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (window.innerWidth < 1280) {
                        setMobileDetailsOpen((v) => !v);
                      } else {
                        setShowDetails((v) => !v);
                      }
                    }}
                    title="Detalles del hilo"
                    aria-label="Detalles del hilo"
                    className="w-8 h-8 rounded-full inline-flex items-center justify-center cursor-pointer transition-all duration-150 active:scale-90"
                    style={{
                      backgroundColor:
                        showDetails || mobileDetailsOpen
                          ? 'var(--md3-accent-container)'
                          : 'transparent',
                      color:
                        showDetails || mobileDetailsOpen
                          ? 'var(--brand-accent)'
                          : 'var(--text-muted)',
                    }}
                  >
                    <Users className="w-4 h-4" />
                  </button>
                  {canDelete && (
                    <button
                      type="button"
                      title="Eliminar conversación"
                      aria-label="Eliminar conversación"
                      onClick={() => void handleDeleteConversation(activeConversation)}
                      className="w-8 h-8 rounded-full inline-flex items-center justify-center cursor-pointer transition-all duration-150 active:scale-90"
                      style={{
                        backgroundColor: 'var(--md3-danger-container)',
                        color: 'var(--brand-danger)',
                      }}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              {/* Pinned Message Banner (click to jump & highlight) */}
              {pinnedMessages.length > 0 && (
                <div
                  className="px-4 py-2 border-b flex items-center justify-between gap-2 text-xs shrink-0"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'color-mix(in srgb, var(--brand-accent) 8%, var(--bg-surface))',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => scrollToMessage(pinnedMessages[pinnedMessages.length - 1].id)}
                    className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer hover:opacity-80 transition-opacity"
                    title="Ir al mensaje fijado"
                  >
                    <Pin className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--brand-accent)' }} />
                    <div className="min-w-0 truncate">
                      <span className="font-semibold" style={{ color: 'var(--brand-accent)' }}>
                        Fijado:
                      </span>{' '}
                      <span style={{ color: 'var(--text-primary)' }}>
                        {pinnedMessages[pinnedMessages.length - 1].body}
                      </span>
                    </div>
                  </button>
                  {canUpdate && (
                    <button
                      type="button"
                      onClick={() => void handlePinMessage(pinnedMessages[pinnedMessages.length - 1])}
                      className="text-[11px] font-medium opacity-70 hover:opacity-100 cursor-pointer shrink-0"
                    >
                      Desfijar
                    </button>
                  )}
                </div>
              )}

              {/* Floating Takeover Badge Bubble */}
              {activeConversation.botPausedBy && (
                <div className="px-3 pt-2.5 flex justify-center shrink-0">
                  <div
                    className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border text-[11px] font-medium shadow-sm backdrop-blur-md"
                    style={{
                      borderColor: 'color-mix(in srgb, var(--brand-accent) 32%, transparent)',
                      backgroundColor: 'color-mix(in srgb, var(--bg-surface) 92%, transparent)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: '#10b981' }}
                    />
                    <span>
                      Tomado control por: <strong>{activeConversation.botPausedBy}</strong>
                    </span>
                    {botEnabled && (
                      <button
                        type="button"
                        onClick={() =>
                          void updateConvMeta(
                            activeConversation.id,
                            { botPausedBy: null },
                            'Chat devuelto al chatbot',
                          )
                        }
                        className="ml-1 text-[10.5px] font-semibold underline underline-offset-2 cursor-pointer"
                        style={{ color: 'var(--brand-accent)' }}
                      >
                        Devolver al bot
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Chat Bubbles Stream (Sender RIGHT / Receiver LEFT) */}
              <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3">
                {messagesLoading ? (
                  <div className="h-32 flex items-center justify-center">
                    <Loader2 className="w-5 h-5 animate-spin opacity-50" />
                  </div>
                ) : messages.length === 0 ? (
                  <div className="text-center text-xs py-10" style={{ color: 'var(--text-muted)' }}>
                    No hay mensajes en esta conversación.
                  </div>
                ) : (
                  messages.map((msg, idx) => {
                    const isAgent = msg.senderType === 'AGENT';
                    const reactionEntries = Object.entries(msg.reactions ?? {}).filter(
                      ([, users]) => users.length > 0,
                    );
                    const firstUnreadIndex =
                      unreadDividerCount > 0 ? messages.findIndex((m) => !m.isRead) : -1;
                    const showUnreadDivider = idx === firstUnreadIndex && firstUnreadIndex >= 0;

                    return (
                      <div
                        key={msg.id}
                        data-msg-id={msg.id}
                        className={`space-y-3 rounded-3xl transition-all duration-300 ${
                          highlightedMsgId === msg.id ? 'p-1.5 -mx-1.5 ring-2 ring-[var(--brand-accent)] bg-[color-mix(in_srgb,var(--brand-accent)_12%,transparent)]' : ''
                        }`}
                      >
                        {showUnreadDivider && (
                          <div className="flex items-center gap-3 py-1">
                            <div
                              className="flex-1 h-px"
                              style={{ backgroundColor: 'color-mix(in srgb, var(--brand-accent) 35%, transparent)' }}
                            />
                            <span
                              className="px-3 py-0.5 rounded-full text-[10.5px] font-semibold border shrink-0"
                              style={{
                                backgroundColor: 'var(--md3-accent-container)',
                                borderColor: 'color-mix(in srgb, var(--brand-accent) 30%, transparent)',
                                color: 'var(--brand-accent)',
                              }}
                            >
                              {unreadDividerCount === 1
                                ? '1 nuevo mensaje'
                                : `${unreadDividerCount} nuevos mensajes`}
                            </span>
                            <div
                              className="flex-1 h-px"
                              style={{ backgroundColor: 'color-mix(in srgb, var(--brand-accent) 35%, transparent)' }}
                            />
                          </div>
                        )}
                      <div
                        className={`group flex items-end gap-2 ${
                          isAgent ? 'justify-end' : 'justify-start'
                        }`}
                      >
                        {/* Receiver Avatar (LEFT) */}
                        {!isAgent && (
                          <div
                            className="w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-semibold text-white shrink-0 mb-1"
                            style={{
                              backgroundColor: getAvatarTone(activeConversation.id + msg.senderName),
                            }}
                          >
                            {getInitials(msg.senderName)}
                          </div>
                        )}

                        <div
                          className={`flex flex-col max-w-[82%] sm:max-w-[72%] ${
                            isAgent ? 'items-end' : 'items-start'
                          }`}
                        >
                          {/* Sender label above bubble */}
                          <div
                            className={`text-[10px] mb-1 px-1 flex items-center gap-1.5 ${
                              isAgent ? 'justify-end' : 'justify-start'
                            }`}
                            style={{ color: 'var(--text-muted)' }}
                          >
                            <span className="font-medium">
                              {isAgent ? `${msg.senderName} · Tú` : msg.senderName}
                            </span>
                            {msg.isPinned && (
                              <Pin className="w-2.5 h-2.5" style={{ color: 'var(--brand-accent)' }} />
                            )}
                          </div>

                          <div
                            className={`relative flex items-center gap-1.5 ${
                              isAgent ? 'flex-row-reverse' : 'flex-row'
                            }`}
                          >
                            {/* Standalone Media / Sticker / Document / Location (OUTSIDE bubble) */}
                            {msg.messageType && msg.messageType !== 'TEXT' && (msg.mediaUrl || msg.messageType === 'LOCATION' || msg.messageType === 'DOCUMENT' || msg.messageType === 'VIDEO' || msg.messageType === 'AUDIO' || msg.messageType === 'STICKER') ? (
                              <div
                                onContextMenu={(e) => openMsgContextMenu(e, msg)}
                                className={`flex flex-col gap-1.5 cursor-context-menu ${
                                  isAgent ? 'items-end' : 'items-start'
                                }`}
                              >
                                {msg.messageType === 'LOCATION' && (
                                  <ModernLocationCard
                                    location={msg.metadata?.location ?? null}
                                    fallbackBody={msg.body}
                                    onCopy={(txt) => {
                                      void navigator.clipboard?.writeText(txt);
                                      showToast({ variant: 'success', title: 'Coordenadas copiadas' });
                                    }}
                                  />
                                )}

                                {msg.messageType === 'STICKER' && (
                                  <ModernStickerCard url={msg.mediaUrl} name={msg.mediaName} />
                                )}

                                {msg.messageType === 'IMAGE' && msg.mediaUrl && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setLightboxImage({
                                        url: msg.mediaUrl!,
                                        name: msg.mediaName ?? 'Imagen',
                                      })
                                    }
                                    className="block rounded-3xl overflow-hidden max-w-[290px] border shadow-sm cursor-zoom-in transition-transform hover:scale-[1.01]"
                                    style={{ borderColor: 'var(--border-subtle)' }}
                                  >
                                    <img
                                      src={msg.mediaUrl}
                                      alt={msg.mediaName ?? 'Imagen'}
                                      className="w-full max-h-72 object-cover block"
                                    />
                                  </button>
                                )}

                                {msg.messageType === 'VIDEO' && (
                                  <ModernVideoCard
                                    url={msg.mediaUrl}
                                    name={msg.mediaName}
                                    size={msg.mediaSize}
                                  />
                                )}

                                {msg.messageType === 'AUDIO' && (
                                  <ModernAudioCard
                                    src={msg.mediaUrl}
                                    name={msg.mediaName}
                                    isAgent={isAgent}
                                  />
                                )}

                                {msg.messageType === 'DOCUMENT' && (
                                  <ModernDocumentCard
                                    url={msg.mediaUrl}
                                    name={msg.mediaName}
                                    mime={msg.mediaMime}
                                    size={msg.mediaSize}
                                  />
                                )}

                                {/* Optional caption bubble ONLY if user typed real text */}
                                {!isAutoFallbackBody(msg) && (
                                  <div
                                    className={`rounded-[20px] px-3.5 py-2 text-[13px] leading-relaxed ${
                                      isAgent ? 'rounded-br-[6px]' : 'rounded-bl-[6px] border'
                                    }`}
                                    style={
                                      isAgent
                                        ? {
                                            backgroundColor: 'var(--brand-primary)',
                                            color: 'var(--brand-primary-foreground)',
                                            boxShadow: 'var(--md3-elevation-1)',
                                          }
                                        : {
                                            backgroundColor: 'var(--bg-surface)',
                                            borderColor: 'var(--border-subtle)',
                                            color: 'var(--text-primary)',
                                            boxShadow: 'var(--md3-elevation-1)',
                                          }
                                    }
                                  >
                                    <div className="whitespace-pre-wrap break-words">{msg.body}</div>
                                  </div>
                                )}

                                {/* Timestamp + check outside bubble */}
                                <div
                                  className="text-[10px] px-1 flex items-center gap-1"
                                  style={{ color: 'var(--text-muted)' }}
                                >
                                  <span>{formatMessageTime(msg.createdAt)}</span>
                                  {isAgent &&
                                    (msg.isRead ? (
                                      <CheckCheck className="w-3 h-3" style={{ color: 'var(--brand-accent)' }} />
                                    ) : (
                                      <Check className="w-3 h-3" />
                                    ))}
                                </div>
                              </div>
                            ) : (
                              /* Styled Text Bubble (follows Configuración → Estilos de chat) */
                              <div
                                onContextMenu={(e) => openMsgContextMenu(e, msg)}
                                className={`px-4 py-2.5 text-[13px] leading-relaxed cursor-context-menu transition-all duration-150 ${getChatRadiusClass(chatStyle.radius, isAgent)}`}
                                style={getChatBubbleStyle(chatStyle, isAgent, isDark)}
                              >
                                {msg.forwardedFrom && (
                                  <div className="text-[10px] opacity-75 italic mb-1 inline-flex items-center gap-1">
                                    <Forward className="w-3 h-3" />
                                    Reenviado de {msg.forwardedFrom}
                                  </div>
                                )}

                                {msg.replyToBody && (
                                  <div
                                    className="rounded-xl px-2.5 py-1.5 mb-2 text-[11px] border-l-2"
                                    style={
                                      isAgent
                                        ? {
                                            backgroundColor: 'rgba(255,255,255,0.14)',
                                            borderColor: 'rgba(255,255,255,0.6)',
                                          }
                                        : {
                                            backgroundColor: 'var(--bg-canvas)',
                                            borderColor: 'var(--brand-accent)',
                                          }
                                    }
                                  >
                                    <div className="font-semibold text-[10px] opacity-85">
                                      {msg.replyToSender ?? 'Mensaje'}
                                    </div>
                                    <div className="truncate opacity-80">{msg.replyToBody}</div>
                                  </div>
                                )}

                                <InteractiveReplyBadge
                                  reply={msg.metadata?.interactiveReply}
                                  isAgent={isAgent}
                                />

                                <div className="whitespace-pre-wrap break-words">{msg.body}</div>

                                <div
                                  className={`text-[10px] mt-1 flex items-center gap-1 opacity-70 ${
                                    isAgent ? 'justify-end' : 'justify-start'
                                  }`}
                                >
                                  {msg.editedAt && <span>editado ·</span>}
                                  <span>{formatMessageTime(msg.createdAt)}</span>
                                  {isAgent &&
                                    (msg.isRead ? (
                                      <CheckCheck className="w-3 h-3" />
                                    ) : (
                                      <Check className="w-3 h-3" />
                                    ))}
                                </div>
                              </div>
                            )}

                            {/* MD3 Hover menu trigger */}
                            <button
                              type="button"
                              title="Opciones del mensaje"
                              onClick={(e) => openMsgContextMenu(e, msg)}
                              className="w-7 h-7 rounded-full border inline-flex items-center justify-center opacity-0 group-hover:opacity-90 hover:!opacity-100 cursor-pointer shrink-0 transition-all duration-150 active:scale-90"
                              style={{
                                borderColor: 'var(--border-subtle)',
                                backgroundColor: 'var(--bg-surface)',
                                color: 'var(--text-muted)',
                                boxShadow: 'var(--md3-elevation-1)',
                              }}
                            >
                              <MoreVertical className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          {/* Interactive Buttons / List / CTA / Template Addon */}
                          <InteractiveMessageAddon
                            interactive={msg.metadata?.interactive}
                            isAgent={isAgent}
                          />

                          {msg.metadata?.delivery?.status === 'failed' && (
                            <div
                              className={`mt-1 max-w-[320px] rounded-2xl border px-2.5 py-1.5 text-[10.5px] leading-snug ${
                                isAgent ? 'self-end text-right' : 'self-start'
                              }`}
                              style={{
                                borderColor: 'color-mix(in srgb, var(--brand-danger) 35%, transparent)',
                                backgroundColor: 'var(--md3-danger-container)',
                                color: 'var(--brand-danger)',
                              }}
                              title={msg.metadata.delivery.error ?? undefined}
                            >
                              <span className="font-semibold">No entregado a WhatsApp.</span>{' '}
                              {msg.metadata.delivery.error}
                            </div>
                          )}

                          {/* Reaction Chips */}
                          {reactionEntries.length > 0 && (
                            <div
                              className={`flex flex-wrap gap-1 mt-1 px-1 ${
                                isAgent ? 'justify-end' : 'justify-start'
                              }`}
                            >
                              {reactionEntries.map(([emoji, users]) => {
                                const reactedByMe = Boolean(user && users.includes(user.id));
                                return (
                                  <button
                                    key={emoji}
                                    type="button"
                                    onClick={() => void handleReact(msg, emoji)}
                                    className="px-1.5 py-0.5 rounded-full text-[11px] border inline-flex items-center gap-1 cursor-pointer transition-colors"
                                    style={{
                                      borderColor: reactedByMe
                                        ? 'var(--brand-accent)'
                                        : 'var(--border-subtle)',
                                      backgroundColor: reactedByMe
                                        ? 'var(--md3-accent-container)'
                                        : 'var(--bg-surface)',
                                    }}
                                  >
                                    <span>{emoji}</span>
                                    <span className="text-[10px] font-semibold">{users.length}</span>
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </div>
                      </div>
                    );
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Floating Composer Card (pinned to bottom on mobile with safe-area padding) */}
              {canCreate && (
                <div
                  className="p-2.5 sm:p-4 pt-1.5 lg:pt-0 shrink-0 relative"
                  style={{
                    paddingBottom: 'max(0.65rem, env(safe-area-inset-bottom, 0px))',
                  }}
                >
                  {/* Hidden File Inputs */}
                  <input
                    ref={imageInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      handleFilePicked('IMAGE', e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                  <input
                    ref={videoInputRef}
                    type="file"
                    accept="video/*"
                    className="hidden"
                    onChange={(e) => {
                      handleFilePicked('VIDEO', e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                  <input
                    ref={docInputRef}
                    type="file"
                    accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,.zip,.rar"
                    className="hidden"
                    onChange={(e) => {
                      handleFilePicked('DOCUMENT', e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />

                  {botEnabled && !activeConversation.botPausedBy ? (
                    /* CHATBOT ACTIVE LOCK BAR */
                    <div
                      className="rounded-3xl border px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm"
                      style={{
                        borderColor: 'color-mix(in srgb, var(--brand-accent) 32%, transparent)',
                        backgroundColor: 'var(--bg-surface)',
                      }}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className="w-9 h-9 rounded-full flex items-center justify-center shrink-0"
                          style={{
                            backgroundColor: 'var(--md3-accent-container)',
                            color: 'var(--brand-accent)',
                          }}
                        >
                          <Bot className="w-4.5 h-4.5" />
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold truncate">
                            {botName} está atendiendo este chat
                          </div>
                          <div className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                            Toma el control para responder manualmente.
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          void updateConvMeta(
                            activeConversation.id,
                            { botPausedBy: user?.fullName ?? 'Agente' },
                            'Has tomado el control del chat',
                          )
                        }
                        className="h-9 px-4 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-all active:scale-95 hover:opacity-90 shrink-0"
                        style={{
                          backgroundColor: 'var(--brand-primary)',
                          color: 'var(--brand-primary-foreground)',
                        }}
                      >
                        <Bot className="w-3.5 h-3.5" />
                        <span>Tomar control</span>
                      </button>
                    </div>
                  ) : isRecording ? (
                    /* MODERN AUDIO RECORDER CARD */
                    <div
                      className="rounded-3xl border px-4 py-3.5 flex items-center justify-between gap-3 shadow-md"
                      style={{
                        borderColor: 'color-mix(in srgb, #ef4444 40%, transparent)',
                        backgroundColor: 'var(--bg-surface)',
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => stopRecording(true)}
                        title="Cancelar grabación"
                        className="w-10 h-10 rounded-full inline-flex items-center justify-center cursor-pointer transition-all active:scale-90 shrink-0"
                        style={{
                          backgroundColor: 'var(--md3-danger-container)',
                          color: 'var(--brand-danger)',
                        }}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>

                      <div className="flex-1 flex items-center gap-3 min-w-0">
                        <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse shrink-0" />
                        <span className="text-sm font-mono font-semibold tabular-nums shrink-0">
                          {formatTimer(recordingSeconds)}
                        </span>
                        {/* Animated waveform bars */}
                        <div className="flex items-center gap-1 flex-1 h-7 overflow-hidden">
                          {Array.from({ length: 24 }).map((_, i) => (
                            <span
                              key={i}
                              className="w-1 rounded-full animate-pulse shrink-0"
                              style={{
                                height: `${28 + ((i * 19 + recordingSeconds * 13) % 72)}%`,
                                backgroundColor: 'var(--brand-accent)',
                                opacity: 0.75,
                                animationDelay: `${(i % 6) * 80}ms`,
                              }}
                            />
                          ))}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => stopRecording(false)}
                        title="Enviar nota de voz"
                        className="h-10 px-4 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-all active:scale-95 shrink-0"
                        style={{
                          backgroundColor: 'var(--brand-primary)',
                          color: 'var(--brand-primary-foreground)',
                        }}
                      >
                        <span>Enviar audio</span>
                        <Send className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <form
                      onSubmit={(e) => void handleSend(e)}
                      className="rounded-3xl border overflow-hidden shadow-sm relative"
                      style={{
                        borderColor: 'var(--border-subtle)',
                        backgroundColor: 'var(--bg-surface)',
                      }}
                    >
                      {/* Reply / Edit Context Bar */}
                      {(replyingTo || editingMsg) && (
                        <div
                          className="px-4 py-2 border-b flex items-center justify-between gap-2 text-[11px]"
                          style={{
                            borderColor: 'var(--border-subtle)',
                            backgroundColor: 'color-mix(in srgb, var(--brand-accent) 8%, var(--bg-canvas))',
                          }}
                        >
                          <div className="min-w-0 truncate flex items-center gap-1.5">
                            {editingMsg ? (
                              <Pencil className="w-3 h-3 shrink-0" style={{ color: 'var(--brand-accent)' }} />
                            ) : (
                              <Reply className="w-3 h-3 shrink-0" style={{ color: 'var(--brand-accent)' }} />
                            )}
                            <span className="font-semibold" style={{ color: 'var(--brand-accent)' }}>
                              {editingMsg
                                ? 'Editando mensaje:'
                                : `Respondiendo a ${replyingTo?.senderName}:`}
                            </span>
                            <span className="truncate opacity-80">
                              {editingMsg ? editingMsg.body : replyingTo?.body}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setReplyingTo(null);
                              setEditingMsg(null);
                              setDraft('');
                            }}
                            className="p-0.5 cursor-pointer opacity-70 hover:opacity-100"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}

                      {/* Pending Attachment Preview */}
                      {attachment && (
                        <div
                          className="px-4 py-2.5 border-b flex items-center justify-between gap-3"
                          style={{
                            borderColor: 'var(--border-subtle)',
                            backgroundColor: 'var(--bg-canvas)',
                          }}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            {attachment.type === 'IMAGE' ? (
                              <img
                                src={attachment.dataUrl}
                                alt={attachment.name}
                                className="w-10 h-10 rounded-xl object-cover shrink-0 border"
                                style={{ borderColor: 'var(--border-subtle)' }}
                              />
                            ) : attachment.type === 'VIDEO' ? (
                              <span
                                className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                                style={{ backgroundColor: 'var(--md3-accent-container)', color: 'var(--brand-accent)' }}
                              >
                                <Film className="w-4 h-4" />
                              </span>
                            ) : (
                              <span
                                className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                                style={{ backgroundColor: 'var(--md3-accent-container)', color: 'var(--brand-accent)' }}
                              >
                                <FileText className="w-4 h-4" />
                              </span>
                            )}
                            <div className="min-w-0">
                              <div className="text-xs font-semibold truncate">{attachment.name}</div>
                              <div className="text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
                                {attachment.type === 'IMAGE'
                                  ? 'Imagen'
                                  : attachment.type === 'VIDEO'
                                    ? 'Video'
                                    : 'Documento'}{' '}
                                · {formatBytes(attachment.size)}
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setAttachment(null)}
                            className="w-7 h-7 rounded-full border inline-flex items-center justify-center cursor-pointer shrink-0"
                            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}

                      {/* Stickers Picker Popover */}
                      {stickerOpen && (
                        <StickerPickerPopover
                          onSendSticker={(url, name, mime, size) =>
                            void handleSendSticker(url, name, mime, size)
                          }
                          onClose={() => setStickerOpen(false)}
                        />
                      )}

                      {/* Full Emoji Picker Popover */}
                      {emojiOpen && (
                        <EmojiPickerPopover
                          onSelect={(emoji) => {
                            setDraft((prev) => prev + emoji);
                            composerRef.current?.focus();
                          }}
                          onClose={() => setEmojiOpen(false)}
                        />
                      )}

                      {/* Attachment Options Mini Bar */}
                      {attachMenuOpen && (
                        <div
                          className="px-3 py-2 border-b flex items-center gap-2 flex-wrap"
                          style={{
                            borderColor: 'var(--border-subtle)',
                            backgroundColor: 'var(--bg-canvas)',
                          }}
                        >
                          <button
                            type="button"
                            onClick={() => imageInputRef.current?.click()}
                            className="h-8 px-3 rounded-full border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer hover:border-[var(--brand-accent)] transition-colors"
                            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
                          >
                            <ImageIcon className="w-3.5 h-3.5" style={{ color: '#059669' }} />
                            <span>Imagen</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => videoInputRef.current?.click()}
                            className="h-8 px-3 rounded-full border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer hover:border-[var(--brand-accent)] transition-colors"
                            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
                          >
                            <Film className="w-3.5 h-3.5" style={{ color: '#0070F3' }} />
                            <span>Video</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => docInputRef.current?.click()}
                            className="h-8 px-3 rounded-full border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer hover:border-[var(--brand-accent)] transition-colors"
                            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
                          >
                            <FileText className="w-3.5 h-3.5" style={{ color: '#D97706' }} />
                            <span>Documento</span>
                          </button>
                        </div>
                      )}

                      {/* Quick Replies Floating Popup */}
                      {qrPickerOpen && (
                        <div
                          className="border-b p-2 max-h-56 overflow-y-auto space-y-1"
                          style={{
                            borderColor: 'var(--border-subtle)',
                            backgroundColor: 'var(--bg-canvas)',
                          }}
                        >
                          <div className="px-2 py-1 flex items-center justify-between gap-2">
                            <span
                              className="text-[10.5px] font-semibold uppercase tracking-wider inline-flex items-center gap-1"
                              style={{ color: 'var(--brand-accent)' }}
                            >
                              <Zap className="w-3 h-3" />
                              Respuestas rápidas
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setQrPickerOpen(false);
                                setQrManagerOpen(true);
                              }}
                              className="text-[10.5px] font-semibold inline-flex items-center gap-1 cursor-pointer hover:underline"
                              style={{ color: 'var(--brand-accent)' }}
                            >
                              <Settings2 className="w-3 h-3" />
                              Gestionar
                            </button>
                          </div>
                          {quickReplies.length === 0 ? (
                            <p className="text-[11px] px-2 py-3 text-center" style={{ color: 'var(--text-muted)' }}>
                              Sin respuestas rápidas creadas.
                            </p>
                          ) : (
                            quickReplies.map((qr) => (
                              <button
                                key={qr.id}
                                type="button"
                                onClick={() => applyQuickReply(qr)}
                                className="w-full text-left px-3 py-2 rounded-xl hover:bg-[var(--bg-surface)] transition-colors cursor-pointer space-y-0.5"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-xs font-semibold truncate">{qr.title}</span>
                                  <span
                                    className="text-[10px] font-mono px-1.5 py-0.5 rounded-full shrink-0"
                                    style={{
                                      backgroundColor: 'var(--md3-accent-container)',
                                      color: 'var(--brand-accent)',
                                    }}
                                  >
                                    {qr.shortcut}
                                  </span>
                                </div>
                                <p className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                                  {qr.body}
                                </p>
                              </button>
                            ))
                          )}
                        </div>
                      )}

                      <textarea
                        ref={composerRef}
                        rows={2}
                        value={draft}
                        onChange={(e) => {
                          const val = e.target.value;
                          setDraft(val);
                          if (val === '/') setQrPickerOpen(true);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault();
                            void handleSend();
                          }
                        }}
                        placeholder={
                          editingMsg
                            ? 'Edita el mensaje...'
                            : 'Escribe tu respuesta aquí... (usa / para respuestas rápidas)'
                        }
                        className="w-full px-4 py-2.5 text-xs outline-none resize-none bg-transparent"
                        style={{ color: 'var(--text-primary)' }}
                      />

                      <div
                        className="px-3 py-2 border-t flex items-center justify-between gap-2"
                        style={{ borderColor: 'var(--border-subtle)' }}
                      >
                        <div className="flex items-center gap-1 min-w-0 flex-wrap">
                          <button
                            type="button"
                            title="Emoticones"
                            onClick={() => {
                              setEmojiOpen((v) => !v);
                              setStickerOpen(false);
                              setAttachMenuOpen(false);
                              setQrPickerOpen(false);
                            }}
                            className="w-8 h-8 rounded-full border inline-flex items-center justify-center cursor-pointer transition-all active:scale-90 shrink-0"
                            style={{
                              borderColor: emojiOpen ? 'var(--brand-accent)' : 'var(--border-subtle)',
                              backgroundColor: emojiOpen
                                ? 'var(--md3-accent-container)'
                                : 'var(--bg-canvas)',
                              color: emojiOpen ? 'var(--brand-accent)' : 'var(--text-muted)',
                            }}
                          >
                            <Smile className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            title="Stickers"
                            onClick={() => {
                              setStickerOpen((v) => !v);
                              setEmojiOpen(false);
                              setAttachMenuOpen(false);
                              setQrPickerOpen(false);
                            }}
                            className="w-8 h-8 rounded-full border inline-flex items-center justify-center cursor-pointer transition-all active:scale-90 shrink-0"
                            style={{
                              borderColor: stickerOpen ? 'var(--brand-accent)' : 'var(--border-subtle)',
                              backgroundColor: stickerOpen
                                ? 'var(--md3-accent-container)'
                                : 'var(--bg-canvas)',
                              color: stickerOpen ? 'var(--brand-accent)' : 'var(--text-muted)',
                            }}
                          >
                            <Sticker className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            title="Adjuntar imagen, video o documento"
                            onClick={() => {
                              setAttachMenuOpen((v) => !v);
                              setEmojiOpen(false);
                              setStickerOpen(false);
                              setQrPickerOpen(false);
                            }}
                            className="w-8 h-8 rounded-full border inline-flex items-center justify-center cursor-pointer transition-all active:scale-90 shrink-0"
                            style={{
                              borderColor: attachMenuOpen ? 'var(--brand-accent)' : 'var(--border-subtle)',
                              backgroundColor: attachMenuOpen
                                ? 'var(--md3-accent-container)'
                                : 'var(--bg-canvas)',
                              color: attachMenuOpen ? 'var(--brand-accent)' : 'var(--text-muted)',
                            }}
                          >
                            <Paperclip className="w-4 h-4" />
                          </button>
                          {aiEnabled && (
                            <button
                              type="button"
                              onClick={() => void handleSuggestAi()}
                              disabled={aiSuggesting}
                              title="Sugerir respuesta con Gemini AI"
                              className="h-8 px-2.5 rounded-full border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-all active:scale-95 shrink-0 disabled:opacity-50"
                              style={{
                                borderColor: 'color-mix(in srgb, #7C3AED 35%, transparent)',
                                backgroundColor: 'color-mix(in srgb, #7C3AED 12%, transparent)',
                                color: '#7C3AED',
                              }}
                            >
                              {aiSuggesting ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Sparkles className="w-3.5 h-3.5" />
                              )}
                              <span className="hidden sm:inline">
                                {aiSuggesting ? 'Generando...' : 'IA'}
                              </span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setQrPickerOpen((v) => !v);
                              setEmojiOpen(false);
                              setAttachMenuOpen(false);
                            }}
                            className="h-8 px-2.5 rounded-full border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-all active:scale-95 shrink-0"
                            style={{
                              borderColor: qrPickerOpen ? 'var(--brand-accent)' : 'var(--border-subtle)',
                              backgroundColor: qrPickerOpen
                                ? 'var(--md3-accent-container)'
                                : 'var(--bg-canvas)',
                              color: qrPickerOpen ? 'var(--brand-accent)' : 'var(--text-primary)',
                            }}
                          >
                            <Zap className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">Respuestas rápidas</span>
                          </button>
                          <button
                            type="button"
                            title="Gestionar respuestas rápidas"
                            onClick={() => setQrManagerOpen(true)}
                            className="w-8 h-8 rounded-full border inline-flex items-center justify-center cursor-pointer transition-all active:scale-90 hover:border-[var(--border-strong)] shrink-0"
                            style={{
                              borderColor: 'var(--border-subtle)',
                              backgroundColor: 'var(--bg-canvas)',
                              color: 'var(--text-muted)',
                            }}
                          >
                            <Settings2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        {/* Dynamic Send / Voice Mic Morph Button */}
                        {draft.trim().length > 0 || attachment || editingMsg ? (
                          <button
                            type="submit"
                            disabled={sending}
                            className="h-9 px-4 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 transition-all active:scale-95 hover:opacity-90 shrink-0"
                            style={{
                              backgroundColor: 'var(--brand-primary)',
                              color: 'var(--brand-primary-foreground)',
                            }}
                          >
                            <span>{editingMsg ? 'Guardar' : 'Enviar'}</span>
                            <Send className="w-3.5 h-3.5" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void startRecording()}
                            title="Grabar nota de voz"
                            aria-label="Grabar nota de voz"
                            className="w-9 h-9 rounded-full inline-flex items-center justify-center cursor-pointer transition-all active:scale-90 hover:opacity-90 shrink-0"
                            style={{
                              backgroundColor: 'var(--brand-primary)',
                              color: 'var(--brand-primary-foreground)',
                            }}
                          >
                            <Mic className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </form>
                  )}
                </div>
              )}
            </>
          )}
        </section>

        {/* Mobile / Tablet Backdrop for Details Drawer */}
        {activeConversation && mobileDetailsOpen && (
          <div
            onClick={() => setMobileDetailsOpen(false)}
            className="xl:hidden fixed inset-0 z-[55] bg-black/45 backdrop-blur-[2px]"
          />
        )}

        {/* Column 3: Right Context Sidebar (Desktop inline + Mobile slide-over drawer) */}
        {activeConversation && (showDetails || mobileDetailsOpen) && (
          <aside
            className={`${
              mobileDetailsOpen
                ? 'flex fixed inset-y-0 right-0 z-[60] w-[min(340px,90vw)] h-[100dvh] shadow-2xl xl:static xl:z-auto xl:w-auto xl:h-auto xl:shadow-none'
                : 'hidden xl:flex'
            } xl:col-span-3 border-l flex-col min-h-0`}
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
          >
            {/* MD3 3-Tab Segmented Bar + Mobile Close */}
            <div className="p-3 border-b shrink-0 flex items-center gap-2" style={{ borderColor: 'var(--border-subtle)' }}>
              <div
                className="flex-1 grid grid-cols-3 gap-1 p-1 rounded-full border"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-canvas)',
                }}
              >
                {(
                  [
                    { id: 'profile', label: 'Perfil', icon: User },
                    { id: 'diagnostics', label: 'Diagnóstico', icon: Activity },
                    { id: 'soon', label: 'Próx.', icon: Sparkles },
                  ] as const
                ).map((t) => {
                  const active = rightTab === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setRightTab(t.id)}
                      className="h-8 px-2 rounded-full text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer transition-all duration-150 active:scale-95"
                      style={{
                        backgroundColor: active ? 'var(--md3-accent-container)' : 'transparent',
                        color: active ? 'var(--brand-accent)' : 'var(--text-muted)',
                        boxShadow: active ? 'var(--md3-elevation-1)' : undefined,
                      }}
                    >
                      <t.icon className="w-3 h-3 shrink-0" />
                      <span className="truncate">{t.label}</span>
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => setMobileDetailsOpen(false)}
                aria-label="Cerrar detalles"
                className="xl:hidden w-8 h-8 rounded-full border inline-flex items-center justify-center shrink-0 cursor-pointer active:scale-90"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-canvas)',
                }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3.5 space-y-3.5">
              {/* TAB 1: PERFIL */}
              {rightTab === 'profile' && (
                <>
                  {/* Contact Card */}
                  <div
                    className="rounded-3xl border p-4 flex items-center gap-3"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-canvas)',
                    }}
                  >
                    <div
                      className="w-11 h-11 rounded-2xl flex items-center justify-center text-xs font-bold text-white shrink-0 shadow-sm"
                      style={{
                        backgroundColor: getAvatarTone(
                          activeConversation.id + activeConversation.contactName,
                        ),
                      }}
                    >
                      {getInitials(activeConversation.contactName)}
                    </div>
                    <div className="min-w-0">
                      <div className="text-[13px] font-semibold truncate">
                        {activeConversation.contactName}
                      </div>
                      <div className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                        {activeConversation.contactEmail ||
                          activeConversation.contactPhone ||
                          'Sin contacto'}
                      </div>
                    </div>
                  </div>

                  {/* Status Dropdown (Desplegable MD3) */}
                  <div
                    className="rounded-3xl border p-4 space-y-2.5"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-canvas)',
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="text-[10.5px] font-semibold uppercase tracking-wider"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        Estado
                      </span>
                      {renderStatusBadge(
                        STATUS_META[activeConversation.status].label,
                        STATUS_META[activeConversation.status].color,
                        true,
                      )}
                    </div>
                    {canUpdate && (
                      <div className="relative">
                        <select
                          value={activeConversation.status}
                          onChange={(e) => {
                            const next = e.target.value as ConversationStatus;
                            void updateConvMeta(
                              activeConversation.id,
                              { status: next },
                              `Estado: ${STATUS_META[next].label}`,
                            );
                          }}
                          className="w-full h-10 rounded-full border pl-4 pr-9 text-xs font-semibold outline-none appearance-none cursor-pointer transition-colors"
                          style={{
                            borderColor: 'var(--border-subtle)',
                            backgroundColor: 'var(--bg-surface)',
                            color: 'var(--text-primary)',
                          }}
                        >
                          <option value="OPEN">{badges.OPEN.label}</option>
                          <option value="PENDING">{badges.PENDING.label}</option>
                          <option value="RESOLVED">{badges.RESOLVED.label}</option>
                        </select>
                        <ChevronDown
                          className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none opacity-60"
                        />
                      </div>
                    )}
                  </div>

                  {/* Thread Details */}
                  <div
                    className="rounded-3xl border p-4 space-y-2.5 text-xs"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-canvas)',
                    }}
                  >
                    <div
                      className="text-[10.5px] font-semibold uppercase tracking-wider"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      Detalles del hilo
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span style={{ color: 'var(--text-muted)' }}>Canal</span>
                      <span className="font-semibold inline-flex items-center gap-1">
                        {(() => {
                          const Icon = CHANNEL_META[activeConversation.channel].icon;
                          return (
                            <>
                              <Icon
                                className="w-3.5 h-3.5"
                                style={{ color: CHANNEL_META[activeConversation.channel].color }}
                              />
                              {CHANNEL_META[activeConversation.channel].label}
                            </>
                          );
                        })()}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span style={{ color: 'var(--text-muted)' }}>Última actividad</span>
                      <span className="font-medium text-[11px]">
                        {formatRowTime(activeConversation.lastMessageAt)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span style={{ color: 'var(--text-muted)' }}>Mensajes fijados</span>
                      <span
                        className="px-2 py-0.5 rounded-full text-[10px] font-semibold"
                        style={{
                          backgroundColor: 'var(--md3-accent-container)',
                          color: 'var(--brand-accent)',
                        }}
                      >
                        {pinnedMessages.length}
                      </span>
                    </div>
                  </div>

                  {/* Attached Acta & Contract Cards (replacing Acciones rápidas) */}
                  {linkedCustomer ? (
                    <div
                      className="rounded-3xl border p-3.5"
                      style={{
                        borderColor: 'var(--border-subtle)',
                        backgroundColor: 'var(--bg-surface)',
                      }}
                    >
                      <CustomerDocumentsSection customer={linkedCustomer} />
                    </div>
                  ) : (
                    <div
                      className="rounded-3xl border p-4 text-center space-y-1.5 text-xs"
                      style={{
                        borderColor: 'var(--border-subtle)',
                        backgroundColor: 'var(--bg-canvas)',
                        color: 'var(--text-muted)',
                      }}
                    >
                      <p className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                        Sin cliente vinculado
                      </p>
                      <p className="text-[11px]">
                        Vincula este chat a un cliente para ver su contrato y acta de instalación aquí.
                      </p>
                    </div>
                  )}
                </>
              )}

              {/* TAB 2: DIAGNÓSTICO (OLT & MikroTik) */}
              {rightTab === 'diagnostics' && (
                <div className="space-y-3">
                  <div
                    className="rounded-3xl border p-4 space-y-3"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-canvas)',
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-2 text-xs font-semibold">
                        <span
                          className="w-8 h-8 rounded-xl flex items-center justify-center"
                          style={{
                            backgroundColor: 'var(--md3-accent-container)',
                            color: 'var(--brand-accent)',
                          }}
                        >
                          <Wifi className="w-4 h-4" />
                        </span>
                        OLT / Fibra Óptica
                      </span>
                      <span
                        className="px-2 py-0.5 rounded-full text-[10px] font-semibold"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          color: 'var(--text-muted)',
                        }}
                      >
                        Próximamente
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-[11px]">
                      <div
                        className="rounded-2xl p-2.5 border"
                        style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
                      >
                        <div style={{ color: 'var(--text-muted)' }}>Potencia Rx</div>
                        <div className="font-mono font-semibold mt-0.5">— dBm</div>
                      </div>
                      <div
                        className="rounded-2xl p-2.5 border"
                        style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
                      >
                        <div style={{ color: 'var(--text-muted)' }}>Estado ONU</div>
                        <div className="font-semibold mt-0.5">Sin conexión</div>
                      </div>
                    </div>
                  </div>

                  <div
                    className="rounded-3xl border p-4 space-y-3"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-canvas)',
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-2 text-xs font-semibold">
                        <span
                          className="w-8 h-8 rounded-xl flex items-center justify-center"
                          style={{
                            backgroundColor: 'color-mix(in srgb, #10b981 14%, transparent)',
                            color: '#059669',
                          }}
                        >
                          <Router className="w-4 h-4" />
                        </span>
                        MikroTik / Router
                      </span>
                      <span
                        className="px-2 py-0.5 rounded-full text-[10px] font-semibold"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          color: 'var(--text-muted)',
                        }}
                      >
                        Próximamente
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-[11px]">
                      <div
                        className="rounded-2xl p-2.5 border"
                        style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
                      >
                        <div style={{ color: 'var(--text-muted)' }}>Sesión PPPoE</div>
                        <div className="font-semibold mt-0.5">—</div>
                      </div>
                      <div
                        className="rounded-2xl p-2.5 border"
                        style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
                      >
                        <div style={{ color: 'var(--text-muted)' }}>IP asignada</div>
                        <div className="font-mono font-semibold mt-0.5">—</div>
                      </div>
                    </div>
                  </div>

                  <p className="text-[11px] text-center px-2" style={{ color: 'var(--text-muted)' }}>
                    Aquí se mostrarán las métricas en tiempo real al conectar tu OLT y MikroTik desde Conexiones API.
                  </p>
                </div>
              )}

              {/* TAB 3: PRÓXIMAMENTE */}
              {rightTab === 'soon' && (
                <div
                  className="rounded-3xl border p-6 text-center space-y-3"
                  style={{
                    borderColor: 'color-mix(in srgb, var(--brand-accent) 24%, transparent)',
                    backgroundColor: 'color-mix(in srgb, var(--brand-accent) 7%, var(--bg-canvas))',
                  }}
                >
                  <div
                    className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center"
                    style={{
                      backgroundColor: 'var(--md3-accent-container)',
                      color: 'var(--brand-accent)',
                    }}
                  >
                    <Sparkles className="w-6 h-6" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-sm font-semibold">Próximamente</h3>
                    <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                      Estamos preparando automatizaciones, facturación rápida e historial avanzado para este panel.
                    </p>
                  </div>
                </div>
              )}
            </div>
          </aside>
        )}
      </div>

      {/* Right-Click Context Menu: MESSAGE */}
      {msgMenu &&
        createPortal(
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              left: msgMenu.x,
              top: msgMenu.y,
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'color-mix(in srgb, var(--bg-surface) 96%, transparent)',
              boxShadow: 'var(--md3-elevation-3)',
            }}
            className="fixed z-[1100] w-[236px] rounded-3xl border backdrop-blur-xl p-2 space-y-0.5"
          >
            {/* Quick Emoji Reactions Strip */}
            <div
              className="flex items-center justify-between px-1.5 py-1 border-b"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              {QUICK_REACTIONS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => void handleReact(msgMenu.msg, emoji)}
                  className="w-8 h-8 rounded-full hover:bg-[var(--bg-subtle)] text-base flex items-center justify-center cursor-pointer transition-transform hover:scale-125"
                >
                  {emoji}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => startReply(msgMenu.msg)}
              className="w-full px-3 py-2 rounded-xl text-xs font-medium flex items-center gap-2.5 hover:bg-[var(--bg-subtle)] cursor-pointer text-left"
            >
              <Reply className="w-3.5 h-3.5" />
              <span>Responder</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setForwardMsg(msgMenu.msg);
                setForwardTargetId('');
                setMsgMenu(null);
              }}
              className="w-full px-3 py-2 rounded-xl text-xs font-medium flex items-center gap-2.5 hover:bg-[var(--bg-subtle)] cursor-pointer text-left"
            >
              <Forward className="w-3.5 h-3.5" />
              <span>Reenviar</span>
            </button>

            {msgMenu.msg.senderType === 'AGENT' && canUpdate && (
              <button
                type="button"
                onClick={() => startEdit(msgMenu.msg)}
                className="w-full px-3 py-2 rounded-xl text-xs font-medium flex items-center gap-2.5 hover:bg-[var(--bg-subtle)] cursor-pointer text-left"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>Editar</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => void handleCopyMessage(msgMenu.msg)}
              className="w-full px-3 py-2 rounded-xl text-xs font-medium flex items-center gap-2.5 hover:bg-[var(--bg-subtle)] cursor-pointer text-left"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copiar</span>
            </button>

            {canUpdate && (
              <button
                type="button"
                onClick={() => void handlePinMessage(msgMenu.msg)}
                className="w-full px-3 py-2 rounded-xl text-xs font-medium flex items-center gap-2.5 hover:bg-[var(--bg-subtle)] cursor-pointer text-left"
              >
                {msgMenu.msg.isPinned ? (
                  <>
                    <PinOff className="w-3.5 h-3.5" />
                    <span>Desfijar mensaje</span>
                  </>
                ) : (
                  <>
                    <Pin className="w-3.5 h-3.5" />
                    <span>Fijar mensaje</span>
                  </>
                )}
              </button>
            )}

            {canDelete && (
              <button
                type="button"
                onClick={() => void handleDeleteMessage(msgMenu.msg)}
                className="w-full px-3 py-2 rounded-xl text-xs font-medium flex items-center gap-2.5 hover:bg-[color-mix(in_srgb,var(--brand-danger)_10%,transparent)] cursor-pointer text-left"
                style={{ color: 'var(--brand-danger)' }}
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Eliminar</span>
              </button>
            )}
          </div>,
          document.body,
        )}

      {/* Right-Click Context Menu: CHAT / CONVERSATION */}
      {chatMenu &&
        createPortal(
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              left: chatMenu.x,
              top: chatMenu.y,
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'color-mix(in srgb, var(--bg-surface) 96%, transparent)',
              boxShadow: 'var(--md3-elevation-3)',
            }}
            className="fixed z-[1100] w-[220px] rounded-3xl border backdrop-blur-xl p-2 space-y-0.5"
          >
            <button
              type="button"
              onClick={() => {
                const c = chatMenu.conv;
                setChatMenu(null);
                void updateConvMeta(
                  c.id,
                  { isPinned: !c.isPinned },
                  !c.isPinned ? 'Chat fijado' : 'Chat desfijado',
                );
              }}
              className="w-full px-3 py-2 rounded-xl text-xs font-medium flex items-center gap-2.5 hover:bg-[var(--bg-subtle)] cursor-pointer text-left"
            >
              {chatMenu.conv.isPinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
              <span>{chatMenu.conv.isPinned ? 'Desfijar chat' : 'Fijar chat'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                const c = chatMenu.conv;
                setChatMenu(null);
                void updateConvMeta(
                  c.id,
                  { isArchived: !c.isArchived },
                  !c.isArchived ? 'Chat archivado' : 'Chat desarchivado',
                );
              }}
              className="w-full px-3 py-2 rounded-xl text-xs font-medium flex items-center gap-2.5 hover:bg-[var(--bg-subtle)] cursor-pointer text-left"
            >
              {chatMenu.conv.isArchived ? (
                <ArchiveRestore className="w-3.5 h-3.5" />
              ) : (
                <Archive className="w-3.5 h-3.5" />
              )}
              <span>{chatMenu.conv.isArchived ? 'Desarchivar chat' : 'Archivar chat'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                const c = chatMenu.conv;
                setChatMenu(null);
                const nextUnread = c.unreadCount > 0 ? 0 : 1;
                void updateConvMeta(
                  c.id,
                  { unreadCount: nextUnread },
                  nextUnread > 0 ? 'Marcado como no leído' : 'Marcado como leído',
                );
              }}
              className="w-full px-3 py-2 rounded-xl text-xs font-medium flex items-center gap-2.5 hover:bg-[var(--bg-subtle)] cursor-pointer text-left"
            >
              <MailOpen className="w-3.5 h-3.5" />
              <span>{chatMenu.conv.unreadCount > 0 ? 'Marcar como leído' : 'Marcar como no leído'}</span>
            </button>

            {canDelete && (
              <button
                type="button"
                onClick={() => void handleDeleteConversation(chatMenu.conv)}
                className="w-full px-3 py-2 rounded-xl text-xs font-medium flex items-center gap-2.5 hover:bg-[color-mix(in_srgb,var(--brand-danger)_10%,transparent)] cursor-pointer text-left"
                style={{ color: 'var(--brand-danger)' }}
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Eliminar chat</span>
              </button>
            )}
          </div>,
          document.body,
        )}

      {/* Fullscreen Image Lightbox Viewer */}
      {lightboxImage &&
        createPortal(
          <div
            className="fixed inset-0 z-[1200] bg-black/85 backdrop-blur-md flex flex-col items-center justify-center p-4"
            onClick={() => setLightboxImage(null)}
          >
            <div
              className="w-full max-w-5xl flex items-center justify-between gap-3 mb-3 text-white"
              onClick={(e) => e.stopPropagation()}
            >
              <span className="text-xs sm:text-sm font-medium truncate opacity-90">
                {lightboxImage.name}
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={lightboxImage.url}
                  download={lightboxImage.name}
                  className="h-9 px-3.5 rounded-full bg-white/15 hover:bg-white/25 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Descargar</span>
                </a>
                <button
                  type="button"
                  onClick={() => setLightboxImage(null)}
                  aria-label="Cerrar visor"
                  className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 inline-flex items-center justify-center cursor-pointer transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <img
              src={lightboxImage.url}
              alt={lightboxImage.name}
              onClick={(e) => e.stopPropagation()}
              className="max-w-full max-h-[82vh] rounded-2xl object-contain shadow-2xl"
            />
          </div>,
          document.body,
        )}

      {/* Quick Replies Manager Modal */}
      <GlobalContentModal
        open={qrManagerOpen}
        onClose={() => {
          setQrManagerOpen(false);
          setQrEditingId(null);
          setQrForm({ shortcut: '', title: '', body: '' });
        }}
        title="Gestor de respuestas rápidas"
      >
        <div className="space-y-4">
          <form
            onSubmit={handleSaveQuickReply}
            className="rounded-2xl border p-3.5 space-y-3"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <GlobalInputField
                label="Título"
                placeholder="Ej. Saludo inicial"
                value={qrForm.title}
                onChange={(v) => setQrForm((p) => ({ ...p, title: v }))}
                required
              />
              <GlobalInputField
                label="Atajo"
                placeholder="/saludo"
                value={qrForm.shortcut}
                onChange={(v) => setQrForm((p) => ({ ...p, shortcut: v }))}
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium block">
                Texto (usa <code className="font-mono text-[11px]">{'{{nombre}}'}</code> para personalizar)
              </label>
              <textarea
                rows={2}
                required
                value={qrForm.body}
                onChange={(e) => setQrForm((p) => ({ ...p, body: e.target.value }))}
                placeholder="Escribe la respuesta rápida..."
                className="w-full rounded-xl border px-3 py-2 text-xs outline-none resize-y"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>
            <div className="flex items-center justify-end gap-2">
              {qrEditingId && (
                <button
                  type="button"
                  onClick={() => {
                    setQrEditingId(null);
                    setQrForm({ shortcut: '', title: '', body: '' });
                  }}
                  className="h-8 px-3 rounded-full border text-xs font-medium cursor-pointer"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  Cancelar edición
                </button>
              )}
              <button
                type="submit"
                className="h-8 px-4 rounded-full text-xs font-semibold cursor-pointer"
                style={{
                  backgroundColor: 'var(--brand-primary)',
                  color: 'var(--brand-primary-foreground)',
                }}
              >
                {qrEditingId ? 'Actualizar' : 'Agregar'}
              </button>
            </div>
          </form>

          <div className="space-y-2 max-h-60 overflow-y-auto">
            {quickReplies.map((qr) => (
              <div
                key={qr.id}
                className="rounded-2xl border p-3 flex items-start justify-between gap-2.5"
                style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold truncate">{qr.title}</span>
                    <span
                      className="text-[10px] font-mono px-1.5 py-0.5 rounded-full"
                      style={{
                        backgroundColor: 'var(--md3-accent-container)',
                        color: 'var(--brand-accent)',
                      }}
                    >
                      {qr.shortcut}
                    </span>
                  </div>
                  <p className="text-[11px] line-clamp-2" style={{ color: 'var(--text-muted)' }}>
                    {qr.body}
                  </p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    title="Editar"
                    onClick={() => {
                      setQrEditingId(qr.id);
                      setQrForm({ shortcut: qr.shortcut, title: qr.title, body: qr.body });
                    }}
                    className="w-7 h-7 rounded-full border inline-flex items-center justify-center cursor-pointer"
                    style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
                  >
                    <Pencil className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    title="Eliminar"
                    onClick={() =>
                      setQuickReplies((prev) => prev.filter((item) => item.id !== qr.id))
                    }
                    className="w-7 h-7 rounded-full border inline-flex items-center justify-center cursor-pointer"
                    style={{
                      borderColor: 'color-mix(in srgb, var(--brand-danger) 25%, transparent)',
                      backgroundColor: 'var(--bg-surface)',
                      color: 'var(--brand-danger)',
                    }}
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="flex justify-between pt-1">
            <button
              type="button"
              onClick={() => {
                setQuickReplies(DEFAULT_QUICK_REPLIES);
                showToast({ variant: 'info', title: 'Respuestas rápidas restablecidas' });
              }}
              className="h-9 px-4 rounded-full border text-xs font-medium cursor-pointer"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              Restablecer
            </button>
            <button
              type="button"
              onClick={() => setQrManagerOpen(false)}
              className="h-9 px-5 rounded-full text-xs font-semibold cursor-pointer"
              style={{
                backgroundColor: 'var(--brand-primary)',
                color: 'var(--brand-primary-foreground)',
              }}
            >
              Listo
            </button>
          </div>
        </div>
      </GlobalContentModal>

      {/* Badge Manager Modal */}
      <GlobalContentModal
        open={badgeModalOpen}
        onClose={() => setBadgeModalOpen(false)}
        title="Administrador de badges"
      >
        <div className="space-y-4">
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Personaliza el nombre y el color de los badges de estado de tu bandeja de mensajes.
          </p>

          <div className="space-y-3">
            {(['OPEN', 'PENDING', 'RESOLVED'] as ConversationStatus[]).map((st) => {
              const item = badges[st];
              return (
                <div
                  key={st}
                  className="rounded-2xl border p-3.5 space-y-3"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-canvas)',
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                      {st}
                    </span>
                    {renderStatusBadge(item.label || DEFAULT_STATUS_BADGES[st].label, item.color)}
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={item.label}
                      onChange={(e) =>
                        setBadges((prev) => ({
                          ...prev,
                          [st]: { ...prev[st], label: e.target.value },
                        }))
                      }
                      className="flex-1 h-9 rounded-full border px-3.5 text-xs font-medium outline-none"
                      style={{
                        borderColor: 'var(--border-subtle)',
                        backgroundColor: 'var(--bg-surface)',
                        color: 'var(--text-primary)',
                      }}
                    />
                    <input
                      type="color"
                      value={item.color}
                      onChange={(e) =>
                        setBadges((prev) => ({
                          ...prev,
                          [st]: { ...prev[st], color: e.target.value },
                        }))
                      }
                      className="w-9 h-9 rounded-full border cursor-pointer p-0.5 shrink-0"
                      style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
                    />
                  </div>

                  <div className="flex items-center gap-1.5 flex-wrap">
                    {BADGE_PRESET_COLORS.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() =>
                          setBadges((prev) => ({
                            ...prev,
                            [st]: { ...prev[st], color: hex },
                          }))
                        }
                        className="w-6 h-6 rounded-full cursor-pointer transition-transform hover:scale-110 flex items-center justify-center"
                        style={{
                          backgroundColor: hex,
                          outline: item.color.toLowerCase() === hex.toLowerCase() ? `2px solid ${hex}` : undefined,
                          outlineOffset: 2,
                        }}
                      >
                        {item.color.toLowerCase() === hex.toLowerCase() && (
                          <Check className="w-3 h-3 text-white stroke-[3]" />
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-between gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                setBadges({ ...DEFAULT_STATUS_BADGES });
                showToast({ variant: 'info', title: 'Badges restablecidos' });
              }}
              className="h-9 px-4 rounded-full border text-xs font-medium cursor-pointer"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              Restablecer
            </button>
            <button
              type="button"
              onClick={() => {
                setBadgeModalOpen(false);
                showToast({ variant: 'success', title: 'Badges guardados' });
              }}
              className="h-9 px-5 rounded-full text-xs font-semibold cursor-pointer"
              style={{
                backgroundColor: 'var(--brand-primary)',
                color: 'var(--brand-primary-foreground)',
              }}
            >
              Listo
            </button>
          </div>
        </div>
      </GlobalContentModal>

      {/* Forward Message Modal */}
      <GlobalContentModal
        open={Boolean(forwardMsg)}
        onClose={() => setForwardMsg(null)}
        title="Reenviar mensaje"
      >
        <div className="space-y-4">
          {forwardMsg && (
            <div
              className="rounded-xl border p-3 text-xs italic opacity-85"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
            >
              "{forwardMsg.body}"
            </div>
          )}
          <div className="space-y-1">
            <label className="text-xs font-medium block">Selecciona el chat destino</label>
            <select
              value={forwardTargetId}
              onChange={(e) => setForwardTargetId(e.target.value)}
              className="w-full h-10 rounded-xl border px-3 text-sm outline-none"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-canvas)',
                color: 'var(--text-primary)',
              }}
            >
              <option value="">Elegir conversación...</option>
              {conversations
                .filter((c) => c.id !== forwardMsg?.conversationId)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.contactName} ({CHANNEL_META[c.channel].label})
                  </option>
                ))}
            </select>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setForwardMsg(null)}
              className="h-9 px-4 rounded-full border text-xs font-medium cursor-pointer"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={!forwardTargetId}
              onClick={() => void handleConfirmForward()}
              className="h-9 px-5 rounded-full text-xs font-semibold cursor-pointer disabled:opacity-45"
              style={{
                backgroundColor: 'var(--brand-primary)',
                color: 'var(--brand-primary-foreground)',
              }}
            >
              Reenviar
            </button>
          </div>
        </div>
      </GlobalContentModal>

      {/* New Conversation Modal */}
      <GlobalContentModal open={newOpen} onClose={() => setNewOpen(false)} title="Nuevo mensaje">
        <form onSubmit={(e) => void handleCreateConversation(e)} className="space-y-3.5">
          <div className="space-y-1">
            <label className="text-xs font-medium block">Vincular cliente (opcional)</label>
            <select
              value={newForm.customerId}
              onChange={(e) => handleSelectCustomer(e.target.value)}
              className="w-full h-10 rounded-xl border px-3 text-sm outline-none"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-canvas)',
                color: 'var(--text-primary)',
              }}
            >
              <option value="">Contacto libre / nuevo...</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.fullName} {c.phone ? `(${c.phone})` : ''}
                </option>
              ))}
            </select>
          </div>

          <GlobalInputField
            label="Nombre del contacto"
            required
            value={newForm.contactName}
            onChange={(v) => setNewForm((p) => ({ ...p, contactName: v }))}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <GlobalInputField
              label="Teléfono"
              value={newForm.contactPhone}
              onChange={(v) => setNewForm((p) => ({ ...p, contactPhone: v }))}
            />
            <div className="space-y-1">
              <label className="text-xs font-medium block">Canal</label>
              <select
                value={newForm.channel}
                onChange={(e) =>
                  setNewForm((p) => ({ ...p, channel: e.target.value as ConversationChannel }))
                }
                className="w-full h-10 rounded-xl border px-3 text-sm outline-none"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-canvas)',
                  color: 'var(--text-primary)',
                }}
              >
                <option value="WHATSAPP">WhatsApp</option>
                <option value="WEB">Web</option>
                <option value="EMAIL">Correo</option>
                <option value="INTERNAL">Interno</option>
              </select>
            </div>
          </div>

          <GlobalInputField
            label="Asunto (opcional)"
            placeholder="Ej. Consulta de instalación"
            value={newForm.subject}
            onChange={(v) => setNewForm((p) => ({ ...p, subject: v }))}
          />

          <div className="space-y-1">
            <label className="text-xs font-medium block">Mensaje *</label>
            <textarea
              required
              rows={3}
              value={newForm.initialMessage}
              onChange={(e) => setNewForm((p) => ({ ...p, initialMessage: e.target.value }))}
              placeholder="Escribe el mensaje inicial..."
              className="w-full rounded-xl border px-3 py-2 text-sm outline-none resize-y"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-canvas)',
                color: 'var(--text-primary)',
              }}
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setNewOpen(false)}
              className="h-9 px-4 rounded-full border text-xs font-medium cursor-pointer"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={newSubmitting}
              className="h-9 px-5 rounded-full text-xs font-semibold cursor-pointer disabled:opacity-50"
              style={{
                backgroundColor: 'var(--brand-primary)',
                color: 'var(--brand-primary-foreground)',
              }}
            >
              {newSubmitting ? 'Enviando...' : 'Iniciar conversación'}
            </button>
          </div>
        </form>
      </GlobalContentModal>
    </div>
  );
}

import { useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';

interface EmojiCategory {
  id: string;
  label: string;
  icon: string;
  emojis: string[];
}

const EMOJI_CATEGORIES: EmojiCategory[] = [
  {
    id: 'faces',
    label: 'Caras',
    icon: '😀',
    emojis: [
      '😀', '😃', '😄', '😁', '😆', '😅', '🤣', '😂', '🙂', '🙃', '😉', '😊', '😇', '🥰', '😍', '🤩',
      '😘', '😗', '😚', '😙', '😋', '😛', '😜', '🤪', '😝', '🤑', '🤗', '🤭', '🤫', '🤔', '🤐', '🤨',
      '😐', '😑', '😶', '😏', '😒', '🙄', '😬', '😮‍💨', '😌', '😔', '😪', '🤤', '😴', '😷', '🤒', '🤕',
      '🥵', '🥶', '🥴', '😵', '🤯', '🤠', '🥳', '😎', '🤓', '🧐', '😕', '😟', '🙁', '😮', '😯', '😲',
      '😳', '🥺', '😦', '😧', '😨', '😰', '😥', '😢', '😭', '😱', '😖', '😣', '😞', '😓', '😩', '😫',
    ],
  },
  {
    id: 'gestures',
    label: 'Gestos',
    icon: '👍',
    emojis: [
      '👍', '👎', '👌', '🤌', '🤏', '✌️', '🤞', '🤟', '🤘', '🤙', '👈', '👉', '👆', '👇', '☝️', '✋',
      '🤚', '🖐️', '🖖', '👋', '🤝', '👏', '🙌', '👐', '🤲', '🙏', '✍️', '💪', '🦾', '🫶', '🫡', '👀',
    ],
  },
  {
    id: 'hearts',
    label: 'Corazones',
    icon: '❤️',
    emojis: [
      '❤️', '🧡', '💛', '💚', '💙', '💜', '🖤', '🤍', '🤎', '💔', '❣️', '💕', '💞', '💓', '💗', '💖',
      '💘', '💝', '💟', '✨', '🌟', '⭐', '💫', '🔥', '💯', '🎉', '🎊', '🎈', '🏆', '🥇',
    ],
  },
  {
    id: 'work',
    label: 'Trabajo / ISP',
    icon: '📡',
    emojis: [
      '📡', '📶', '🌐', '💻', '🖥️', '📱', '☎️', '📞', '📧', '📩', '📨', '📤', '📥', '📦', '🔧', '🔨',
      '🛠️', '⚙️', '🔌', '🔋', '💡', '📍', '🗺️', '🏠', '🏢', '🧾', '📄', '📋', '📊', '📈', '💳', '💰',
      '💵', '✅', '☑️', '✔️', '❌', '⚠️', '🚨', '⏰', '📅', '🗓️', '🔒', '🔓', '🔑', '🛡️', '🚀', '⚡',
    ],
  },
  {
    id: 'symbols',
    label: 'Símbolos',
    icon: 'ℹ️',
    emojis: [
      'ℹ️', '❓', '❗', '‼️', '⁉️', '➕', '➖', '➡️', '⬅️', '⬆️', '⬇️', '🔄', '🔁', '🔔', '🔕', '🔇',
      '🔊', '📢', '📣', '💬', '💭', '🕐', '🕑', '🕒', '🕓', '🕔', '🕕', '🟢', '🟡', '🔴', '🔵', '🟣',
    ],
  },
];

interface EmojiPickerPopoverProps {
  onSelect: (emoji: string) => void;
  onClose: () => void;
}

export function EmojiPickerPopover({ onSelect, onClose }: EmojiPickerPopoverProps) {
  const [activeCategory, setActiveCategory] = useState<string>('faces');
  const [query, setQuery] = useState('');

  const displayedEmojis = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return EMOJI_CATEGORIES.find((c) => c.id === activeCategory)?.emojis ?? [];
    }
    const matching = EMOJI_CATEGORIES.filter((c) => c.label.toLowerCase().includes(q));
    if (matching.length > 0) return matching.flatMap((c) => c.emojis);
    return EMOJI_CATEGORIES.flatMap((c) => c.emojis);
  }, [activeCategory, query]);

  return (
    <div
      className="border-b p-2.5 space-y-2"
      style={{
        borderColor: 'var(--border-subtle)',
        backgroundColor: 'var(--bg-canvas)',
      }}
    >
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search
            className="w-3 h-3 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
            style={{ color: 'var(--text-muted)' }}
          />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filtrar categoría (caras, gestos, isp...)"
            className="w-full h-7 rounded-full border pl-7 pr-3 text-[11px] outline-none"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-surface)',
              color: 'var(--text-primary)',
            }}
          />
        </div>
        <button
          type="button"
          onClick={onClose}
          className="w-7 h-7 rounded-full border inline-flex items-center justify-center cursor-pointer shrink-0"
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
          aria-label="Cerrar emoticones"
        >
          <X className="w-3 h-3" />
        </button>
      </div>

      {/* Category Pills */}
      <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
        {EMOJI_CATEGORIES.map((cat) => {
          const active = activeCategory === cat.id && !query.trim();
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => {
                setQuery('');
                setActiveCategory(cat.id);
              }}
              className="h-7 px-2.5 rounded-full text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer shrink-0 transition-colors"
              style={{
                backgroundColor: active ? 'var(--md3-accent-container)' : 'transparent',
                color: active ? 'var(--brand-accent)' : 'var(--text-muted)',
              }}
            >
              <span>{cat.icon}</span>
              <span>{cat.label}</span>
            </button>
          );
        })}
      </div>

      {/* Emoji Grid */}
      <div className="grid grid-cols-8 sm:grid-cols-10 md:grid-cols-12 gap-1 max-h-40 overflow-y-auto pr-1">
        {displayedEmojis.map((emoji, i) => (
          <button
            key={`${emoji}-${i}`}
            type="button"
            onClick={() => onSelect(emoji)}
            className="h-8 w-8 rounded-xl text-lg flex items-center justify-center hover:bg-[var(--bg-surface)] cursor-pointer transition-transform active:scale-90 hover:scale-110"
          >
            {emoji}
          </button>
        ))}
      </div>
    </div>
  );
}

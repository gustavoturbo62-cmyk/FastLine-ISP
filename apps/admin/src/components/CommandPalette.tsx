import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import {
  Search,
  LayoutDashboard,
  Users,
  Package,
  ClipboardCheck,
  MessageSquare,
  Mail,
  Bot,
  Settings,
  ArrowRight,
  Boxes,
  Backpack,
  Network,
  Map as MapIcon,
  Clock,
} from 'lucide-react';
import { NO_AUTOFILL_INPUT_PROPS } from '../lib/noAutofill.js';

const COMMANDS = [
  { label: 'Resumen General', path: '/', icon: LayoutDashboard, group: 'Navegación' },
  { label: 'Clientes', path: '/customers', icon: Users, group: 'Módulos' },
  { label: 'Servicios', path: '/services', icon: Package, group: 'Módulos' },
  { label: 'Actas de instalación', path: '/installations', icon: ClipboardCheck, group: 'Módulos' },
  { label: 'Inventario', path: '/inventory', icon: Boxes, group: 'Módulos' },
  { label: 'Mochila de Técnicos', path: '/backpack', icon: Backpack, group: 'Módulos' },
  { label: 'Red (MikroTik / SmartOLT)', path: '/network', icon: Network, group: 'Módulos' },
  { label: 'Mapas FTTH', path: '/maps', icon: MapIcon, group: 'Módulos' },
  { label: 'Mensajes', path: '/messages', icon: MessageSquare, group: 'Módulos' },
  { label: 'Correos', path: '/mail', icon: Mail, group: 'Módulos' },
  { label: 'Automatización', path: '/automation', icon: Bot, group: 'Módulos' },
  { label: 'RRHH y Asistencias', path: '/rrhh', icon: Clock, group: 'Módulos' },
  { label: 'Configuración Global', path: '/settings', icon: Settings, group: 'Sistema' },
];

export function CommandPalette({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  const filtered = COMMANDS.filter((c) =>
    c.label.toLowerCase().includes(query.trim().toLowerCase()),
  );

  useEffect(() => {
    if (!open) {
      setQuery('');
      setActiveIndex(0);
    }
  }, [open]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) => (filtered.length > 0 ? (prev + 1) % filtered.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) =>
          filtered.length > 0 ? (prev - 1 + filtered.length) % filtered.length : 0,
        );
      } else if (e.key === 'Enter' && filtered[activeIndex]) {
        e.preventDefault();
        navigate(filtered[activeIndex].path);
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, filtered, activeIndex, navigate, onClose]);

  if (!open) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[1010] flex items-start justify-center pt-[14vh] px-4 bg-black/45 backdrop-blur-sm animate-md3-backdrop"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Paleta de comandos"
        className="w-full max-w-lg rounded-3xl border overflow-hidden backdrop-blur-xl animate-md3-dialog"
        style={{
          borderColor: 'var(--border-subtle)',
          backgroundColor: 'color-mix(in srgb, var(--bg-surface) 95%, transparent)',
          boxShadow: 'var(--md3-elevation-3)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="flex items-center gap-3 px-5 py-4 border-b"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <Search className="w-4 h-4 shrink-0" style={{ color: 'var(--brand-accent)' }} />
          <input
            autoFocus
            type="text"
            aria-label="Buscar página o acción"
            value={query}
            {...NO_AUTOFILL_INPUT_PROPS}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar página o acción..."
            className="w-full bg-transparent text-sm outline-none"
          />
          <kbd
            className="text-[10px] font-mono px-2 py-0.5 rounded-full border shrink-0"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-canvas)',
              color: 'var(--text-muted)',
            }}
          >
            ESC
          </kbd>
        </div>

        <div className="p-2.5 max-h-72 overflow-y-auto space-y-1">
          {filtered.length === 0 ? (
            <p className="py-8 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
              Sin resultados para "{query}".
            </p>
          ) : (
            filtered.map((cmd, idx) => (
              <button
                key={cmd.path}
                type="button"
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={() => {
                  navigate(cmd.path);
                  onClose();
                }}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-2xl text-sm text-left cursor-pointer transition-all duration-150 group ${
                  idx === activeIndex ? 'bg-[var(--md3-accent-container)]' : 'hover:bg-[var(--md3-accent-container)]'
                }`}
              >
                <span
                  className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0 transition-colors"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    color: 'var(--text-muted)',
                  }}
                >
                  <cmd.icon className="w-4 h-4" />
                </span>
                <div className="flex-1 min-w-0">
                  <div className="text-xs font-semibold truncate">{cmd.label}</div>
                  <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                    {cmd.group}
                  </div>
                </div>
                <ArrowRight
                  className={`w-3.5 h-3.5 transition-opacity shrink-0 ${
                    idx === activeIndex ? 'opacity-70' : 'opacity-0 group-hover:opacity-70'
                  }`}
                  style={{ color: 'var(--brand-accent)' }}
                />
              </button>
            ))
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

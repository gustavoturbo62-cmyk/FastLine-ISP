import type { CSSProperties } from 'react';

export type ChatStylePresetId = 'md3' | 'whatsapp' | 'minimal' | 'glass';
export type ChatBgPattern = 'none' | 'dots' | 'grid' | 'mesh';
export type ChatBubbleRadius = 'soft' | 'rounded' | 'pill';

export interface ChatStyleConfig {
  preset: ChatStylePresetId;
  pattern: ChatBgPattern;
  radius: ChatBubbleRadius;
}

export const DEFAULT_CHAT_STYLE: ChatStyleConfig = {
  preset: 'md3',
  pattern: 'none',
  radius: 'pill',
};

export interface ChatStyleDefinition {
  id: ChatStylePresetId;
  name: string;
  description: string;
  defaultPattern: ChatBgPattern;
  defaultRadius: ChatBubbleRadius;
}

export const CHAT_STYLE_PRESETS: ChatStyleDefinition[] = [
  {
    id: 'md3',
    name: 'Material 3',
    description: 'Burbujas expresivas con elevación suave y fondo limpio.',
    defaultPattern: 'none',
    defaultRadius: 'pill',
  },
  {
    id: 'whatsapp',
    name: 'WhatsApp Moderno',
    description: 'Fondo cálido con patrón sutil y burbujas verdes/blancas.',
    defaultPattern: 'dots',
    defaultRadius: 'rounded',
  },
  {
    id: 'minimal',
    name: 'Minimal / Editorial',
    description: 'Líneas nítidas, bordes finos y estética monocromática.',
    defaultPattern: 'grid',
    defaultRadius: 'soft',
  },
  {
    id: 'glass',
    name: 'Glass / Gradiente',
    description: 'Fondo atmosférico moderno con burbujas translúcidas.',
    defaultPattern: 'mesh',
    defaultRadius: 'pill',
  },
];

export function getChatRadiusClass(radius: ChatBubbleRadius, isAgent: boolean): string {
  if (radius === 'soft') {
    return isAgent ? 'rounded-xl rounded-br-sm' : 'rounded-xl rounded-bl-sm';
  }
  if (radius === 'rounded') {
    return isAgent ? 'rounded-2xl rounded-br-[4px]' : 'rounded-2xl rounded-bl-[4px]';
  }
  return isAgent ? 'rounded-[22px] rounded-br-[6px]' : 'rounded-[22px] rounded-bl-[6px]';
}

export function getChatSurfaceStyle(
  config: ChatStyleConfig,
  isDark: boolean,
): CSSProperties {
  let baseBg = 'var(--bg-canvas)';
  if (config.preset === 'whatsapp') {
    baseBg = isDark ? '#0B141A' : '#EFEAE2';
  } else if (config.preset === 'minimal') {
    baseBg = isDark ? '#09090B' : '#FFFFFF';
  } else if (config.preset === 'glass') {
    baseBg = isDark ? '#0A1020' : '#EEF4FF';
  }

  let backgroundImage: string | undefined;
  let backgroundSize: string | undefined;

  if (config.pattern === 'dots') {
    const dot = isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)';
    backgroundImage = `radial-gradient(${dot} 1.25px, transparent 1.25px)`;
    backgroundSize = '18px 18px';
  } else if (config.pattern === 'grid') {
    const line = isDark ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.04)';
    backgroundImage = `linear-gradient(to right, ${line} 1px, transparent 1px), linear-gradient(to bottom, ${line} 1px, transparent 1px)`;
    backgroundSize = '24px 24px';
  } else if (config.pattern === 'mesh') {
    backgroundImage = isDark
      ? 'radial-gradient(at 15% 20%, rgba(50,145,255,0.22) 0px, transparent 50%), radial-gradient(at 85% 80%, rgba(99,102,241,0.18) 0px, transparent 50%)'
      : 'radial-gradient(at 15% 20%, rgba(0,112,243,0.14) 0px, transparent 50%), radial-gradient(at 85% 80%, rgba(99,102,241,0.12) 0px, transparent 50%)';
  }

  return {
    backgroundColor: baseBg,
    ...(backgroundImage ? { backgroundImage } : {}),
    ...(backgroundSize ? { backgroundSize } : {}),
  };
}

export function getChatBubbleStyle(
  config: ChatStyleConfig,
  isAgent: boolean,
  isDark: boolean,
): CSSProperties {
  if (config.preset === 'whatsapp') {
    if (isAgent) {
      return {
        backgroundColor: isDark ? '#005C4B' : '#D9FDD3',
        color: isDark ? '#E9EDEF' : '#111B21',
        boxShadow: '0 1px 2px rgba(0,0,0,0.08)',
      };
    }
    return {
      backgroundColor: isDark ? '#202C33' : '#FFFFFF',
      color: isDark ? '#E9EDEF' : '#111B21',
      boxShadow: '0 1px 2px rgba(0,0,0,0.06)',
    };
  }

  if (config.preset === 'minimal') {
    if (isAgent) {
      return {
        backgroundColor: isDark ? '#F4F4F5' : '#18181B',
        color: isDark ? '#09090B' : '#FFFFFF',
        border: '1px solid transparent',
      };
    }
    return {
      backgroundColor: isDark ? '#18181B' : '#F4F4F5',
      color: isDark ? '#FAFAFA' : '#18181B',
      border: '1px solid var(--border-subtle)',
    };
  }

  if (config.preset === 'glass') {
    if (isAgent) {
      return {
        background: 'linear-gradient(135deg, var(--brand-accent) 0%, #6366F1 100%)',
        color: '#FFFFFF',
        boxShadow: '0 8px 20px -6px rgba(0,112,243,0.4)',
      };
    }
    return {
      backgroundColor: isDark ? 'rgba(255,255,255,0.09)' : 'rgba(255,255,255,0.78)',
      color: 'var(--text-primary)',
      backdropFilter: 'blur(12px)',
      border: isDark ? '1px solid rgba(255,255,255,0.14)' : '1px solid rgba(255,255,255,0.9)',
      boxShadow: '0 4px 16px -4px rgba(0,0,0,0.08)',
    };
  }

  // Default: Material 3
  if (isAgent) {
    return {
      backgroundColor: 'var(--brand-primary)',
      color: 'var(--brand-primary-foreground)',
      boxShadow: 'var(--md3-elevation-1)',
    };
  }
  return {
    backgroundColor: 'var(--bg-surface)',
    border: '1px solid var(--border-subtle)',
    color: 'var(--text-primary)',
    boxShadow: 'var(--md3-elevation-1)',
  };
}

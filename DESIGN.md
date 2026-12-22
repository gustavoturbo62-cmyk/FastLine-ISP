# DESIGN.md — FASTLINE Visual Baseline (Material Design 3 Expressive + Multi-Tenant)

> Fuente de verdad visual para `apps/admin`, `apps/web` y los valores por defecto de `SystemAppearance` en PostgreSQL.
> Ver también la regla general persistente en [.agents/rules/fastline-ui-standards.md](.agents/rules/fastline-ui-standards.md).

## 1. Principios de Diseño
- **Material Design 3 Expressive global**: elevaciones tonales suaves, contenedores amplios (`rounded-2xl` / `rounded-3xl`), pestañas y botones principales tipo pill (`rounded-full`), transiciones fluidas (`cubic-bezier(0.22, 1, 0.36, 1)`) y feedback táctil (`active:scale-[0.98]`).
- **Multi-Tenant real**: cada tenant posee su propia configuración visual (`appearance`), datos fiscales, logo modo claro, logo modo oscuro y favicon/PWA independientes almacenados en `Tenant.brandingOverride`.
- **Planitud intencional + elevación tonal**: jerarquía clara con bordes finos de `1px`, contrastes accesibles WCAG y tokens `--md3-elevation-1 / 2 / 3`.
- **Soporte claro / oscuro independiente**: ambos temas se configuran por separado sin parpadeo inicial (anti-FOUC vía `localStorage`).

## 2. Tokens de Color (Defaults — Vercel Minimal)

### Modo Claro (`light`)
| Token CSS | Valor | Uso |
| :--- | :--- | :--- |
| `--bg-canvas` | `#FAFAFA` | Fondo principal |
| `--bg-surface` | `#FFFFFF` | Tarjetas, modales, sidebar flotante |
| `--border-subtle` | `#EAEAEA` | Divisores y bordes de `1px` |
| `--text-primary` | `#09090B` | Títulos y texto principal |
| `--text-muted` | `#666666` | Subtítulos, labels secundarios y placeholders |
| `--brand-primary` | `#000000` | Botones primarios, estados activos |
| `--brand-primary-foreground` | `#FFFFFF` | Texto sobre `--brand-primary` (WCAG >= 4.5:1) |
| `--brand-secondary` | `#18181B` | Acciones secundarias oscuras |
| `--brand-accent` | `#0070F3` | Enlaces, foco y contenedores tonales (`--md3-accent-container`) |
| `--brand-danger` | `#EE0000` | Errores y acciones destructivas (`--md3-danger-container`) |

### Modo Oscuro (`dark`)
| Token CSS | Valor | Uso |
| :--- | :--- | :--- |
| `--bg-canvas` | `#000000` | Fondo principal |
| `--bg-surface` | `#0A0A0A` | Tarjetas, modales, sidebar flotante |
| `--border-subtle` | `#1F1F1F` | Divisores y bordes de `1px` |
| `--text-primary` | `#EDEDED` | Títulos y texto principal |
| `--text-muted` | `#888888` | Subtítulos, labels secundarios y placeholders |
| `--brand-primary` | `#FFFFFF` | Botones primarios, estados activos |
| `--brand-primary-foreground` | `#000000` | Texto sobre `--brand-primary` (WCAG >= 4.5:1) |
| `--brand-secondary` | `#E4E4E7` | Acciones secundarias |
| `--brand-accent` | `#3291FF` | Enlaces, foco y contenedores tonales |
| `--brand-danger` | `#FF4545` | Errores y acciones destructivas |

## 3. Presets Incluidos (6)
1. **Vercel Minimal** — `Geist`, monocromo puro (`#000000` / `#0070F3`), `0.5rem`.
2. **Ocean Corporate** — `Inter`, azul ejecutivo (`#1D4ED8` / `#0EA5E9`), `0.5rem`.
3. **Emerald Fintech** — `Plus Jakarta Sans`, esmeralda/teal (`#059669` / `#0D9488`), `0.75rem`.
4. **Violet Studio** — `Space Grotesk`, violeta neo-tech (`#6D28D9` / `#8B5CF6`), `0.75rem`.
5. **Amber Industrial** — `IBM Plex Sans`, ámbar técnico (`#B45309` / `#D97706`), `0.375rem`.
6. **Rose Editorial** — `DM Sans`, rosa editorial (`#BE123C` / `#E11D48`), `1rem`.

## 4. Tipografía y Escala
- **Fuentes dinámicas (Google Fonts)**: `Geist`, `Inter`, `Space Grotesk`, `Plus Jakarta Sans`, `DM Sans`, `Manrope`, `Outfit`, `IBM Plex Sans`, `System UI`.
- **Mono**: `Geist Mono`, `JetBrains Mono`, `ui-monospace`, `monospace` (IDs, versiones, HEX, slugs).
- **Escalas**: `compact` (`13px`), `normal` (`14px`), `comfortable` (`15.5px`).
- **Números**: `tabular-nums` en métricas, fechas, precios y paginación.

## 5. Componentes Globales Obligatorios (`apps/admin/src/components/`)
- Campos: `GlobalInputField`, `GlobalNumberField`, `GlobalDateField`, `GlobalColorField`, `Md3Switch`, `BrandAssetCard` (todos con protección anti-autofill vía `lib/noAutofill.ts`).
- Datos y navegación: `GlobalDataTable` (cards auto-colapsables en móvil), `GlobalCalendar`, `GlobalTabs` (pill deslizable sin barra visible), `TenantSwitcher` (card MD3 con favicon del tenant).
- Overlays portados a `document.body`: `GlobalContentModal`, `ConfirmModalProvider`, `GlobalOffCanvas`, `CommandPalette` (respetan `modalStyle`, `modalPosition` y animaciones MD3).
- Secciones de configuración: **Empresa** (multi-tenant + logos + favicon/PWA + moneda desplegable), **Personalización**, **Usuarios y Roles** (RBAC visual) y **Actualizaciones** (GitHub sin alterar PostgreSQL).

## 6. Responsividad y Anti-Overflow
- `min-w-0` obligatorio en contenedores `grid`/`flex` e inputs internos.
- Móvil (`< 768px`): `font-size: 16px` en campos editables (evita auto-zoom en iOS), objetivos táctiles `>= 44px` sin deformar botones icono cuadrados, y `env(safe-area-inset-*)` en overlays flotantes.
- Respeto estricto a `prefers-reduced-motion`.

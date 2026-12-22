# FASTLINE — Reglas Generales de UI, UX y Multi-Tenancy

Estas reglas aplican a **todo nuevo módulo, pantalla, formulario, modal o componente** que se construya en `apps/admin` (y deben respetarse como referencia en `apps/web` y `apps/api`).

## 1. Sistema Visual Material Design 3 Expressive + Multi-Tenant
- **Nunca hardcodear colores de marca ni fondos**: usa siempre los tokens CSS (`--bg-canvas`, `--bg-surface`, `--bg-subtle`, `--border-subtle`, `--border-strong`, `--text-primary`, `--text-muted`, `--brand-primary`, `--brand-primary-foreground`, `--brand-accent`, `--brand-danger`).
- **Tokens MD3 globales** (`index.css`): usar `--md3-elevation-1 / 2 / 3`, `--md3-accent-container` y `--md3-danger-container` para superficies, badges tonales, switches y estados activos.
- **Superficies modernas**: tarjetas principales con esquinas generosas (`rounded-xl` → `1.375rem` / `rounded-2xl` / `rounded-3xl`), navegación y botones principales tipo pill (`rounded-full`), feedback táctil suave (`active:scale-[0.98]`) y soporte `prefers-reduced-motion`.
- **Aislamiento por tenant**: toda configuración visual (`appearance`) y de empresa (`company`, `logoLightUrl`, `logoDarkUrl`, `faviconUrl`) es **independiente por tenant** vía `Tenant.brandingOverride`. No sobrescribir datos globales salvo que explícitamente sea un cambio sin tenant activo.
- **Favicon = PWA**: `faviconUrl` se usa simultáneamente para `<link rel="icon">`, `<link rel="apple-touch-icon">`, el manifest dinámico PWA (`manifest.webmanifest`) y el avatar del tenant en `TenantSwitcher`.

## 2. Reutilización Obligatoria de Componentes Globales
Antes de crear un input, tabla, selector o modal desde cero, **reutiliza siempre** los componentes globales de `apps/admin/src/components/`:
- `GlobalInputField` (texto, email, password, url, tel) — hereda el `inputStyle` del tenant.
- `GlobalNumberField` — `tabular-nums`, clamp y redondeo sin drift de punto flotante.
- `GlobalDateField` y `GlobalCalendar` — `color-scheme` sincronizado y `min-w-0`.
- `GlobalColorField` — selector táctil 2D con popover en PC, bottom sheet en móvil, HEX validado y contraste WCAG.
- `GlobalDataTable` — responsive sin scroll horizontal: **cards reales en móvil** que se vuelven **colapsables automáticamente** si hay `> 3` columnas o texto largo (`> 56` chars).
- `GlobalTabs` — fila única pill MD3 con deslizamiento horizontal suave y barra oculta (`.scrollbar-none`) + degradado sutil derecho en móvil.
- `GlobalContentModal` y `ConfirmModalProvider` — siempre portados a `document.body` (`createPortal`), respetando `modalStyle` y `modalPosition`, con animación MD3 (`animate-md3-backdrop` / `animate-md3-dialog`), cierre con `Escape` y clic en backdrop.
- `GlobalOffCanvas` — portado a `document.body`, esquinas redondeadas y animación lateral (`animate-md3-drawer`).
- `Md3Switch` — para toggles booleanos (evitar checkboxes crudos).
- `BrandAssetCard` — para subir/previsualizar imágenes de marca (`<= 512 KB`, drag & drop o URL).
- Selectores `<select>`: siempre usar la clase `.ui-select` con anillo `focus:border-[var(--brand-accent)]`.

## 3. Tipografía, Escala y Geometría
- Fuentes dinámicas desde Google Fonts vía `SystemConfigProvider` (`Geist`, `Inter`, `Space Grotesk`, `Plus Jakarta Sans`, `DM Sans`, `Manrope`, `Outfit`, `IBM Plex Sans`, `System UI`).
- Escalas soportadas: `compact` (`13px`), `normal` (`14px`), `comfortable` (`15.5px`). Usar `tabular-nums` en métricas, precios, fechas, contadores y paginación.
- Respetar `--radius-base` en vistas previas y controles configurables.

## 4. Responsividad sin Desbordamientos (`320px` – `4K`)
- Todo contenedor `grid` o `flex` que aloje inputs, cards o botones debe incluir **`min-w-0`** (y `overflow-hidden` cuando corresponda).
- Todo `<input>`, `<select>` y `<textarea>` dentro de `flex` debe incluir `min-w-0` / `w-full`.
- En móvil (`< 768px`):
  - Mantener `font-size: 16px` en campos editables (evita el auto-zoom en iOS Safari).
  - Objetivos táctiles `>= 44px` (`min-height: 2.75rem`) en botones de acción/formularios, **sin distorsionar** botones icono cuadrados (`h-7 w-7`, `h-8 w-8`, `h-9 w-9`, `.aspect-square`).
  - Respetar *safe-area* (`env(safe-area-inset-*)`) en barras flotantes, menús móviles, off-canvas y modales inferiores.
- Textos largos o nombres técnicos en grillas de botones deben usar `min-w-0 truncate` con `title={...}`.

## 5. Protección Anti-Autofill en Formularios Administrativos
- Todo `<form>` administrativo (excepto `/login`) debe llevar `autoComplete="off"`.
- Campos no-login deben incluir `NO_AUTOFILL_INPUT_PROPS` de `apps/admin/src/lib/noAutofill.ts`.
- Campos de contraseña o secretos/tokens creados por el admin deben incluir `NO_AUTOFILL_SECRET_PROPS` (`autoComplete="new-password"` + atributos de exclusión para 1Password, Bitwarden, LastPass y Dashlane).

## 6. Portales y Capas (`z-index`)
- Todo overlay (modales, confirmaciones, off-canvas, paleta de comandos, barras flotantes) debe renderizarse con `createPortal(..., document.body)` para no quedar atrapado en contextos de apilamiento ni `backdrop-blur` padres.
- Nunca anidar `<form>` dentro de otro `<form>` (colocar modales con formularios siempre fuera del `<form>` padre).

## 7. Navegación y Cambios Sin Guardar
- Mantener el sidebar de escritorio como card flotante `rounded-3xl`, **sin buscador visible** (`Ctrl+K` activo en segundo plano), **sin marca al pie**, y con la card unificada inferior de usuario (avatar, nombre, rol, selector Claro/Oscuro y cerrar sesión).
- En pantallas de configuración extensa, mostrar la barra flotante responsive de **cambios sin guardar** (`Descartar | Guardar`): inferior derecha en escritorio (`md:right-8 md:bottom-6`) y sobre el dock en móvil.

## 8. Pantallas de Módulos sin Encabezado de Título/Descripción
- **No incluir títulos (`<h1>`) ni párrafos descriptivos** en la parte superior de las pantallas de nuevos módulos (el módulo activo ya se identifica en el sidebar y en el dock móvil).
- Iniciar directamente con las tarjetas KPI en la parte superior, seguidas de la fila de filtros (`GlobalTabs` a la izquierda + botón de acción principal `Nuevo ...` a la derecha) y luego la tabla (`GlobalDataTable`).

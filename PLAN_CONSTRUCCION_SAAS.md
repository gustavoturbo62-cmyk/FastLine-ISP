# Plan de Construcción SaaS — FASTLINE (Base Multi-Tenant para ISP)

> **Stack**: TypeScript (strict) · Node.js (Express) · PostgreSQL (Prisma ORM) · React + Vite + Tailwind CSS
> **Enrutamiento**: `/` (Frontend público / portal) · `/admin` (Panel Admin SPA) · `/admin/api` (Backend REST API)
> **Modelo**: Multi-tenant (`tenantId` aislado por fila) · **Visual**: Minimalista estilo Vercel moderno (`DESIGN.md`)
> **Despliegue principal**: VPS (Nginx + PM2 + Certbot SSL) · **Actualizaciones**: GitHub In-App Híbrido (Zero-Data-Loss)

---

## Resumen Ejecutivo y Alcance

- **Alcance inicial**: **Solo Core SaaS** 100% funcional y listo para producción (Asistente de instalación `/admin/setup`, Login moderno estilo Vercel, RBAC visual, Configuración Global personalizable, Multi-tenancy con Planes/Suscripciones y Actualizador seguro desde GitHub).
- **Dominio del negocio**: Base tecnológica para **FASTLINE**, plataforma SaaS diseñada para operar uno o múltiples ISPs (Proveedores de Servicios de Internet), arquitectónicamente preparada para acoplar módulos futuros (abonados, planes de ancho de banda, contratos, facturación, tickets, MikroTik/OLT).
- **Base visual (`DESIGN.md`)**: Minimalista estilo **Vercel moderno** — tipografía `Geist` / `Inter`, monocromo de alto contraste, bordes sutiles de `1px`, superficies limpias, radios contenidos y soporte nativo claro/oscuro independiente.
- **Modelo de tenencia**: **Multi-tenant** (base de datos PostgreSQL compartida con aislamiento estricto por `tenantId` vía Prisma Client Extension, resolución por JWT en rutas privadas y por subdominio/dominio personalizado/slug en rutas públicas).
- **Hosting principal**: **VPS** (Ubuntu + Nginx + PM2 + PostgreSQL + Certbot SSL).
- **Estrategia de actualización**: **Híbrida** — `git pull` + build en VPS (y soporte para **GitHub Releases precompilados** en entornos de baja RAM o cPanel si se requiere a futuro), garantizando cero pérdida de datos en PostgreSQL.

---

## Fase 1 — Arquitectura, `DESIGN.md`, Enrutamiento y Arranque Local (DX)

```mermaid
flowchart LR
  User["Usuario / Navegador"] --> Nginx["Nginx + Certbot SSL (VPS)"]
  Nginx -->|"/"| Web["Frontend SPA (apps/web)"]
  Nginx -->|"/admin"| Admin["Admin Panel SPA (apps/admin, base: /admin/)"]
  Nginx -->|"/admin/api/*"| API["Node.js + TS API (apps/api, PM2)"]
  API --> DB[("PostgreSQL (Prisma + tenantId)")]
  API --> ExtAPIs["Conexiones API Externas (Email, Pagos, Webhooks)"]
  API --> GitHub["GitHub Repo / Releases"]
```

### Estructura del Monorepo
```text
fastline/
├── DESIGN.md                      # Baseline visual estilo Vercel moderno (claro/oscuro)
├── docker-compose.yml             # PostgreSQL 16 local opcional para DX
├── ecosystem.config.cjs           # Configuración PM2 para producción (VPS)
├── package.json                   # Workspaces + script único `npm run dev` y `npm run build`
├── .env.example                   # Plantilla validada con Zod en arranque
├── packages/
│   └── shared/                    # Tipos TS, esquemas Zod, helpers WCAG, enums compartidos
├── apps/
│   ├── web/                       # Frontend público / landing / portal (/)
│   ├── admin/                     # Panel Admin SPA (/admin, Vite base: '/admin/')
│   └── api/                       # Backend Express + TS + Prisma (/admin/api)
│       ├── prisma/
│       │   ├── schema.prisma      # Esquema Core + Multi-tenant
│       │   ├── migrations/        # Migraciones aditivas seguras
│       │   └── seed.ts            # Seed idempotente
│       └── src/
│           ├── config/env.ts      # Validación Zod fail-fast de variables de entorno
│           ├── lib/               # prisma.ts (con extensión tenantId), logger.ts (Pino), crypto.ts (AES-256-GCM)
│           ├── middlewares/       # auth, tenant, rbac, rateLimit, errorHandler, maintenance
│           └── modules/           # setup, auth, settings, users, roles, tenants, updates, health
└── deploy/
    └── nginx/fastline.conf        # Virtual host Nginx + SSL
```

### Baseline Visual `DESIGN.md` (Estilo Vercel Moderno)
El archivo `DESIGN.md` en la raíz define los tokens iniciales que alimentan `SystemAppearance`:
- **Modo Claro**: Canvas `#FAFAFA`, Surface `#FFFFFF`, Borde `#EAEAEA`, Texto primario `#09090B`, Primario `#000000` (foreground `#FFFFFF`), Acento `#0070F3`, Peligro `#EE0000`.
- **Modo Oscuro**: Canvas `#000000`, Surface `#0A0A0A`, Borde `#1F1F1F`, Texto primario `#EDEDED`, Primario `#FFFFFF` (foreground `#000000`), Acento `#3291FF`, Peligro `#FF4545`.
- **Tipografía**: `Geist` (con fallback a `Inter` y `system-ui`), `Geist Mono` para IDs, versiones, tokens y logs.
- **Geometría**: Bordes finos `1px solid`, radios `0.5rem` (controles/tarjetas), sombras mínimas, foco claro con `ring` sutil.
- **Micro-interacciones**: Transiciones rápidas (`150ms–200ms`), cero brillos ni gradientes excesivos.

### DX Local en 1 Comando
- `docker compose up -d` levanta PostgreSQL 16 local.
- `npm run dev` ejecuta en paralelo (`concurrently`) `apps/api` (`:3001`), `apps/web` (`:5173`) y `apps/admin` (`:5174` con `base: '/admin/'`).
- Vite proxy redirige `/admin/api` -> `http://localhost:3001/admin/api` y evita problemas de CORS en desarrollo.

### Variables de Entorno (`.env.example` validado con Zod)
| Variable | Propósito |
| :--- | :--- |
| `NODE_ENV` | `development` \| `production` \| `test` |
| `PORT` | Puerto del API (default `3001`) |
| `DATABASE_URL` | Cadena de conexión PostgreSQL |
| `JWT_ACCESS_SECRET` | Secreto JWT access token (mín. 32 chars) |
| `JWT_REFRESH_SECRET` | Secreto JWT refresh token (mín. 32 chars) |
| `APP_ENCRYPTION_KEY` | Clave hex de 32 bytes para `AES-256-GCM` (APIs externas, PAT GitHub, 2FA) |
| `CORS_ORIGIN` | Origen permitido (ej. `https://app.fastline.com`) |
| `UPLOADS_DIR` / `BACKUPS_DIR` | Rutas persistentes fuera de `dist/` |
| `HOSTING_MODE` | `vps` (principal) \| `cpanel` |

---

## Fase 2 — Base de Datos (PostgreSQL + Prisma)

```mermaid
erDiagram
  Plan ||--o{ Tenant : subscribes
  Tenant ||--o| Subscription : has
  Tenant ||--o{ TenantMember : includes
  User ||--o{ TenantMember : belongs_to
  Role ||--o{ TenantMember : assigns_in_tenant
  Role ||--o{ User : default_role
  User ||--o{ RefreshToken : owns
  User ||--o{ AuditLog : records
  User ||--o{ SystemUpdateLog : triggers
  Tenant ||--o{ AuditLog : scopes
```

### Modelos Core + Multi-Tenant
1. **Identidad y RBAC**:
   - `Role`: `id`, `slug` (`superadmin`, `tenant_admin`, `staff`, `user`), `name`, `description`, `permissions` (`String[]`), `isSystem`.
   - `User`: `id`, `email` (unique), `passwordHash` (Argon2id), `fullName`, `avatarUrl`, `roleId`, `isActive`, `totpSecretEnc`, `totpEnabled`, `lastLoginAt`.
   - `RefreshToken`: `id`, `tokenHash` (unique), `userId`, `deviceLabel`, `userAgent`, `ipAddress`, `expiresAt`, `revokedAt`, `lastUsedAt`.
2. **Multi-Tenancy y Planes**:
   - `Tenant`: `id`, `slug` (unique), `name`, `customDomain` (unique, nullable), `isActive`, `planId`, `brandingOverride` (`Json?` para logo/color por ISP si el plan lo permite).
   - `TenantMember`: `id`, `tenantId`, `userId`, `roleId` (`@@unique([tenantId, userId])`).
   - `Plan`: `id`, `code` (`free` | `pro` | `enterprise`), `name`, `priceMonthly` (cents), `maxUsers`, `features` (`Json` con banderas para futuros módulos ISP como `maxSubscribers`, `mikrotikSync`, `customDomain`).
   - `Subscription`: `id`, `tenantId` (unique), `provider` (`stripe` | `mercadopago` | `wompi` | `manual`), `externalCustomerId`, `externalSubId`, `status`, `currentPeriodEnd`.
3. **Configuración Global del Sistema**:
   - `CompanySettings`: `id` (`"default"`), `legalName`, `tradeName`, `taxId`, `logoLightUrl`, `logoDarkUrl`, `faviconUrl`, `supportEmail`, `phone`, `website`, `address`, `country`, `timezone`, `currency`, `locale`.
   - `SystemAppearance`: `id` (`"default"`), `presetName`, `defaultThemeMode` (`LIGHT` | `DARK` | `SYSTEM`), `allowUserThemeToggle`, colores y fondos independientes **claro y oscuro** (`lightPrimaryColor`, `lightPrimaryForeground`, `lightSecondaryColor`, `lightAccentColor`, `lightDangerColor`, `lightBackgroundColor`, `lightSurfaceColor` + equivalentes `dark*`), `borderRadius`, `fontFamily`, `fontScale`, `toastStyle` (6 estilos), `toastPosition`, `toastDurationMs`, `toastShowProgress`, `modalStyle` (6 estilos), `modalBackdrop`, `modalAnimation`, `tableStyle` (6 estilos), `tableMobileLayout`.
4. **Integraciones, Actualizaciones y Auditoría**:
   - `ApiConnection`: `id`, `slug` (unique), `name`, `type` (`EMAIL_API` | `PAYMENT` | `WEBHOOK` | `AI_PROVIDER` | `STORAGE` | `CUSTOM`), `baseUrl`, `authType`, `authHeaderName`, `apiKeyEnc`, `apiSecretEnc`, `extraConfig` (`Json?`), `isEnabled`, `lastTestedAt`, `lastTestStatus`.
   - `SystemUpdateConfig`: `id` (`"default"`), `repoUrl`, `branch`, `strategy` (`git_pull` | `release`), `githubTokenEnc`, `autoBackupDb`, `runMigrations`.
   - `SystemUpdateLog`: `id`, `triggeredById`, `fromVersion`, `toVersion`, `status`, `backupPath`, `outputLog`, `startedAt`, `finishedAt`.
   - `AuditLog`: `id`, `tenantId?`, `userId?`, `action`, `entity`, `metadata`, `ipAddress`, `createdAt`.

### Guardrails Multi-Tenant
- **Prisma Client Extension**: Inyecta automáticamente `where: { tenantId }` en todas las operaciones sobre modelos con alcance de tenant, impidiendo fugas de datos entre ISPs.
- **Resolución de Tenant**:
  - Rutas autenticadas: exclusivamente desde el claim `tenantId` del JWT firmado (nunca del body de la petición).
  - Rutas públicas: por cabecera `Host` (`customDomain`), subdominio (`isp.fastline.com`) o slug (`/t/:slug`).
- **Quota Middleware**: Valida `maxUsers` y flags del `Plan` antes de crear registros.

### Seed Idempotente (`prisma/seed.ts`)
- Crea roles del sistema (`superadmin`, `tenant_admin`, `staff`, `user`) con permisos por módulo.
- Crea planes iniciales (`free`, `pro`, `enterprise`).
- Inicializa `CompanySettings` (`FASTLINE`) y `SystemAppearance` con los tokens **estilo Vercel moderno** del `DESIGN.md`.
- No crea usuarios automáticamente si se desea usar el Setup Wizard (`/admin/setup`) en el primer arranque.

---

## Fase 3 — Backend API (`/admin/api`), Autenticación Moderna y RBAC

### Seguridad y Contrato Uniforme
- **Envelope JSON estándar**:
  - Éxito: `{ "ok": true, "data": ..., "meta"?: { "page", "limit", "total" } }`
  - Error: `{ "ok": false, "error": { "code", "message", "details"?: [...] } }`
- **Middlewares globales**: `app.set('trust proxy', 1)`, `helmet`, `cors`, `express-rate-limit` (más estricto en `/auth/login` y `/setup/complete`), `pino-http` (con redacción de `authorization`, `cookie` y contraseñas), `maintenanceMiddleware`.
- **Autenticación Moderna**:
  - Hash con **Argon2id**.
  - **Access Token JWT** de vida corta (15 min) en memoria + **Refresh Token** rotativo en cookie `HttpOnly; Secure; SameSite=Lax` (7–30 días).
  - Selector/cambio de tenant activo (`POST /admin/api/v1/auth/switch-tenant`) si el usuario pertenece a múltiples ISPs.
  - Listado y revocación de sesiones activas por dispositivo o todas a la vez.
  - Recuperación de contraseña enviando enlace vía `ApiConnection` de tipo `EMAIL_API` (ej. Resend/SendGrid).
  - Hooks listos para 2FA TOTP (`totpSecretEnc` / `totpEnabled`).
- **RBAC Granular**:
  - `requirePermission('settings.write')`, `requirePermission('users.manage')`, `requirePermission('roles.manage')`, `requirePermission('tenants.manage')`, `requirePermission('system.update')`.

### Tabla de Endpoints Principales (`/admin/api/v1`)
| Método | Endpoint | Permiso | Propósito |
| :--- | :--- | :--- | :--- |
| `GET` | `/admin/api/health` | Público | Salud de BD (`SELECT 1`), uptime, versión actual |
| `GET` | `/admin/api/v1/public/setup/status` | Público | `{ needsSetup: boolean }` (`true` solo si `User.count() === 0`) |
| `POST` | `/admin/api/v1/public/setup/complete` | Público (1 vez) | Crea `SUPERADMIN`, tenant inicial y branding; se autobloquea |
| `GET` | `/admin/api/v1/public/bootstrap-config` | Público | Branding y tema global (con override del tenant si aplica) |
| `POST` | `/admin/api/v1/auth/login` | Público | Login + emisión de Access Token y Refresh Cookie |
| `POST` | `/admin/api/v1/auth/refresh` | Cookie | Rotación de refresh token |
| `POST` | `/admin/api/v1/auth/logout` | Auth | Revoca sesión actual |
| `GET` | `/admin/api/v1/auth/sessions` | Auth | Lista dispositivos/sesiones activas |
| `DELETE` | `/admin/api/v1/auth/sessions/:id` | Auth | Revoca una sesión (o `/all`) |
| `POST` | `/admin/api/v1/auth/forgot-password` | Público | Envía enlace de recuperación vía `EMAIL_API` |
| `GET/PUT` | `/admin/api/v1/settings/company` | `settings.read/write` | Datos de empresa y carga de logos/favicon |
| `GET/PUT` | `/admin/api/v1/settings/appearance` | `settings.read/write` | Paleta/fondos claro-oscuro, tipografía, 6 toasts, 6 modales y 6 tablas |
| `POST` | `/admin/api/v1/settings/appearance/reset` | `settings.write` | Restaura valores estilo Vercel por defecto |
| `GET/POST` | `/admin/api/v1/settings/api-connections` | `settings.read/write` | Listar/crear conexiones cifradas (`AES-256-GCM`) |
| `PUT/DELETE` | `/admin/api/v1/settings/api-connections/:id` | `settings.write` | Actualizar/eliminar conexión |
| `POST` | `/admin/api/v1/settings/api-connections/:id/test` | `settings.write` | Probar conexión y guardar estado |
| `GET/POST` | `/admin/api/v1/users` | `users.manage` | Listar (server-side) / crear usuario con rol y tenant |
| `PUT/DELETE` | `/admin/api/v1/users/:id` | `users.manage` | Editar perfil, rol, estado o eliminar |
| `POST` | `/admin/api/v1/users/:id/reset-password` | `users.manage` | Restablecer contraseña |
| `GET/POST` | `/admin/api/v1/roles` | `roles.manage` | Listar/crear roles personalizados |
| `PUT/DELETE` | `/admin/api/v1/roles/:id` | `roles.manage` | Actualizar matriz visual de permisos |
| `GET/POST/PUT` | `/admin/api/v1/tenants` | `tenants.manage` | Gestión de ISPs (tenants), planes y estado |
| `GET` | `/admin/api/v1/system/updates/check` | `system.update` | Consultar commits/releases en GitHub |
| `POST` | `/admin/api/v1/system/updates/apply` | `system.update` | Ejecutar pipeline seguro con lock y backup |
| `GET` | `/admin/api/v1/system/updates/logs` | `system.update` | Historial de actualizaciones |

---

## Fase 4 — Asistente de Instalación (`/admin/setup`), Login Moderno Estilo Vercel y Shell Admin

### 1. First-Run Setup Wizard (`/admin/setup`)
Se activa **únicamente** cuando `User.count() === 0` en PostgreSQL:
- **Paso 1 — Diagnóstico**: Verifica conexión a PostgreSQL y variables críticas.
- **Paso 2 — Superadmin**: Crea la cuenta `SUPERADMIN` inicial con validación Zod.
- **Paso 3 — Tenant y Marca**: Configura el nombre comercial (`FASTLINE`), slug del tenant raíz y logo inicial.
- **Autobloqueo**: Al completar, redirige a `/admin/login` y el endpoint `/setup/complete` devuelve `403` permanentemente.

### 2. Login Moderno Estilo Vercel (`/admin/login`)
- **Estética**: Fondo monocromo con sutil grilla geométrica de puntos/líneas (`canvas`), tarjeta limpia de borde `1px`, botón primario sólido de alto contraste (negro en claro, blanco en oscuro), tipografía `Geist`/`Inter`.
- **Branding dinámico**: Hereda automáticamente logo claro/oscuro, nombre comercial y paleta de `SystemAppearance` sin parpadeo (anti-FOUC vía `localStorage` + script inline en `index.html`).
- **Experiencia de usuario**:
  - Toggle de tema claro/oscuro en la esquina.
  - Validación inline con Zod (correo y contraseña).
  - Mostrar/ocultar contraseña.
  - Manejo elegante de sesión expirada y redirección de retorno.
  - Enlace de recuperación de contraseña.
  - Guardas de ruta que redirigen a `/admin/setup` si `needsSetup: true` o a `/admin/login` si no hay sesión.

### 3. Shell del Panel Admin
- **Sidebar colapsable** con selector de tenant activo (ISP actual) para usuarios multi-tenant.
- **Topbar minimalista** con breadcrumb, toggle de tema y **Command Palette (`Ctrl+K` / `⌘K`)** para saltar rápidamente a usuarios, configuración, tenants o actualizaciones.
- **Consistencia UI**: *Skeletons* de carga en cada vista y *empty states* limpios con acción principal.

---

## Fase 5 — Módulo de Configuración Global (`/admin/settings`)

Incluye `SystemConfigProvider` con cálculo automático de contraste **WCAG** ($\ge 4.5:1$ para `--brand-primary-foreground`) y sincronización anti-FOUC.

| Pestaña | Campos y Capacidades |
| :--- | :--- |
| **1. Datos de la Empresa** | Razón social, nombre comercial, NIT/RUC, logos (claro/oscuro), favicon, correo soporte, teléfono, sitio web, dirección, país, moneda, zona horaria e idioma. |
| **2. Personalización Global** | Con **vista previa en vivo**, **presets rápidos** (*Vercel Minimal*, *Corporativo*, *Alto Contraste*) y botón *"Restaurar valores por defecto"*: <br>• **Modo Claro / Oscuro / Sistema** con colores configurables **independientes** para ambos modos (primario, secundario, acento, peligro) y contraste WCAG automático. <br>• **Fondos independientes** (`canvas` y `surface`) para modo claro y oscuro. <br>• **Tipografía** (Google Fonts / System UI) y escala (`compact` / `normal` / `comfortable`). <br>• **6 estilos de Modales de Confirmación** (`CLEAN`, `CENTERED_ICON`, `DESTRUCTIVE_BANNER`, `GLASS`, `MINIMAL_BORDER`, `SPLIT_ACTION`), backdrop, animación y botón *"Probar Modal"*. <br>• **6 estilos de Toasts modernos** (`MINIMAL`, `FILLED`, `GLASS`, `BORDERED`, `PILL_FLOATING`, `ACCENT_BAR`), posición, duración, barra de progreso y botón *"Probar Toast"*. <br>• **6 estilos de Tabla globales** (`MINIMAL_CLEAN`, `STRIPED_SOFT`, `BORDERED_GRID`, `CARD_ROWS`, `COMPACT_DENSE`, `ELEVATED_MODERN`) aplicados vía `<GlobalDataTable />` con búsqueda, ordenamiento y paginación *server-side*, exportación CSV y **responsive 100% sin desplazamiento horizontal** (conversión automática a tarjetas apiladas o filas colapsables en móvil/tablet). |
| **3. Conexiones API** | Gestión centralizada de integraciones externas (`EMAIL_API`, `PAYMENT`, `WEBHOOK`, `AI_PROVIDER`, `STORAGE`, `CUSTOM`) con URL base, tipo de auth, claves/tokens cifrados (`AES-256-GCM`), estado activo/inactivo y botón *"Probar conexión"*. |
| **4. Usuarios y Roles** | CRUD completo de usuarios (nombre, correo, contraseña/invitación, rol RBAC, asignación a tenant, activar/desactivar, restablecer contraseña) + subvista **Roles y Permisos** con **matriz visual de checkboxes** por módulo (`ver`, `crear`, `editar`, `eliminar`). |
| **5. Seguridad y Sesiones** | Dispositivos/sesiones activas con revocación individual o global, política de contraseñas y tabla de auditoría (`AuditLog`) usando `<GlobalDataTable />`. |

---

## Fase 6 — Actualizador del Sistema desde GitHub (`/admin/settings/updates`)

Exclusivo para `SUPERADMIN` (`system.update`). Diseñado para actualizar el código **sin perder ni sobrescribir datos de PostgreSQL**.

### Garantías de Seguridad
- **Nunca ejecuta** `prisma migrate reset` ni comandos destructivos.
- Por defecto opera en modo **solo código** (`runMigrations: false`). Cuando se activa `runMigrations: true`, ejecuta únicamente `npx prisma migrate deploy` (migraciones aditivas).
- **Backup automático** `pg_dump` previo a cada actualización, guardado fuera de `dist/`.
- **Archivos persistentes protegidos**: `.env`, `uploads/` y `backups/` están excluidos de Git y fuera de carpetas reemplazables.
- **Lock de concurrencia** (`tmp/update.lock`) y validación estricta de parámetros (sin inyección de comandos).

### Estrategia Híbrida
1. **VPS (`git_pull`, principal)**: `git fetch origin <branch>` -> guarda `PREVIOUS_SHA` -> `git reset --hard origin/<branch>` -> `npm ci` + `npm run build` -> sincroniza `apps/web/dist` y `apps/admin/dist`.
2. **Release precompilado (`release`, compatible con VPS de baja RAM o cPanel)**: Descarga `fastline-release-vX.Y.Z.tar.gz` desde GitHub Releases (con PAT cifrado si el repo es privado), verifica `SHA-256`, extrae en staging y realiza swap atómico.

### Flujo de Ejecución
1. `GET /updates/check`: Compara versión local vs GitHub y muestra changelog/commits pendientes.
2. Pre-flight check (sin lock activo, BD accesible, espacio en disco > 200 MB).
3. Activa `tmp/maintenance.flag` (HTTP `503` amigable excepto `/updates/status` y `/health`).
4. Backup `pg_dump` -> aplica actualización -> `prisma migrate deploy` (si se marcó).
5. Reinicio limpio: `pm2 reload fastline-api --update-env` (o `touch tmp/restart.txt` en cPanel).
6. Verifica `GET /admin/api/health` (hasta 5 reintentos). Si pasa, limpia flags y marca `SUCCESS`; si falla, hace **rollback automático** a `PREVIOUS_SHA` / snapshot previo y marca `ROLLED_BACK`.

---

## Fase 7 — Despliegue en VPS (Nginx + PM2 + SSL), CI/CD y Operación

### PM2 (`ecosystem.config.cjs`)
```js
module.exports = {
  apps: [
    {
      name: "fastline-api",
      script: "./apps/api/dist/server.js",
      instances: "max",
      exec_mode: "cluster",
      env: { NODE_ENV: "production", PORT: 3001, HOSTING_MODE: "vps" },
    },
  ],
};
```

### Nginx (`/etc/nginx/sites-available/fastline.conf`)
```nginx
server {
    listen 80;
    server_name tudominio.com www.tudominio.com;

    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;

    # 1. Backend API -> /admin/api
    location /admin/api/ {
        proxy_pass http://127.0.0.1:3001/admin/api/;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
    }

    # 2. Admin Panel SPA -> /admin
    location ^~ /admin {
        alias /var/www/fastline/admin;
        index index.html;
        try_files $uri $uri/ /admin/index.html;
    }

    # 3. Main Frontend SPA -> /
    location / {
        root /var/www/fastline/web;
        index index.html;
        try_files $uri $uri/ /index.html;
    }
}
```
> Habilitar HTTPS: `sudo certbot --nginx -d tudominio.com -d www.tudominio.com`.

### CI/CD (GitHub Actions) y Backups Automáticos
- **Pipeline**: En cada `push` a `main` o tag `v*` ejecuta `typecheck`, `lint`, `build` de los 3 workspaces y genera el tarball `fastline-release-vX.Y.Z.tar.gz` + `SHA256SUMS` en GitHub Releases (necesario para el modo híbrido del updater).
- **Cron diario de PostgreSQL (`0 3 * * *`)**:
  ```bash
  pg_dump "$DATABASE_URL" | gzip > $BACKUPS_DIR/db-$(date +%F).sql.gz
  find $BACKUPS_DIR -name "db-*.sql.gz" -mtime +14 -delete
  ```
- **Observabilidad**: Logs estructurados con Pino y monitoreo externo sobre `GET /admin/api/health`.

---

## Fase 8 — Backlog Ejecutable y Checklist de Verificación

| Fase | Entregable Principal | Criterio de Verificación |
| :--- | :--- | :--- |
| **Fase 1** | Monorepo + `DESIGN.md` (Vercel minimal) + DX local (`npm run dev` + `docker-compose.yml`) | `npm run build` exitoso en los 3 workspaces y proxy local sin CORS |
| **Fase 2** | `schema.prisma` (Core + Multi-tenant) + migración inicial + `seed.ts` idempotente | `prisma migrate deploy` y `seed` idempotente sin errores |
| **Fase 3** | API `/admin/api/v1` + Auth (Argon2id/JWT/Refresh) + RBAC + aislamiento `tenantId` | Login, refresh, revocación, switch-tenant y `200 OK` en `/admin/api/health` |
| **Fase 4** | `/admin/setup` + Login estilo Vercel + Shell Admin (`⌘K`, sidebar, tenant switcher) | Setup crea `SUPERADMIN` y se bloquea; deep links `/admin/*` sin 404 |
| **Fase 5** | Configuración Global (5 tabs) + `<GlobalDataTable />` + Matriz visual de Roles | Colores/fondos claro-oscuro independientes, 6 toasts, 6 modales y 6 tablas sin scroll horizontal |
| **Fase 6** | Actualizador GitHub In-App (Híbrido: `git_pull` + `release`) | Actualiza versión conservando datos de PostgreSQL y registra `SystemUpdateLog` |
| **Fase 7** | Deploy VPS (Nginx + PM2 + Certbot) + GitHub Actions + Backups `pg_dump` | HTTPS activo, backups verificados y release compilado en GitHub Actions |
| **Fase 8** | Pruebas smoke end-to-end y hardening | Auditoría de headers, rate limits, aislamiento multi-tenant y documentación operativa |

---

> **Siguiente paso**: Indícame si deseas ajustar algún detalle del plan o di **"Ejecuta la Fase 1"** para comenzar a crear la estructura del proyecto y el **Login moderno estilo Vercel** en `e:\FASTLINE`.

# Despliegue de FASTLINE en cPanel

Este paquete contiene dos archivos comprimidos listos para subir desde el **Administrador de Archivos** de cPanel:

- `fastline-cpanel-public_html.zip` → Frontend público (`/`) + Panel Admin (`/admin/`) + `.htaccess`
- `fastline-cpanel-api.zip` → Backend Node.js (`apps/api` + `packages/shared` compilados + `app.cjs` para Passenger + Prisma)

---

## 1. Base de datos PostgreSQL

1. En cPanel abre **PostgreSQL Databases** (o usa un PostgreSQL externo como Neon/Supabase/VPS).
2. Crea la base de datos y el usuario, y asígnale todos los privilegios.
3. Arma tu `DATABASE_URL`:
   ```env
   DATABASE_URL="postgresql://USUARIO:CLAVE@localhost:5432/NOMBRE_DB?schema=public"
   ```

---

## 2. Subir el Backend API (`fastline-api`)

1. En el **Administrador de Archivos**, ve al directorio raíz de tu cuenta (`/home/TU_USUARIO/`) — **fuera de `public_html`**.
2. Crea la carpeta `fastline-api`.
3. Sube y extrae `fastline-cpanel-api.zip` dentro de `/home/TU_USUARIO/fastline-api`.
4. Renombra `.env.cpanel.example` a `.env` y completa:
   - `DATABASE_URL`
   - `JWT_ACCESS_SECRET` (mín. 32 caracteres)
   - `JWT_REFRESH_SECRET` (mín. 32 caracteres)
   - `APP_ENCRYPTION_KEY` (exactamente 64 caracteres hex)
   - `CORS_ORIGIN` (ej. `https://tudominio.com,https://www.tudominio.com`)

---

## 3. Configurar Node.js en cPanel

1. Abre **Setup Node.js App** en cPanel y pulsa **Create Application**:
   - **Node.js version**: `20.x` o `22.x` (o la más alta LTS disponible)
   - **Application mode**: `Production`
   - **Application root**: `fastline-api`
   - **Application URL**: `tudominio.com/admin/api`
   - **Application startup file**: `app.cjs`
2. Guarda la aplicación y luego pulsa **Run NPM Install**.
   > Si prefieres hacerlo por Terminal/SSH de cPanel:
   > ```bash
   > source /home/TU_USUARIO/nodevenv/fastline-api/20/bin/activate
   > cd /home/TU_USUARIO/fastline-api
   > npm install --omit=dev
   > npx prisma generate --schema apps/api/prisma/schema.prisma
   > npx prisma db push --schema apps/api/prisma/schema.prisma
   > ```
   > (Ajusta el número `20` de `nodevenv` si elegiste otra versión de Node.)
3. Si es la primera instalación y deseas cargar los datos iniciales (seed):
   ```bash
   npx prisma db push --schema apps/api/prisma/schema.prisma
   npm run prisma:seed --workspace=@fastline/api
   ```
   *(O si `tsx` no está instalado por `--omit=dev`, ejecuta `npx tsx apps/api/prisma/seed.ts`.)*
4. Reinicia la app desde **Setup Node.js App** (o `touch tmp/restart.txt`).
5. Verifica salud en: `https://tudominio.com/admin/api/health`
   Debe responder `"status": "ok"` y `"db": "connected"`.

---

## 4. Subir los Frontends (`public_html`)

1. En el **Administrador de Archivos**, entra a `public_html/`.
2. Sube y extrae `fastline-cpanel-public_html.zip` directamente en `public_html/`.
3. Verifica que queden visibles (con **Mostrar archivos ocultos** activado):
   - `public_html/.htaccess`
   - `public_html/index.html`
   - `public_html/assets/...`
   - `public_html/admin/index.html`
   - `public_html/admin/assets/...`

---

## 5. Verificación final

- Frontend público: `https://tudominio.com/`
- Panel Admin / Setup: `https://tudominio.com/admin/`
- API Health: `https://tudominio.com/admin/api/health`

> **Nota sobre actualizaciones:** Las carpetas `uploads/` y `backups/` dentro de `fastline-api/` son persistentes. No las borres al reemplazar archivos en futuras actualizaciones.

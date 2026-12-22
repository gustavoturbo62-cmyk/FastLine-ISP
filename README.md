# FASTLINE — Base SaaS Multi-Tenant para ISP

> Stack: **TypeScript (strict)** · **Node.js (Express)** · **PostgreSQL (Prisma ORM)** · **React + Vite + Tailwind CSS**
> Visual: Minimalista estilo **Vercel moderno** (`DESIGN.md`)
> Enrutamiento: `/` (Frontend) · `/admin` (Panel Admin SPA) · `/admin/api` (Backend REST API)

## 1. Arranque Local (DX en 1 comando)

1. Copia variables de entorno:
   ```bash
   cp .env.example .env
   ```
2. Levanta PostgreSQL local (opcional con Docker):
   ```bash
   docker compose up -d
   ```
3. Instala dependencias, genera Prisma y corre seed idempotente:
   ```bash
   npm install
   npm run prisma:generate --workspace=@fastline/api
   npx prisma migrate dev --schema apps/api/prisma/schema.prisma
   npm run prisma:seed --workspace=@fastline/api
   ```
4. Inicia los 3 entornos en paralelo:
   ```bash
   npm run dev
   ```
   - Frontend público: `http://localhost:5173/`
   - Admin / Setup / Login estilo Vercel: `http://localhost:5174/admin/`
   - API Health: `http://localhost:3001/admin/api/health`

## 2. Despliegue en VPS (Ubuntu + Nginx + PM2 + SSL)

1. Construye el monorepo:
   ```bash
   npm ci
   npm run prisma:generate --workspace=@fastline/api
   npm run build
   ```
2. Copia `apps/web/dist` a `/var/www/fastline/web` y `apps/admin/dist` a `/var/www/fastline/admin`.
3. Arranca el API con PM2:
   ```bash
   pm2 start ecosystem.config.cjs
   pm2 save
   ```
4. Copia `deploy/nginx/fastline.conf` a `/etc/nginx/sites-available/fastline.conf`, habilítalo y activa HTTPS:
   ```bash
   sudo certbot --nginx -d tudominio.com -d www.tudominio.com
   ```
5. Programa el backup diario de PostgreSQL con `deploy/scripts/backup-db.sh`.

## 3. Actualizador desde GitHub (Zero-Data-Loss)
Disponible en `/admin/settings/updates` exclusivamente para `SUPERADMIN`:
- Estrategia híbrida: `git_pull` (VPS) y `release` precompilado (baja RAM / cPanel).
- Backup automático `pg_dump` previo, lock de concurrencia, modo mantenimiento y rollback automático.
- Nunca ejecuta `reset` ni migraciones destructivas.

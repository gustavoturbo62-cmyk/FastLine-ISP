#!/usr/bin/env bash
set -euo pipefail

DOMAIN="eunomiacrm.org"
APP_DIR="/opt/fastline"
WEB_ROOT="/var/www/fastline"
DB_NAME="fastline"
DB_USER="fastline"

echo "==> 1) Installing system dependencies (Node 22, PostgreSQL, Nginx, Certbot)..."
apt-get update -y
apt-get install -y curl ca-certificates gnupg nginx postgresql postgresql-contrib certbot python3-certbot-nginx openssl tar

if ! command -v node >/dev/null 2>&1 || [ "$(node -v | cut -d. -f1 | tr -d v)" -lt 20 ]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi

if ! command -v pm2 >/dev/null 2>&1; then
  npm install -g pm2
fi

echo "==> 2) Extracting app into ${APP_DIR}..."
mkdir -p "${APP_DIR}" "${WEB_ROOT}/web" "${WEB_ROOT}/admin" "${APP_DIR}/apps/api/uploads" "${APP_DIR}/apps/api/backups"
tar -xzf /root/fastline-deploy.tar.gz -C "${APP_DIR}"

echo "==> 3) Configuring PostgreSQL database (${DB_NAME})..."
systemctl enable --now postgresql
if [ ! -f "${APP_DIR}/.env" ]; then
  DB_PASS="$(openssl rand -hex 20)"
  JWT_ACCESS="$(openssl rand -hex 32)"
  JWT_REFRESH="$(openssl rand -hex 32)"
  ENC_KEY="$(openssl rand -hex 32)"

  sudo -u postgres psql -v ON_ERROR_STOP=1 <<SQL
DO \$\$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${DB_USER}') THEN
    CREATE ROLE ${DB_USER} WITH LOGIN PASSWORD '${DB_PASS}';
  ELSE
    ALTER ROLE ${DB_USER} WITH PASSWORD '${DB_PASS}';
  END IF;
END \$\$;
SQL

  if ! sudo -u postgres psql -tAc "SELECT 1 FROM pg_database WHERE datname='${DB_NAME}'" | grep -q 1; then
    sudo -u postgres createdb -O "${DB_USER}" "${DB_NAME}"
  fi

  cat > "${APP_DIR}/.env" <<ENV
NODE_ENV=production
PORT=3001
HOSTING_MODE=vps
DATABASE_URL="postgresql://${DB_USER}:${DB_PASS}@localhost:5432/${DB_NAME}?schema=public"
JWT_ACCESS_SECRET="${JWT_ACCESS}"
JWT_REFRESH_SECRET="${JWT_REFRESH}"
APP_ENCRYPTION_KEY="${ENC_KEY}"
CORS_ORIGIN="https://${DOMAIN},https://www.${DOMAIN},http://${DOMAIN},http://www.${DOMAIN}"
UPLOADS_DIR="./uploads"
BACKUPS_DIR="./backups"
ENV
  chmod 600 "${APP_DIR}/.env"
  echo "    Created ${APP_DIR}/.env with fresh production secrets."
else
  echo "    Existing ${APP_DIR}/.env preserved."
fi

echo "==> 4) Installing Node dependencies & generating Prisma client..."
cd "${APP_DIR}"
npm install --no-audit --no-fund
npx --workspace=@fastline/api prisma generate
set -a && source "${APP_DIR}/.env" && set +a
npx --workspace=@fastline/api prisma db push --skip-generate

echo "==> 5) Publishing built frontends to ${WEB_ROOT}..."
rm -rf "${WEB_ROOT}/web/"* "${WEB_ROOT}/admin/"*
cp -r "${APP_DIR}/apps/web/dist/." "${WEB_ROOT}/web/"
cp -r "${APP_DIR}/apps/admin/dist/." "${WEB_ROOT}/admin/"

echo "==> 6) Starting API with PM2..."
pm2 startOrReload "${APP_DIR}/ecosystem.config.cjs" --update-env
pm2 save
pm2 startup systemd -u root --hp /root >/dev/null 2>&1 || true

echo "==> 7) Configuring Nginx for ${DOMAIN}..."
cp "${APP_DIR}/deploy/nginx/fastline.conf" "/etc/nginx/sites-available/fastline"
ln -sf "/etc/nginx/sites-available/fastline" "/etc/nginx/sites-enabled/fastline"
rm -f /etc/nginx/sites-enabled/default
nginx -t
systemctl reload nginx

echo ""
echo "✅ FASTLINE desplegado en http://${DOMAIN}"
echo "   Para activar HTTPS (una vez que el DNS A apunte a 2.25.67.220):"
echo "   certbot --nginx -d ${DOMAIN} -d www.${DOMAIN}"

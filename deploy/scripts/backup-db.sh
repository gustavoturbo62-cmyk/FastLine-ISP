#!/usr/bin/env bash
set -euo pipefail

# Cron diario sugerido (03:00 AM):
# 0 3 * * * /var/www/fastline/deploy/scripts/backup-db.sh >> /var/log/fastline-backup.log 2>&1

umask 077
BACKUPS_DIR="${BACKUPS_DIR:-/var/backups/fastline}"
mkdir -p "$BACKUPS_DIR"
chmod 700 "$BACKUPS_DIR"

if [ -z "${DATABASE_URL:-}" ]; then
  echo "ERROR: DATABASE_URL no está definido." >&2
  exit 1
fi

OUT_FILE="$BACKUPS_DIR/db-$(date +%F_%H%M%S).sql.gz"
pg_dump "$DATABASE_URL" | gzip > "$OUT_FILE"
echo "Backup creado: $OUT_FILE"

# Retención de 14 días
find "$BACKUPS_DIR" -name "db-*.sql.gz" -mtime +14 -delete

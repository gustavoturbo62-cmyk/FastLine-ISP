import dns from 'node:dns';
import { createApp } from './app.js';

// Prefer IPv4 on cPanel/shared hosts where IPv6 egress to Google/Octuvia can hang until timeout
dns.setDefaultResultOrder('ipv4first');
import { env } from './config/env.js';
import { logger } from './lib/logger.js';
import { prisma } from './lib/prisma.js';
import { startAutoBillingScheduler } from './lib/autoBilling.js';
import { startBackupScheduler } from './lib/backupScheduler.js';

const app = createApp();

const server = app.listen(env.PORT, () => {
  logger.info(
    { port: env.PORT, env: env.NODE_ENV, hostingMode: env.HOSTING_MODE },
    `FASTLINE API listening on http://localhost:${env.PORT}/admin/api`,
  );
  // Safe, idempotent schema check for zero-downtime cPanel/VPS updates
  prisma
    .$executeRawUnsafe('ALTER TABLE "Message" ADD COLUMN IF NOT EXISTS "metadata" JSONB;')
    .then(() => logger.info('Schema check OK: Message.metadata'))
    .catch((err) => logger.warn({ err }, 'Schema check skipped: Message.metadata'));
  startAutoBillingScheduler();
  startBackupScheduler();
});

let shuttingDown = false;
async function gracefulShutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, 'Shutting down FASTLINE API gracefully...');

  // Close active Keep-Alive / SSE connections immediately so port 3001 is freed right away
  // (prevents EADDRINUSE race conditions during tsx watch reloads and fast restarts).
  server.closeAllConnections?.();
  server.close(async () => {
    try {
      await prisma.$disconnect();
    } catch (err) {
      logger.error({ err }, 'Error disconnecting Prisma');
    } finally {
      process.exit(0);
    }
  });
  setTimeout(() => process.exit(0), env.NODE_ENV === 'production' ? 5_000 : 1_000).unref();
}

process.on('SIGTERM', () => void gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => void gracefulShutdown('SIGINT'));
process.on('unhandledRejection', (err) => {
  logger.error({ err }, 'Unhandled promise rejection in FASTLINE API');
});

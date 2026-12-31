import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import pinoHttp from 'pino-http';
import { env, allowedOrigins } from './config/env.js';
import { logger } from './lib/logger.js';
import { prisma } from './lib/prisma.js';
import { sendError, sendOk } from './lib/response.js';
import { wrapAppAsyncHandlers } from './lib/asyncErrors.js';
import { maintenanceMiddleware } from './middlewares/maintenance.js';
import { publicRouter } from './routes/public.js';
import { authRouter } from './routes/auth.js';
import { settingsRouter } from './routes/settings.js';
import { usersRouter } from './routes/users.js';
import { customersRouter } from './routes/customers.js';
import { servicesRouter } from './routes/services.js';
import { installationsRouter } from './routes/installations.js';
import { messagesRouter } from './routes/messages.js';
import { mailRouter } from './routes/mail.js';
import { tenantsRouter } from './routes/tenants.js';
import { readVersionMeta, updatesRouter } from './routes/updates.js';
import { ftthRouter } from './routes/ftth.js';
import { techniciansRouter } from './routes/technicians.js';
import { receiptsRouter } from './routes/receipts.js';
import { hrPublicRouter, hrRouter } from './routes/hr.js';
import { dashboardRouter } from './routes/dashboard.js';
import { reportsRouter } from './routes/reports.js';
import { inventoryRouter } from './routes/inventory.js';
import { inventoryRequestsRouter } from './routes/inventoryRequests.js';
import { networkRouter } from './routes/network.js';
import { ipamRouter } from './routes/ipam.js';
import { ispConfigRouter } from './routes/ispConfig.js';
import { backupsRouter } from './routes/backups.js';

const APP_VERSION = '0.1.0';
const startTime = Date.now();

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);

  app.use(helmet());
  app.use(
    cors({
      origin: (origin, callback) => {
        const isDevLan =
          env.NODE_ENV === 'development' &&
          Boolean(
            origin &&
              /^http:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?$/.test(
                origin,
              ),
          );
        if (!origin || allowedOrigins.includes(origin) || isDevLan) {
          return callback(null, true);
        }
        return callback(new Error('Origin not allowed by CORS'));
      },
      credentials: true,
    }),
  );

  app.use(cookieParser());
  app.use(
    express.json({
      limit: '15mb',
      verify: (req, _res, buf) => {
        if (req.url && req.url.includes('/webhooks/')) {
          (req as express.Request & { rawBody?: string }).rawBody = buf.toString('utf8');
        }
      },
    }),
  );
  app.use(
    pinoHttp({
      logger,
      redact: {
        paths: ['req.headers.authorization', 'req.headers.cookie'],
        censor: '[REDACTED]',
      },
    }),
  );
  app.use('/admin/api', maintenanceMiddleware);

  const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 500,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      ok: false,
      error: {
        code: 'RATE_LIMITED',
        message: 'Demasiadas solicitudes. Intenta nuevamente en unos minutos.',
      },
    },
  });

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 20,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      ok: false,
      error: {
        code: 'RATE_LIMITED',
        message: 'Demasiados intentos de autenticación. Espera unos minutos.',
      },
    },
  });

  app.use('/admin/api', apiLimiter);
  app.use('/admin/api/v1/auth/login', authLimiter);
  app.use('/admin/api/v1/auth/login-pin', authLimiter);
  app.use('/admin/api/v1/auth/login-customer', authLimiter);
  app.use('/admin/api/v1/auth/refresh', authLimiter);
  app.use('/admin/api/v1/auth/forgot-password', authLimiter);
  app.use('/admin/api/v1/hr/attendance/unlock-totp', authLimiter);
  app.use('/admin/api/v1/public/consulta', authLimiter);
  app.use('/admin/api/v1/public/receipts', authLimiter);
  app.use('/admin/api/v1/public/installations', authLimiter);
  app.use('/admin/api/v1/public/staff', authLimiter);
  app.use('/admin/api/v1/public/coverage/check', authLimiter);
  app.use('/admin/api/v1/public/leads', authLimiter);
  app.use('/admin/api/v1/public/claims', authLimiter);
  app.use('/admin/api/v1/public/faults', authLimiter);
  app.use('/admin/api/v1/public/receipts/payment-proof', authLimiter);
  app.use('/admin/api/v1/public/setup/complete', authLimiter);
  app.use('/admin/api/v1/public/suspension', authLimiter);

  // Healthcheck with live PostgreSQL ping
  app.get('/admin/api/health', async (_req, res) => {
    let dbStatus: 'connected' | 'disconnected' = 'disconnected';
    try {
      await prisma.$queryRaw`SELECT 1`;
      dbStatus = 'connected';
    } catch {
      dbStatus = 'disconnected';
    }
    sendOk(res, {
      status: 'ok',
      service: 'fastline-api',
      version: APP_VERSION,
      build: readVersionMeta()?.sha ?? null,
      hostingMode: env.HOSTING_MODE,
      uptimeSeconds: Math.floor((Date.now() - startTime) / 1000),
      db: dbStatus,
    });
  });

  // v1 Routes
  app.use('/admin/api/v1/public', publicRouter);
  app.use('/admin/api/v1/public', hrPublicRouter);
  app.use('/admin/api/v1/auth', authRouter);
  app.use('/admin/api/v1/settings', settingsRouter);
  // Mount messagesRouter, inventoryRouter, networkRouter, and updatesRouter BEFORE routers with router.use(requireAuth) on /admin/api/v1
  // so SSE endpoints (?token=...), public webhooks, and /updates/status are not blocked by Bearer-only auth middleware.
  app.use('/admin/api/v1/system/updates', updatesRouter);
  app.use('/admin/api/v1/updates', updatesRouter);
  app.use('/admin/api/v1', messagesRouter);
  app.use('/admin/api/v1', inventoryRouter);
  app.use('/admin/api/v1', inventoryRequestsRouter);
  app.use('/admin/api/v1', networkRouter);
  app.use('/admin/api/v1', ipamRouter);
  app.use('/admin/api/v1', ispConfigRouter);
  app.use('/admin/api/v1', backupsRouter);
  app.use('/admin/api/v1', mailRouter);
  app.use('/admin/api/v1', usersRouter);
  app.use('/admin/api/v1', customersRouter);
  app.use('/admin/api/v1', servicesRouter);
  app.use('/admin/api/v1', installationsRouter);
  app.use('/admin/api/v1', tenantsRouter);
  app.use('/admin/api/v1', ftthRouter);
  app.use('/admin/api/v1', techniciansRouter);
  app.use('/admin/api/v1', receiptsRouter);
  app.use('/admin/api/v1', hrRouter);
  app.use('/admin/api/v1/dashboard', dashboardRouter);
  app.use('/admin/api/v1/reports', reportsRouter);

  // Forward rejected async route promises to the global error handler (Express 4 fix)
  wrapAppAsyncHandlers(app);

  // 404 handler for unknown API routes
  app.use('/admin/api', (_req, res) => {
    sendError(res, 404, 'NOT_FOUND', 'Endpoint no encontrado.');
  });

  // Global error handler
  app.use(
    (
      err: Error & { code?: string },
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction,
    ) => {
      logger.error({ err, code: err?.code }, 'Unhandled API error');
      if (res.headersSent) return;

      if (err?.code === 'P2021' || err?.code === 'P2022') {
        sendError(
          res,
          500,
          'DB_SCHEMA_OUTDATED',
          'Faltan tablas o columnas en la base de datos. Actualiza con la opción de sincronizar base de datos (Prisma db push).',
        );
        return;
      }

      sendError(
        res,
        500,
        err?.code || 'INTERNAL_ERROR',
        env.NODE_ENV === 'production'
          ? 'Error interno del servidor.'
          : err.message,
      );
    },
  );

  return app;
}

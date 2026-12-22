import { createApp } from './app.js';
import { env } from './config/env.js';
import { logger } from './lib/logger.js';
import { startAutoBillingScheduler } from './lib/autoBilling.js';

const app = createApp();

app.listen(env.PORT, () => {
  logger.info(
    { port: env.PORT, env: env.NODE_ENV, hostingMode: env.HOSTING_MODE },
    `FASTLINE API listening on http://localhost:${env.PORT}/admin/api`,
  );
  startAutoBillingScheduler();
});

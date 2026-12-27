// cPanel Phusion Passenger startup wrapper for FASTLINE API (ESM)
// En cPanel -> Setup Node.js App:
//   - Application root: fastline-api (fuera de public_html)
//   - Application URL: tudominio.com/admin/api
//   - Application startup file: app.cjs

const path = require('node:path');
const { pathToFileURL } = require('node:url');

process.env.HOSTING_MODE = process.env.HOSTING_MODE || 'cpanel';
process.env.NODE_ENV = process.env.NODE_ENV || 'production';

const serverEntry = path.resolve(__dirname, 'apps', 'api', 'dist', 'server.js');

import(pathToFileURL(serverEntry).href).catch((err) => {
  console.error('[FASTLINE cPanel] Failed to start API server:', err);
  process.exit(1);
});

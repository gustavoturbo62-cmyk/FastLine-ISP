import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const isProd = process.env.NODE_ENV === 'production';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(3001),
  HOSTING_MODE: z.enum(['vps', 'cpanel']).default('vps'),
  DATABASE_URL: isProd
    ? z.string().min(1, 'DATABASE_URL is required in production')
    : z.string().default('postgresql://fastline:fastline_dev@localhost:5432/fastline?schema=public'),
  JWT_ACCESS_SECRET: isProd
    ? z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters')
    : z.string().default('dev-access-secret-replace-in-production-32chars'),
  JWT_REFRESH_SECRET: isProd
    ? z.string().min(32, 'JWT_REFRESH_SECRET must be at least 32 characters')
    : z.string().default('dev-refresh-secret-replace-in-production-32chars'),
  APP_ENCRYPTION_KEY: isProd
    ? z.string().length(64, 'APP_ENCRYPTION_KEY must be a 32-byte hex string (64 chars)')
    : z.string().default('0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'),
  CORS_ORIGIN: z.string().default('http://localhost:5173,http://localhost:5174'),
  UPLOADS_DIR: z.string().default('./uploads'),
  BACKUPS_DIR: z.string().default('./backups'),
  PUBLIC_HTML_DIR: z.string().optional(),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('❌ Invalid environment variables:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
export const allowedOrigins = env.CORS_ORIGIN.split(',')
  .map((o) => o.trim())
  .filter(Boolean);

import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { decryptSecret, encryptSecret } from '../lib/crypto.js';
import { requireAuth, requirePermission } from '../middlewares/auth.js';
import { MAINTENANCE_FLAG_PATH } from '../middlewares/maintenance.js';
import { sendError, sendOk } from '../lib/response.js';

const execFileAsync = promisify(execFile);
const CURRENT_VERSION = '0.1.0';
const DEFAULT_REPO_URL = 'https://github.com/gustavoturbo62-cmyk/FastLine-ISP.git';

function resolveRepoRoot(): string {
  const cwd = process.cwd();
  if (fs.existsSync(path.join(cwd, 'package.json')) && fs.existsSync(path.join(cwd, 'apps', 'api'))) {
    return cwd;
  }
  const parent2 = path.resolve(cwd, '../..');
  if (fs.existsSync(path.join(parent2, 'apps', 'api'))) {
    return parent2;
  }
  return cwd;
}

const REPO_ROOT = resolveRepoRoot();
const LOCK_FILE_PATH = path.join(REPO_ROOT, 'tmp', 'update.lock');

async function getCurrentCommitSha(): Promise<string | null> {
  try {
    const { stdout } = await execFileAsync('git', ['rev-parse', '--short=7', 'HEAD'], {
      cwd: REPO_ROOT,
    });
    const sha = stdout.trim();
    return sha || null;
  } catch {
    return null;
  }
}

function parseGitHubRepo(url: string): { owner: string; repo: string } | null {
  const match = url.match(/github\.com[:/]([^/]+)\/([^/.]+)/i);
  if (!match) return null;
  return { owner: match[1], repo: match[2] };
}

function copyDirRecursive(src: string, dest: string) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(dest)) {
    fs.rmSync(path.join(dest, entry), { recursive: true, force: true });
  }
  fs.cpSync(src, dest, { recursive: true });
}

export const updatesRouter = Router();

// Prevent browser HTTP 304 stale caching on updater endpoints
updatesRouter.use((_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  next();
});

// Status endpoint remains accessible during maintenance mode
updatesRouter.get('/status', async (_req, res) => {
  const currentSha = await getCurrentCommitSha();
  return sendOk(res, {
    updating: fs.existsSync(LOCK_FILE_PATH),
    maintenance: fs.existsSync(MAINTENANCE_FLAG_PATH),
    currentVersion: CURRENT_VERSION,
    currentSha,
  });
});

updatesRouter.use(requireAuth, requirePermission('system.update'));

const updateConfigSchema = z.object({
  repoUrl: z.string().trim(),
  branch: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9._/-]+$/, 'Nombre de rama inválido')
    .default('main'),
  strategy: z.enum(['git_pull', 'release']).default('git_pull'),
  githubToken: z.string().optional(),
  autoBackupDb: z.boolean().default(true),
  runMigrations: z.boolean().default(false),
});

updatesRouter.get('/config', async (_req, res) => {
  const cfg = await prisma.systemUpdateConfig.findUnique({ where: { id: 'default' } });
  return sendOk(res, {
    repoUrl: cfg?.repoUrl || DEFAULT_REPO_URL,
    branch: cfg?.branch ?? 'main',
    strategy: cfg?.strategy ?? 'git_pull',
    hasGithubToken: Boolean(cfg?.githubTokenEnc),
    autoBackupDb: cfg?.autoBackupDb ?? true,
    runMigrations: cfg?.runMigrations ?? false,
  });
});

updatesRouter.put('/config', async (req, res) => {
  const parsed = updateConfigSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(
      res,
      400,
      'VALIDATION_ERROR',
      'Configuración de actualización inválida.',
      parsed.error.flatten().fieldErrors,
    );
  }
  const d = parsed.data;
  const saved = await prisma.systemUpdateConfig.upsert({
    where: { id: 'default' },
    update: {
      repoUrl: d.repoUrl || DEFAULT_REPO_URL,
      branch: d.branch,
      strategy: d.strategy,
      autoBackupDb: d.autoBackupDb,
      runMigrations: d.runMigrations,
      ...(d.githubToken ? { githubTokenEnc: encryptSecret(d.githubToken) } : {}),
    },
    create: {
      id: 'default',
      repoUrl: d.repoUrl || DEFAULT_REPO_URL,
      branch: d.branch,
      strategy: d.strategy,
      autoBackupDb: d.autoBackupDb,
      runMigrations: d.runMigrations,
      githubTokenEnc: d.githubToken ? encryptSecret(d.githubToken) : null,
    },
  });
  return sendOk(res, {
    repoUrl: saved.repoUrl,
    branch: saved.branch,
    strategy: saved.strategy,
    hasGithubToken: Boolean(saved.githubTokenEnc),
    autoBackupDb: saved.autoBackupDb,
    runMigrations: saved.runMigrations,
  });
});

updatesRouter.get('/check', async (_req, res) => {
  const cfg = await prisma.systemUpdateConfig.findUnique({ where: { id: 'default' } });
  const repoUrl = cfg?.repoUrl || DEFAULT_REPO_URL;
  const branch = cfg?.branch || 'main';
  const strategy = cfg?.strategy || 'git_pull';
  const repoInfo = parseGitHubRepo(repoUrl);
  const currentSha = await getCurrentCommitSha();

  if (!repoInfo) {
    return sendOk(res, {
      currentVersion: CURRENT_VERSION,
      currentSha,
      latestVersion: currentSha ?? CURRENT_VERSION,
      latestSha: currentSha,
      hasUpdate: false,
      configured: false,
      message: 'Configura la URL del repositorio de GitHub para verificar nuevas versiones.',
    });
  }

  try {
    const headers: Record<string, string> = {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'FASTLINE-Updater/0.1.0',
    };
    if (cfg?.githubTokenEnc) {
      headers.Authorization = `Bearer ${decryptSecret(cfg.githubTokenEnc)}`;
    }

    const endpoint =
      strategy === 'release'
        ? `https://api.github.com/repos/${repoInfo.owner}/${repoInfo.repo}/releases/latest`
        : `https://api.github.com/repos/${repoInfo.owner}/${repoInfo.repo}/commits/${encodeURIComponent(branch)}`;

    const resp = await fetch(endpoint, { headers, signal: AbortSignal.timeout(8000) });
    if (!resp.ok) {
      return sendOk(res, {
        currentVersion: CURRENT_VERSION,
        currentSha,
        latestVersion: currentSha ?? CURRENT_VERSION,
        latestSha: currentSha,
        hasUpdate: false,
        configured: true,
        message: `GitHub API devolvió HTTP ${resp.status}. Verifica la URL, rama o token.`,
      });
    }

    const data = (await resp.json()) as {
      tag_name?: string;
      body?: string;
      sha?: string;
      commit?: { message?: string; author?: { date?: string } };
      published_at?: string;
    };

    if (strategy === 'release') {
      const latestTag = (data.tag_name ?? CURRENT_VERSION).replace(/^v/i, '');
      return sendOk(res, {
        currentVersion: CURRENT_VERSION,
        currentSha,
        latestVersion: latestTag,
        latestSha: null,
        hasUpdate: latestTag !== CURRENT_VERSION,
        configured: true,
        changelog: data.body ?? 'Sin notas de versión.',
        publishedAt: data.published_at ?? null,
      });
    }

    const latestSha = (data.sha ?? '').slice(0, 7) || null;
    const hasUpdate = Boolean(latestSha && currentSha ? latestSha !== currentSha : false);

    return sendOk(res, {
      currentVersion: CURRENT_VERSION,
      currentSha,
      latestVersion: latestSha ?? CURRENT_VERSION,
      latestSha,
      hasUpdate,
      configured: true,
      changelog: data.commit?.message ?? 'Sin notas de versión.',
      publishedAt: data.commit?.author?.date ?? null,
      message: currentSha
        ? hasUpdate
          ? `Nueva actualización disponible (${currentSha} → ${latestSha}).`
          : `Tu sistema ya está actualizado en el último commit (${currentSha}).`
        : 'Este directorio aún no está vinculado a Git.',
    });
  } catch (err) {
    return sendError(
      res,
      502,
      'GITHUB_ERROR',
      err instanceof Error ? err.message : 'No se pudo consultar GitHub.',
    );
  }
});

updatesRouter.post('/apply', async (req, res) => {
  if (fs.existsSync(LOCK_FILE_PATH)) {
    return sendError(res, 409, 'UPDATE_IN_PROGRESS', 'Ya existe una actualización en curso.');
  }

  const cfg = await prisma.systemUpdateConfig.findUnique({ where: { id: 'default' } });
  const branch = cfg?.branch || 'main';
  const strategy = cfg?.strategy || 'git_pull';
  const autoBackupDb = cfg?.autoBackupDb ?? true;
  const runMigrations = cfg?.runMigrations ?? false;

  fs.mkdirSync(path.dirname(LOCK_FILE_PATH), { recursive: true });
  fs.writeFileSync(LOCK_FILE_PATH, new Date().toISOString());
  fs.writeFileSync(MAINTENANCE_FLAG_PATH, new Date().toISOString());

  const fromSha = await getCurrentCommitSha();
  const logEntry = await prisma.systemUpdateLog.create({
    data: {
      triggeredById: req.auth!.sub,
      fromVersion: fromSha ? `${CURRENT_VERSION} · ${fromSha}` : CURRENT_VERSION,
      toVersion: branch,
      status: 'RUNNING',
      outputLog: `[${new Date().toISOString()}] Iniciando actualización segura (${strategy})...\n`,
    },
  });

  const logs: string[] = [];
  let backupPath: string | null = null;
  let previousSha: string | null = null;
  let toSha: string | null = fromSha;

  const pushLog = (line: string) => {
    logs.push(`[${new Date().toLocaleTimeString('es-PE', { hour12: false })}] ${line}`);
  };

  try {
    // 1. Optional PostgreSQL backup (read-only dump — never modifies data)
    if (autoBackupDb && process.env.DATABASE_URL) {
      const backupsDir = path.resolve(REPO_ROOT, 'apps', 'api', 'backups');
      fs.mkdirSync(backupsDir, { recursive: true });
      backupPath = path.join(backupsDir, `pre-update-${Date.now()}.sql`);
      try {
        // Strip Prisma-only ?schema=... query parameter so pg_dump accepts the URI
        let dumpUrl = process.env.DATABASE_URL;
        try {
          const parsedUrl = new URL(dumpUrl);
          parsedUrl.searchParams.delete('schema');
          dumpUrl = parsedUrl.toString();
        } catch {
          // keep original URL if not parseable
        }
        await execFileAsync('pg_dump', [dumpUrl, '-f', backupPath]);
        pushLog(`Backup PostgreSQL creado: ${path.basename(backupPath)}`);
      } catch (dumpErr) {
        pushLog(
          `Aviso: pg_dump no disponible (${dumpErr instanceof Error ? dumpErr.message : 'error'}).`,
        );
      }
    }

    // 2. Pull latest code (never touches .env, uploads/, backups/ or DB)
    if (strategy === 'git_pull') {
      const { stdout: shaOut } = await execFileAsync('git', ['rev-parse', '--short=7', 'HEAD'], {
        cwd: REPO_ROOT,
      });
      previousSha = shaOut.trim();
      pushLog(`Commit previo (rollback): ${previousSha}`);

      await execFileAsync('git', ['fetch', 'origin', branch], { cwd: REPO_ROOT });
      await execFileAsync('git', ['reset', '--hard', `origin/${branch}`], { cwd: REPO_ROOT });

      const { stdout: nextShaOut } = await execFileAsync('git', ['rev-parse', '--short=7', 'HEAD'], {
        cwd: REPO_ROOT,
      });
      toSha = nextShaOut.trim();
      pushLog(`Código actualizado a origin/${branch} (${toSha})`);
    }

    // 3. Optional additive Prisma schema push (NEVER --accept-data-loss)
    if (runMigrations) {
      await execFileAsync('npx', ['--workspace=@fastline/api', 'prisma', 'db', 'push', '--skip-generate'], {
        cwd: REPO_ROOT,
      });
      pushLog('Esquema Prisma sincronizado de forma aditiva (sin pérdida de datos).');
    } else {
      pushLog('Modo solo código: base de datos PostgreSQL intacta.');
    }

    // 3.5 Install ALL dependencies including devDependencies (needed for tsc/vite builds)
    // Explicitly force --include=dev because PM2 runs with NODE_ENV=production
    pushLog('Verificando dependencias (npm install --include=dev)...');
    const buildEnv = { ...process.env, NODE_ENV: 'development' };
    await execFileAsync('npm', ['install', '--include=dev', '--no-audit', '--no-fund'], {
      cwd: REPO_ROOT,
      env: buildEnv,
      timeout: 180_000,
    });

    // 3.6 Regenerate Prisma Client after npm install so @fastline/api tsc always has fresh types
    pushLog('Generando cliente Prisma (prisma:generate)...');
    await execFileAsync('npm', ['run', 'prisma:generate', '--workspace=@fastline/api'], {
      cwd: REPO_ROOT,
      env: buildEnv,
      timeout: 120_000,
    });

    // 4. Rebuild production bundles
    pushLog('Compilando paquetes de producción (npm run build)...');
    await execFileAsync('npm', ['run', 'build'], {
      cwd: REPO_ROOT,
      env: buildEnv,
      timeout: 180_000,
    });
    pushLog('Compilación completada correctamente.');

    // 5. Publish static bundles to Nginx root if on VPS
    const vpsWebRoot = '/var/www/fastline/web';
    const vpsAdminRoot = '/var/www/fastline/admin';
    if (fs.existsSync(vpsWebRoot) && fs.existsSync(path.join(REPO_ROOT, 'apps/web/dist'))) {
      copyDirRecursive(path.join(REPO_ROOT, 'apps/web/dist'), vpsWebRoot);
      pushLog('Frontend web publicado en /var/www/fastline/web');
    }
    if (fs.existsSync(vpsAdminRoot) && fs.existsSync(path.join(REPO_ROOT, 'apps/admin/dist'))) {
      copyDirRecursive(path.join(REPO_ROOT, 'apps/admin/dist'), vpsAdminRoot);
      pushLog('Panel admin publicado en /var/www/fastline/admin');
    }

    await prisma.systemUpdateLog.update({
      where: { id: logEntry.id },
      data: {
        status: 'SUCCESS',
        toVersion: toSha ? `${CURRENT_VERSION} · ${toSha}` : branch,
        backupPath,
        outputLog: logs.join('\n'),
        finishedAt: new Date(),
      },
    });

    // Clear lock files before reloading PM2
    if (fs.existsSync(LOCK_FILE_PATH)) fs.unlinkSync(LOCK_FILE_PATH);
    if (fs.existsSync(MAINTENANCE_FLAG_PATH)) fs.unlinkSync(MAINTENANCE_FLAG_PATH);

    // Trigger graceful PM2 reload after sending HTTP response (only in production VPS)
    if (process.env.NODE_ENV === 'production') {
      const reloadTimer = setTimeout(() => {
        execFile('pm2', ['reload', 'fastline-api', '--update-env'], { cwd: REPO_ROOT }, () => {
          // ignore if pm2 is unavailable
        });
      }, 1200);
      reloadTimer.unref?.();
    }

    return sendOk(res, {
      id: logEntry.id,
      status: 'SUCCESS',
      fromSha: previousSha,
      toSha,
      logs,
      reloading: process.env.NODE_ENV === 'production',
    });
  } catch (err) {
    const execErr = err as Error & { stdout?: string; stderr?: string };
    const details = [execErr?.stdout, execErr?.stderr]
      .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
      .join('\n')
      .trim();
    const errMsg = err instanceof Error ? err.message : 'Error durante la actualización';
    pushLog(`ERROR: ${errMsg}${details ? `\n${details.slice(0, 2000)}` : ''}`);
    let finalStatus: 'FAILED' | 'ROLLED_BACK' = 'FAILED';

    if (previousSha) {
      try {
        await execFileAsync('git', ['reset', '--hard', previousSha], { cwd: REPO_ROOT });
        pushLog(`Rollback automático ejecutado a ${previousSha}`);
        finalStatus = 'ROLLED_BACK';
      } catch {
        pushLog('No se pudo completar el rollback automático.');
      }
    }

    await prisma.systemUpdateLog.update({
      where: { id: logEntry.id },
      data: {
        status: finalStatus,
        backupPath,
        outputLog: logs.join('\n'),
        finishedAt: new Date(),
      },
    });

    return sendError(res, 500, 'UPDATE_FAILED', errMsg, { logs });
  } finally {
    if (fs.existsSync(LOCK_FILE_PATH)) fs.unlinkSync(LOCK_FILE_PATH);
    if (fs.existsSync(MAINTENANCE_FLAG_PATH)) fs.unlinkSync(MAINTENANCE_FLAG_PATH);
  }
});

updatesRouter.get('/logs', async (_req, res) => {
  const logs = await prisma.systemUpdateLog.findMany({
    orderBy: { startedAt: 'desc' },
    take: 50,
    include: { triggeredBy: { select: { fullName: true, email: true } } },
  });
  return sendOk(res, logs);
});

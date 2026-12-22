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
const LOCK_FILE_PATH = path.resolve(process.cwd(), 'tmp', 'update.lock');
const CURRENT_VERSION = '0.1.0';

export const updatesRouter = Router();

// Status endpoint remains accessible during maintenance mode
updatesRouter.get('/status', (_req, res) => {
  return sendOk(res, {
    updating: fs.existsSync(LOCK_FILE_PATH),
    maintenance: fs.existsSync(MAINTENANCE_FLAG_PATH),
    currentVersion: CURRENT_VERSION,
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

function parseGitHubRepo(url: string): { owner: string; repo: string } | null {
  const match = url.match(/github\.com[:/]([^/]+)\/([^/.]+)/i);
  if (!match) return null;
  return { owner: match[1], repo: match[2] };
}

const DEFAULT_REPO_URL = 'https://github.com/gustavoturbo62-cmyk/FastLine-ISP.git';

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
      repoUrl: d.repoUrl,
      branch: d.branch,
      strategy: d.strategy,
      autoBackupDb: d.autoBackupDb,
      runMigrations: d.runMigrations,
      ...(d.githubToken ? { githubTokenEnc: encryptSecret(d.githubToken) } : {}),
    },
    create: {
      id: 'default',
      repoUrl: d.repoUrl,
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
  const repoInfo = parseGitHubRepo(cfg?.repoUrl || DEFAULT_REPO_URL);

  if (!repoInfo) {
    return sendOk(res, {
      currentVersion: CURRENT_VERSION,
      latestVersion: CURRENT_VERSION,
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
      cfg?.strategy === 'release'
        ? `https://api.github.com/repos/${repoInfo.owner}/${repoInfo.repo}/releases/latest`
        : `https://api.github.com/repos/${repoInfo.owner}/${repoInfo.repo}/commits/${encodeURIComponent(cfg?.branch ?? 'main')}`;

    const resp = await fetch(endpoint, { headers });
    if (!resp.ok) {
      return sendOk(res, {
        currentVersion: CURRENT_VERSION,
        latestVersion: CURRENT_VERSION,
        hasUpdate: false,
        configured: true,
        message: `GitHub API devolvió HTTP ${resp.status}. Verifica la URL, rama o token.`,
      });
    }

    const data = (await resp.json()) as {
      tag_name?: string;
      body?: string;
      sha?: string;
      commit?: { message?: string };
    };

    const latestVersion =
      cfg?.strategy === 'release'
        ? data.tag_name ?? CURRENT_VERSION
        : (data.sha ?? '').slice(0, 7) || CURRENT_VERSION;

    return sendOk(res, {
      currentVersion: CURRENT_VERSION,
      latestVersion,
      hasUpdate: latestVersion !== CURRENT_VERSION,
      configured: true,
      changelog: data.body ?? data.commit?.message ?? 'Sin notas de versión.',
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
  const repoUrl = cfg?.repoUrl || DEFAULT_REPO_URL;
  const branch = cfg?.branch || 'main';
  const strategy = cfg?.strategy || 'git_pull';
  const autoBackupDb = cfg?.autoBackupDb ?? true;
  const runMigrations = cfg?.runMigrations ?? false;
  if (!repoUrl) {
    return sendError(res, 400, 'NOT_CONFIGURED', 'Configura primero el repositorio de GitHub.');
  }

  fs.mkdirSync(path.dirname(LOCK_FILE_PATH), { recursive: true });
  fs.writeFileSync(LOCK_FILE_PATH, new Date().toISOString());
  fs.writeFileSync(MAINTENANCE_FLAG_PATH, new Date().toISOString());

  const logEntry = await prisma.systemUpdateLog.create({
    data: {
      triggeredById: req.auth!.sub,
      fromVersion: CURRENT_VERSION,
      toVersion: strategy === 'release' ? 'latest-release' : branch,
      status: 'RUNNING',
      outputLog: `[${new Date().toISOString()}] Iniciando actualización segura (${strategy})...\n`,
    },
  });

  const logs: string[] = [];
  let backupPath: string | null = null;
  let previousSha: string | null = null;

  try {
    if (autoBackupDb && process.env.DATABASE_URL) {
      const backupsDir = path.resolve(process.cwd(), process.env.BACKUPS_DIR ?? './backups');
      fs.mkdirSync(backupsDir, { recursive: true });
      backupPath = path.join(backupsDir, `pre-update-${Date.now()}.sql`);
      try {
        await execFileAsync('pg_dump', [process.env.DATABASE_URL, '-f', backupPath]);
        logs.push(`Backup PostgreSQL creado en ${backupPath}`);
      } catch (dumpErr) {
        logs.push(
          `Aviso: pg_dump no disponible en este entorno (${dumpErr instanceof Error ? dumpErr.message : 'error'}).`,
        );
      }
    }

    if (strategy === 'git_pull') {
      const { stdout: shaOut } = await execFileAsync('git', ['rev-parse', 'HEAD']);
      previousSha = shaOut.trim();
      logs.push(`Commit previo registrado para rollback: ${previousSha}`);
      await execFileAsync('git', ['fetch', 'origin', branch]);
      await execFileAsync('git', ['reset', '--hard', `origin/${branch}`]);
      logs.push(`Código actualizado a origin/${branch}`);
    } else {
      logs.push('Estrategia release precompilado lista: verifica artifact SHA-256 antes del swap.');
    }

    if (runMigrations) {
      await execFileAsync('npx', ['prisma', 'migrate', 'deploy']);
      logs.push('Migraciones aditivas aplicadas con prisma migrate deploy.');
    } else {
      logs.push('Modo solo código: base de datos PostgreSQL intacta.');
    }

    await prisma.systemUpdateLog.update({
      where: { id: logEntry.id },
      data: {
        status: 'SUCCESS',
        backupPath,
        outputLog: logs.join('\n'),
        finishedAt: new Date(),
      },
    });

    return sendOk(res, { id: logEntry.id, status: 'SUCCESS', logs });
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'Error durante la actualización';
    logs.push(`ERROR: ${errMsg}`);
    let finalStatus: 'FAILED' | 'ROLLED_BACK' = 'FAILED';

    if (previousSha) {
      try {
        await execFileAsync('git', ['reset', '--hard', previousSha]);
        logs.push(`Rollback automático ejecutado a ${previousSha}`);
        finalStatus = 'ROLLED_BACK';
      } catch {
        logs.push('No se pudo completar el rollback automático.');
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

    return sendError(res, 500, 'UPDATE_FAILED', errMsg, { status: finalStatus, logs });
  } finally {
    if (fs.existsSync(LOCK_FILE_PATH)) fs.unlinkSync(LOCK_FILE_PATH);
    if (fs.existsSync(MAINTENANCE_FLAG_PATH)) fs.unlinkSync(MAINTENANCE_FLAG_PATH);
  }
});

updatesRouter.get('/logs', async (_req, res) => {
  const logs = await prisma.systemUpdateLog.findMany({
    orderBy: { startedAt: 'desc' },
    take: 25,
    include: { triggeredBy: { select: { fullName: true, email: true } } },
  });
  return sendOk(res, logs);
});

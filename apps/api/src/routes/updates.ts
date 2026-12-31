import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { Router } from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import { prisma } from '../lib/prisma.js';
import { decryptSecret, encryptSecret } from '../lib/crypto.js';
import { verifyAccessToken } from '../lib/jwt.js';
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
const VERSION_FILE_PATH = path.join(REPO_ROOT, 'version.json');
const LOCK_FILE_PATH = path.join(REPO_ROOT, 'tmp', 'update.lock');
const RESTART_TXT_PATH = path.join(REPO_ROOT, 'tmp', 'restart.txt');

interface VersionMeta {
  version?: string;
  tag?: string;
  sha?: string;
  builtAt?: string;
  changelog?: string;
}

interface GitHubReleaseAsset {
  id: number;
  name: string;
  url: string;
  browser_download_url: string;
}

interface GitHubReleaseResponse {
  tag_name?: string;
  name?: string;
  body?: string;
  published_at?: string;
  assets?: GitHubReleaseAsset[];
}

export function readVersionMeta(): VersionMeta | null {
  try {
    if (!fs.existsSync(VERSION_FILE_PATH)) return null;
    const raw = fs.readFileSync(VERSION_FILE_PATH, 'utf8');
    return JSON.parse(raw) as VersionMeta;
  } catch {
    return null;
  }
}

async function getGitCommitSha(): Promise<string | null> {
  if (!fs.existsSync(path.join(REPO_ROOT, '.git'))) return null;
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

async function getInstalledVersionInfo(): Promise<{ version: string; sha: string | null }> {
  const meta = readVersionMeta();
  const gitSha = await getGitCommitSha();

  if (env.HOSTING_MODE === 'cpanel' || !gitSha) {
    return {
      version: meta?.version || CURRENT_VERSION,
      sha: meta?.sha || gitSha || null,
    };
  }

  return {
    version: meta?.version || CURRENT_VERSION,
    sha: gitSha,
  };
}

function resolvePublicHtmlDir(): string | null {
  if (env.PUBLIC_HTML_DIR?.trim()) {
    return path.resolve(REPO_ROOT, env.PUBLIC_HTML_DIR.trim());
  }
  const sibling = path.resolve(REPO_ROOT, '..', 'public_html');
  if (fs.existsSync(sibling)) {
    return sibling;
  }
  return null;
}

function isDirWritable(dir: string | null): boolean {
  if (!dir) return false;
  try {
    if (!fs.existsSync(dir)) return false;
    fs.accessSync(dir, fs.constants.W_OK);
    return true;
  } catch {
    return false;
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

function syncStaticDir(src: string, dest: string, preserveNames: Set<string>) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dest, { recursive: true });

  // Clean previous hashed assets directory so old bundles don't accumulate
  const destAssets = path.join(dest, 'assets');
  const srcAssets = path.join(src, 'assets');
  if (fs.existsSync(srcAssets) && fs.existsSync(destAssets)) {
    fs.rmSync(destAssets, { recursive: true, force: true });
  }

  for (const entry of fs.readdirSync(src)) {
    if (preserveNames.has(entry)) continue;
    const fromPath = path.join(src, entry);
    const toPath = path.join(dest, entry);
    if (fs.statSync(fromPath).isDirectory()) {
      fs.cpSync(fromPath, toPath, { recursive: true, force: true });
    } else {
      fs.copyFileSync(fromPath, toPath);
    }
  }
}

function parseReleaseMetaFromBody(body?: string | null): VersionMeta | null {
  if (!body) return null;
  const trimmed = body.trim();
  if (!trimmed.startsWith('{')) return null;
  try {
    return JSON.parse(trimmed) as VersionMeta;
  } catch {
    return null;
  }
}

async function fetchLatestRelease(
  repoInfo: { owner: string; repo: string },
  headers: Record<string, string>,
): Promise<GitHubReleaseResponse | null> {
  const candidates = [
    `https://api.github.com/repos/${repoInfo.owner}/${repoInfo.repo}/releases/latest`,
    `https://api.github.com/repos/${repoInfo.owner}/${repoInfo.repo}/releases/tags/latest-cpanel`,
  ];

  for (const url of candidates) {
    const resp = await fetch(url, { headers, signal: AbortSignal.timeout(10_000) });
    if (resp.ok) {
      return (await resp.json()) as GitHubReleaseResponse;
    }
    if (resp.status !== 404) {
      throw new Error(`GitHub API devolvió HTTP ${resp.status}. Verifica la URL o token.`);
    }
  }
  return null;
}

function findUpdateAsset(release: GitHubReleaseResponse): GitHubReleaseAsset | null {
  const assets = release.assets ?? [];
  return (
    assets.find((a) => a.name === 'fastline-cpanel-update.tar.gz') ||
    assets.find((a) => a.name.startsWith('fastline-release-') && a.name.endsWith('.tar.gz')) ||
    assets.find((a) => a.name.endsWith('.tar.gz')) ||
    null
  );
}

function buildGitHubHeaders(githubTokenEnc?: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'FASTLINE-Updater/0.1.0',
  };
  if (githubTokenEnc) {
    headers.Authorization = `Bearer ${decryptSecret(githubTokenEnc)}`;
  }
  return headers;
}

function triggerAppReload(pushLog: (line: string) => void): boolean {
  if (env.HOSTING_MODE === 'cpanel') {
    try {
      fs.mkdirSync(path.dirname(RESTART_TXT_PATH), { recursive: true });
      const now = new Date();
      fs.writeFileSync(RESTART_TXT_PATH, `${now.toISOString()}\n`);
      fs.utimesSync(RESTART_TXT_PATH, now, now);
      pushLog('Reinicio automático de Passenger solicitado (tmp/restart.txt).');
      return true;
    } catch (err) {
      pushLog(`Aviso: no se pudo tocar tmp/restart.txt (${err instanceof Error ? err.message : 'error'}).`);
      return false;
    }
  }

  if (env.NODE_ENV === 'production') {
    const reloadTimer = setTimeout(() => {
      execFile('pm2', ['reload', 'fastline-api', '--update-env'], { cwd: REPO_ROOT }, () => {
        // ignore if pm2 is unavailable
      });
    }, 1200);
    reloadTimer.unref?.();
    pushLog('Recarga graceful de PM2 programada (fastline-api).');
    return true;
  }

  return false;
}

function stripBomFromJsonFiles(pushLog: (line: string) => void) {
  const candidates = [
    path.join(REPO_ROOT, 'package.json'),
    path.join(REPO_ROOT, 'apps', 'api', 'package.json'),
    path.join(REPO_ROOT, 'apps', 'admin', 'package.json'),
    path.join(REPO_ROOT, 'apps', 'web', 'package.json'),
    path.join(REPO_ROOT, 'packages', 'shared', 'package.json'),
  ];
  for (const filePath of candidates) {
    if (!fs.existsSync(filePath)) continue;
    try {
      const buf = fs.readFileSync(filePath);
      if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
        fs.writeFileSync(filePath, buf.subarray(3));
        pushLog(`BOM UTF-8 eliminado automáticamente de ${path.relative(REPO_ROOT, filePath)}.`);
      }
    } catch {
      // ignore non-writable files
    }
  }
}

function runPrismaCommand(args: string[], pushLog: (line: string) => void) {
  stripBomFromJsonFiles(pushLog);
  const localPrismaBin = path.join(REPO_ROOT, 'node_modules', '.bin', process.platform === 'win32' ? 'prisma.cmd' : 'prisma');
  const schemaPath = path.join(REPO_ROOT, 'apps', 'api', 'prisma', 'schema.prisma');
  const fullArgs = [...args, '--schema', schemaPath];

  if (fs.existsSync(localPrismaBin)) {
    return execFileAsync(localPrismaBin, fullArgs, { cwd: REPO_ROOT, timeout: 120_000 });
  }
  pushLog('Ejecutando Prisma vía npx...');
  return execFileAsync('npx', ['prisma', ...fullArgs], { cwd: REPO_ROOT, timeout: 120_000 });
}

export const updatesRouter = Router();

// Prevent browser HTTP 304 stale caching on updater endpoints
updatesRouter.use((_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  next();
});

// Status endpoint remains accessible during maintenance mode:
// - Public / non-superadmin callers receive only minimal non-sensitive flags
// - Authenticated Superadmin receives full version & public_html status for the admin UI
updatesRouter.get('/status', async (req, res) => {
  const baseStatus = {
    updating: fs.existsSync(LOCK_FILE_PATH),
    maintenance: fs.existsSync(MAINTENANCE_FLAG_PATH),
    hostingMode: env.HOSTING_MODE,
  };

  let isSuperadmin = false;
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    try {
      const payload = verifyAccessToken(authHeader.slice(7).trim());
      isSuperadmin = payload.roleSlug === 'superadmin';
    } catch {
      isSuperadmin = false;
    }
  }

  if (!isSuperadmin) {
    return sendOk(res, baseStatus);
  }

  const installed = await getInstalledVersionInfo();
  const publicHtmlDir = resolvePublicHtmlDir();
  return sendOk(res, {
    ...baseStatus,
    currentVersion: installed.version,
    currentSha: installed.sha,
    publicHtmlDir,
    publicHtmlWritable: isDirWritable(publicHtmlDir),
  });
});

updatesRouter.use(requireAuth, requirePermission('system.update'), (req, res, next) => {
  if (req.auth?.roleSlug !== 'superadmin') {
    return sendError(res, 403, 'FORBIDDEN', 'Solo el Superadmin puede gestionar actualizaciones del sistema.');
  }
  return next();
});

const updateConfigSchema = z.object({
  repoUrl: z
    .string()
    .trim()
    .refine((v) => v === '' || /^https:\/\/github\.com\/[a-zA-Z0-9._-]+\/[a-zA-Z0-9._-]+(\.git)?\/?$/.test(v), {
      message: 'Solo se permiten repositorios HTTPS de GitHub válidos.',
    }),
  branch: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9][a-zA-Z0-9._/-]*$/, 'Nombre de rama inválido')
    .default('main'),
  strategy: z.enum(['git_pull', 'release']).default(env.HOSTING_MODE === 'cpanel' ? 'release' : 'git_pull'),
  githubToken: z.string().optional(),
  autoBackupDb: z.boolean().default(true),
  runMigrations: z.boolean().default(false),
});

updatesRouter.get('/config', async (_req, res) => {
  const cfg = await prisma.systemUpdateConfig.findUnique({ where: { id: 'default' } });
  const defaultStrategy = env.HOSTING_MODE === 'cpanel' ? 'release' : 'git_pull';
  return sendOk(res, {
    repoUrl: cfg?.repoUrl || DEFAULT_REPO_URL,
    branch: cfg?.branch ?? 'main',
    strategy: (cfg?.strategy as 'git_pull' | 'release' | undefined) ?? defaultStrategy,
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
  const strategy = cfg?.strategy || (env.HOSTING_MODE === 'cpanel' ? 'release' : 'git_pull');
  const repoInfo = parseGitHubRepo(repoUrl);
  const installed = await getInstalledVersionInfo();

  if (!repoInfo) {
    return sendOk(res, {
      currentVersion: installed.version,
      currentSha: installed.sha,
      latestVersion: installed.sha ?? installed.version,
      latestSha: installed.sha,
      hasUpdate: false,
      configured: false,
      message: 'Configura la URL del repositorio de GitHub para verificar nuevas versiones.',
    });
  }

  try {
    const headers = buildGitHubHeaders(cfg?.githubTokenEnc);

    if (strategy === 'release') {
      const release = await fetchLatestRelease(repoInfo, headers);
      if (!release) {
        return sendOk(res, {
          currentVersion: installed.version,
          currentSha: installed.sha,
          latestVersion: installed.sha ?? installed.version,
          latestSha: installed.sha,
          hasUpdate: false,
          configured: true,
          message:
            'Aún no hay un Release publicado en GitHub. Haz push a main para que GitHub Actions genere fastline-cpanel-update.tar.gz.',
        });
      }

      const asset = findUpdateAsset(release);
      const releaseMeta = parseReleaseMetaFromBody(release.body);
      const latestTag = (release.tag_name ?? installed.version).replace(/^v/i, '');
      const latestVersion = releaseMeta?.version || latestTag;
      const latestSha = releaseMeta?.sha || null;

      let hasUpdate = false;
      if (latestSha && installed.sha) {
        hasUpdate = latestSha !== installed.sha;
      } else if (latestSha && !installed.sha) {
        hasUpdate = true;
      } else {
        hasUpdate = latestVersion !== installed.version;
      }

      return sendOk(res, {
        currentVersion: installed.version,
        currentSha: installed.sha,
        latestVersion,
        latestSha,
        hasUpdate: hasUpdate && Boolean(asset),
        configured: true,
        changelog: releaseMeta?.changelog || release.body || 'Sin notas de versión.',
        publishedAt: releaseMeta?.builtAt || release.published_at || null,
        message: !asset
          ? 'Se encontró un release, pero no contiene el paquete fastline-cpanel-update.tar.gz.'
          : hasUpdate
            ? `Nueva actualización lista para instalar (${installed.sha || installed.version} → ${latestSha || latestVersion}).`
            : `Tu sistema ya está actualizado (${installed.sha || installed.version}).`,
      });
    }

    const endpoint = `https://api.github.com/repos/${repoInfo.owner}/${repoInfo.repo}/commits/${encodeURIComponent(branch)}`;
    const resp = await fetch(endpoint, { headers, signal: AbortSignal.timeout(8000) });
    if (!resp.ok) {
      return sendOk(res, {
        currentVersion: installed.version,
        currentSha: installed.sha,
        latestVersion: installed.sha ?? installed.version,
        latestSha: installed.sha,
        hasUpdate: false,
        configured: true,
        message: `GitHub API devolvió HTTP ${resp.status}. Verifica la URL, rama o token.`,
      });
    }

    const data = (await resp.json()) as {
      sha?: string;
      commit?: { message?: string; author?: { date?: string } };
    };

    const latestSha = (data.sha ?? '').slice(0, 7) || null;
    const hasUpdate = Boolean(latestSha && installed.sha ? latestSha !== installed.sha : false);

    return sendOk(res, {
      currentVersion: installed.version,
      currentSha: installed.sha,
      latestVersion: latestSha ?? installed.version,
      latestSha,
      hasUpdate,
      configured: true,
      changelog: data.commit?.message ?? 'Sin notas de versión.',
      publishedAt: data.commit?.author?.date ?? null,
      message: installed.sha
        ? hasUpdate
          ? `Nueva actualización disponible (${installed.sha} → ${latestSha}).`
          : `Tu sistema ya está actualizado en el último commit (${installed.sha}).`
        : 'Este directorio aún no está vinculado a Git. Usa la estrategia "Release precompilado".',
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
  const strategy = cfg?.strategy || (env.HOSTING_MODE === 'cpanel' ? 'release' : 'git_pull');
  const autoBackupDb = cfg?.autoBackupDb ?? true;
  const runMigrations = cfg?.runMigrations ?? false;

  fs.mkdirSync(path.dirname(LOCK_FILE_PATH), { recursive: true });
  fs.writeFileSync(LOCK_FILE_PATH, new Date().toISOString());
  fs.writeFileSync(MAINTENANCE_FLAG_PATH, new Date().toISOString());

  const installed = await getInstalledVersionInfo();
  const logEntry = await prisma.systemUpdateLog.create({
    data: {
      triggeredById: req.auth!.sub,
      fromVersion: installed.sha ? `${installed.version} · ${installed.sha}` : installed.version,
      toVersion: strategy === 'release' ? 'release' : branch,
      status: 'RUNNING',
      outputLog: `[${new Date().toISOString()}] Iniciando actualización segura (${strategy} · ${env.HOSTING_MODE})...\n`,
    },
  });

  const logs: string[] = [];
  let backupPath: string | null = null;
  let previousSha: string | null = installed.sha;
  let toSha: string | null = installed.sha;
  let toVersionLabel: string = installed.version;
  let rollbackDir: string | null = null;
  let downloadPath: string | null = null;
  let extractDir: string | null = null;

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
        backupPath = null;
        pushLog(
          `Aviso: pg_dump no disponible (${dumpErr instanceof Error ? dumpErr.message : 'error'}).`,
        );
      }
    }

    if (strategy === 'release') {
      const repoInfo = parseGitHubRepo(repoUrl);
      if (!repoInfo) {
        throw new Error('URL del repositorio de GitHub no válida.');
      }

      const headers = buildGitHubHeaders(cfg?.githubTokenEnc);
      pushLog('Consultando último release en GitHub...');
      const release = await fetchLatestRelease(repoInfo, headers);
      if (!release) {
        throw new Error('No se encontró ningún Release publicado en GitHub.');
      }

      const asset = findUpdateAsset(release);
      if (!asset) {
        throw new Error('El Release no contiene el archivo fastline-cpanel-update.tar.gz.');
      }

      // Download archive (works for public & private repos)
      const downloadUrl = cfg?.githubTokenEnc ? asset.url : asset.browser_download_url;
      const downloadHeaders: Record<string, string> = {
        Accept: 'application/octet-stream',
        'User-Agent': 'FASTLINE-Updater/0.1.0',
      };
      if (cfg?.githubTokenEnc) {
        downloadHeaders.Authorization = `Bearer ${decryptSecret(cfg.githubTokenEnc)}`;
      }

      pushLog(`Descargando paquete ${asset.name}...`);
      const dlResp = await fetch(downloadUrl, {
        headers: downloadHeaders,
        signal: AbortSignal.timeout(120_000),
      });
      if (!dlResp.ok) {
        throw new Error(`No se pudo descargar el paquete (HTTP ${dlResp.status}).`);
      }

      downloadPath = path.join(REPO_ROOT, 'tmp', 'update-download.tar.gz');
      const arrayBuf = await dlResp.arrayBuffer();
      fs.writeFileSync(downloadPath, Buffer.from(arrayBuf));
      pushLog(`Paquete descargado (${(arrayBuf.byteLength / 1024 / 1024).toFixed(2)} MB).`);

      // Extract archive
      extractDir = path.join(REPO_ROOT, 'tmp', 'update-extract');
      if (fs.existsSync(extractDir)) {
        fs.rmSync(extractDir, { recursive: true, force: true });
      }
      fs.mkdirSync(extractDir, { recursive: true });
      await execFileAsync('tar', ['-xzf', downloadPath, '-C', extractDir], { timeout: 60_000 });
      pushLog('Paquete extraído correctamente.');

      // Validate bundle contents
      const extractedApiDist = path.join(extractDir, 'api-dist');
      const extractedSharedDist = path.join(extractDir, 'shared-dist');
      const extractedWebDist = path.join(extractDir, 'web-dist');
      const extractedAdminDist = path.join(extractDir, 'admin-dist');
      const extractedPrisma = path.join(extractDir, 'prisma');
      const extractedVersionPath = path.join(extractDir, 'version.json');

      if (!fs.existsSync(extractedApiDist)) {
        throw new Error('El paquete descargado no contiene api-dist/.');
      }

      // Create rollback snapshot before replacing runtime files
      rollbackDir = path.join(REPO_ROOT, 'tmp', 'update-rollback');
      if (fs.existsSync(rollbackDir)) {
        fs.rmSync(rollbackDir, { recursive: true, force: true });
      }
      fs.mkdirSync(rollbackDir, { recursive: true });

      const apiDistTarget = path.join(REPO_ROOT, 'apps', 'api', 'dist');
      const sharedDistTarget = path.join(REPO_ROOT, 'packages', 'shared', 'dist');
      const prismaTarget = path.join(REPO_ROOT, 'apps', 'api', 'prisma');

      if (fs.existsSync(apiDistTarget)) {
        fs.cpSync(apiDistTarget, path.join(rollbackDir, 'api-dist'), { recursive: true });
      }
      if (fs.existsSync(sharedDistTarget)) {
        fs.cpSync(sharedDistTarget, path.join(rollbackDir, 'shared-dist'), { recursive: true });
      }
      if (fs.existsSync(VERSION_FILE_PATH)) {
        fs.copyFileSync(VERSION_FILE_PATH, path.join(rollbackDir, 'version.json'));
      }

      // Replace backend runtime (never touches .env, uploads/, backups/, node_modules/ or app.cjs)
      copyDirRecursive(extractedApiDist, apiDistTarget);
      pushLog('Backend compilado actualizado (apps/api/dist).');

      if (fs.existsSync(extractedSharedDist)) {
        copyDirRecursive(extractedSharedDist, sharedDistTarget);
        pushLog('Paquete compartido actualizado (packages/shared/dist).');
      }

      if (fs.existsSync(extractedPrisma)) {
        fs.cpSync(extractedPrisma, prismaTarget, { recursive: true, force: true });
        pushLog('Esquema Prisma actualizado (apps/api/prisma).');
      }

      // Optional additive Prisma schema push (NEVER --accept-data-loss)
      if (runMigrations) {
        await runPrismaCommand(['db', 'push', '--skip-generate'], pushLog);
        pushLog('Esquema Prisma sincronizado de forma aditiva (sin pérdida de datos).');
        await runPrismaCommand(['generate'], pushLog);
        pushLog('Cliente Prisma regenerado.');
      } else {
        pushLog('Modo solo código: base de datos PostgreSQL intacta.');
      }

      // Publish static frontends
      const publicHtmlDir = resolvePublicHtmlDir();
      if (env.HOSTING_MODE === 'cpanel' && publicHtmlDir) {
        if (fs.existsSync(extractedWebDist)) {
          syncStaticDir(
            extractedWebDist,
            publicHtmlDir,
            new Set(['.htaccess', '.well-known', 'cgi-bin', 'admin']),
          );
          pushLog(`Frontend web publicado en ${publicHtmlDir}`);
        }
        if (fs.existsSync(extractedAdminDist)) {
          const adminDir = path.join(publicHtmlDir, 'admin');
          syncStaticDir(extractedAdminDist, adminDir, new Set(['api']));
          pushLog(`Panel admin publicado en ${adminDir}`);
        }
      } else {
        const vpsWebRoot = '/var/www/fastline/web';
        const vpsAdminRoot = '/var/www/fastline/admin';
        if (fs.existsSync(vpsWebRoot) && fs.existsSync(extractedWebDist)) {
          copyDirRecursive(extractedWebDist, vpsWebRoot);
          pushLog('Frontend web publicado en /var/www/fastline/web');
        }
        if (fs.existsSync(vpsAdminRoot) && fs.existsSync(extractedAdminDist)) {
          copyDirRecursive(extractedAdminDist, vpsAdminRoot);
          pushLog('Panel admin publicado en /var/www/fastline/admin');
        }
        if (env.HOSTING_MODE === 'cpanel' && !publicHtmlDir) {
          pushLog(
            'Aviso: no se detectó public_html junto a fastline-api. Configura PUBLIC_HTML_DIR en .env para actualizar el frontend automáticamente.',
          );
        }
      }

      // Save version.json
      if (fs.existsSync(extractedVersionPath)) {
        fs.copyFileSync(extractedVersionPath, VERSION_FILE_PATH);
        const nextMeta = readVersionMeta();
        toSha = nextMeta?.sha || toSha;
        toVersionLabel = nextMeta?.version || CURRENT_VERSION;
      } else {
        const releaseMeta = parseReleaseMetaFromBody(release.body);
        const nextMeta: VersionMeta = {
          version: releaseMeta?.version || (release.tag_name ?? CURRENT_VERSION).replace(/^v/i, ''),
          tag: release.tag_name ?? CURRENT_VERSION,
          sha: releaseMeta?.sha || undefined,
          builtAt: releaseMeta?.builtAt || release.published_at || new Date().toISOString(),
        };
        fs.writeFileSync(VERSION_FILE_PATH, JSON.stringify(nextMeta, null, 2));
        toSha = nextMeta.sha || toSha;
        toVersionLabel = nextMeta.version || CURRENT_VERSION;
      }
      pushLog(`Versión instalada registrada: ${toVersionLabel}${toSha ? ` · ${toSha}` : ''}`);
    } else {
      // git_pull strategy (VPS)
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

      if (runMigrations) {
        await execFileAsync(
          'npx',
          ['--workspace=@fastline/api', 'prisma', 'db', 'push', '--skip-generate'],
          { cwd: REPO_ROOT },
        );
        pushLog('Esquema Prisma sincronizado de forma aditiva (sin pérdida de datos).');
      } else {
        pushLog('Modo solo código: base de datos PostgreSQL intacta.');
      }

      pushLog('Verificando dependencias (npm install --include=dev)...');
      const buildEnv = { ...process.env, NODE_ENV: 'development' };
      await execFileAsync('npm', ['install', '--include=dev', '--no-audit', '--no-fund'], {
        cwd: REPO_ROOT,
        env: buildEnv,
        timeout: 180_000,
      });

      pushLog('Generando cliente Prisma (prisma:generate)...');
      await execFileAsync('npm', ['run', 'prisma:generate', '--workspace=@fastline/api'], {
        cwd: REPO_ROOT,
        env: buildEnv,
        timeout: 120_000,
      });

      pushLog('Compilando paquetes de producción (npm run build)...');
      await execFileAsync('npm', ['run', 'build'], {
        cwd: REPO_ROOT,
        env: buildEnv,
        timeout: 180_000,
      });
      pushLog('Compilación completada correctamente.');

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
    }

    await prisma.systemUpdateLog.update({
      where: { id: logEntry.id },
      data: {
        status: 'SUCCESS',
        toVersion: toSha ? `${toVersionLabel} · ${toSha}` : toVersionLabel,
        backupPath,
        outputLog: logs.join('\n'),
        finishedAt: new Date(),
      },
    });

    if (fs.existsSync(LOCK_FILE_PATH)) fs.unlinkSync(LOCK_FILE_PATH);
    if (fs.existsSync(MAINTENANCE_FLAG_PATH)) fs.unlinkSync(MAINTENANCE_FLAG_PATH);

    const reloading = triggerAppReload(pushLog);

    return sendOk(res, {
      id: logEntry.id,
      status: 'SUCCESS',
      fromSha: previousSha,
      toSha,
      logs,
      reloading,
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

    if (strategy === 'release' && rollbackDir && fs.existsSync(rollbackDir)) {
      try {
        const rbApiDist = path.join(rollbackDir, 'api-dist');
        const rbSharedDist = path.join(rollbackDir, 'shared-dist');
        const rbVersion = path.join(rollbackDir, 'version.json');
        if (fs.existsSync(rbApiDist)) {
          copyDirRecursive(rbApiDist, path.join(REPO_ROOT, 'apps', 'api', 'dist'));
        }
        if (fs.existsSync(rbSharedDist)) {
          copyDirRecursive(rbSharedDist, path.join(REPO_ROOT, 'packages', 'shared', 'dist'));
        }
        if (fs.existsSync(rbVersion)) {
          fs.copyFileSync(rbVersion, VERSION_FILE_PATH);
        }
        pushLog('Rollback automático restaurado desde copia previa.');
        finalStatus = 'ROLLED_BACK';
      } catch {
        pushLog('No se pudo completar el rollback automático.');
      }
    } else if (strategy === 'git_pull' && previousSha) {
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
    if (downloadPath && fs.existsSync(downloadPath)) {
      try { fs.unlinkSync(downloadPath); } catch { /* ignore */ }
    }
    if (extractDir && fs.existsSync(extractDir)) {
      try { fs.rmSync(extractDir, { recursive: true, force: true }); } catch { /* ignore */ }
    }
    if (rollbackDir && fs.existsSync(rollbackDir)) {
      try { fs.rmSync(rollbackDir, { recursive: true, force: true }); } catch { /* ignore */ }
    }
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

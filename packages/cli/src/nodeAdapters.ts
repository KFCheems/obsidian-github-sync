import { promises as fsp } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { randomUUID } from 'node:crypto';
import type { Filesystem, FileStat, SecretProvider, FetchLike, Logger } from '@obsync/engine';

const APP_SLUG = 'obsync';
const LEGACY_APP_SLUG = 'obsidian-github-sync';
const BACKUP_SUFFIX = '.pre-obsync-migration';

/** Real-filesystem implementation of the engine's Filesystem port. */
export class NodeFilesystem implements Filesystem {
  async readFile(p: string): Promise<string> {
    return fsp.readFile(p, 'utf8');
  }

  async writeFileAtomic(p: string, content: string): Promise<void> {
    await fsp.mkdir(path.dirname(p), { recursive: true });
    const tmp = path.join(path.dirname(p), `.${path.basename(p)}.${randomUUID()}.tmp`);
    await fsp.writeFile(tmp, content, 'utf8');
    await fsp.rename(tmp, p); // atomic within the same filesystem
  }

  async exists(p: string): Promise<boolean> {
    try {
      await fsp.access(p);
      return true;
    } catch {
      return false;
    }
  }

  async mkdirp(dir: string): Promise<void> {
    await fsp.mkdir(dir, { recursive: true });
  }

  async remove(p: string): Promise<void> {
    await fsp.rm(p, { recursive: true, force: true });
  }

  async list(dir: string): Promise<string[]> {
    try {
      return await fsp.readdir(dir);
    } catch {
      return [];
    }
  }

  async stat(p: string): Promise<FileStat | null> {
    try {
      const s = await fsp.stat(p);
      return { size: s.size, mtimeMs: s.mtimeMs, isDirectory: s.isDirectory() };
    } catch {
      return null;
    }
  }
}

/** Reads secrets from environment variables (for unattended/headless runs). */
export class EnvSecretProvider implements SecretProvider {
  async getGithubToken(): Promise<string | null> {
    return process.env.OBSYNC_GITHUB_TOKEN || process.env.GITHUB_TOKEN || null;
  }
  async getLlmApiKey(): Promise<string | null> {
    return process.env.OBSYNC_LLM_API_KEY || process.env.OPENAI_API_KEY || null;
  }
}

/** Native fetch, adapted to the engine's minimal FetchLike port. */
export const nodeFetch: FetchLike = (url, init) =>
  fetch(url, init as RequestInit) as unknown as ReturnType<FetchLike>;

/** Console logger. */
export const consoleLogger: Logger = {
  debug: (m, meta) => process.env.OBSYNC_DEBUG && console.debug(`[debug] ${m}`, meta ?? ''),
  info: (m) => console.log(`[info] ${m}`),
  warn: (m, meta) => console.warn(`[warn] ${m}`, meta ?? ''),
  error: (m, meta) => console.error(`[error] ${m}`, meta ?? ''),
};

function appDataDir(appName: string): string {
  if (process.platform === 'win32') {
    const appData = process.env.APPDATA ?? path.join(os.homedir(), 'AppData', 'Roaming');
    return path.join(appData, appName);
  }
  if (process.platform === 'darwin') {
    return path.join(os.homedir(), 'Library', 'Application Support', appName);
  }
  const xdg = process.env.XDG_CONFIG_HOME ?? path.join(os.homedir(), '.config');
  return path.join(xdg, appName);
}

async function statOrNull(p: string): Promise<import('node:fs').Stats | null> {
  try {
    return await fsp.stat(p);
  } catch {
    return null;
  }
}

async function sameFile(a: string, b: string): Promise<boolean> {
  const [aa, bb] = await Promise.all([fsp.readFile(a), fsp.readFile(b)]);
  return aa.equals(bb);
}

async function nextBackupPath(p: string): Promise<string> {
  for (let i = 0; ; i++) {
    const candidate = i === 0 ? `${p}${BACKUP_SUFFIX}` : `${p}${BACKUP_SUFFIX}.${i}`;
    if (!(await statOrNull(candidate))) return candidate;
  }
}

async function backupExisting(p: string, logger: Logger): Promise<void> {
  const backup = await nextBackupPath(p);
  await fsp.mkdir(path.dirname(backup), { recursive: true });
  await fsp.rename(p, backup);
  logger.warn(`backed up pre-migration ObSync data: ${p} -> ${backup}`);
}

async function mergePath(oldPath: string, newPath: string, logger: Logger): Promise<void> {
  const oldStat = await fsp.stat(oldPath);
  const newStat = await statOrNull(newPath);

  if (oldStat.isDirectory()) {
    if (newStat && !newStat.isDirectory()) await backupExisting(newPath, logger);
    await fsp.mkdir(newPath, { recursive: true });
    for (const name of await fsp.readdir(oldPath)) {
      await mergePath(path.join(oldPath, name), path.join(newPath, name), logger);
    }
    return;
  }

  if (!oldStat.isFile()) {
    throw new Error(`unsupported legacy data entry: ${oldPath}`);
  }

  if (newStat) {
    if (newStat.isFile() && (await sameFile(oldPath, newPath))) return;
    await backupExisting(newPath, logger);
  }
  await fsp.mkdir(path.dirname(newPath), { recursive: true });
  await fsp.copyFile(oldPath, newPath);
}

/** Default data dir, matching Electron's `app.getPath('userData')` for app name `obsync`. */
export function defaultDataDir(): string {
  return appDataDir(APP_SLUG);
}

export function legacyDataDir(): string {
  return appDataDir(LEGACY_APP_SLUG);
}

export async function migrateLegacyDataDir(dataDir: string, logger: Logger): Promise<void> {
  const oldDir = legacyDataDir();
  if (path.resolve(oldDir) === path.resolve(dataDir)) return;
  if (!(await statOrNull(oldDir))) return;

  logger.info(`migrating legacy data dir: ${oldDir} -> ${dataDir}`);
  await mergePath(oldDir, dataDir, logger);
  await fsp.rm(oldDir, { recursive: true, force: true });
  logger.info('legacy data dir migration complete');
}

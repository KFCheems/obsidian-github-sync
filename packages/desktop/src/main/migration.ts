import { app } from 'electron';
import { promises as fsp } from 'node:fs';
import path from 'node:path';
import type { Logger } from '@obsync/engine';

export const APP_SLUG = 'obsync';
export const LEGACY_APP_SLUG = 'obsidian-github-sync';
export const LEGACY_DEFAULT_SCHTASKS_NAME = 'ObsidianGithubSync';

const BACKUP_SUFFIX = '.pre-obsync-migration';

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

export function legacyUserDataDir(): string {
  return path.join(app.getPath('appData'), LEGACY_APP_SLUG);
}

export async function migrateLegacyUserData(logger: Logger): Promise<void> {
  const oldDir = legacyUserDataDir();
  const newDir = app.getPath('userData');
  if (path.resolve(oldDir) === path.resolve(newDir)) return;
  if (!(await statOrNull(oldDir))) return;

  logger.info(`migrating legacy data dir: ${oldDir} -> ${newDir}`);
  await mergePath(oldDir, newDir, logger);
  await fsp.rm(oldDir, { recursive: true, force: true });
  logger.info('legacy data dir migration complete');
}

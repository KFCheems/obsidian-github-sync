import { promises as fsp } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { randomUUID } from 'node:crypto';
import type { Filesystem, FileStat, SecretProvider, FetchLike, Logger } from '@obsync/engine';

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

/**
 * Default data dir, matching Electron's `app.getPath('userData')` for app name
 * "obsidian-github-sync" so the GUI and the CLI share the same state.
 */
export function defaultDataDir(): string {
  const appName = 'obsidian-github-sync';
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

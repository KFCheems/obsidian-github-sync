import { app } from 'electron';
import { promises as fsp } from 'node:fs';
import path from 'node:path';
import type { Logger } from '@obsync/engine';

let logFile: string | null = null;

export function initLogFile(): void {
  try {
    const dir = path.join(app.getPath('userData'), 'logs');
    void fsp.mkdir(dir, { recursive: true });
    logFile = path.join(dir, 'app.log');
  } catch {
    /* ignore */
  }
}

function fmt(meta: unknown): string {
  if (meta === undefined) return '';
  try {
    return ' ' + (typeof meta === 'string' ? meta : JSON.stringify(meta));
  } catch {
    return ' ' + String(meta);
  }
}

function write(level: string, msg: string, meta?: unknown): void {
  const line = `${new Date().toISOString()} [${level}] ${msg}${fmt(meta)}`;
  if (level === 'error') console.error(line);
  else console.log(line);
  if (logFile) void fsp.appendFile(logFile, line + '\n').catch(() => {});
}

export const logger: Logger = {
  debug: (m, meta) => {
    if (process.env.OBSYNC_DEBUG) write('debug', m, meta);
  },
  info: (m, meta) => write('info', m, meta),
  warn: (m, meta) => write('warn', m, meta),
  error: (m, meta) => write('error', m, meta),
};

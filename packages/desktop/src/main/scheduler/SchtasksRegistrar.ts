import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const pexec = promisify(execFile);

export interface SchtaskOptions {
  name: string;
  exePath: string;
  frequency: 'MINUTE' | 'HOURLY' | 'DAILY' | 'ONLOGON';
  modifier?: number;
  time?: string; // HH:mm for DAILY
}

/**
 * Registers a Windows Scheduled Task that launches the app with --sync-once.
 * Uses execFile (argv array) — never a shell string — so paths/args are safe.
 */
export async function registerSchtask(o: SchtaskOptions): Promise<string> {
  const tr = `"${o.exePath}" --sync-once`;
  const args = ['/Create', '/TN', o.name, '/TR', tr, '/SC', o.frequency, '/F', '/RL', 'LIMITED'];
  if (o.modifier && (o.frequency === 'MINUTE' || o.frequency === 'HOURLY')) {
    args.push('/MO', String(o.modifier));
  }
  if (o.time && o.frequency === 'DAILY') {
    args.push('/ST', o.time);
  }
  const { stdout } = await pexec('schtasks', args, { windowsHide: true });
  return stdout.trim();
}

export async function unregisterSchtask(name: string): Promise<string> {
  const { stdout } = await pexec('schtasks', ['/Delete', '/TN', name, '/F'], { windowsHide: true });
  return stdout.trim();
}

export async function querySchtask(name: string): Promise<boolean> {
  try {
    await pexec('schtasks', ['/Query', '/TN', name], { windowsHide: true });
    return true;
  } catch {
    return false;
  }
}

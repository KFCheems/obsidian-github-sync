#!/usr/bin/env node
import path from 'node:path';
import { promises as fsp } from 'node:fs';
import { createEngine, systemClock, type SyncFileResult } from '@obsync/engine';
import {
  NodeFilesystem,
  EnvSecretProvider,
  nodeFetch,
  consoleLogger,
  defaultDataDir,
  migrateLegacyDataDir,
} from './nodeAdapters.js';

interface Args {
  once: boolean;
  file?: string;
  dataDir?: string;
  help: boolean;
}

function parseArgs(argv: string[]): Args {
  const args: Args = { once: false, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--once') args.once = true;
    else if (a === '--help' || a === '-h') args.help = true;
    else if (a === '--file') args.file = argv[++i];
    else if (a === '--data-dir') args.dataDir = argv[++i];
    else if (a?.startsWith('--file=')) args.file = a.slice('--file='.length);
    else if (a?.startsWith('--data-dir=')) args.dataDir = a.slice('--data-dir='.length);
  }
  return args;
}

const HELP = `obsync-sync — headless ObSync runner

Usage:
  obsync-sync --once [--data-dir <dir>] [--file <id>]

Options:
  --once             Run one sync pass and exit (default behavior).
  --file <id>        Sync only the tracked file with this id.
  --data-dir <dir>   State directory (settings/watch-config/manifest/snapshots).
                     Defaults to ObSync's GUI data dir, or $OBSYNC_DATA_DIR.
  -h, --help         Show this help.

Secrets (env):
  OBSYNC_GITHUB_TOKEN / GITHUB_TOKEN   GitHub PAT (repo scope).
  OBSYNC_LLM_API_KEY  / OPENAI_API_KEY OpenAI-compatible API key.
`;

function reportLine(r: SyncFileResult): string {
  const bits = [`${r.result.padEnd(9)} ${r.relativePath}`];
  if (r.openConflict) bits.push('⚠ CONFLICT');
  if (r.summary) bits.push(r.summary.ok ? 'summarized' : `summary-failed(${r.summary.error ?? ''})`);
  if (r.pushBack) bits.push(r.pushBack.ok ? 'pushed' : `push-failed(${r.pushBack.error ?? ''})`);
  if (r.error) bits.push(`error: ${r.error}`);
  return bits.join('  ');
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    process.stdout.write(HELP);
    return;
  }
  const dataDir = args.dataDir ?? process.env.OBSYNC_DATA_DIR ?? defaultDataDir();
  if (!args.dataDir && !process.env.OBSYNC_DATA_DIR) await migrateLegacyDataDir(dataDir, consoleLogger);
  const engine = createEngine({
    fs: new NodeFilesystem(),
    clock: systemClock,
    http: nodeFetch,
    secrets: new EnvSecretProvider(),
    dataDir,
    logger: consoleLogger,
  });

  const results: SyncFileResult[] = args.file
    ? await engine.syncEntry(args.file)
    : (await engine.syncAll()).results;

  for (const r of results) console.log(reportLine(r));

  // Append a run log.
  try {
    const logDir = path.join(dataDir, 'logs');
    await fsp.mkdir(logDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    await fsp.writeFile(
      path.join(logDir, `run-${stamp}.json`),
      JSON.stringify({ ts: new Date().toISOString(), results }, null, 2),
      'utf8',
    );
  } catch (e) {
    consoleLogger.warn(`failed to write run log: ${(e as Error).message}`);
  }

  const hadError = results.some((r) => r.result === 'error');
  const hadConflict = results.some((r) => r.openConflict);
  if (hadError) process.exitCode = 1;
  else if (hadConflict) process.exitCode = 3; // conflicts need attention but aren't failures
}

main().catch((e) => {
  console.error(`[fatal] ${(e as Error).stack ?? (e as Error).message}`);
  process.exitCode = 1;
});

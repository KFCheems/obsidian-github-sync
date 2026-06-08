import path from 'node:path';

/**
 * Join a vault-relative path (forward slashes) onto the absolute vault root,
 * refusing paths that escape the vault (e.g. "../../etc").
 */
export function vaultJoin(vaultRoot: string, relativePath: string): string {
  const normalized = relativePath.replace(/\\/g, '/').replace(/^\/+/, '');
  const root = path.resolve(vaultRoot);
  const abs = path.resolve(root, normalized);
  if (abs !== root && !abs.startsWith(root + path.sep)) {
    throw new Error(`target path escapes vault root: ${relativePath}`);
  }
  return abs;
}

/** "<name>.upstream.md" (latest) or "<name>.upstream-<stamp>.md" (timestamped). */
export function siblingUpstreamPath(
  targetAbs: string,
  mode: 'latest' | 'timestamped',
  stamp?: string,
): string {
  const dir = path.dirname(targetAbs);
  const ext = path.extname(targetAbs);
  const base = path.basename(targetAbs, ext);
  const suffix = mode === 'timestamped' && stamp ? `.upstream-${stamp}` : '.upstream';
  return path.join(dir, `${base}${suffix}${ext}`);
}

/** "<name>.summary.md" next to the target. */
export function siblingSummaryPath(targetAbs: string): string {
  const dir = path.dirname(targetAbs);
  const ext = path.extname(targetAbs);
  const base = path.basename(targetAbs, ext);
  return path.join(dir, `${base}.summary${ext}`);
}

/** Build the path inside the push-back repo: "<prefix>/<relativePath>" (posix). */
export function pushBackPath(pathPrefix: string, relativePath: string): string {
  const prefix = pathPrefix.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  const rel = relativePath.replace(/\\/g, '/').replace(/^\/+/, '');
  return prefix ? `${prefix}/${rel}` : rel;
}

/** Deterministic UTC stamp YYYYMMDD-HHmm for timestamped sibling files. */
export function stampFromDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return (
    `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}` +
    `-${p(d.getUTCHours())}${p(d.getUTCMinutes())}`
  );
}

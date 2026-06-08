import type { SourceKind } from '../config/schema.js';

export interface ParsedSource {
  owner: string;
  repo: string;
  ref?: string;
  path?: string;
  kind?: SourceKind;
}

/**
 * Parse a GitHub source reference into its parts. Accepts:
 *  - https://github.com/owner/repo[.git]
 *  - https://github.com/owner/repo/tree/<ref>/<dir>
 *  - https://github.com/owner/repo/blob/<ref>/<file>
 *  - git@github.com:owner/repo[.git]
 *  - owner/repo[/path...]
 * Branch names containing "/" in a URL are assumed single-segment; pick the
 * real branch afterwards from the fetched branch list.
 */
export function parseGithubSource(input: string): ParsedSource | null {
  const s = (input || '').trim();
  if (!s) return null;

  // git@github.com:owner/repo(.git)
  let m = s.match(/^git@github\.com:([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/i);
  if (m) return { owner: m[1]!, repo: m[2]! };

  // https://github.com/owner/repo[.git][/tree|blob/<ref>[/<path>]]
  m = s.match(
    /^https?:\/\/github\.com\/([^/\s]+)\/([^/\s]+?)(?:\.git)?(?:\/(tree|blob)\/([^/?#\s]+)((?:\/[^?#\s]*)?))?(?:[?#].*)?\/?$/i,
  );
  if (m) {
    const res: ParsedSource = { owner: m[1]!, repo: m[2]!.replace(/\.git$/i, '') };
    const seg = m[3];
    const ref = m[4];
    const rest = (m[5] || '').replace(/^\//, '').replace(/\/+$/, '');
    if (ref) res.ref = decodeURIComponent(ref);
    if (rest) res.path = rest;
    if (seg === 'blob') res.kind = 'file';
    else if (seg === 'tree') res.kind = 'dir';
    return res;
  }

  // owner/repo[/path...]
  m = s.match(/^([^/\s]+)\/([^/\s]+?)(?:\.git)?((?:\/[^?#\s]*)?)$/);
  if (m) {
    const res: ParsedSource = { owner: m[1]!, repo: m[2]! };
    const path = (m[3] || '').replace(/^\//, '').replace(/\/+$/, '');
    if (path) res.path = path;
    return res;
  }

  return null;
}

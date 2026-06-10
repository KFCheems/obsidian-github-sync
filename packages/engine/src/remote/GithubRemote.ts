import path from 'node:path';

import type { FetchLike } from '../ports/Http.js';
import type { Logger } from '../ports/Logger.js';
import type { Filesystem } from '../ports/Filesystem.js';
import type { TrackedFile } from '../config/schema.js';
import { GithubClient, type TreeEntry } from '../github/GithubClient.js';
import { GitReader, type UpstreamFile } from '../github/GitReader.js';
import { GitWriter, type PushTarget } from '../github/GitWriter.js';
import { hashContent } from '../util/text.js';
import type { RemoteSource, RemoteSink } from './RemoteSource.js';

/** Raw-URL provider: fetch one file by URL. File-only (no tree/branch/commit). */
async function readUrl(http: FetchLike, url: string): Promise<UpstreamFile | null> {
  if (!url) return null;
  const res = await http(url);
  if (!res.ok) {
    if (res.status === 404) return null;
    throw new Error(`HTTP ${res.status} fetching ${url}`);
  }
  const content = await res.text();
  // A raw URL has no upstream blob sha — a content fingerprint drives change
  // detection (stored/compared as manifest.lastSyncedSha, like a blob sha).
  return { content, sha: hashContent(content), size: content.length };
}

function utf8Size(content: string): number {
  return new TextEncoder().encode(content).length;
}

function localSourcePath(localRoot: string, subPath: string): string {
  const root = path.resolve(localRoot);
  if (!subPath) return root;
  const abs = path.resolve(root, subPath.replace(/\\/g, '/'));
  if (abs !== root && !abs.startsWith(root + path.sep)) {
    throw new Error(`local source path escapes root: ${subPath}`);
  }
  return abs;
}

/** Local provider: read one file through the injected Filesystem port. */
async function readLocal(fs: Filesystem, source: TrackedFile['source'], subPath: string): Promise<UpstreamFile | null> {
  if (!source.localRoot) return null;
  const p = localSourcePath(source.localRoot, subPath);
  const stat = await fs.stat(p);
  if (!stat) return null;
  if (stat.isDirectory) throw new Error(`local source path is a directory, not a file: ${p}`);
  const content = await fs.readFile(p);
  return { content, sha: hashContent(content), size: stat.size ?? utf8Size(content) };
}

async function walkLocalDir(
  fs: Filesystem,
  dirAbs: string,
  relDir: string,
  entries: TreeEntry[],
): Promise<void> {
  const names = (await fs.list(dirAbs)).slice().sort((a, b) => a.localeCompare(b));
  for (const name of names) {
    const childAbs = path.join(dirAbs, name);
    const childRel = relDir ? `${relDir}/${name}` : name;
    const stat = await fs.stat(childAbs);
    if (!stat) continue;
    if (stat.isDirectory) {
      await walkLocalDir(fs, childAbs, childRel, entries);
      continue;
    }
    entries.push({
      path: childRel.replace(/\\/g, '/'),
      type: 'blob',
      sha: '',
      size: stat.size,
    });
  }
}

/** Local provider: recursively list files under source.localRoot via Filesystem. */
async function listLocalTree(fs: Filesystem, source: TrackedFile['source']): Promise<{ entries: TreeEntry[]; truncated: boolean }> {
  if (!source.localRoot) throw new Error('local source requires localRoot');
  const root = path.resolve(source.localRoot);
  const rootStat = await fs.stat(root);
  if (!rootStat) throw new Error(`local source path not found: ${source.localRoot}`);
  if (!rootStat.isDirectory) throw new Error(`local source path is not a directory: ${source.localRoot}`);
  const entries: TreeEntry[] = [];
  await walkLocalDir(fs, root, '', entries);
  return { entries, truncated: false };
}

/**
 * RemoteSource backed by GitHub, with `read` routing to raw-URL and local
 * providers when requested. Branch/repo/commit methods remain GitHub-only.
 */
class DefaultRemoteSource implements RemoteSource {
  private readonly reader: GitReader;
  constructor(
    private readonly gh: GithubClient,
    private readonly http: FetchLike,
    private readonly fs: Filesystem,
  ) {
    this.reader = new GitReader(gh);
  }
  read(source: TrackedFile['source'], subPath: string, ref: string) {
    switch (source.provider) {
      case 'url':
        return readUrl(this.http, source.url);
      case 'local':
        return readLocal(this.fs, source, subPath);
      case 'github':
        return this.reader.read(source.owner, source.repo, subPath, ref);
      default: {
        const _exhaustive: never = source.provider;
        throw new Error(`unknown source provider: ${String(_exhaustive)}`);
      }
    }
  }
  listTree(source: TrackedFile['source'], ref: string) {
    switch (source.provider) {
      case 'github':
        return this.gh.listTree(source.owner, source.repo, ref);
      case 'local':
        return listLocalTree(this.fs, source);
      case 'url':
        throw new Error('url sources do not support folder listing');
      default: {
        const _exhaustive: never = source.provider;
        throw new Error(`unknown source provider: ${String(_exhaustive)}`);
      }
    }
  }
  listBranches(owner: string, repo: string) {
    return this.gh.listBranches(owner, repo);
  }
  getRepoInfo(owner: string, repo: string) {
    return this.gh.getRepoInfo(owner, repo);
  }
  listCommits(owner: string, repo: string, path: string, ref?: string, perPage?: number) {
    return this.gh.listCommits(owner, repo, path, ref, perPage);
  }
}

/** GitHub implementation of the `RemoteSink` seam (push-back always targets GitHub). */
class GithubRemoteSink implements RemoteSink {
  private readonly writer: GitWriter;
  constructor(gh: GithubClient) {
    this.writer = new GitWriter(gh);
  }
  push(target: PushTarget, content: string, message: string) {
    return this.writer.push(target, content, message);
  }
}

/**
 * Build the remote source/sink. GitHub backs the sink; the source additionally
 * serves raw-URL reads and local filesystem reads/listing. push-back always
 * targets the configured GitHub repo regardless of source provider, so the sink
 * is GitHub-only. This is the single place that wires providers.
 */
export function makeRemote(deps: {
  fetch: FetchLike;
  token: string | null;
  logger: Logger;
  fs: Filesystem;
}): { source: RemoteSource; sink: RemoteSink } {
  const gh = new GithubClient({ fetch: deps.fetch, token: deps.token, logger: deps.logger });
  return { source: new DefaultRemoteSource(gh, deps.fetch, deps.fs), sink: new GithubRemoteSink(gh) };
}

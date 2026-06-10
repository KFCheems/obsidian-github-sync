import type { FetchLike } from '../ports/Http.js';
import type { Logger } from '../ports/Logger.js';
import type { TrackedFile } from '../config/schema.js';
import { GithubClient } from '../github/GithubClient.js';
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

/**
 * RemoteSource backed by GitHub, with `read` routing to the raw-URL provider
 * when `source.provider === 'url'`. The tree/branch/commit methods are
 * GitHub-only (a url source is file-only and never reaches them).
 */
class DefaultRemoteSource implements RemoteSource {
  private readonly reader: GitReader;
  constructor(
    private readonly gh: GithubClient,
    private readonly http: FetchLike,
  ) {
    this.reader = new GitReader(gh);
  }
  read(source: TrackedFile['source'], subPath: string, ref: string) {
    if (source.provider === 'url') return readUrl(this.http, source.url);
    return this.reader.read(source.owner, source.repo, subPath, ref);
  }
  listTree(owner: string, repo: string, ref: string) {
    return this.gh.listTree(owner, repo, ref);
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
 * Build the remote source/sink. GitHub backs both; the source additionally
 * serves raw-URL reads. push-back always targets the configured GitHub repo
 * regardless of source provider, so the sink is GitHub-only. This is the single
 * place that wires providers — adding GitLab/local is a branch here.
 */
export function makeRemote(deps: {
  fetch: FetchLike;
  token: string | null;
  logger: Logger;
}): { source: RemoteSource; sink: RemoteSink } {
  const gh = new GithubClient({ fetch: deps.fetch, token: deps.token, logger: deps.logger });
  return { source: new DefaultRemoteSource(gh, deps.fetch), sink: new GithubRemoteSink(gh) };
}

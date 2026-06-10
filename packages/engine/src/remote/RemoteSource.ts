import type { UpstreamFile } from '../github/GitReader.js';
import type { GithubCommit, TreeEntry } from '../github/GithubClient.js';
import type { PushTarget, PushResult } from '../github/GitWriter.js';
import type { TrackedFile } from '../config/schema.js';

/**
 * Provider-neutral seam for reading a remote content source. `read` and
 * `listTree` route by the tracked source's `provider`; branch/repo/commit
 * methods remain GitHub-only UI concepts.
 */
export interface RemoteSource {
  /** Read one file. `subPath` is the resolved upstream path (for dir units); the
   *  url provider ignores it and fetches `source.url`. */
  read(source: TrackedFile['source'], subPath: string, ref: string): Promise<UpstreamFile | null>;
  listTree(source: TrackedFile['source'], ref: string): Promise<{ entries: TreeEntry[]; truncated: boolean }>;
  listBranches(owner: string, repo: string): Promise<string[]>;
  getRepoInfo(owner: string, repo: string): Promise<{ defaultBranch: string } | null>;
  listCommits(
    owner: string,
    repo: string,
    path: string,
    ref?: string,
    perPage?: number,
  ): Promise<GithubCommit[]>;
}

/** Provider-neutral seam for pushing content back to a remote. */
export interface RemoteSink {
  push(target: PushTarget, content: string, message: string): Promise<PushResult>;
}

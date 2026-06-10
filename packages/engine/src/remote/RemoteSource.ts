import type { UpstreamFile } from '../github/GitReader.js';
import type { GithubCommit, TreeEntry } from '../github/GithubClient.js';
import type { PushTarget, PushResult } from '../github/GitWriter.js';
import type { TrackedFile } from '../config/schema.js';

/**
 * Provider-neutral seam for reading a remote content source. `read` routes by
 * the tracked source's `provider` (GitHub today, raw URL added in increment 2);
 * the tree/branch/commit methods are GitHub/dir/UI concepts kept `{owner, repo}`
 * (a url source is file-only and never calls them).
 */
export interface RemoteSource {
  /** Read one file. `subPath` is the resolved upstream path (for dir units); the
   *  url provider ignores it and fetches `source.url`. */
  read(source: TrackedFile['source'], subPath: string, ref: string): Promise<UpstreamFile | null>;
  listTree(
    owner: string,
    repo: string,
    ref: string,
  ): Promise<{ entries: TreeEntry[]; truncated: boolean }>;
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

import type { UpstreamFile } from '../github/GitReader.js';
import type { GithubCommit, TreeEntry } from '../github/GithubClient.js';
import type { PushTarget, PushResult } from '../github/GitWriter.js';

/**
 * Provider-neutral seam for reading a remote content source. GitHub is the only
 * implementation today (see `GithubRemote`); other providers (GitLab/Gitea, raw
 * URL, local folder) plug in here without touching `SyncEngine`.
 *
 * Increment 1 keeps GitHub's `{owner, repo}` addressing and types verbatim so
 * the refactor is behavior-neutral; a later increment promotes these to a
 * neutral `SourceLocation` + types and adds a `provider` discriminant.
 */
export interface RemoteSource {
  read(owner: string, repo: string, path: string, ref?: string): Promise<UpstreamFile | null>;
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

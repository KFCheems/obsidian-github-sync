import { GithubClient } from './GithubClient.js';

export interface PushTarget {
  owner: string;
  repo: string;
  path: string;
  branch?: string;
}

export interface PushResult {
  commitSha: string | null;
  contentSha: string | null;
}

/**
 * Push-back writer. Tier-1 uses the Contents API (fetch current sha, then
 * create/update). Tier-2 (Git Data blob/tree/commit/ref, for files >1MB or
 * atomic multi-file commits) is reserved behind the same interface so callers
 * never change.
 */
export class GitWriter {
  constructor(private readonly gh: GithubClient) {}

  async push(target: PushTarget, contentUtf8: string, message: string): Promise<PushResult> {
    const existing = await this.gh.getContentMeta(
      target.owner,
      target.repo,
      target.path,
      target.branch,
    );
    const sha = existing?.sha ?? null;
    return this.gh.putContent(target.owner, target.repo, target.path, {
      message,
      contentUtf8,
      sha,
      branch: target.branch,
    });
  }
}

import type { FetchLike } from '../ports/Http.js';
import type { Logger } from '../ports/Logger.js';
import { GithubClient } from '../github/GithubClient.js';
import { GitReader } from '../github/GitReader.js';
import { GitWriter, type PushTarget } from '../github/GitWriter.js';
import type { RemoteSource, RemoteSink } from './RemoteSource.js';

/** GitHub implementation of the `RemoteSource` seam (wraps the REST clients). */
class GithubRemoteSource implements RemoteSource {
  private readonly reader: GitReader;
  constructor(private readonly gh: GithubClient) {
    this.reader = new GitReader(gh);
  }
  read(owner: string, repo: string, path: string, ref?: string) {
    return this.reader.read(owner, repo, path, ref);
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

/** GitHub implementation of the `RemoteSink` seam. */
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
 * Build the GitHub source/sink pair. This is the single place that knows about
 * GitHub — a future `provider` switch selects a different `make*Remote` here.
 */
export function makeGithubRemote(deps: {
  fetch: FetchLike;
  token: string | null;
  logger: Logger;
}): { source: RemoteSource; sink: RemoteSink } {
  const gh = new GithubClient({ fetch: deps.fetch, token: deps.token, logger: deps.logger });
  return { source: new GithubRemoteSource(gh), sink: new GithubRemoteSink(gh) };
}

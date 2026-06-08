import { GithubClient } from './GithubClient.js';
import { decodeBase64 } from '../util/text.js';

export interface UpstreamFile {
  content: string;
  /** GitHub blob sha — changes iff the file content changes. */
  sha: string;
  size: number;
}

/** Reads upstream files, transparently handling GitHub's 1MB Contents-API ceiling. */
export class GitReader {
  constructor(private readonly gh: GithubClient) {}

  async read(
    owner: string,
    repo: string,
    p: string,
    ref?: string,
  ): Promise<UpstreamFile | null> {
    const meta = await this.gh.getContentMeta(owner, repo, p, ref);
    if (!meta) return null;
    if (meta.type !== 'file') {
      throw new Error(`upstream path is not a file (${meta.type}): ${p}`);
    }
    if (meta.encoding === 'base64' && meta.contentBase64) {
      return { content: decodeBase64(meta.contentBase64), sha: meta.sha, size: meta.size };
    }
    // >1MB: Contents API returns encoding "none" with empty content -> raw fallback.
    const raw = await this.gh.getRaw(owner, repo, p, ref);
    return { content: raw, sha: meta.sha, size: meta.size };
  }
}

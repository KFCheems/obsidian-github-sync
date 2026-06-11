import type { FetchLike, HttpResponse } from '../ports/Http.js';
import type { Logger } from '../ports/Logger.js';
import { nullLogger } from '../ports/Logger.js';
import { encodeBase64 } from '../util/text.js';

const DEFAULT_API = 'https://api.github.com';

export class GithubError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly url: string,
  ) {
    super(message);
    this.name = 'GithubError';
  }
}

export interface GithubContentMeta {
  type: 'file' | 'dir' | 'symlink' | 'submodule';
  sha: string;
  size: number;
  encoding?: string;
  contentBase64: string | null;
}

export interface GithubCommit {
  sha: string;
  message: string;
  authorName: string | null;
  authorLogin: string | null;
  date: string | null;
  htmlUrl: string;
}

export interface PutResult {
  commitSha: string | null;
  contentSha: string | null;
}

export interface TreeEntry {
  path: string;
  type: 'blob' | 'tree';
  sha: string;
  size?: number;
}

export interface GithubClientOptions {
  fetch: FetchLike;
  token?: string | null;
  apiBase?: string;
  logger?: Logger;
  userAgent?: string;
}

/**
 * Thin typed wrapper over the GitHub REST API using an injected fetch.
 * No git binary, no octokit — keeps the engine dependency-light and trivially
 * mockable (tests pass a stub fetch).
 */
export class GithubClient {
  private readonly fetch: FetchLike;
  private readonly token: string | null;
  private readonly apiBase: string;
  private readonly logger: Logger;
  private readonly ua: string;

  constructor(opts: GithubClientOptions) {
    this.fetch = opts.fetch;
    this.token = opts.token ?? null;
    this.apiBase = (opts.apiBase ?? DEFAULT_API).replace(/\/$/, '');
    this.logger = opts.logger ?? nullLogger;
    this.ua = opts.userAgent ?? 'obsync';
  }

  private headers(accept = 'application/vnd.github+json', auth = true): Record<string, string> {
    const h: Record<string, string> = {
      Accept: accept,
      'User-Agent': this.ua,
      'X-GitHub-Api-Version': '2022-11-28',
    };
    if (auth && this.token) h.Authorization = `Bearer ${this.token}`;
    return h;
  }

  private contentsUrl(owner: string, repo: string, p: string, ref?: string): string {
    const enc = (s: string) => encodeURIComponent(s);
    const segs = p
      .split('/')
      .filter((s) => s.length > 0)
      .map(enc)
      .join('/');
    const q = ref ? `?ref=${enc(ref)}` : '';
    return `${this.apiBase}/repos/${enc(owner)}/${enc(repo)}/contents/${segs}${q}`;
  }

  private logUnauthenticatedRetry(owner: string, repo: string): void {
    this.logger.warn(`GitHub token was rejected while reading ${owner}/${repo}; retrying without credentials`);
  }

  private async fetchRead(
    owner: string,
    repo: string,
    url: string,
    accept = 'application/vnd.github+json',
  ): Promise<HttpResponse> {
    const res = await this.fetch(url, { headers: this.headers(accept) });
    if (res.status === 401 && this.token) {
      this.logUnauthenticatedRetry(owner, repo);
      return this.fetch(url, { headers: this.headers(accept, false) });
    }
    return res;
  }

  /** File metadata + (for <=1MB) base64 content. null if the path 404s. */
  async getContentMeta(
    owner: string,
    repo: string,
    p: string,
    ref?: string,
  ): Promise<GithubContentMeta | null> {
    const url = this.contentsUrl(owner, repo, p, ref);
    const res = await this.fetchRead(owner, repo, url);
    if (res.status === 404) return null;
    if (!res.ok) throw await this.toError(res, url);
    const json = (await res.json()) as Record<string, unknown>;
    if (Array.isArray(json)) {
      throw new GithubError(`path is a directory, not a file: ${p}`, 422, url);
    }
    return {
      type: json.type as GithubContentMeta['type'],
      sha: String(json.sha),
      size: Number(json.size ?? 0),
      encoding: typeof json.encoding === 'string' ? json.encoding : undefined,
      contentBase64: typeof json.content === 'string' ? json.content : null,
    };
  }

  /** Raw file bytes as text via the raw media type — works for files >1MB (up to 100MB). */
  async getRaw(owner: string, repo: string, p: string, ref?: string): Promise<string> {
    const url = this.contentsUrl(owner, repo, p, ref);
    const res = await this.fetchRead(owner, repo, url, 'application/vnd.github.raw');
    if (!res.ok) throw await this.toError(res, url);
    return res.text();
  }

  /** Commits that touched a path, newest first. */
  async listCommits(
    owner: string,
    repo: string,
    p: string,
    ref?: string,
    perPage = 10,
  ): Promise<GithubCommit[]> {
    const enc = (s: string) => encodeURIComponent(s);
    const params = new URLSearchParams();
    params.set('path', p);
    if (ref) params.set('sha', ref);
    params.set('per_page', String(perPage));
    const url = `${this.apiBase}/repos/${enc(owner)}/${enc(repo)}/commits?${params.toString()}`;
    const res = await this.fetchRead(owner, repo, url);
    if (!res.ok) throw await this.toError(res, url);
    const arr = (await res.json()) as Array<Record<string, any>>;
    return (arr ?? []).map((c) => ({
      sha: String(c.sha),
      message: c.commit?.message ?? '',
      authorName: c.commit?.author?.name ?? null,
      authorLogin: c.author?.login ?? null,
      date: c.commit?.author?.date ?? null,
      htmlUrl: c.html_url ?? '',
    }));
  }

  /** Create or update a file (tier-1 push-back). Pass `sha` to update. */
  async putContent(
    owner: string,
    repo: string,
    p: string,
    args: { message: string; contentUtf8: string; sha?: string | null; branch?: string },
  ): Promise<PutResult> {
    const url = this.contentsUrl(owner, repo, p);
    const body: Record<string, unknown> = {
      message: args.message,
      content: encodeBase64(args.contentUtf8),
    };
    if (args.sha) body.sha = args.sha;
    if (args.branch) body.branch = args.branch;
    const res = await this.fetch(url, {
      method: 'PUT',
      headers: { ...this.headers(), 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw await this.toError(res, url);
    const json = (await res.json()) as Record<string, any>;
    return {
      commitSha: json.commit?.sha ?? null,
      contentSha: json.content?.sha ?? null,
    };
  }

  /** Repo metadata (currently just the default branch). null if 404. */
  async getRepoInfo(owner: string, repo: string): Promise<{ defaultBranch: string } | null> {
    const enc = (s: string) => encodeURIComponent(s);
    const url = `${this.apiBase}/repos/${enc(owner)}/${enc(repo)}`;
    const res = await this.fetchRead(owner, repo, url);
    if (res.status === 404) return null;
    if (!res.ok) throw await this.toError(res, url);
    const j = (await res.json()) as Record<string, unknown>;
    return { defaultBranch: typeof j.default_branch === 'string' ? j.default_branch : 'main' };
  }

  /** Branch names (first page, up to perPage). */
  async listBranches(owner: string, repo: string, perPage = 100): Promise<string[]> {
    const enc = (s: string) => encodeURIComponent(s);
    const url = `${this.apiBase}/repos/${enc(owner)}/${enc(repo)}/branches?per_page=${perPage}`;
    const res = await this.fetchRead(owner, repo, url);
    if (!res.ok) throw await this.toError(res, url);
    const arr = (await res.json()) as Array<Record<string, unknown>>;
    return (arr ?? []).map((b) => String(b.name));
  }

  /** Recursive tree listing at a ref. `truncated` true for very large repos. */
  async listTree(
    owner: string,
    repo: string,
    ref: string,
  ): Promise<{ entries: TreeEntry[]; truncated: boolean }> {
    const enc = (s: string) => encodeURIComponent(s);
    const url = `${this.apiBase}/repos/${enc(owner)}/${enc(repo)}/git/trees/${enc(ref)}?recursive=1`;
    const res = await this.fetchRead(owner, repo, url);
    if (!res.ok) throw await this.toError(res, url);
    const j = (await res.json()) as { tree?: Array<Record<string, unknown>>; truncated?: boolean };
    const entries: TreeEntry[] = (j.tree ?? []).map((t) => ({
      path: String(t.path),
      type: t.type === 'tree' ? 'tree' : 'blob',
      sha: String(t.sha),
      size: typeof t.size === 'number' ? t.size : undefined,
    }));
    return { entries, truncated: !!j.truncated };
  }

  private async toError(res: HttpResponse, url: string): Promise<GithubError> {
    let detail = res.statusText || '';
    try {
      const j = (await res.json()) as Record<string, unknown>;
      if (typeof j?.message === 'string') detail = j.message;
    } catch {
      /* ignore non-JSON bodies */
    }
    if (res.status === 403 && /rate limit/i.test(detail)) {
      detail += ' (consider configuring a GitHub PAT to raise the rate limit)';
    }
    return new GithubError(`GitHub ${res.status}: ${detail}`, res.status, url);
  }
}

import path from 'node:path';
import type { Filesystem, FileStat } from '../ports/Filesystem.js';
import type { Clock } from '../ports/Clock.js';
import type { SecretProvider } from '../ports/SecretProvider.js';
import type { FetchLike, HttpInit, HttpResponse } from '../ports/Http.js';

/** In-memory Filesystem for headless tests. Directories are implicit. */
export class MemFs implements Filesystem {
  readonly files = new Map<string, string>();

  private norm(p: string): string {
    return path.resolve(p);
  }

  async readFile(p: string): Promise<string> {
    const v = this.files.get(this.norm(p));
    if (v === undefined) throw new Error(`ENOENT: ${p}`);
    return v;
  }

  async writeFileAtomic(p: string, content: string): Promise<void> {
    this.files.set(this.norm(p), content);
  }

  async exists(p: string): Promise<boolean> {
    const k = this.norm(p);
    if (this.files.has(k)) return true;
    const prefix = k + path.sep;
    for (const key of this.files.keys()) if (key.startsWith(prefix)) return true;
    return false;
  }

  async mkdirp(): Promise<void> {
    /* dirs are implicit */
  }

  async remove(p: string): Promise<void> {
    const k = this.norm(p);
    this.files.delete(k);
    const prefix = k + path.sep;
    for (const key of [...this.files.keys()]) if (key.startsWith(prefix)) this.files.delete(key);
  }

  async list(dir: string): Promise<string[]> {
    const prefix = this.norm(dir) + path.sep;
    const names = new Set<string>();
    for (const key of this.files.keys()) {
      if (key.startsWith(prefix)) {
        const name = key.slice(prefix.length).split(path.sep)[0];
        if (name) names.add(name);
      }
    }
    return [...names];
  }

  async stat(p: string): Promise<FileStat | null> {
    const v = this.files.get(this.norm(p));
    // Absent exact key but exists() true => something lives under it => a directory.
    if (v === undefined) return (await this.exists(p)) ? { size: 0, mtimeMs: 0, isDirectory: true } : null;
    return { size: Buffer.byteLength(v, 'utf8'), mtimeMs: 0, isDirectory: false };
  }
}

export function fixedClock(iso = '2026-06-07T08:00:00.000Z'): Clock {
  const d = new Date(iso);
  return { now: () => d, isoNow: () => iso };
}

export function secrets(githubToken: string | null = 'tok', llmApiKey: string | null = null): SecretProvider {
  return {
    getGithubToken: async () => githubToken,
    getLlmApiKey: async () => llmApiKey,
  };
}

export function jsonResponse(body: unknown, status = 200): HttpResponse {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: '',
    headers: { get: () => null },
    text: async () => JSON.stringify(body),
    json: async () => body,
  };
}

export function textResponse(text: string, status = 200): HttpResponse {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: '',
    headers: { get: () => null },
    text: async () => text,
    json: async () => JSON.parse(text),
  };
}

/** A short, content-derived fake blob sha (so changing content changes the sha). */
export function fakeSha(content: string): string {
  let h = 0;
  for (let i = 0; i < content.length; i++) h = (Math.imul(31, h) + content.charCodeAt(i)) | 0;
  return 'blob' + (h >>> 0).toString(16).padStart(8, '0');
}

export interface GithubState {
  /** key "owner/repo/path" -> file content (current upstream). */
  upstream: Map<string, string>;
  /** key "owner/repo/path" -> existing content in push-back repo (for sha). */
  remote: Map<string, string>;
  pushes: Array<{ url: string; body: any }>;
  llmReply: string;
  llmCalls: Array<{ url: string; body: any }>;
  /** Force the Contents API to report a >1MB file (encoding "none") for these keys. */
  bigFiles: Set<string>;
  branches: string[];
  defaultBranch: string;
  /** Recursive tree entries (repo-wide) for the git/trees endpoint. */
  tree: Array<{ path: string; type: 'blob' | 'tree' }>;
  /** Count of Contents-API file downloads (to assert the skip avoids them). */
  contentReads: number;
}

export function newGithubState(partial?: Partial<GithubState>): GithubState {
  return {
    upstream: new Map(),
    remote: new Map(),
    pushes: [],
    llmReply: '- changed thing',
    llmCalls: [],
    bigFiles: new Set(),
    branches: ['main'],
    defaultBranch: 'main',
    tree: [],
    contentReads: 0,
    ...partial,
  };
}

function keyFromContentsUrl(url: string): string {
  // .../repos/{owner}/{repo}/contents/{path}?...
  const u = new URL(url);
  const m = u.pathname.match(/\/repos\/([^/]+)\/([^/]+)\/contents\/(.+)$/);
  if (!m) return '';
  return `${decodeURIComponent(m[1]!)}/${decodeURIComponent(m[2]!)}/${m[3]!
    .split('/')
    .map((s) => decodeURIComponent(s))
    .join('/')}`;
}

/**
 * A fetch that emulates the GitHub REST endpoints we use plus an
 * OpenAI-compatible chat endpoint. `state` is mutated/inspected by tests.
 */
export function makeGithubFetch(state: GithubState): FetchLike {
  return async (url: string, init?: HttpInit): Promise<HttpResponse> => {
    const method = (init?.method ?? 'GET').toUpperCase();

    // OpenAI-compatible chat completions
    if (url.includes('/chat/completions')) {
      state.llmCalls.push({ url, body: init?.body ? JSON.parse(init.body) : null });
      return jsonResponse({ choices: [{ message: { content: state.llmReply } }] });
    }

    const pathname = new URL(url).pathname;
    if (pathname.includes('/git/trees/')) {
      const mm = pathname.match(/\/repos\/([^/]+)\/([^/]+)\/git\/trees\//);
      const o = mm ? decodeURIComponent(mm[1]!) : '';
      const r = mm ? decodeURIComponent(mm[2]!) : '';
      return jsonResponse({
        tree: state.tree.map((t) => {
          const c = state.upstream.get(`${o}/${r}/${t.path}`);
          // blob sha derives from content (as on real GitHub), so the tree sha
          // matches the Contents-API sha for the same file.
          return { path: t.path, type: t.type, sha: c !== undefined ? fakeSha(c) : fakeSha(t.path), size: 0 };
        }),
        truncated: false,
      });
    }
    if (pathname.endsWith('/branches')) {
      return jsonResponse(state.branches.map((name) => ({ name })));
    }
    if (/\/repos\/[^/]+\/[^/]+$/.test(pathname)) {
      return jsonResponse({ default_branch: state.defaultBranch });
    }

    if (url.includes('/contents/')) {
      const key = keyFromContentsUrl(url);
      if (method === 'PUT') {
        const body = init?.body ? JSON.parse(init.body) : {};
        state.pushes.push({ url, body });
        const decoded = Buffer.from(body.content ?? '', 'base64').toString('utf8');
        state.remote.set(key, decoded);
        return jsonResponse({ commit: { sha: 'commit-' + fakeSha(decoded) }, content: { sha: fakeSha(decoded) } });
      }
      // GET — decide upstream vs push-back-target by which map has it.
      const isRaw = (init?.headers?.['Accept'] ?? '').includes('raw');
      const content = state.upstream.has(key) ? state.upstream.get(key)! : state.remote.get(key);
      if (content === undefined) return jsonResponse({ message: 'Not Found' }, 404);
      if (isRaw) {
        state.contentReads++;
        return textResponse(content);
      }
      if (state.bigFiles.has(key)) {
        // >1MB: GitHub returns encoding "none" and empty content.
        return jsonResponse({ type: 'file', sha: fakeSha(content), size: 2_000_000, encoding: 'none', content: '' });
      }
      state.contentReads++;
      return jsonResponse({
        type: 'file',
        sha: fakeSha(content),
        size: Buffer.byteLength(content, 'utf8'),
        encoding: 'base64',
        content: Buffer.from(content, 'utf8').toString('base64'),
      });
    }

    if (url.includes('/commits')) {
      return jsonResponse([]);
    }

    return jsonResponse({ message: 'unexpected url: ' + url }, 500);
  };
}

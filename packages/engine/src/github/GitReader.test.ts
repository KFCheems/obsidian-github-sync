import { describe, it, expect } from 'vitest';
import { GithubClient } from './GithubClient.js';
import { GitReader } from './GitReader.js';
import type { FetchLike } from '../ports/Http.js';
import { jsonResponse, makeGithubFetch, newGithubState } from '../__tests__/helpers.js';

describe('GitReader', () => {
  it('reads base64 content for normal files', async () => {
    const st = newGithubState();
    st.upstream.set('o/r/a.md', 'hello world');
    const gr = new GitReader(new GithubClient({ fetch: makeGithubFetch(st) }));
    const f = await gr.read('o', 'r', 'a.md', 'main');
    expect(f?.content).toBe('hello world');
    expect(f?.sha).toBeTruthy();
  });

  it('falls back to the raw media type for files >1MB', async () => {
    const st = newGithubState();
    const big = 'X'.repeat(50);
    st.upstream.set('o/r/big.md', big);
    st.bigFiles.add('o/r/big.md'); // Contents API reports encoding "none"
    const gr = new GitReader(new GithubClient({ fetch: makeGithubFetch(st) }));
    const f = await gr.read('o', 'r', 'big.md', 'main');
    expect(f?.content).toBe(big);
  });

  it('returns null when the file is missing (404)', async () => {
    const st = newGithubState();
    const gr = new GitReader(new GithubClient({ fetch: makeGithubFetch(st) }));
    expect(await gr.read('o', 'r', 'missing.md', 'main')).toBeNull();
  });

  it('retries public reads without a rejected token', async () => {
    const st = newGithubState();
    st.upstream.set('o/r/a.md', 'hello world');
    const fetch: FetchLike = async (url, init) => {
      if (init?.headers?.Authorization) return jsonResponse({ message: 'Bad credentials' }, 401);
      return makeGithubFetch(st)(url, init);
    };
    const gr = new GitReader(new GithubClient({ fetch, token: 'stale-token' }));
    const f = await gr.read('o', 'r', 'a.md', 'main');
    expect(f?.content).toBe('hello world');
  });

  it('retries raw public reads without a rejected token', async () => {
    const st = newGithubState();
    const big = 'hello world'.repeat(10);
    st.upstream.set('o/r/big.md', big);
    st.bigFiles.add('o/r/big.md');
    const fetch: FetchLike = async (url, init) => {
      if (init?.headers?.Authorization) return jsonResponse({ message: 'Bad credentials' }, 401);
      return makeGithubFetch(st)(url, init);
    };
    const gr = new GitReader(new GithubClient({ fetch, token: 'stale-token' }));
    const f = await gr.read('o', 'r', 'big.md', 'main');
    expect(f?.content).toBe(big);
  });
});

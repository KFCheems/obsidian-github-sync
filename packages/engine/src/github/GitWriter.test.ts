import { describe, it, expect } from 'vitest';
import { GithubClient } from './GithubClient.js';
import { GitWriter } from './GitWriter.js';
import { makeGithubFetch, newGithubState } from '../__tests__/helpers.js';

describe('GitWriter', () => {
  it('creates a new file without sha, then updates with the current sha', async () => {
    const st = newGithubState();
    const gw = new GitWriter(new GithubClient({ fetch: makeGithubFetch(st), token: 't' }));

    await gw.push({ owner: 'o', repo: 'r', path: 'notes/a.md', branch: 'main' }, 'v1', 'create');
    expect(st.pushes).toHaveLength(1);
    expect(st.pushes[0]!.body.sha).toBeUndefined();
    expect(st.remote.get('o/r/notes/a.md')).toBe('v1');

    await gw.push({ owner: 'o', repo: 'r', path: 'notes/a.md', branch: 'main' }, 'v2', 'update');
    expect(st.pushes[1]!.body.sha).toBeTruthy();
    expect(st.remote.get('o/r/notes/a.md')).toBe('v2');
  });
});

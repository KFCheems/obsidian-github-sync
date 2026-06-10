import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { SyncEngine } from '../sync/SyncEngine.js';
import { MemFs, fixedClock, secrets } from '../__tests__/helpers.js';
import type { FetchLike, HttpResponse } from '../ports/Http.js';

const VAULT = '/vault';
const DATA = '/data';

/** A FetchLike that serves raw URLs from a map (404 otherwise). */
function urlFetch(store: Map<string, string>): FetchLike {
  return async (url: string): Promise<HttpResponse> => {
    const has = store.has(url);
    const content = store.get(url) ?? '';
    return {
      ok: has,
      status: has ? 200 : 404,
      statusText: has ? 'OK' : 'Not Found',
      headers: { get: () => null },
      text: async () => content,
      json: async () => (content ? JSON.parse(content) : {}),
    };
  };
}

async function setup(store: Map<string, string>) {
  const fs = new MemFs();
  const engine = new SyncEngine({
    fs,
    clock: fixedClock(),
    http: urlFetch(store),
    secrets: secrets(null, null),
    dataDir: DATA,
  });
  const s = await engine.getSettings();
  s.vaultRoot = VAULT;
  await engine.saveSettings(s);
  return { fs, engine };
}

const vaultRead = (fs: MemFs, rel: string) => fs.files.get(path.resolve(VAULT, rel));

describe('raw-URL provider', () => {
  it('creates, then reports unchanged, then updates on upstream change', async () => {
    const store = new Map<string, string>();
    const URL = 'https://example.com/notes/doc.md';
    store.set(URL, 'hello from url\n');
    const { fs, engine } = await setup(store);

    const tf = await engine.addTracked({
      source: { provider: 'url', url: URL },
      target: { relativePath: 'doc.md' },
      mergeMode: 'incremental',
    });

    let run = await engine.syncAll();
    expect(run.results[0]!.result).toBe('created');
    expect(vaultRead(fs, 'doc.md')).toBe('hello from url\n');
    const m = await engine.getManifest();
    expect(m.files[tf.id]!.lastSyncedSha).toBeTruthy();

    run = await engine.syncAll();
    expect(run.results[0]!.result).toBe('unchanged');

    store.set(URL, 'hello from url v2\n');
    run = await engine.syncAll();
    expect(run.results[0]!.result).toBe('updated');
    expect(vaultRead(fs, 'doc.md')).toBe('hello from url v2\n');
  });

  it('round-trips non-ASCII content from a URL', async () => {
    const store = new Map<string, string>();
    const URL = 'https://example.com/zh.md';
    store.set(URL, '# 标题\n中文内容 🚀\n');
    const { fs, engine } = await setup(store);
    await engine.addTracked({
      source: { provider: 'url', url: URL },
      target: { relativePath: 'zh.md' },
      mergeMode: 'overwrite',
    });
    const run = await engine.syncAll();
    expect(run.results[0]!.result).toBe('created');
    expect(vaultRead(fs, 'zh.md')).toBe('# 标题\n中文内容 🚀\n');
  });

  it('reports an error when the URL 404s', async () => {
    const { engine } = await setup(new Map());
    await engine.addTracked({
      source: { provider: 'url', url: 'https://example.com/missing.md' },
      target: { relativePath: 'missing.md' },
      mergeMode: 'overwrite',
    });
    const run = await engine.syncAll();
    expect(run.results[0]!.result).toBe('error');
  });

  it('rejects a url source with no url (schema refine)', async () => {
    const { engine } = await setup(new Map());
    await expect(
      engine.addTracked({
        source: { provider: 'url', url: '' },
        target: { relativePath: 'x.md' },
      }),
    ).rejects.toThrow();
  });
});

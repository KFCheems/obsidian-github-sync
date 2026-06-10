import { describe, it, expect } from 'vitest';
import path from 'node:path';

import { SyncEngine } from '../sync/SyncEngine.js';
import { MemFs, fixedClock, makeGithubFetch, newGithubState, secrets } from '../__tests__/helpers.js';

const VAULT = '/vault';
const DATA = '/data';
const LOCAL = '/source';

async function setup() {
  const fs = new MemFs();
  const engine = new SyncEngine({
    fs,
    clock: fixedClock(),
    http: makeGithubFetch(newGithubState()),
    secrets: secrets(null, null),
    dataDir: DATA,
  });
  const settings = await engine.getSettings();
  settings.vaultRoot = VAULT;
  await engine.saveSettings(settings);
  return { fs, engine };
}

const readVault = (fs: MemFs, rel: string) => fs.files.get(path.resolve(VAULT, rel));

describe('local provider', () => {
  it('syncs a local file through create, unchanged, and update', async () => {
    const { fs, engine } = await setup();
    await fs.writeFileAtomic(path.resolve(LOCAL, 'note.md'), 'local v1\n');

    const tracked = await engine.addTracked({
      source: { provider: 'local', localRoot: path.resolve(LOCAL, 'note.md') },
      target: { relativePath: 'Imported/note.md' },
      mergeMode: 'incremental',
    });

    let run = await engine.syncAll();
    expect(run.results).toHaveLength(1);
    expect(run.results[0]!.result).toBe('created');
    expect(readVault(fs, 'Imported/note.md')).toBe('local v1\n');
    const firstManifest = await engine.getManifest();
    expect(firstManifest.files[tracked.id]!.lastSyncedSha).toBeTruthy();

    run = await engine.syncAll();
    expect(run.results).toHaveLength(1);
    expect(run.results[0]!.result).toBe('unchanged');
    expect(readVault(fs, 'Imported/note.md')).toBe('local v1\n');

    await fs.writeFileAtomic(path.resolve(LOCAL, 'note.md'), 'local v2\n');
    run = await engine.syncAll();
    expect(run.results).toHaveLength(1);
    expect(run.results[0]!.result).toBe('updated');
    expect(readVault(fs, 'Imported/note.md')).toBe('local v2\n');
  });

  it('syncs a local folder through create, unchanged, update, and glob filtering', async () => {
    const { fs, engine } = await setup();
    await fs.writeFileAtomic(path.resolve(LOCAL, 'docs/a.md'), 'A1\n');
    await fs.writeFileAtomic(path.resolve(LOCAL, 'docs/sub/b.md'), 'B1\n');
    await fs.writeFileAtomic(path.resolve(LOCAL, 'docs/sub/c.txt'), 'C1\n');
    await fs.writeFileAtomic(path.resolve(LOCAL, 'outside.md'), 'outside\n');

    const tracked = await engine.addTracked({
      kind: 'dir',
      source: { provider: 'local', localRoot: path.resolve(LOCAL, 'docs') },
      target: { relativePath: 'Imported' },
      includeGlob: '**/*.md',
      mergeMode: 'overwrite',
    });

    let run = await engine.syncAll();
    expect(run.results.map((r) => [r.relativePath, r.result]).sort()).toEqual([
      ['Imported/a.md', 'created'],
      ['Imported/sub/b.md', 'created'],
    ]);
    expect(readVault(fs, 'Imported/a.md')).toBe('A1\n');
    expect(readVault(fs, 'Imported/sub/b.md')).toBe('B1\n');
    expect(readVault(fs, 'Imported/sub/c.txt')).toBeUndefined();
    expect(readVault(fs, 'Imported/outside.md')).toBeUndefined();

    const units = await engine.listUnits(tracked.id);
    expect(units.map((u) => u.subPath).sort()).toEqual(['a.md', 'sub/b.md']);

    run = await engine.syncAll();
    expect(run.results.map((r) => [r.relativePath, r.result]).sort()).toEqual([
      ['Imported/a.md', 'unchanged'],
      ['Imported/sub/b.md', 'unchanged'],
    ]);

    await fs.writeFileAtomic(path.resolve(LOCAL, 'docs/sub/b.md'), 'B2\n');
    run = await engine.syncAll();
    expect(run.results.map((r) => [r.relativePath, r.result]).sort()).toEqual([
      ['Imported/a.md', 'unchanged'],
      ['Imported/sub/b.md', 'updated'],
    ]);
    expect(readVault(fs, 'Imported/a.md')).toBe('A1\n');
    expect(readVault(fs, 'Imported/sub/b.md')).toBe('B2\n');
  });

  it('rejects invalid local source roots', async () => {
    const { engine } = await setup();
    await expect(
      engine.addTracked({
        source: { provider: 'local', localRoot: '' },
        target: { relativePath: 'missing.md' },
      }),
    ).rejects.toThrow();
    await expect(
      engine.addTracked({
        source: { provider: 'local', localRoot: 'relative.md' },
        target: { relativePath: 'relative.md' },
      }),
    ).rejects.toThrow(/absolute/);
  });
});

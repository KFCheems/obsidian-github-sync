import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { SyncEngine } from './SyncEngine.js';
import { MemFs, fixedClock, secrets, makeGithubFetch, newGithubState } from '../__tests__/helpers.js';

const VAULT = '/vault';
const DATA = '/data';

function makeEngine(state: ReturnType<typeof newGithubState>) {
  const fs = new MemFs();
  const engine = new SyncEngine({
    fs,
    clock: fixedClock(),
    http: makeGithubFetch(state),
    secrets: secrets('tok', null),
    dataDir: DATA,
  });
  return { fs, engine };
}
const vget = (fs: MemFs, rel: string) => fs.files.get(path.resolve(VAULT, rel));

describe('SyncEngine folder tracking', () => {
  it('expands a dir into .md units, ignoring non-md and files outside the folder', async () => {
    const state = newGithubState();
    state.tree = [
      { path: 'docs/a.md', type: 'blob' },
      { path: 'docs/sub/b.md', type: 'blob' },
      { path: 'docs/img.png', type: 'blob' },
      { path: 'README.md', type: 'blob' },
    ];
    state.upstream.set('o/r/docs/a.md', 'AA');
    state.upstream.set('o/r/docs/sub/b.md', 'BB');
    const { fs, engine } = makeEngine(state);
    const s = await engine.getSettings();
    s.vaultRoot = VAULT;
    await engine.saveSettings(s);
    const tf = await engine.addTracked({
      kind: 'dir',
      source: { owner: 'o', repo: 'r', path: 'docs', ref: 'main' },
      target: { relativePath: 'Imported' },
      mergeMode: 'incremental',
    });

    const run = await engine.syncAll();
    expect(run.results.filter((r) => r.result === 'created').length).toBe(2);
    expect(vget(fs, 'Imported/a.md')).toBe('AA');
    expect(vget(fs, 'Imported/sub/b.md')).toBe('BB');
    expect(vget(fs, 'Imported/img.png')).toBeUndefined();
    expect(vget(fs, 'Imported/README.md')).toBeUndefined();

    const ov = await engine.getOverview();
    expect(ov[0]!.dir?.fileCount).toBe(2);
    const units = await engine.listUnits(tf.id);
    expect(units.map((u) => u.subPath).sort()).toEqual(['a.md', 'sub/b.md']);
  });

  it('picks up a newly added upstream file on the next sync', async () => {
    const state = newGithubState();
    state.tree = [{ path: 'docs/a.md', type: 'blob' }];
    state.upstream.set('o/r/docs/a.md', 'A1');
    const { fs, engine } = makeEngine(state);
    const s = await engine.getSettings();
    s.vaultRoot = VAULT;
    await engine.saveSettings(s);
    await engine.addTracked({
      kind: 'dir',
      source: { owner: 'o', repo: 'r', path: 'docs', ref: 'main' },
      target: { relativePath: 'Imported' },
      mergeMode: 'overwrite',
    });
    await engine.syncAll();

    state.tree.push({ path: 'docs/c.md', type: 'blob' });
    state.upstream.set('o/r/docs/c.md', 'C1');
    const run = await engine.syncAll();
    expect(run.results.find((r) => r.relativePath === 'Imported/c.md')?.result).toBe('created');
    expect(vget(fs, 'Imported/c.md')).toBe('C1');
  });

  it('skips downloading unchanged folder files (cheap detection via tree sha)', async () => {
    const state = newGithubState();
    state.tree = [
      { path: 'docs/a.md', type: 'blob' },
      { path: 'docs/b.md', type: 'blob' },
    ];
    state.upstream.set('o/r/docs/a.md', 'A1');
    state.upstream.set('o/r/docs/b.md', 'B1');
    const { engine } = makeEngine(state);
    const s = await engine.getSettings();
    s.vaultRoot = VAULT;
    await engine.saveSettings(s);
    await engine.addTracked({
      kind: 'dir',
      source: { owner: 'o', repo: 'r', path: 'docs', ref: 'main' },
      target: { relativePath: 'Imported' },
      mergeMode: 'overwrite',
    });

    await engine.syncAll();
    const afterFirst = state.contentReads;
    expect(afterFirst).toBe(2);

    // Nothing changed upstream → re-check downloads nothing.
    const run = await engine.syncAll();
    expect(run.results.every((r) => r.result === 'unchanged')).toBe(true);
    expect(state.contentReads).toBe(afterFirst);

    // Only b.md changes → only b.md is fetched.
    state.upstream.set('o/r/docs/b.md', 'B2');
    await engine.syncAll();
    expect(state.contentReads).toBe(afterFirst + 1);
  });

  it('lists branches + default branch', async () => {
    const state = newGithubState({ branches: ['main', 'dev'], defaultBranch: 'dev' });
    const { engine } = makeEngine(state);
    const b = await engine.listBranches('o', 'r');
    expect(b.branches).toEqual(['main', 'dev']);
    expect(b.defaultBranch).toBe('dev');
  });

  it('conflict + resolve works per sub-file via unitId', async () => {
    const state = newGithubState();
    state.tree = [{ path: 'docs/a.md', type: 'blob' }];
    state.upstream.set('o/r/docs/a.md', 'l1\nl2\nl3\n');
    const { fs, engine } = makeEngine(state);
    const s = await engine.getSettings();
    s.vaultRoot = VAULT;
    await engine.saveSettings(s);
    const tf = await engine.addTracked({
      kind: 'dir',
      source: { owner: 'o', repo: 'r', path: 'docs', ref: 'main' },
      target: { relativePath: 'Imported' },
      mergeMode: 'incremental',
    });
    await engine.syncAll();
    const unitId = `${tf.id}/a.md`;

    await fs.writeFileAtomic(path.resolve(VAULT, 'Imported/a.md'), 'l1\nMINE\nl3\n');
    state.upstream.set('o/r/docs/a.md', 'l1\nUP\nl3\n');
    const run = await engine.syncAll();
    expect(run.results.find((r) => r.id === unitId)?.result).toBe('conflict');

    await engine.resolveConflict(unitId, 'l1\nDONE\nl3\n');
    expect(vget(fs, 'Imported/a.md')).toBe('l1\nDONE\nl3\n');
    expect((await engine.listVersions(unitId)).length).toBeGreaterThan(0);
  });
});

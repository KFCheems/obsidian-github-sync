import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { SyncEngine } from './SyncEngine.js';
import {
  MemFs,
  fixedClock,
  secrets,
  makeGithubFetch,
  newGithubState,
  type GithubState,
} from '../__tests__/helpers.js';

const VAULT = '/vault';
const DATA = '/data';

async function setup(opts?: { llm?: boolean; pushBack?: boolean }) {
  const fs = new MemFs();
  const state = newGithubState();
  const engine = new SyncEngine({
    fs,
    clock: fixedClock(),
    http: makeGithubFetch(state),
    secrets: secrets('tok', opts?.llm ? 'llmkey' : null),
    dataDir: DATA,
  });
  const s = await engine.getSettings();
  s.vaultRoot = VAULT;
  if (opts?.llm) {
    s.llm.enabled = true;
    s.llm.summaryPlacement = 'callout';
  }
  if (opts?.pushBack) {
    s.pushBack.enabled = true;
    s.pushBack.owner = 'me';
    s.pushBack.repo = 'mirror';
    s.pushBack.branch = 'main';
    s.pushBack.pathPrefix = 'synced';
  }
  await engine.saveSettings(s);
  return { fs, state, engine };
}

function vaultRead(fs: MemFs, rel: string): string | undefined {
  return fs.files.get(path.resolve(VAULT, rel));
}

async function track(
  engine: SyncEngine,
  rel: string,
  mergeMode: 'overwrite' | 'incremental' | 'keepBoth',
  extra?: { summarize?: boolean; pushBack?: boolean },
) {
  return engine.addTracked({
    source: { owner: 'o', repo: 'r', path: 'a.md', ref: 'main' },
    target: { relativePath: rel },
    mergeMode,
    summarize: extra?.summarize ?? false,
    pushBack: extra?.pushBack ?? false,
  });
}

describe('SyncEngine (integration)', () => {
  it('first sync creates the file and records base + upstream history', async () => {
    const { fs, state, engine } = await setup();
    state.upstream.set('o/r/a.md', 'hello');
    const tf = await track(engine, 'a.md', 'incremental');
    const run = await engine.syncAll();

    expect(run.results[0]!.result).toBe('created');
    expect(vaultRead(fs, 'a.md')).toBe('hello');
    const m = await engine.getManifest();
    expect(m.files[tf.id]!.lastSyncedSha).toBeTruthy();
    expect(m.files[tf.id]!.baseSnapshotPath).toBeTruthy();
    const versions = await engine.listVersions(tf.id);
    expect(versions.some((v) => v.kind === 'upstream')).toBe(true);
  });

  it('re-sync with no upstream change reports unchanged', async () => {
    const { state, engine } = await setup();
    state.upstream.set('o/r/a.md', 'hello');
    await track(engine, 'a.md', 'incremental');
    await engine.syncAll();
    const run2 = await engine.syncAll();
    expect(run2.results[0]!.result).toBe('unchanged');
  });

  it('incremental fast-forwards when there are no local edits', async () => {
    const { fs, state, engine } = await setup();
    state.upstream.set('o/r/a.md', 'v1\n');
    await track(engine, 'a.md', 'incremental');
    await engine.syncAll();
    state.upstream.set('o/r/a.md', 'v1\nv2\n');
    const run = await engine.syncAll();
    expect(run.results[0]!.result).toBe('updated');
    expect(vaultRead(fs, 'a.md')).toBe('v1\nv2\n');
  });

  it('incremental merges disjoint local + upstream edits', async () => {
    const { fs, state, engine } = await setup();
    state.upstream.set('o/r/a.md', 'l1\nl2\nl3\n');
    await track(engine, 'a.md', 'incremental');
    await engine.syncAll();

    await fs.writeFileAtomic(path.resolve(VAULT, 'a.md'), 'l1-mine\nl2\nl3\n'); // local edit
    state.upstream.set('o/r/a.md', 'l1\nl2\nl3-up\n'); // upstream edit
    const run = await engine.syncAll();

    expect(run.results[0]!.result).toBe('merged');
    const out = vaultRead(fs, 'a.md')!;
    expect(out).toContain('l1-mine');
    expect(out).toContain('l3-up');
    expect(out).not.toContain('<<<<<<<');
  });

  it('incremental conflict writes markers, holds base, and resolveConflict advances it', async () => {
    const { fs, state, engine } = await setup();
    state.upstream.set('o/r/a.md', 'l1\nl2\nl3\n');
    const tf = await track(engine, 'a.md', 'incremental');
    await engine.syncAll();
    const baseBefore = (await engine.getManifest()).files[tf.id]!.baseSnapshotPath;

    await fs.writeFileAtomic(path.resolve(VAULT, 'a.md'), 'l1\nMINE\nl3\n');
    state.upstream.set('o/r/a.md', 'l1\nUP\nl3\n');
    const run = await engine.syncAll();

    expect(run.results[0]!.result).toBe('conflict');
    expect(run.results[0]!.openConflict).toBe(true);
    const out = vaultRead(fs, 'a.md')!;
    expect(out).toContain('<<<<<<<');
    expect(out).toContain('MINE');
    expect(out).toContain('UP');
    const m2 = await engine.getManifest();
    expect(m2.files[tf.id]!.baseSnapshotPath).toBe(baseBefore); // NOT advanced
    expect(m2.files[tf.id]!.openConflict).toBe(true);

    await engine.resolveConflict(tf.id, 'l1\nRESOLVED\nl3\n');
    const m3 = await engine.getManifest();
    expect(m3.files[tf.id]!.openConflict).toBe(false);
    expect(m3.files[tf.id]!.baseSnapshotPath).not.toBe(baseBefore); // advanced
    expect(vaultRead(fs, 'a.md')).toBe('l1\nRESOLVED\nl3\n');
  });

  it('keepBoth writes a .upstream sibling and leaves the user file untouched', async () => {
    const { fs, state, engine } = await setup();
    state.upstream.set('o/r/a.md', 'v1\n');
    await track(engine, 'a.md', 'keepBoth');
    await engine.syncAll(); // created

    await fs.writeFileAtomic(path.resolve(VAULT, 'a.md'), 'v1-mine\n');
    state.upstream.set('o/r/a.md', 'v2\n');
    const run = await engine.syncAll();

    expect(run.results[0]!.result).toBe('kept-both');
    expect(vaultRead(fs, 'a.md')).toBe('v1-mine\n'); // untouched
    expect(vaultRead(fs, 'a.upstream.md')).toBe('v2\n'); // sibling
  });

  it('overwrite discards local edits', async () => {
    const { fs, state, engine } = await setup();
    state.upstream.set('o/r/a.md', 'v1\n');
    await track(engine, 'a.md', 'overwrite');
    await engine.syncAll();
    await fs.writeFileAtomic(path.resolve(VAULT, 'a.md'), 'mine\n');
    state.upstream.set('o/r/a.md', 'v2\n');
    const run = await engine.syncAll();
    expect(run.results[0]!.result).toBe('updated');
    expect(vaultRead(fs, 'a.md')).toBe('v2\n');
  });

  it('summarize writes a callout via the LLM', async () => {
    const { fs, state, engine } = await setup({ llm: true });
    state.llmReply = '- point one\n- point two';
    state.upstream.set('o/r/a.md', '# Doc\n\ncontent\n');
    await track(engine, 'a.md', 'overwrite', { summarize: true });
    const r = await engine.syncAll();
    expect(r.results[0]!.summary?.ok).toBe(true);
    expect(state.llmCalls.length).toBe(1);
    const out = vaultRead(fs, 'a.md')!;
    expect(out).toContain('[!summary]+');
    expect(out).toContain('point one');
  });

  it('summary failure is best-effort and never fails the sync', async () => {
    const { state, engine } = await setup({ llm: true });
    state.llmReply = ''; // -> client throws "no content"
    state.upstream.set('o/r/a.md', 'x\n');
    await track(engine, 'a.md', 'overwrite', { summarize: true });
    const r = await engine.syncAll();
    expect(r.results[0]!.result).toBe('created');
    expect(r.results[0]!.summary?.ok).toBe(false);
  });

  it('pushBack mirrors the note into the private repo', async () => {
    const { state, engine } = await setup({ pushBack: true });
    state.upstream.set('o/r/a.md', 'hello\n');
    const tf = await track(engine, 'notes/a.md', 'overwrite', { pushBack: true });
    const run = await engine.syncAll();
    expect(run.results[0]!.pushBack?.ok).toBe(true);
    expect(state.pushes.length).toBe(1);
    expect(state.remote.get('me/mirror/synced/notes/a.md')).toBe('hello\n');
    const m = await engine.getManifest();
    expect(m.files[tf.id]!.lastPushBack?.ok).toBe(true);
  });

  it('getDiff compares two upstream versions and revert restores one', async () => {
    const { fs, state, engine } = await setup();
    state.upstream.set('o/r/a.md', 'v1\n');
    const tf = await track(engine, 'a.md', 'overwrite');
    await engine.syncAll();
    const firstUpstream = (await engine.listVersions(tf.id)).find((v) => v.kind === 'upstream')!;

    state.upstream.set('o/r/a.md', 'v1\nv2\n');
    await engine.syncAll();
    expect(vaultRead(fs, 'a.md')).toBe('v1\nv2\n');

    const ups = (await engine.listVersions(tf.id)).filter((v) => v.kind === 'upstream');
    expect(ups.length).toBeGreaterThanOrEqual(2);
    const diff = await engine.getDiff(tf.id, ups[0]!.version, ups[1]!.version);
    expect(diff.patch).toContain('v2');

    await engine.revert(tf.id, firstUpstream.version);
    expect(vaultRead(fs, 'a.md')).toBe('v1\n');
  });
});

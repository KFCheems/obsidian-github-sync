import { describe, it, expect } from 'vitest';
import { ConfigStore } from './ConfigStore.js';
import { MemFs } from '../__tests__/helpers.js';

describe('ConfigStore', () => {
  it('returns valid defaults when files are missing', async () => {
    const cs = new ConfigStore(new MemFs(), '/data');
    const s = await cs.loadSettings();
    expect(s.schemaVersion).toBe(1);
    expect(s.llm.model).toBe('gpt-4o-mini');
    expect(s.snapshotRetention).toBe(20);
    expect((await cs.loadWatchConfig()).tracked).toEqual([]);
    expect((await cs.loadManifest()).files).toEqual({});
  });

  it('round-trips settings', async () => {
    const cs = new ConfigStore(new MemFs(), '/data');
    const s = await cs.loadSettings();
    s.vaultRoot = '/vault';
    s.llm.enabled = true;
    await cs.saveSettings(s);
    const again = await cs.loadSettings();
    expect(again.vaultRoot).toBe('/vault');
    expect(again.llm.enabled).toBe(true);
  });

  it('normalizes the legacy scheduled task default', async () => {
    const fs = new MemFs();
    await fs.writeFileAtomic(
      '/data/settings.json',
      JSON.stringify({ schedule: { schtasksName: 'ObsidianGithubSync' } }),
    );
    const cs = new ConfigStore(fs, '/data');
    const s = await cs.loadSettings();
    expect(s.schedule.schtasksName).toBe('ObSync');
    await cs.saveSettings(s);
    const raw = JSON.parse(await fs.readFile('/data/settings.json')) as { schedule: { schtasksName: string } };
    expect(raw.schedule.schtasksName).toBe('ObSync');
  });

  it('throws a clear error on corrupt JSON', async () => {
    const fs = new MemFs();
    await fs.writeFileAtomic('/data/settings.json', '{ not json');
    const cs = new ConfigStore(fs, '/data');
    await expect(cs.loadSettings()).rejects.toThrow(/corrupt/);
  });

  it('fills tracked-file defaults via zod', async () => {
    const fs = new MemFs();
    await fs.writeFileAtomic(
      '/data/watch-config.json',
      JSON.stringify({
        tracked: [{ id: 'x', source: { owner: 'o', repo: 'r', path: 'p.md' }, target: { relativePath: 'p.md' } }],
      }),
    );
    const cs = new ConfigStore(fs, '/data');
    const w = await cs.loadWatchConfig();
    expect(w.tracked[0]!.mergeMode).toBe('keepBoth');
    expect(w.tracked[0]!.source.ref).toBe('main');
    expect(w.tracked[0]!.enabled).toBe(true);
    expect(w.tracked[0]!.pushBack).toBe(false);
  });
});

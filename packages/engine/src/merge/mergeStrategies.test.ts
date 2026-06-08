import { describe, it, expect } from 'vitest';
import { decideMerge } from './mergeStrategies.js';

const MODES = ['overwrite', 'incremental', 'keepBoth'] as const;

describe('decideMerge', () => {
  it('first sync, no local file -> created (all modes)', () => {
    for (const mode of MODES) {
      const d = decideMerge(mode, { ours: null, base: null, theirs: 'U' });
      expect(d.result).toBe('created');
      expect(d.writeTarget).toBe('U');
      expect(d.advanceBase).toBe(true);
      expect(d.openConflict).toBe(false);
    }
  });

  it('first sync, local already equals upstream -> unchanged, adopt base', () => {
    const d = decideMerge('incremental', { ours: 'X', base: null, theirs: 'X' });
    expect(d.result).toBe('unchanged');
    expect(d.writeTarget).toBeNull();
    expect(d.advanceBase).toBe(true);
  });

  it('first sync with differing local: overwrite takes upstream', () => {
    const d = decideMerge('overwrite', { ours: 'MINE', base: null, theirs: 'UP' });
    expect(d.result).toBe('updated');
    expect(d.writeTarget).toBe('UP');
  });

  it('first sync with differing local: keepBoth writes sibling, leaves target', () => {
    const d = decideMerge('keepBoth', { ours: 'MINE', base: null, theirs: 'UP' });
    expect(d.result).toBe('kept-both');
    expect(d.writeTarget).toBeNull();
    expect(d.writeSibling).toBe('UP');
  });

  it('first sync with differing local: incremental synthesizes whole-file conflict', () => {
    const d = decideMerge('incremental', { ours: 'MINE', base: null, theirs: 'UP' });
    expect(d.result).toBe('conflict');
    expect(d.openConflict).toBe(true);
    expect(d.advanceBase).toBe(false);
    expect(d.writeTarget).toContain('<<<<<<<');
    expect(d.writeTarget).toContain('MINE');
    expect(d.writeTarget).toContain('UP');
  });

  it('base set, user deleted local file -> re-create (overwrite/incremental)', () => {
    for (const mode of ['overwrite', 'incremental'] as const) {
      const d = decideMerge(mode, { ours: null, base: 'B', theirs: 'U' });
      expect(d.result).toBe('created');
      expect(d.writeTarget).toBe('U');
    }
  });

  it('base set, user deleted local file, keepBoth -> sibling', () => {
    const d = decideMerge('keepBoth', { ours: null, base: 'B', theirs: 'U' });
    expect(d.result).toBe('kept-both');
    expect(d.writeSibling).toBe('U');
  });

  it('no upstream change -> unchanged even if locally edited', () => {
    const d = decideMerge('incremental', { ours: 'edited', base: 'B', theirs: 'B' });
    expect(d.result).toBe('unchanged');
    expect(d.advanceBase).toBe(false);
  });

  it('overwrite + upstream change -> updated, discards local', () => {
    const d = decideMerge('overwrite', { ours: 'edited', base: 'B', theirs: 'U' });
    expect(d.result).toBe('updated');
    expect(d.writeTarget).toBe('U');
  });

  it('keepBoth + upstream change -> sibling, target untouched', () => {
    const d = decideMerge('keepBoth', { ours: 'edited', base: 'B', theirs: 'U' });
    expect(d.result).toBe('kept-both');
    expect(d.writeTarget).toBeNull();
    expect(d.writeSibling).toBe('U');
  });

  it('incremental fast-forward (no local change) -> updated', () => {
    const d = decideMerge('incremental', { ours: 'B', base: 'B', theirs: 'U' });
    expect(d.result).toBe('updated');
    expect(d.writeTarget).toBe('U');
    expect(d.advanceBase).toBe(true);
  });

  it('incremental clean 3-way merge -> merged', () => {
    const d = decideMerge('incremental', {
      ours: 'l1-mine\nl2\nl3',
      base: 'l1\nl2\nl3',
      theirs: 'l1\nl2\nl3-up',
    });
    expect(d.result).toBe('merged');
    expect(d.openConflict).toBe(false);
    expect(d.advanceBase).toBe(true);
    expect(d.writeTarget).toContain('l1-mine');
    expect(d.writeTarget).toContain('l3-up');
    expect(d.writeTarget).not.toContain('<<<<<<<');
  });

  it('incremental conflicting 3-way merge -> conflict, does not advance base', () => {
    const d = decideMerge('incremental', {
      ours: 'l1\nMINE\nl3',
      base: 'l1\nl2\nl3',
      theirs: 'l1\nUP\nl3',
    });
    expect(d.result).toBe('conflict');
    expect(d.openConflict).toBe(true);
    expect(d.advanceBase).toBe(false);
    expect(d.writeTarget).toContain('MINE');
    expect(d.writeTarget).toContain('UP');
  });

  it('preserves CRLF in a clean merge', () => {
    const d = decideMerge('incremental', {
      ours: 'l1-mine\r\nl2\r\nl3',
      base: 'l1\r\nl2\r\nl3',
      theirs: 'l1\r\nl2\r\nl3-up',
    });
    expect(d.result).toBe('merged');
    expect(d.writeTarget).toContain('\r\n');
  });
});

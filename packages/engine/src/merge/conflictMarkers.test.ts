import { describe, it, expect } from 'vitest';
import {
  hasConflictMarkers,
  countConflictMarkers,
  parseConflicts,
  resolveAll,
  wholeFileConflict,
} from './conflictMarkers.js';

const txt = ['a', '<<<<<<< ours', 'MINE', '=======', 'UP', '>>>>>>> theirs', 'z'].join('\n');

describe('conflictMarkers', () => {
  it('detects and counts markers', () => {
    expect(hasConflictMarkers(txt)).toBe(true);
    expect(countConflictMarkers(txt)).toBe(1);
    expect(hasConflictMarkers('no markers here')).toBe(false);
  });

  it('parses regions', () => {
    const regions = parseConflicts(txt);
    expect(regions).toHaveLength(1);
    expect(regions[0]!.ours).toEqual(['MINE']);
    expect(regions[0]!.theirs).toEqual(['UP']);
  });

  it('resolveAll keeps the chosen side and strips markers', () => {
    expect(resolveAll(txt, 'ours')).toBe('a\nMINE\nz');
    expect(resolveAll(txt, 'theirs')).toBe('a\nUP\nz');
  });

  it('wholeFileConflict wraps both sides', () => {
    const w = wholeFileConflict('M', 'U');
    expect(hasConflictMarkers(w)).toBe(true);
    expect(resolveAll(w, 'ours').trim()).toBe('M');
    expect(resolveAll(w, 'theirs').trim()).toBe('U');
  });
});

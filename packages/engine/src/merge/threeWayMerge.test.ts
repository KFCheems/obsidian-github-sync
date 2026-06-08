import { describe, it, expect } from 'vitest';
import { threeWayMerge } from './threeWayMerge.js';

describe('threeWayMerge', () => {
  it('cleanly merges disjoint edits', () => {
    const r = threeWayMerge('A\nb\nc', 'a\nb\nc', 'a\nb\nC');
    expect(r.clean).toBe(true);
    expect(r.conflictCount).toBe(0);
    expect(r.content).toBe('A\nb\nC');
  });

  it('reports a conflict for edits to the same line', () => {
    const r = threeWayMerge('a\nX\nc', 'a\nb\nc', 'a\nY\nc');
    expect(r.clean).toBe(false);
    expect(r.conflictCount).toBe(1);
    expect(r.content).toContain('<<<<<<<');
    expect(r.content).toContain('=======');
    expect(r.content).toContain('>>>>>>>');
  });

  it('keeps CRLF when inputs use it', () => {
    const r = threeWayMerge('A\r\nb\r\nc', 'a\r\nb\r\nc', 'a\r\nb\r\nC');
    expect(r.clean).toBe(true);
    expect(r.content).toBe('A\r\nb\r\nC');
  });
});

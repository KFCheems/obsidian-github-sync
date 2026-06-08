import { describe, it, expect } from 'vitest';
import { matchGlob } from './glob.js';

describe('matchGlob', () => {
  it('**/*.md matches any depth, only .md', () => {
    expect(matchGlob('**/*.md', 'a.md')).toBe(true);
    expect(matchGlob('**/*.md', 'x/y/a.md')).toBe(true);
    expect(matchGlob('**/*.md', 'a.txt')).toBe(false);
    expect(matchGlob('**/*.md', 'x/a.png')).toBe(false);
  });
  it('*.md matches only the top level', () => {
    expect(matchGlob('*.md', 'a.md')).toBe(true);
    expect(matchGlob('*.md', 'x/a.md')).toBe(false);
  });
  it('subdir globs', () => {
    expect(matchGlob('notes/**/*.md', 'notes/a.md')).toBe(true);
    expect(matchGlob('notes/**/*.md', 'notes/x/a.md')).toBe(true);
    expect(matchGlob('notes/**/*.md', 'other/a.md')).toBe(false);
  });
});

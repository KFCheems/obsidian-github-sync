import { describe, it, expect } from 'vitest';
import { parseGithubSource } from './parseGithubSource.js';

describe('parseGithubSource', () => {
  it('parses a plain https repo URL', () => {
    expect(parseGithubSource('https://github.com/o/r')).toEqual({ owner: 'o', repo: 'r' });
  });
  it('strips .git', () => {
    expect(parseGithubSource('https://github.com/o/r.git')).toEqual({ owner: 'o', repo: 'r' });
  });
  it('parses a blob (file) URL', () => {
    expect(parseGithubSource('https://github.com/o/r/blob/main/docs/a.md')).toEqual({
      owner: 'o',
      repo: 'r',
      ref: 'main',
      path: 'docs/a.md',
      kind: 'file',
    });
  });
  it('parses a tree (dir) URL', () => {
    expect(parseGithubSource('https://github.com/o/r/tree/dev/notes')).toEqual({
      owner: 'o',
      repo: 'r',
      ref: 'dev',
      path: 'notes',
      kind: 'dir',
    });
  });
  it('parses a tree URL with only a branch', () => {
    expect(parseGithubSource('https://github.com/o/r/tree/main')).toEqual({
      owner: 'o',
      repo: 'r',
      ref: 'main',
      kind: 'dir',
    });
  });
  it('handles trailing slash + query', () => {
    expect(parseGithubSource('https://github.com/o/r/tree/main/notes/?tab=x')).toEqual({
      owner: 'o',
      repo: 'r',
      ref: 'main',
      path: 'notes',
      kind: 'dir',
    });
  });
  it('parses ssh form', () => {
    expect(parseGithubSource('git@github.com:o/r.git')).toEqual({ owner: 'o', repo: 'r' });
  });
  it('parses owner/repo shorthand and with path', () => {
    expect(parseGithubSource('o/r')).toEqual({ owner: 'o', repo: 'r' });
    expect(parseGithubSource('o/r/docs/a.md')).toEqual({ owner: 'o', repo: 'r', path: 'docs/a.md' });
  });
  it('returns null for junk', () => {
    expect(parseGithubSource('')).toBeNull();
    expect(parseGithubSource('not a url')).toBeNull();
  });
});

import { describe, it, expect } from 'vitest';
import { applyInlineSummary } from './summaryWriter.js';

describe('applyInlineSummary', () => {
  it('inserts a callout at the top when there is no frontmatter', () => {
    const out = applyInlineSummary('# Title\n\nbody', '- a\n- b', 'callout', '2026-06-07');
    expect(out).toContain('[!summary]+ Synced 2026-06-07');
    expect(out).toContain('> - a');
    expect(out).toContain('obsync-summary:start');
    expect(out).toContain('# Title');
  });

  it('is idempotent: replaces the previous summary block', () => {
    const first = applyInlineSummary('body', '- one', 'callout', '2026-06-07');
    const second = applyInlineSummary(first, '- two', 'callout', '2026-06-08');
    expect(second.match(/obsync-summary:start/g)?.length).toBe(1);
    expect(second).toContain('- two');
    expect(second).not.toContain('- one');
  });

  it('keeps existing frontmatter when inserting a callout', () => {
    const out = applyInlineSummary('---\ntitle: T\n---\nbody', '- a', 'callout', '2026-06-07');
    expect(out.startsWith('---')).toBe(true);
    expect(out).toContain('title: T');
    expect(out).toContain('[!summary]+');
  });

  it('frontmatter placement sets summary + last_synced keys', () => {
    const out = applyInlineSummary('---\ntitle: T\n---\nbody', '- a\n- b', 'frontmatter', '2026-06-07');
    expect(out).toContain('summary:');
    expect(out).toContain('last_synced:');
    expect(out).toContain('title: T');
  });
});

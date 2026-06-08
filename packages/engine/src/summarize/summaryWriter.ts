import matter from 'gray-matter';
import { escapeRegExp } from '../util/text.js';

const START = '<!-- obsync-summary:start -->';
const END = '<!-- obsync-summary:end -->';

/**
 * Apply a summary to a note's content for the `callout` or `frontmatter`
 * placements. Idempotent: re-running replaces the previous summary rather than
 * stacking. (The `sibling` placement is handled by the engine, which writes a
 * separate file, so it is not handled here.)
 */
export function applyInlineSummary(
  content: string,
  summary: string,
  placement: 'callout' | 'frontmatter',
  dateStr: string,
): string {
  if (placement === 'frontmatter') {
    const parsed = matter(content);
    const data = { ...parsed.data, summary, last_synced: dateStr };
    return matter.stringify(parsed.content, data);
  }
  return upsertCallout(content, buildCallout(summary, dateStr));
}

function buildCallout(summary: string, dateStr: string): string {
  const quoted = summary
    .split(/\r?\n/)
    .map((l) => (l.length ? `> ${l}` : '>'))
    .join('\n');
  return `${START}\n> [!summary]+ Synced ${dateStr}\n${quoted}\n${END}`;
}

function upsertCallout(content: string, block: string): string {
  const re = new RegExp(`${escapeRegExp(START)}[\\s\\S]*?${escapeRegExp(END)}`);
  if (re.test(content)) {
    return content.replace(re, block);
  }
  // No existing block: insert after frontmatter (if any), else at the very top.
  const parsed = matter(content);
  if (Object.keys(parsed.data).length > 0) {
    const body = parsed.content.replace(/^\s+/, '');
    return matter.stringify(`${block}\n\n${body}`, parsed.data);
  }
  return `${block}\n\n${content}`;
}

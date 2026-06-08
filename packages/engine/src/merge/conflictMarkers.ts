import { chooseEol, escapeRegExp } from '../util/text.js';

const OURS_RE = /^<{7}(?:\s.*)?$/;
const BASE_RE = /^\|{7}(?:\s.*)?$/;
const SEP_RE = /^={7}$/;
const THEIRS_RE = /^>{7}(?:\s.*)?$/;

export function hasConflictMarkers(text: string): boolean {
  return text.split(/\r?\n/).some((l) => OURS_RE.test(l));
}

export function countConflictMarkers(text: string): number {
  return text.split(/\r?\n/).filter((l) => OURS_RE.test(l)).length;
}

export interface ConflictRegion {
  /** 0-based line index of the `<<<<<<<` marker. */
  startLine: number;
  /** 0-based line index of the `>>>>>>>` marker. */
  endLine: number;
  ours: string[];
  theirs: string[];
}

/** Parse standard git-style conflict regions (ignores any |||||| base section). */
export function parseConflicts(text: string): ConflictRegion[] {
  const lines = text.split(/\r?\n/);
  const regions: ConflictRegion[] = [];
  let i = 0;
  while (i < lines.length) {
    if (OURS_RE.test(lines[i] ?? '')) {
      const startLine = i;
      const ours: string[] = [];
      const theirs: string[] = [];
      i++;
      while (i < lines.length && !SEP_RE.test(lines[i] ?? '') && !BASE_RE.test(lines[i] ?? '')) {
        ours.push(lines[i] ?? '');
        i++;
      }
      // Skip an optional base section (|||||||  ... =======).
      if (i < lines.length && BASE_RE.test(lines[i] ?? '')) {
        i++;
        while (i < lines.length && !SEP_RE.test(lines[i] ?? '')) i++;
      }
      if (i < lines.length && SEP_RE.test(lines[i] ?? '')) i++; // skip =======
      while (i < lines.length && !THEIRS_RE.test(lines[i] ?? '')) {
        theirs.push(lines[i] ?? '');
        i++;
      }
      const endLine = i; // the >>>>>>> line
      regions.push({ startLine, endLine, ours, theirs });
      i++;
    } else {
      i++;
    }
  }
  return regions;
}

/** Resolve every conflict region by taking one side; strips all markers. */
export function resolveAll(text: string, choice: 'ours' | 'theirs'): string {
  const eol = chooseEol(text, text);
  const lines = text.split(/\r?\n/);
  const out: string[] = [];
  let i = 0;
  while (i < lines.length) {
    if (OURS_RE.test(lines[i] ?? '')) {
      const ours: string[] = [];
      const theirs: string[] = [];
      i++;
      while (i < lines.length && !SEP_RE.test(lines[i] ?? '') && !BASE_RE.test(lines[i] ?? '')) {
        ours.push(lines[i] ?? '');
        i++;
      }
      if (i < lines.length && BASE_RE.test(lines[i] ?? '')) {
        i++;
        while (i < lines.length && !SEP_RE.test(lines[i] ?? '')) i++;
      }
      if (i < lines.length && SEP_RE.test(lines[i] ?? '')) i++;
      while (i < lines.length && !THEIRS_RE.test(lines[i] ?? '')) {
        theirs.push(lines[i] ?? '');
        i++;
      }
      if (i < lines.length && THEIRS_RE.test(lines[i] ?? '')) i++;
      out.push(...(choice === 'ours' ? ours : theirs));
    } else {
      out.push(lines[i] ?? '');
      i++;
    }
  }
  return out.join(eol);
}

/** Synthesize a whole-file conflict when there is no common base to 3-way merge. */
export function wholeFileConflict(
  ours: string,
  theirs: string,
  labels?: { ours?: string; theirs?: string },
): string {
  const eol = chooseEol(ours, theirs);
  const trim = (s: string) => s.replace(/\r?\n$/, '');
  return (
    [
      `<<<<<<< ${labels?.ours ?? 'ours (本地)'}`,
      trim(ours),
      '=======',
      trim(theirs),
      `>>>>>>> ${labels?.theirs ?? 'theirs (上游)'}`,
    ].join(eol) + eol
  );
}

// Re-export for callers that build dynamic marker regexes.
export const markerPatterns = { OURS_RE, BASE_RE, SEP_RE, THEIRS_RE, escapeRegExp };

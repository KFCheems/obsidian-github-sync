import { merge as diff3 } from 'node-diff3';
import { chooseEol } from '../util/text.js';
import { countConflictMarkers } from './conflictMarkers.js';

export interface ThreeWayResult {
  clean: boolean;
  content: string;
  conflictCount: number;
}

/**
 * Line-level 3-way merge via node-diff3.
 *
 * Arg order matters: a=ours, o=base, b=theirs. We split on /\r?\n/ (lines, not
 * the library default of /\s+/ which is wrong for prose) and re-join with the
 * dominant EOL so CRLF files stay CRLF.
 */
export function threeWayMerge(
  ours: string,
  base: string,
  theirs: string,
  labels?: { ours?: string; theirs?: string },
): ThreeWayResult {
  const eol = chooseEol(ours, theirs);
  const r = diff3(ours, base, theirs, {
    excludeFalseConflicts: true,
    stringSeparator: /\r?\n/,
    label: {
      a: labels?.ours ?? 'ours (本地)',
      o: 'base',
      b: labels?.theirs ?? 'theirs (上游)',
    },
  });
  const content = r.result.join(eol);
  return { clean: !r.conflict, content, conflictCount: countConflictMarkers(content) };
}

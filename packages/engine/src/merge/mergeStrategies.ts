import type { MergeMode } from '../config/schema.js';
import { hashContent } from '../util/text.js';
import { threeWayMerge } from './threeWayMerge.js';
import { wholeFileConflict } from './conflictMarkers.js';

export type SyncResultKind =
  | 'unchanged'
  | 'created'
  | 'updated'
  | 'merged'
  | 'conflict'
  | 'kept-both'
  | 'skipped'
  | 'error';

export interface MergeInputs {
  /** Current vault file content, or null if the file is absent. */
  ours: string | null;
  /** Last-synced upstream snapshot (merge base), or null on first sync. */
  base: string | null;
  /** Current upstream content. */
  theirs: string;
}

export interface MergeDecision {
  result: SyncResultKind;
  /** Content to write to the vault target, or null to leave it untouched. */
  writeTarget: string | null;
  /** Content to write to the ".upstream" sibling (keep-both), or null. */
  writeSibling: string | null;
  /** Advance the base snapshot + lastSyncedSha to the new upstream? */
  advanceBase: boolean;
  /** Does the target now hold unresolved conflict markers? */
  openConflict: boolean;
}

const created = (theirs: string): MergeDecision => ({
  result: 'created',
  writeTarget: theirs,
  writeSibling: null,
  advanceBase: true,
  openConflict: false,
});

/**
 * Pure decision function for one file. Decides what to write where and how to
 * advance state, given the merge mode and the three contents. Never does IO.
 */
export function decideMerge(mode: MergeMode, inp: MergeInputs): MergeDecision {
  const { ours, theirs } = inp;
  const base = inp.base;

  // ---- First sync: no recorded base ----
  if (base === null) {
    if (ours === null) return created(theirs);
    if (hashContent(ours) === hashContent(theirs)) {
      // Identical already — just adopt it as the base.
      return {
        result: 'unchanged',
        writeTarget: null,
        writeSibling: null,
        advanceBase: true,
        openConflict: false,
      };
    }
    return firstSyncWithExisting(mode, ours, theirs);
  }

  // ---- base is non-null below ----
  // User deleted the file locally: re-materialize (the tool maintains it).
  if (ours === null) {
    if (mode === 'keepBoth') {
      return {
        result: 'kept-both',
        writeTarget: null,
        writeSibling: theirs,
        advanceBase: true,
        openConflict: false,
      };
    }
    return created(theirs);
  }

  const upstreamChanged = hashContent(base) !== hashContent(theirs);
  const localChanged = hashContent(ours) !== hashContent(base);

  // Nothing new upstream -> nothing to bring in (any mode).
  if (!upstreamChanged) {
    return {
      result: 'unchanged',
      writeTarget: null,
      writeSibling: null,
      advanceBase: false,
      openConflict: false,
    };
  }

  switch (mode) {
    case 'overwrite':
      return {
        result: 'updated',
        writeTarget: theirs,
        writeSibling: null,
        advanceBase: true,
        openConflict: false,
      };
    case 'keepBoth':
      return {
        result: 'kept-both',
        writeTarget: null,
        writeSibling: theirs,
        advanceBase: true,
        openConflict: false,
      };
    case 'incremental': {
      if (!localChanged) {
        // Fast-forward: no local edits to preserve.
        return {
          result: 'updated',
          writeTarget: theirs,
          writeSibling: null,
          advanceBase: true,
          openConflict: false,
        };
      }
      const m = threeWayMerge(ours, base, theirs);
      if (m.clean) {
        return {
          result: 'merged',
          writeTarget: m.content,
          writeSibling: null,
          advanceBase: true,
          openConflict: false,
        };
      }
      // Conflict: write markers, but DO NOT advance base/sha so a re-run keeps
      // the conflict instead of silently losing the user's edits.
      return {
        result: 'conflict',
        writeTarget: m.content,
        writeSibling: null,
        advanceBase: false,
        openConflict: true,
      };
    }
    default: {
      const _exhaustive: never = mode;
      throw new Error(`unknown merge mode: ${String(_exhaustive)}`);
    }
  }
}

function firstSyncWithExisting(mode: MergeMode, ours: string, theirs: string): MergeDecision {
  switch (mode) {
    case 'overwrite':
      return {
        result: 'updated',
        writeTarget: theirs,
        writeSibling: null,
        advanceBase: true,
        openConflict: false,
      };
    case 'keepBoth':
      return {
        result: 'kept-both',
        writeTarget: null,
        writeSibling: theirs,
        advanceBase: true,
        openConflict: false,
      };
    case 'incremental':
      // No common base — synthesize a one-time whole-file conflict to reconcile.
      return {
        result: 'conflict',
        writeTarget: wholeFileConflict(ours, theirs),
        writeSibling: null,
        advanceBase: false,
        openConflict: true,
      };
    default: {
      const _exhaustive: never = mode;
      throw new Error(`unknown merge mode: ${String(_exhaustive)}`);
    }
  }
}

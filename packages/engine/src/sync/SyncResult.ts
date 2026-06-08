import type { SyncResultKind } from '../merge/mergeStrategies.js';

export interface SyncFileResult {
  id: string;
  relativePath: string;
  /** "owner/repo/path@ref" for display. */
  source: string;
  result: SyncResultKind;
  upstreamSha?: string;
  changed: boolean;
  openConflict: boolean;
  summary?: { ok: boolean; error?: string };
  pushBack?: { ok: boolean; commitSha?: string | null; error?: string };
  error?: string;
  /** Human-readable note (e.g. sibling path written). */
  message?: string;
}

export interface SyncRunResult {
  startedAt: string;
  finishedAt: string;
  results: SyncFileResult[];
  /** Count by result kind, e.g. { merged: 2, unchanged: 5 }. */
  counts: Record<string, number>;
}

export function tally(results: SyncFileResult[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const r of results) counts[r.result] = (counts[r.result] ?? 0) + 1;
  return counts;
}

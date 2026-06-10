# Merge & Sync

This is the domain core. Keep the **decision** pure and the **orchestration**
in one place.

## Pure decision: `decideMerge`

`packages/engine/src/merge/mergeStrategies.ts` exposes `decideMerge(mode,
{ ours, base, theirs })` — a **pure function that does no IO**. It returns a
`MergeDecision` describing *what* should happen, not *how*:

```ts
interface MergeDecision {
  result: SyncResultKind;       // 'created' | 'updated' | 'merged' | 'conflict' | ...
  writeTarget: string | null;   // content for the vault file, or null = leave it
  writeSibling: string | null;  // content for the ".upstream" sibling (keep-both)
  advanceBase: boolean;         // move base snapshot + lastSyncedSha forward?
  openConflict: boolean;        // does the target now hold conflict markers?
}
```

The three merge modes (`MERGE_MODES = ['overwrite','incremental','keepBoth']`):

- **overwrite** — write `theirs` to the target (engine snapshots `ours` as a
  `backup` first), advance base.
- **incremental** — three-way merge `ours/base/theirs`. Clean → `merged`,
  advance base. Conflict → write `<<<<<<< / ======= / >>>>>>>` markers, set
  `openConflict`, and **do not advance base** so a re-run keeps the conflict
  instead of silently losing edits. First sync with no common base synthesizes a
  one-time whole-file conflict (`wholeFileConflict`).
- **keepBoth** — never touch the user's file; write `theirs` to a sibling
  (`xxx.upstream.md`, optionally timestamped), advance base.

Critical invariant: **`advanceBase` is false whenever a conflict is open.**
Advancing the base on an unresolved conflict would discard the user's work on
the next run. New merge outcomes must preserve this.

When you add a branch, keep the exhaustiveness guard — the `switch (mode)` ends
with `const _exhaustive: never = mode` so a new `MergeMode` fails to compile
until handled.

## Orchestration: `SyncEngine`

`packages/engine/src/sync/SyncEngine.ts` is the **only** module that combines IO
with the pure logic. Its `syncUnit` is the canonical pipeline:

1. Cheap skip: for folder units the tree gives a blob sha; if it matches
   `lastSyncedSha` and the local file still exists, mark `unchanged` without
   downloading.
2. Read `upstream` (GitReader), `ours` (Filesystem), `base` (SnapshotStore).
3. `decideMerge(...)` → a decision (pure).
4. Apply: snapshot `ours` as `backup` before overwriting, `writeFileAtomic` the
   target/sibling, then (if `advanceBase`) snapshot the new upstream and update
   `baseSnapshotPath` / `lastSyncedSha` / `lastSyncedAt`.
5. Optional `trySummarize` and `tryPushBack` (both best-effort — failures are
   logged and surfaced in the result, never thrown).

A "unit" is one upstream file → one vault file. A `kind:'file'` tracked entry
yields one unit; a `kind:'dir'` entry expands via the GitHub tree + the
`includeGlob`, with `unitId = "${trackedId}/${relPath}"` (see `expandUnits` /
`resolveUnit`).

## Rules

- Put new *decisions* (what to write, whether to advance base) in `decideMerge`
  or another pure function and unit-test it directly. Keep IO out of it.
- Put new *effects* (writing files, calling GitHub/LLM, snapshotting) in
  `SyncEngine`, behind ports.
- Result reporting flows through `SyncFileResult` / `tally` (`SyncResult.ts`);
  add fields there rather than inventing ad-hoc return shapes.
- Best-effort side effects (summary, push-back) must catch their own errors and
  report `{ ok, error }`, never abort the run.

## Anti-patterns

- Reading or writing files inside `decideMerge` or the `merge/` modules.
- Advancing the base / `lastSyncedSha` while `openConflict` is true.
- Throwing from summary or push-back and aborting a whole sync run.
- Handling merge modes with `if/else` chains that silently no-op on an unknown
  mode instead of the `never` exhaustiveness check.
</content>

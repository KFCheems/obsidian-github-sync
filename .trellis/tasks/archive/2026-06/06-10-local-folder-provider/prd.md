# Local-folder source provider

## Goal
Sync from another **local path** into the vault (mirror), as a third
`RemoteSource` provider (`provider: 'local'`) after github + url. Supports both a
single local file and a local folder (→ many files). Roadmap axis 1.

## Why it's bigger than the url provider
url was file-only (`read` routing). Local supports **folders**, so it also needs
`listTree` (to expand a folder into units), which means walking a local
directory — and the `Filesystem` port's `FileStat` (`{size, mtimeMs}`) can't tell
a file from a directory. So a small port enhancement is required.

## Increments
1. **Filesystem port**: add `isDirectory` to `FileStat`; implement in the Node
   (`cli/nodeAdapters`), Electron (`ElectronFilesystem`), and `MemFs` adapters.
2. **Engine**: schema `provider: 'local'` + `source.localRoot`; route
   `read`/`listTree` by provider (local uses the injected `Filesystem`);
   `makeRemote` gains `fs`; `expandUnits` base is provider-aware (local base = the
   folder root). Tests for local file + folder via `MemFs`.
3. **UI**: FileDialog gains a `local` source type (a local path field; a folder
   picker can reuse the existing dir dialog).

## Scope
- `engine/src/ports/Filesystem.ts`, the 3 fs adapters, `engine/src/remote/*`,
  `engine/src/config/schema.ts`, `engine/src/sync/SyncEngine.ts` (expandUnits),
  `desktop/.../FileDialog.tsx`.
- Out of scope: previewing local sources in the dialog (optional later).

## Constraints
- No behavior change for github/url providers (existing tests are the gate).
- Engine stays platform-pure (local reads go through the `Filesystem` port, not
  `node:fs`).
- `listTree(source, ref)` becomes provider-routed (generalizes the increment-2
  github-shaped `listTree(owner, repo, ref)`).

## Acceptance Criteria
- [ ] `provider: 'local'` file and folder entries sync (create/unchanged/update)
      in tests via `MemFs` (source + vault both in-memory).
- [ ] `FileStat.isDirectory` implemented in all 3 adapters.
- [ ] github + url providers unchanged; all existing tests green.
- [ ] `npm run typecheck` (all workspaces) + `npm test` green; engine purity intact.
- [ ] FileDialog can add a local-folder/file entry.
</content>

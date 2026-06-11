# Implement — Local-folder provider

## Increment 1 — Filesystem port (foundation)
1. [ ] `ports/Filesystem.ts`: `FileStat` += `isDirectory: boolean`.
2. [ ] `cli/nodeAdapters.ts` `NodeFilesystem.stat`: `isDirectory: s.isDirectory()`.
3. [ ] `desktop/main/adapters/ElectronFilesystem.ts` `stat`: `isDirectory: s.isDirectory()`.
4. [ ] `__tests__/helpers.ts` `MemFs.stat`: dir if a key starts with `path+sep`, file if exact key.
5. [ ] Verify: typecheck + tests (existing stat callers read size/mtime only — safe).

## Increment 2 — engine
6. [ ] `config/schema.ts`: provider enum += `'local'`; `source.localRoot`; refine
   (local→localRoot); `TrackedSourceInput.localRoot?`.
7. [ ] `remote/RemoteSource.ts`: `listTree(source, ref)` (was owner/repo/ref).
8. [ ] `remote/GithubRemote.ts`: route `listTree`/`read` by provider; local walker
   (`fs.list` + `stat().isDirectory`); `makeRemote` += `fs`.
9. [ ] `sync/SyncEngine.ts`: `buildClients` passes `fs`; `expandUnits` base
   provider-aware + `listTree(tf.source, ref)`; `previewFolder` passes a github
   source descriptor to `listTree`.
10. [ ] Tests `remote/localRemote.test.ts`: local file + folder (create/unchanged/update)
    via MemFs (source paths + vault both in MemFs).
11. [ ] Verify: build:engine + typecheck (all) + tests; engine purity intact.

## Increment 3 — UI
12. [ ] `FileDialog.tsx`: `local` source type; local path field (+ folder kind);
    save `{ provider: 'local', localRoot }`.
13. [ ] Verify: typecheck.

## Rollback
Per-increment revert; the port field + adapters are additive (no behavior change
for github/url).
</content>

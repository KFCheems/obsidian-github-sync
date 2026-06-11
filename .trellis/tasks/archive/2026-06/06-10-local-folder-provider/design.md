# Design — Local-folder provider

## Increment 1 — `Filesystem` port: file vs directory
`FileStat` gains `isDirectory: boolean`. Walking a local folder needs it.
- `ports/Filesystem.ts`: `interface FileStat { size; mtimeMs; isDirectory: boolean }`.
- `cli/nodeAdapters.ts` `NodeFilesystem.stat`: `isDirectory: s.isDirectory()`.
- `desktop/.../ElectronFilesystem.ts` `stat`: same (`fs.stat` → `s.isDirectory()`).
- `__tests__/helpers.ts` `MemFs.stat`: a path is a directory if any stored key
  starts with `path + sep`; a file if the exact key exists.

(Existing `stat` callers only read `size`/`mtimeMs`, so adding a field is safe.)

## Increment 2 — engine

### Schema
`SourceProviderSchema = z.enum(['github','url','local'])`. Add
`source.localRoot: z.string().default('')` (absolute path to the local file or
folder). superRefine: `local` requires `localRoot`. `TrackedSourceInput` gains
`localRoot?`.

### `listTree` becomes provider-routed
Generalize `RemoteSource.listTree(owner, repo, ref)` →
`listTree(source, ref)` (mirrors the `read(source, ...)` change). Routing:
- github → `gh.listTree(source.owner, source.repo, ref)` (full repo paths).
- local → walk `source.localRoot` via the `Filesystem` port, returning
  `TreeEntry[]` with `path` **relative to localRoot**, `type: 'blob'`, `sha: ''`,
  `size`. (url never reaches listTree — file-only.)

### `read` local routing
`read(source, subPath, ref)`: local → `fs.readFile(join(localRoot, subPath))`
(subPath `''` for a file entry → reads `localRoot` itself). Returns
`{ content, sha: hashContent(content), size }` (no upstream sha; fingerprint
drives change detection, like url).

### `expandUnits` base is provider-aware
github filters tree entries by the `source.path` prefix. local's `listTree`
already returns entries relative to `localRoot`, so its base/prefix is `''`:
```ts
const base = tf.source.provider === 'local' ? '' : tf.source.path.replace(/\/+$/, '');
```
The rest (glob filter, `rel`, `sourcePath = e.path`, `subPath = rel`) is uniform.
For a local **file** entry, the existing `kind!=='dir'` branch yields one unit
with `subPath=''` and `read` reads `localRoot`.

### `makeRemote` gains `fs`
`makeRemote({ fetch, token, logger, fs })` — the local routing in
`DefaultRemoteSource` uses `fs`. `SyncEngine.buildClients` passes `this.fs`.

### Local dir walk (in `remote/`)
A small recursive walker using `fs.list` + `fs.stat().isDirectory`:
collect blob entries (path relative to root). Guard against symlink loops is not
needed for `MemFs`; the Node adapter inherits real-fs semantics (acceptable; note
it).

## Increment 3 — FileDialog UI
Add `local` to the source-type selector. For local: a path field (+ optionally a
"选择…" button reusing `api.pickVaultFolder` / a folder dialog) and the
file/folder `kind` selector (local supports both). Save as
`{ provider: 'local', localRoot }`.

## Risk / rollback
- github/url unchanged — existing tests are the gate. New local tests via MemFs.
- `listTree` signature change ripples to `previewFolder` (UI) which calls
  `clients.source.listTree(owner, repo, ...)` — update it to pass a github source
  descriptor (like `previewUpstream` does for `read`).
- Rollback: revert per-increment; the port field + adapters are additive.
</content>

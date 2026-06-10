# Remote Sources

## Scenario: Provider-routed remote sources

### 1. Scope / Trigger

Trigger: adding or changing a content source provider (`github`, `url`, `local`) changes persisted config, engine routing, desktop API payloads, and tests. This is a cross-layer contract: update schema, remote source implementation, `SyncEngine`, desktop contract/UI, and tests together.

### 2. Signatures

Core schema/API signatures:

```ts
export const SourceProviderSchema = z.enum(['github', 'url', 'local']);
export type SourceProvider = z.infer<typeof SourceProviderSchema>;

export interface TrackedSourceInput {
  provider?: SourceProvider;
  owner?: string;
  repo?: string;
  path?: string;
  ref?: string;
  url?: string;
  localRoot?: string;
}

export type TrackedFilePatch = Partial<Omit<TrackedFile, 'source'>> & {
  source?: TrackedSourceInput;
};

export interface RemoteSource {
  read(source: TrackedFile['source'], subPath: string, ref: string): Promise<UpstreamFile | null>;
  listTree(source: TrackedFile['source'], ref: string): Promise<{ entries: TreeEntry[]; truncated: boolean }>;
  listBranches(owner: string, repo: string): Promise<string[]>;
  getRepoInfo(owner: string, repo: string): Promise<{ defaultBranch: string } | null>;
  listCommits(owner: string, repo: string, path: string, ref?: string, perPage?: number): Promise<GithubCommit[]>;
}
```

Host-facing add/update types must use the loosened input types:

```ts
addTracked(input: Omit<Partial<TrackedFile>, 'source'> & {
  source: TrackedSourceInput;
  target: TrackedFile['target'];
}): Promise<TrackedFile>

updateTracked(id: string, patch: TrackedFilePatch): Promise<TrackedFile>
```

Do **not** use `Partial<TrackedFile>` directly for add/update payloads once `source` has provider-specific fields. `Partial<TrackedFile>` contains the fully parsed `source` shape and will re-require `owner/repo/path/ref/url/localRoot` through type intersections in desktop payloads.

### 3. Contracts

`TrackedFile.source` after parsing always contains defaults for every provider field:

| Provider | Required input | Meaning |
|----------|----------------|---------|
| `github` | `owner`, `repo`; `path` for `kind:'file'`; `ref` defaults to `main` | GitHub repo file/folder source. Directory expansion filters repo tree entries by `source.path`. |
| `url` | `url`; `kind` must be `file` | Raw single-file URL fetched through the `Http` port. No tree/branch/commit APIs. |
| `local` | absolute `localRoot` | Local file or folder read through the `Filesystem` port. Directory expansion walks `localRoot` and returns paths relative to that root. |

Remote routing rules:

- `read(source, subPath, ref)` is provider-routed:
  - `github`: `GitReader.read(source.owner, source.repo, subPath, ref)`.
  - `url`: fetch `source.url`, ignore `subPath`.
  - `local`: read `localRoot` when `subPath === ''`; otherwise read `path.join(localRoot, subPath)`, with an escape guard so subpaths cannot leave the root.
- `listTree(source, ref)` is provider-routed:
  - `github`: `GithubClient.listTree(owner, repo, ref)` returns repo-wide paths; `SyncEngine.expandUnits` filters by `source.path`.
  - `local`: recursively walk `localRoot` using `Filesystem.list` + `Filesystem.stat().isDirectory`, returning blob paths relative to `localRoot`.
  - `url`: throw; URL sources are file-only.
- Push-back still uses the GitHub `RemoteSink` target configured in settings, regardless of source provider.

Filesystem contract:

```ts
export interface FileStat {
  size: number;
  mtimeMs: number;
  isDirectory: boolean;
}
```

Every `Filesystem` adapter (CLI Node, Electron main, `MemFs`) must set `isDirectory`. Engine local tree walking depends on it.

### 4. Validation & Error Matrix

| Condition | Validation / Error |
|-----------|--------------------|
| `github` source missing `owner` | zod custom issue at `source.owner` (`github source requires owner`) |
| `github` source missing `repo` | zod custom issue at `source.repo` (`github source requires repo`) |
| `github` file entry missing `source.path` | `SyncEngine.expandUnits` throws `file entry has no source path` |
| `url` source missing `url` | zod custom issue at `source.url` (`url source requires url`) |
| `url` source with `kind:'dir'` | zod custom issue at `kind` (`url sources must use kind 'file'`) |
| `local` source missing `localRoot` | zod custom issue at `source.localRoot` (`local source requires localRoot`) |
| `localRoot` is relative | zod custom issue at `source.localRoot`; local roots must be absolute host paths |
| local read points at a directory | `readLocal` throws `local source path is a directory, not a file` |
| local folder root missing | `listLocalTree` throws `local source path not found` |
| local folder root is not a directory | `listLocalTree` throws `local source path is not a directory` |
| local folder subpath escapes root | `localSourcePath` throws `local source path escapes root` |

### 5. Good/Base/Bad Cases

Good — local folder source:

```ts
await engine.addTracked({
  kind: 'dir',
  source: { provider: 'local', localRoot: '/source/docs' },
  target: { relativePath: 'Imported/docs' },
  includeGlob: '**/*.md',
});
```

Base — existing GitHub source (provider can be omitted and defaults to `github`):

```ts
await engine.addTracked({
  source: { owner: 'obsidianmd', repo: 'obsidian-help', path: 'en/Home.md', ref: 'main' },
  target: { relativePath: 'Imported/Home.md' },
});
```

Bad — using parsed `TrackedFile['source']` as an input type:

```ts
// Wrong: forces provider-specific defaulted fields to be present in UI payloads.
type AddTrackedInput = Partial<TrackedFile> & { source: TrackedFile['source'] };
```

Correct:

```ts
type AddTrackedInput = Omit<Partial<TrackedFile>, 'source'> & {
  source: TrackedSourceInput;
  target: TrackedFile['target'];
};
```

### 6. Tests Required

Provider changes require these assertion points:

- Existing GitHub tests still pass (`SyncEngine`, folder sync, GitReader/GitWriter).
- URL provider tests: create, unchanged, update, 404/error, UTF-8 content.
- Local provider tests using `MemFs` for both source and vault:
  - local file creates, then reports unchanged, then updates after source edit;
  - local folder creates multiple files with relative paths;
  - glob filtering only includes expected files;
  - validation rejects missing/relative `localRoot`.
- Cross-workspace typecheck **after** `npm run build:engine`; desktop consumes engine `dist/*.d.ts`, so stale dist can hide contract breakage.

### 7. Wrong vs Correct

#### Wrong

```ts
// Engine code reaches into provider-specific github fields everywhere.
const upstream = await clients.source.read(tf.source.owner, tf.source.repo, path, ref);
const tree = await clients.source.listTree(tf.source.owner, tf.source.repo, ref);
```

#### Correct

```ts
const upstream = await clients.source.read(tf.source, unit.sourcePath, ref);
const tree = await clients.source.listTree(tf.source, ref);
```

`RemoteSource` owns provider routing; `SyncEngine` owns orchestration and unit expansion only.

#### Wrong

```ts
// Do not import node:fs in the engine to walk local source folders.
import { promises as fs } from 'node:fs';
```

#### Correct

```ts
// Use the injected Filesystem port.
const names = await this.fs.list(dirAbs);
const stat = await this.fs.stat(childAbs);
if (stat?.isDirectory) ...
```

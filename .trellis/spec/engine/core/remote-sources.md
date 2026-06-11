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

## Scenario: Rejected token on public GitHub reads

### 1. Scope / Trigger

Trigger: GitHub credential handling affects existing desktop/CLI users after token
rotation, safeStorage failures, or migration. Read-only public sources must keep
syncing when a stored token is rejected, but writes must never silently downgrade.

### 2. Signatures

```ts
class GithubClient {
  private headers(accept?: string, auth?: boolean): Record<string, string>;
  private fetchRead(owner: string, repo: string, url: string, accept?: string): Promise<HttpResponse>;

  getContentMeta(owner: string, repo: string, path: string, ref?: string): Promise<GithubContentMeta | null>;
  getRaw(owner: string, repo: string, path: string, ref?: string): Promise<string>;
  listCommits(owner: string, repo: string, path: string, ref?: string, perPage?: number): Promise<GithubCommit[]>;
  getRepoInfo(owner: string, repo: string): Promise<{ defaultBranch: string } | null>;
  listBranches(owner: string, repo: string, perPage?: number): Promise<string[]>;
  listTree(owner: string, repo: string, ref: string): Promise<{ entries: TreeEntry[]; truncated: boolean }>;
  putContent(owner: string, repo: string, path: string, args: PutArgs): Promise<PutResult>;
}
```

### 3. Contracts

- `fetchRead(...)` is for GitHub **read-only** REST calls only.
- If a read-only call returns `401` while a token was supplied, retry the same URL
  once with `auth=false` (no `Authorization` header). This lets public repositories
  continue to sync when the persisted token is stale or rejected.
- If the unauthenticated retry fails, surface the retry's real GitHub error.
- `putContent(...)` and other write/push operations must use authenticated
  `fetch(...)` directly and must not call `fetchRead(...)`.
- Do not log token values. A retry warning may include `owner/repo` only.

### 4. Validation & Error Matrix

| Condition | Expected behavior |
|-----------|-------------------|
| Public read, valid token | Single authenticated request succeeds |
| Public read, stale/rejected token | Authenticated request gets `401`; unauthenticated retry succeeds |
| Private read, stale/rejected token | Authenticated request gets `401`; unauthenticated retry also fails and returns GitHub error |
| Missing public file | `404` returns `null` where the method contract allows it |
| Push/write with stale token | No unauthenticated retry; return GitHub auth error |

### 5. Good/Base/Bad Cases

Good — centralize read fallback:

```ts
const res = await this.fetchRead(owner, repo, url, 'application/vnd.github.raw');
```

Base — write path remains authenticated-only:

```ts
const res = await this.fetch(url, {
  method: 'PUT',
  headers: { ...this.headers(), 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});
```

Bad — fallback on writes:

```ts
// Wrong: could make a write look like a read and hide credential failure.
const res = await this.fetchRead(owner, repo, putUrl);
```

### 6. Tests Required

- `GitReader` normal content test with a token that receives `401`, asserting the
  public read succeeds after unauthenticated retry.
- `GitReader` raw media / big-file path with a token that receives `401`, asserting
  raw fallback also succeeds.
- Existing `GitWriter` push test still uses authenticated `putContent` and does not
  exercise unauthenticated fallback.
- Full `npm test` after changes; this should cover provider routing and sync flows.

### 7. Wrong vs Correct

#### Wrong

```ts
const res = await this.fetch(url, { headers: this.headers() });
if (!res.ok) throw await this.toError(res, url);
```

A rejected stale token makes public content unreadable.

#### Correct

```ts
const res = await this.fetchRead(owner, repo, url);
if (!res.ok) throw await this.toError(res, url);
```

The shared read helper retries public reads without credentials while preserving
normal error reporting and authenticated-only writes.

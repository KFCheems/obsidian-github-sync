# Design — RemoteSource abstraction (increment 1)

## Interfaces (`engine/src/remote/RemoteSource.ts`)

Model the interface on the exact surface `SyncEngine` already uses. Reuse the
existing GitHub types for now (they are neutral enough; increment 2 promotes
them):

```ts
export interface RemoteSource {
  read(owner: string, repo: string, path: string, ref: string): Promise<UpstreamFile | null>;
  listTree(owner: string, repo: string, ref: string): Promise<{ entries: TreeEntry[]; truncated: boolean }>;
  listBranches(owner: string, repo: string): Promise<string[]>;
  getRepoInfo(owner: string, repo: string): Promise<{ defaultBranch: string } | null>;
  listCommits(owner: string, repo: string, path: string, ref: string, perPage?: number): Promise<GithubCommit[]>;
}
export interface RemoteSink {
  push(target: PushTarget, content: string, message: string): Promise<PushResult>;
}
```

> The `{owner, repo}` addressing is kept verbatim in increment 1 so there is zero
> behavior change. Generalizing the location (to support URL/local) is increment
> 2; that is where a `provider` discriminant and a neutral `SourceLocation`
> appear. Keeping branches/commits required here is fine (GitHub has them); a
> file-only provider will get optional/degraded variants in increment 2.

## GitHub implementation (`engine/src/remote/GithubRemote.ts`)

Thin adapters wrapping the existing clients (no logic moves):

```ts
class GithubRemoteSource implements RemoteSource {
  private reader: GitReader;
  constructor(private gh: GithubClient) { this.reader = new GitReader(gh); }
  read(o,r,p,ref)        { return this.reader.read(o,r,p,ref); }
  listTree(o,r,ref)      { return this.gh.listTree(o,r,ref); }
  listBranches(o,r)      { return this.gh.listBranches(o,r); }
  getRepoInfo(o,r)       { return this.gh.getRepoInfo(o,r); }
  listCommits(o,r,p,ref,n) { return this.gh.listCommits(o,r,p,ref,n); }
}
class GithubRemoteSink implements RemoteSink {
  private writer: GitWriter;
  constructor(gh: GithubClient) { this.writer = new GitWriter(gh); }
  push(t,c,m) { return this.writer.push(t,c,m); }
}
export function makeGithubRemote(gh: GithubClient) {
  return { source: new GithubRemoteSource(gh), sink: new GithubRemoteSink(gh) };
}
```

## SyncEngine changes

- `interface Clients { source: RemoteSource; sink: RemoteSink; llm: LlmClient | null }`
  (was `{ reader, writer, gh, llm }`).
- `buildClients()`: build `GithubClient`, then `makeGithubRemote(gh)`; return
  `{ source, sink, llm }`. This is the **one place** a future `provider` switch
  goes.
- Rewrite call sites: `clients.reader.read` → `clients.source.read`;
  `clients.gh.{listTree,listBranches,getRepoInfo,listCommits}` →
  `clients.source.*`; `clients.writer` (passed to `tryPushBack`) →
  `clients.sink`; `tryPushBack(..., sink: RemoteSink)`.
- Drop the `GitReader`/`GitWriter`/`GithubClient` *value* imports from SyncEngine
  (keep `type { GithubCommit }` until increment 2 promotes the type).

## index.ts
Export `RemoteSource`, `RemoteSink` (types). Keep existing github exports.

## Risk / rollback
- Mechanical refactor; the 68-test suite (esp. `SyncEngine`/`folderSync`/push-back)
  is the regression gate. Rollback = revert the SyncEngine diff + delete `remote/`.

---

# Increment 2 — raw-URL provider (file-only)

Sync any `https://` single markdown/text file. Chosen first provider: simplest,
fully testable via the http fake, demonstrates the seam's payoff.

## Key insight: only `read` is universal
`listTree`/`listBranches`/`getRepoInfo`/`listCommits` are GitHub/dir/UI concepts.
A url entry is **file-only** (`kind:'file'`), so it needs **only `read`**. So
increment 2 generalizes `read` to route by provider and leaves the rest GitHub.

## Schema (`config/schema.ts`)
Add a provider discriminant + url to `TrackedFileSchema.source`, relax owner/repo
(no longer always required), and validate per provider:

```ts
export const SourceProviderSchema = z.enum(['github', 'url']);
source: z.object({
  provider: SourceProviderSchema.default('github'),
  owner: z.string().default(''),     // was .min(1)
  repo:  z.string().default(''),     // was .min(1)
  path:  z.string().default(''),
  ref:   z.string().min(1).default('main'),
  url:   z.string().default(''),     // used when provider === 'url'
}).superRefine((s, ctx) => {
  if (s.provider === 'github') { /* require owner + repo */ }
  else if (s.provider === 'url') { /* require url */ }
})
```
Backward-compatible: existing configs (no provider) default to `github`; the TS
type of owner/repo stays `string`. Also force `kind:'file'` for url entries.

## Interface change (`remote/RemoteSource.ts`)
`read` takes the source descriptor instead of `(owner, repo)`:

```ts
read(source: TrackedSource, subPath: string, ref: string): Promise<UpstreamFile | null>;
```
(`TrackedSource = TrackedFile['source']`.) The other methods keep `(owner, repo, ...)`
— they are only called for GitHub entries / UI preview.

## Impl (`remote/` )
A single RemoteSource routes `read` by `source.provider`:
- `github` → existing GitReader (`source.owner/repo`, `subPath`, `ref`).
- `url` → `http(source.url)`; returns `{ content, sha: hashContent(content), size }`
  (no blob sha upstream; a content fingerprint drives change detection — works
  because the manifest compares `lastSyncedSha`). file-only.

The url reader uses the injected `FetchLike` (already in deps).

## SyncEngine callsites
The 3 `clients.source.read(tf.source.owner, tf.source.repo, subPath, ref)` become
`clients.source.read(tf.source, subPath, ref)`. `previewUpstream(owner,repo,p,ref)`
(GitHub-only UI) builds an inline github source descriptor.

## Tests
`remote/urlRemote.test.ts` (or extend SyncEngine tests): a url-provider entry
syncs from a fake URL (via `makeGithubFetch`/a url-aware fake), first-sync creates,
re-sync unchanged, edit→change detected. Plus schema refine tests.

## Risk
Touches the core read path + schema. The 68 github tests stay the regression gate;
add url-specific tests. Per-provider `read` keeps github untouched.

## Cross-layer ripple (confirmed empirically — why this is NOT engine-only)
Adding `provider`/`url` and relaxing owner/repo grows `TrackedFile['source']`'s
inferred type. `addTracked(input: ... source: TrackedFile['source'])` and the
desktop contract's `AddTrackedInput` then require the new fields, so:
- `SyncEngine.addTracked` param must accept the **input** shape (defaulted fields
  optional) — `z.input<typeof TrackedFileSchema>['source']` (export a
  `TrackedSourceInput` type), not `z.infer`.
- Desktop `shared/contract.ts` `AddTrackedInput` must use the same loosened type
  (`packages/desktop/src/renderer/src/views/FileDialog.tsx:109` builds a 4-field
  github source and would otherwise fail to compile once the engine is rebuilt).
- Engine `tsconfig.json` excludes `*.test.ts`/`__tests__`, so the test helpers'
  source literals are NOT type-checked by `npm run typecheck` (vitest strips
  types) — they still run, but won't flag a too-strict input type. Don't rely on
  typecheck alone here.
- To be user-usable, FileDialog needs a provider selector + url field (a UI
  follow-up); the engine + config support url entries before the UI does.

So increment 2 is a small **cross-layer** change (engine schema + addTracked type
+ desktop contract), unlike the engine-only, behavior-neutral increment 1. Plan
it as its own focused pass with a rebuild-then-typecheck step (stale dist `.d.ts`
will otherwise hide host breakage).
</content>

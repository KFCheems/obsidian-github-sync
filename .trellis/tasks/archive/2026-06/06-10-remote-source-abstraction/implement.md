# Implement — RemoteSource abstraction (increment 1)

## Checklist
1. [ ] `engine/src/remote/RemoteSource.ts`: define `RemoteSource` + `RemoteSink`
   interfaces (import the reused types from `../github/*`).
2. [ ] `engine/src/remote/GithubRemote.ts`: `GithubRemoteSource` /
   `GithubRemoteSink` wrapping `GithubClient`/`GitReader`/`GitWriter`;
   `makeGithubRemote(gh)`.
3. [ ] `engine/src/sync/SyncEngine.ts`:
   - `Clients` → `{ source, sink, llm }`.
   - `buildClients` builds via `makeGithubRemote`.
   - call sites: `reader.read`→`source.read`; `gh.*`→`source.*`;
     `writer`/`clients.writer`→`sink`/`clients.sink`; `tryPushBack(sink)`.
   - drop value imports of `GitReader`/`GitWriter`/`GithubClient` (keep
     `type GithubCommit`).
4. [ ] `engine/src/index.ts`: export `RemoteSource`, `RemoteSink` types.

## Validation
```bash
grep -nE "GitReader|GitWriter|new GithubClient" packages/engine/src/sync/SyncEngine.ts  # only the type import path, no value use
npm run typecheck
npm test                 # 68 green, behavior unchanged
npm run build:engine
```

## Rollback
Revert `SyncEngine.ts`; delete `engine/src/remote/`; revert `index.ts`.

---

## Increment 2 — raw-URL provider (checklist)
1. [ ] `config/schema.ts`: `SourceProviderSchema = z.enum(['github','url'])`; add
   `provider`/`url` to `source`, relax owner/repo to `.default('')`, source-level
   `superRefine` (github→owner+repo, url→url); outer refine forcing `kind:'file'`
   for url. Export `SourceProvider` type.
2. [ ] `remote/RemoteSource.ts`: `read(source, subPath, ref)` (source descriptor).
3. [ ] `remote/`: route `read` by `source.provider` — github via GitReader; url via
   `http(source.url)` returning `{content, sha: hashContent(content), size}`.
4. [ ] `sync/SyncEngine.ts`: 3 read callsites → `read(tf.source, subPath, ref)`;
   `previewUpstream` builds an inline github descriptor.
5. [ ] Tests: url entry first-sync/unchanged/changed via a url-aware http fake;
   schema refine tests.
6. [ ] Validate: typecheck + tests (68 github green + new url tests) + build:engine.

### Increment 2 — done (notes from execution)
- `TrackedSourceInput` must be a **hand-written all-optional interface**, not
  `z.input<...>['source']` (a refined zod object infers to a `required & optional`
  intersection, not all-optional).
- `addTracked`/`AddTrackedInput` use `Omit<Partial<TrackedFile>, 'source'> &
  { source: TrackedSourceInput; ... }` — the `Partial<TrackedFile>` `source?`
  (full, now 6 required fields) would otherwise intersect and re-require fields.
- Added `TrackedFilePatch` (`Partial<Omit<TrackedFile,'source'>> & { source? }`)
  for `updateTracked`, since FileDialog reuses one payload for add + update.
- `expandUnits` file-entry guard `if (!source.path) throw` is github-only now
  (url has no repo path).
- Result: typecheck (all workspaces) + 72 tests green; engine purity intact.
- **UI follow-up (not in this task):** FileDialog has no provider selector / url
  field yet, so url entries are engine/config-supported but not yet addable from
  the GUI.
</content>

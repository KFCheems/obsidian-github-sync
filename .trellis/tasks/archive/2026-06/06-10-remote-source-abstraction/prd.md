# Multi-source provider abstraction (RemoteSource)

## Goal
Break the engine's hardwired dependency on GitHub so it can sync from other
remotes (GitLab/Gitea, raw URL, local folder). Roadmap direction #1 in
`docs/EXTENSIBILITY.md`.

## Strategy: incremental
This is a 🔴 architectural change; do it in safe increments.

- **Increment 1 (this task):** Extract `RemoteSource` / `RemoteSink` interfaces.
  GitHub becomes the single implementation, selected via a factory. `SyncEngine`
  depends only on the interfaces. **Zero behavior change** — the existing 68
  tests are the regression gate. No schema change yet.
- **Increment 2 (follow-up):** Generalize the `source` location + add a
  `provider` discriminant (default `github`), add a raw-URL provider (file-only)
  and/or a local-folder provider. Promote GitHub-specific types in the interface
  to provider-neutral ones.

## Background (recon)
`SyncEngine` couples to GitHub through `buildClients()` returning
`{ reader: GitReader, writer: GitWriter, gh: GithubClient }` and calling:
`reader.read`, `writer.push`, `gh.{listTree,listBranches,getRepoInfo,listCommits}`.

## Scope (increment 1)
- New `engine/src/remote/` — interfaces + the GitHub implementation.
- `engine/src/sync/SyncEngine.ts` — depend on interfaces (rename `clients`).
- `engine/src/index.ts` — export the new interfaces.
- Out of scope: schema `provider` field, new providers, `parseGithubSource`
  generalization (all increment 2); hosts (no change).

## Requirements
- `SyncEngine` must not reference `GithubClient`/`GitReader`/`GitWriter`
  concrete types directly — only `RemoteSource`/`RemoteSink`.
- A factory builds the GitHub implementation; swapping it later is a one-line add.
- No change to sync behavior, `EngineDeps`, schema, or hosts.

## Acceptance Criteria
- [ ] `SyncEngine.ts` imports no concrete `github/*` client class (types like
      `GithubCommit` may remain until increment 2).
- [ ] `RemoteSource`/`RemoteSink` exported from `engine/src/index.ts`.
- [ ] `npm run typecheck` + `npm test` green (68 tests, unchanged behavior).
- [ ] No `cli`/`desktop` change required.
</content>

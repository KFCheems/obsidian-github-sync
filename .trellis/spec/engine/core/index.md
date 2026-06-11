# `@obsync/engine` — Core Library Guidelines

`packages/engine` is the heart of the project: a **dependency-free,
host-agnostic TypeScript library** that implements ObSync's multi-source
Markdown-to-vault sync logic. Both hosts (`@obsync/cli` and `@obsync/desktop`)
consume it through its public API (`packages/engine/src/index.ts`).

## The one rule that shapes everything

The engine **never touches the outside world directly**. Filesystem, clock,
HTTP, logging, and secrets are all injected as *ports* (`src/ports/`). The
engine only depends on those interfaces, so it runs identically under Electron,
under Node, and under in-memory test fakes. If you are about to call `fs`,
`fetch`, `Date.now()`, `console`, or read an env var from inside the engine,
stop — route it through a port instead.

## Module map

| Directory | Responsibility |
|-----------|----------------|
| `src/ports/` | Injected IO interfaces — the only seams to the outside world. |
| `src/config/` | `schema.ts` (zod shapes for every persisted JSON) + `ConfigStore` (load/save). |
| `src/merge/` | Pure merge logic: `decideMerge`, `threeWayMerge`, conflict markers. |
| `src/sync/` | `SyncEngine` orchestrator + `SyncResult` types. The only place IO and pure logic meet. |
| `src/remote/` | `RemoteSource`/`RemoteSink` seam + `makeRemote` factory. `SyncEngine` reads/pushes only through these; `read`/`listTree` route by `source.provider` (`github` / `url` / `local`). |
| `src/github/` | `GithubClient`, `GitReader`, `GitWriter` — REST building blocks (a `RemoteSource` impl wraps them). |
| `src/summarize/` | Optional LLM summaries (`Summarizer`, prompt templates, summary writer). |
| `src/versioning/` | `SnapshotStore` — version snapshots on disk via the `Filesystem` port. |
| `src/util/` | Pure helpers: `paths`, `glob`, `text`, `parseGithubSource`. |
| `src/__tests__/` | Shared test fakes (`MemFs`, `fixedClock`, GitHub fetch stub). |

## Public API discipline

`src/index.ts` is the curated public surface. A symbol is reachable by hosts
**only if it is re-exported there**. When you add something hosts need, export
it from `index.ts`; keep internal helpers unexported. Note the grouping in that
file (orchestrator, ports, config/schema, pure logic, GitHub/LLM building
blocks, utilities) and keep new exports in the matching group.

## Topics

- [Ports & adapters](./ports-and-adapters.md) — the IO seam and dependency injection.
- [Schema & persistence](./schema-and-persistence.md) — zod schemas, `schemaVersion`, `ConfigStore`.
- [Remote sources](./remote-sources.md) — provider contracts (`github` / `url` / `local`), schema fields, validation, tests.
- [Merge & sync](./merge-and-sync.md) — pure `decideMerge` vs the `SyncEngine` orchestrator.
- [Testing](./testing.md) — vitest + in-memory fakes, deterministic time.
- [Quality](./quality.md) — TS strict config, naming, error and exhaustiveness conventions.
</content>

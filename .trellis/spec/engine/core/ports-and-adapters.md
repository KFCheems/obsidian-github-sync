# Ports & Adapters (the IO seam)

The engine is built around hexagonal / ports-and-adapters architecture. Every
interaction with the outside world goes through a small interface in
`src/ports/`. Hosts supply concrete *adapters*; tests supply fakes.

## The five ports

All live in `packages/engine/src/ports/`:

- `Filesystem` (`Filesystem.ts`) — the only path to durable storage. Methods:
  `readFile`, `writeFileAtomic`, `exists`, `mkdirp`, `remove`, `list`, `stat`.
  Note `writeFileAtomic` is contractually atomic (write temp in the same dir,
  then rename) so a crash mid-write never corrupts a vault file.
- `Clock` (`Clock.ts`) — `now()` / `isoNow()`. Exists so timestamps are
  deterministic in tests. **Never call `Date.now()` / `new Date()` in engine
  code** — go through the injected `Clock`. `systemClock` is the production impl.
- `Http` (`Http.ts`) — `FetchLike`, a deliberately minimal structural subset of
  global `fetch` (no DOM lib types), so a host can pass `fetch` directly and a
  test can pass a tiny stub.
- `Logger` (`Logger.ts`) — `debug/info/warn/error`. `nullLogger` is the no-op
  used when logging is not wired up; engine code defaults to it
  (`this.logger = deps.logger ?? nullLogger`).
- `SecretProvider` (`SecretProvider.ts`) — `getGithubToken()` /
  `getLlmApiKey()`. The engine **never sees ciphertext**; the host owns
  encryption and hands back decrypted secrets (or `null`) on demand.

## How dependencies flow in

Construction is a single injected bag, `EngineDeps` (see
`src/sync/SyncEngine.ts`): `{ fs, clock, http, secrets, dataDir, logger? }`.
Build the engine through `createEngine(deps)` — never reach for globals inside.

```ts
const engine = createEngine({ fs, clock: systemClock, http: nodeFetch, secrets, dataDir });
```

Reference adapters:
- Node host: `packages/cli/src/nodeAdapters.ts` (`NodeFilesystem`,
  `EnvSecretProvider`, `nodeFetch`, `consoleLogger`).
- Electron host: `packages/desktop/src/main/adapters/*` and
  `engineHost.ts`.
- Tests: `packages/engine/src/__tests__/helpers.ts` (`MemFs`, `fixedClock`).

## Rules

- New IO need? Add or extend a **port interface** first, then implement it in
  every host and in the test fakes. Do not import `node:fs`, `node:os`,
  `process.env`, or call `fetch`/`Date`/`console` from engine modules.
- Keep ports minimal and structural. The `Http` port is intentionally a subset
  of `fetch` so mocking stays trivial; resist widening it to the full DOM type.
- Paths handed to `Filesystem` are absolute and OS-native; build them with
  `node:path` (the engine does) — the port does not normalize for you.

## Anti-patterns

- A `import fs from 'node:fs'` anywhere under `src/` except `src/ports`
  documentation — it breaks testability and the Electron sandbox.
- Calling `Date.now()` directly (the test harness forbids it and snapshots
  become non-deterministic).
- Storing or comparing encrypted secret blobs in engine code — that knowledge
  belongs to the host's `SecretProvider` adapter.
</content>

# Testing the Engine

Tests use **vitest** and run against in-memory fakes — no real disk, network, or
wall clock. Run them from the repo root with `npm test` (delegates to
`npm run test --workspace @obsync/engine`) or `npm run test:watch` inside
`packages/engine`.

## Co-located tests

Test files sit next to the code as `*.test.ts` (e.g.
`merge/mergeStrategies.test.ts`, `sync/SyncEngine.test.ts`,
`config/ConfigStore.test.ts`). There is no separate `test/` tree. New modules
add their `*.test.ts` sibling.

## Shared fakes live in `src/__tests__/helpers.ts`

Reuse these rather than re-mocking ports per test:

- `MemFs` — in-memory `Filesystem` (a `Map<absPath, content>`; directories are
  implicit). Assert vault writes by reading `fs.files`.
- `fixedClock(iso?)` — deterministic `Clock` (default `2026-06-07T08:00:00Z`).
  This is why engine code must use the `Clock` port: tests pin time and assert
  on timestamps/snapshot stamps.
- `secrets(githubToken?, llmApiKey?)` — a `SecretProvider` returning fixed values.
- `makeGithubFetch(state)` + `newGithubState(...)` — a `FetchLike` that emulates
  the GitHub REST endpoints the engine uses (contents, git/trees, branches,
  repo info, commits) plus an OpenAI-compatible `/chat/completions`. The
  `GithubState` is mutated/inspected by the test (`state.upstream.set(...)`,
  `state.pushes`, `state.contentReads`, `state.tree`, ...).
- `fakeSha(content)` — content-derived fake blob sha, so changing content
  changes the sha exactly like GitHub. This lets tests exercise the cheap
  tree-sha skip path.

## Two test styles

- **Pure unit tests** for `merge/`, `util/`, schema — call the function with
  literal inputs and assert the returned decision/string. No fakes needed beyond
  values. See `mergeStrategies.test.ts`.
- **Integration tests** for `SyncEngine` — wire the four fakes through the real
  constructor (see the `setup()` helper in `SyncEngine.test.ts`), drive
  `state.upstream`, run `engine.syncAll()`, and assert both the result kinds and
  the resulting `MemFs` / manifest state.

```ts
const engine = new SyncEngine({
  fs: new MemFs(), clock: fixedClock(),
  http: makeGithubFetch(state), secrets: secrets('tok', null), dataDir: DATA,
});
```

## Rules

- Assert observable outcomes: result kind, vault file content (`fs.files`),
  manifest fields, `state.contentReads` (to prove the skip avoided a download),
  `state.pushes` / `state.llmCalls`.
- Keep time deterministic via `fixedClock`; never let production `systemClock`
  or `Date.now()` leak into a test path.
- Extend `GithubState` / `makeGithubFetch` when you need a new endpoint rather
  than mocking `fetch` inline.

## Anti-patterns

- Touching the real filesystem or network in a test.
- Asserting against `new Date()` output instead of the fixed clock.
- Duplicating a bespoke `Filesystem`/`fetch` mock when `MemFs` /
  `makeGithubFetch` already cover it.
</content>

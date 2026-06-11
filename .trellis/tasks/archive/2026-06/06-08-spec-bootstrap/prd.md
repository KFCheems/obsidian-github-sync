# Bootstrap Trellis Specs From Real Codebase

## Goal
Replace the template-placeholder `.trellis/spec/` tree with project-specific,
source-backed coding guidance that matches how `obsidian-github-sync` is actually
built (a ports-and-adapters TypeScript engine + thin CLI host + Electron desktop).

## Problem
`trellis init` scaffolded a guessed frontend/backend layout. Every package-level
spec file is pure boilerplate (`(To be filled by the team)`), and the layer names
do not match reality:

- `engine/backend` + `engine/frontend` — engine is a **pure library**, has no frontend.
- `cli/frontend` — cli is a **thin Node host/adapter layer**, not a frontend.
- `desktop/frontend` — desktop is an **Electron app** with a Node `main` process
  AND a React `renderer`; the single `frontend` layer misses the main process.

Only `spec/guides/` (code-reuse + cross-layer thinking guides) has real content;
those are generic Trellis guides and stay.

## Real Architecture (from source)
- `@obsync/engine` (`packages/engine`): hexagonal core library. Ports in
  `src/ports/` (`Filesystem`, `Clock`, `Http`/`FetchLike`, `Logger`,
  `SecretProvider`) are the only IO seams; all logic is pure/injected. zod
  schemas in `src/config/schema.ts` validate every persisted JSON shape with a
  `schemaVersion`. `decideMerge` (`src/merge/mergeStrategies.ts`) is a pure
  decision function for the three merge modes; `SyncEngine` (`src/sync/`)
  orchestrates IO. Tests are co-located `*.test.ts` (vitest) using in-memory
  fakes (`src/__tests__/helpers.ts`: `MemFs`, `fixedClock`).
- `@obsync/cli` (`packages/cli`): two files — `nodeAdapters.ts` implements the
  engine ports against real `fs`/env/fetch, `run.ts` wires them, parses argv,
  and maps results to exit codes (0 ok / 1 error / 3 conflict).
- `@obsync/desktop` (`packages/desktop`): Electron. `src/shared/contract.ts`
  (`ObsyncApi` + `API_METHODS`) is the single source of truth that drives
  `preload` and `main/ipc.ts`. `main/engineHost.ts` builds the engine with
  Electron adapters; `renderer` is React (App + `views/` dialogs + `ui.ts`).

## Scope
- Spec directory: `.trellis/spec/` (restructure layers to match packages).
- Source inspected: `packages/{engine,cli,desktop}/src`, `package.json`,
  `tsconfig.base.json`, `README.md`.
- Config: fix `.trellis/config.yaml` `default_package` (`@obsync/cli` → `cli`).
- Out of scope: product source code; the `guides/` thinking guides.

## Files To Create Or Update
Delete (mismatched templates): `spec/cli/frontend/`, `spec/desktop/frontend/`,
`spec/engine/backend/`, `spec/engine/frontend/`.

Create:
- `spec/engine/core/{index,ports-and-adapters,schema-and-persistence,merge-and-sync,testing,quality}.md`
- `spec/cli/host/{index,adapters-and-runner}.md`
- `spec/desktop/main/{index,ipc-and-contract,engine-host-and-secrets,scheduling}.md`
- `spec/desktop/renderer/{index,state-and-api,components-and-views}.md`

Keep: `spec/guides/*`.

## Rules
- Every important rule points at a real file / repeated pattern.
- No placeholder text, empty headings, or generic framework advice.
- `index.md` files match the final spec file set.
- Keep `spec/<package>/<layer>/index.md` shape (required by context injection).

## Acceptance Criteria
- [ ] `grep -R "To be filled\|TODO: fill\|placeholder" .trellis/spec` returns nothing.
- [ ] Each package layer has concrete examples + anti-patterns from this repo.
- [ ] Old frontend/backend mismatch dirs are gone.
- [ ] `config.yaml` default_package resolves (no startup warning).
- [ ] `python3 ./.trellis/scripts/get_context.py --mode packages` shows the new layers.
</content>

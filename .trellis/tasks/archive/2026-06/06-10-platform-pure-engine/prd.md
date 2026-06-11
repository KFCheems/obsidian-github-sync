# Platform-pure engine (remove node:crypto)

## Goal
Make `@obsync/engine` free of `node:crypto` so it can be bundled and run in a
browser-class host (the planned Obsidian plugin / mobile host) without Node.
This is roadmap step #1 in `docs/EXTENSIBILITY.md` — the low-risk first domino
that unlocks the Obsidian host and any browser host.

## Background (from recon)
The engine's only Node-only runtime couplings are:
- `node:crypto` — `randomUUID()` (one use: `SyncEngine.addTracked`) and
  `createHash` (`util/text.ts` `hashContent`).
- `node:path` — pure path joins in 4 files. **Not a blocker**: bundler-portable
  (`path-browserify` on browser, native on Electron). Out of scope here.

`hashContent` is used internally only in `merge/mergeStrategies.ts`, and only as
equality comparisons (`hashContent(a) === hashContent(b)`), which are equivalent
to direct string equality. No in-repo host imports `hashContent`.

## Scope
- `packages/engine/src/merge/mergeStrategies.ts`
- `packages/engine/src/util/text.ts`
- `packages/engine/src/sync/SyncEngine.ts`
- Out of scope: `node:path`; building the Obsidian host / providers (later tasks);
  any host (`cli`/`desktop`) changes (none needed — no public `EngineDeps` change).

## Requirements
- Remove every `node:crypto` import AND `Buffer` usage from engine production
  source (both block a browser bundle). `Buffer` was found in `text.ts`'s base64
  helpers during recon — required functionality, so in scope.
- No change to sync/merge behavior or to `EngineDeps` / public API shape (other
  than the internal `hashContent` algorithm — see constraints).
- Keep all existing tests green; no new runtime dependency. Add a `util/text.ts`
  test for UTF-8 base64 round-trip (the risky part of the `Buffer` swap).

## Constraints
- `decideMerge` stays pure and behavior-identical (string equality ⟺ prior
  hash-equality).
- `globalThis.crypto.randomUUID()` is used for ids — available in Electron 31
  (Node 20), modern Node, and browser/Obsidian (incl. mobile webview). Node 18 is
  EOL; acceptable.
- `hashContent` remains exported but is reimplemented as a pure-JS, non-crypto
  content fingerprint. It is not persisted and has no in-repo consumers, so the
  output-format change is safe. (Documented, not silent.)

## Acceptance Criteria
- [ ] `grep -rn "node:crypto" packages/engine/src` returns nothing.
- [ ] `grep -rn "\bBuffer\b" packages/engine/src` (excl. tests) returns nothing.
- [ ] `node:path` is the only remaining `node:` import in engine src (documented).
- [ ] `npm run typecheck` and `npm test` pass (61+ tests, incl. new base64 test).
- [ ] Merge results are unchanged (covered by existing `mergeStrategies`/`SyncEngine` tests).
- [ ] base64 round-trips UTF-8 (non-ASCII) content correctly.
- [ ] No change to `cli` / `desktop` required to build (no `EngineDeps` break).
</content>

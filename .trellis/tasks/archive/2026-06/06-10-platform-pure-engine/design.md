# Design — Platform-pure engine

## Decision: minimal portable swaps, not a `Platform` port

The roadmap floated "inject path/uuid/hash or a `Platform` port." Recon shows a
port is overkill — the primitives are either portably available or not needed
internally. We choose the smallest change that achieves platform-purity **without
expanding `EngineDeps` / breaking hosts**:

| Coupling | Where | Decision |
|----------|-------|----------|
| `createHash` via `hashContent` | `util/text.ts`, used by `merge` | Merge uses direct `===`; `hashContent` reimplemented pure-JS |
| `randomUUID()` | `SyncEngine.addTracked` | `globalThis.crypto.randomUUID()` |
| **`Buffer` base64** | `util/text.ts` `decode/encodeBase64`, used by `GitReader`/`GithubClient` | Swap to web-standard `atob`/`btoa` + `TextEncoder`/`TextDecoder` |
| `node:path` | 4 files | Keep — bundler-portable, out of scope |

> Recon during execution found `Buffer` (a Node global, not caught by a `node:`
> grep) in `text.ts`'s base64 helpers. Unlike `hashContent`, these are **required
> functionality** (GitHub content decode/encode), so the engine cannot run in a
> browser while they use `Buffer`. Included in scope. No other Node globals
> (`process`/`__dirname`/`require`) exist in engine src.

Rationale for not adding a port: a port would add a required `EngineDeps` field,
forcing changes in `cli`, `desktop`, and every test's engine construction — pure
churn for primitives that don't need runtime injection. If a future host needs a
custom id/hash, injection can be added then (YAGNI).

## 1. Merge: hash-equality → string-equality

In `mergeStrategies.ts`, all three `hashContent` calls are equality tests:

```
hashContent(ours) === hashContent(theirs)     // identical content?
hashContent(base) !== hashContent(theirs)     // upstreamChanged
hashContent(ours) !== hashContent(base)       // localChanged
```

For in-memory strings, `hashContent(a) === hashContent(b)` ⇔ `a === b` (sha256 is
deterministic; collisions are infeasible). Replace with direct comparison. This
is behavior-identical and removes a dependency from the pure merge path (also a
small perf win: no per-call hashing/allocation). Covered by existing
`mergeStrategies.test.ts` (14 tests) and `SyncEngine.test.ts` (11 tests).

## 2. `hashContent`: pure-JS fingerprint

`hashContent` stays exported (conservative — don't drop public API in a refactor)
but is reimplemented without `node:crypto`, using a compact non-cryptographic
string hash (cyrb53-style) returning a hex string. It is a *content fingerprint
for change detection*, not a security primitive; it is never persisted (the
manifest stores GitHub blob shas, not this) and has no in-repo consumer, so the
output-format change is safe. The doc comment will state it is non-cryptographic.

## 3. ids: `globalThis.crypto.randomUUID()`

`SyncEngine.addTracked` is the only `randomUUID` use. `globalThis.crypto` (Web
Crypto) provides `randomUUID()` in Electron 31 (Node 20), modern Node, and the
Obsidian/browser webview (incl. mobile). Swap and drop the `node:crypto` import.
Tests don't assert id values (they use the returned `tf.id`), so behavior holds.

## 4. base64: `Buffer` → web standards

`decodeBase64`/`encodeBase64` are used by `GitReader` (decode upstream content)
and `GithubClient` (encode for push). Reimplement with web-standard globals
available in Node 16+ and the browser/Obsidian webview:

- decode: `atob` → bytes → `TextDecoder().decode(...)`. Strip whitespace first
  (`atob` is strict; GitHub returns base64 with embedded newlines, which `Buffer`
  tolerated).
- encode: `TextEncoder().encode(s)` → chunked `String.fromCharCode` → `btoa`.
  Chunk (0x8000) to avoid stack overflow on large files.

UTF-8 correctness is the risk (non-ASCII like Chinese). Existing GitHub tests
exercise the round-trip with ASCII only, so add `util/text.test.ts` covering
non-ASCII + embedded-newline decode.

## Risk / rollback
- Low risk: behavior-preserving; verified by typecheck + the full vitest suite.
- Rollback = revert the three files (no schema/host/API changes to undo).

## Why `node:path` is fine to keep
The engine builds OS-native paths for the `Filesystem` port using `node:path`.
Electron has it natively; a browser bundle aliases it to `path-browserify`
(POSIX, which matches Obsidian's vault-relative paths). It is a packaging concern
for the future host, not an engine source change.
</content>

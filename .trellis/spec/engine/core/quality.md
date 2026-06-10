# Quality & Conventions

## TypeScript config

The repo extends `tsconfig.base.json` everywhere. Key settings you must code to:

- `strict: true`, plus `noUncheckedIndexedAccess` and `noImplicitOverride`.
  `noUncheckedIndexedAccess` means indexing (`arr[i]`, `record[key]`) yields
  `T | undefined` — handle it (you will see `!` assertions only where presence
  is already guaranteed, e.g. test code after a known `set`).
- `module`/`moduleResolution: NodeNext`, `target: ES2022`, ESM (`"type":
  "module"` in package.json).
- `declaration` + `declarationMap` — the engine ships `.d.ts`; keep the public
  API in `src/index.ts` clean.

## ESM import rules

Because of `NodeNext`, **relative imports inside the engine use explicit `.js`
extensions** even though the source is `.ts`:

```ts
import { decideMerge } from '../merge/mergeStrategies.js';
import type { Filesystem } from '../ports/Filesystem.js';
```

Use `import type { ... }` for type-only imports (the codebase does this
consistently). Node built-ins use the `node:` prefix (`import path from
'node:path'`).

## Exhaustiveness

Closed unions are checked with a `never` assertion in the `default` branch so
adding a case is a compile error until handled:

```ts
default: {
  const _exhaustive: never = mode;
  throw new Error(`unknown merge mode: ${String(_exhaustive)}`);
}
```

Use this for any `switch` over a zod enum (`MergeMode`, `VersionKind`, ...).

## Naming & shape

- Types/interfaces derive from zod schemas (`type X = z.infer<typeof XSchema>`),
  never hand-declared in parallel — see [schema](./schema-and-persistence.md).
- Public API symbols are grouped in `src/index.ts`; internal helpers stay
  unexported.
- Factory + class pairing: export both the class (`SyncEngine`) and a
  `createEngine(deps)` factory; hosts call the factory.
- `null` means "absent/none" deliberately across the domain (`base === null` =
  first sync, `getGithubToken()` `null` = unauthenticated). Preserve that
  convention; don't switch to `undefined` for the same concept.

## Verification commands

From the repo root:

```bash
npm run build       # build:engine then build:cli (tsc)
npm run typecheck   # tsc --noEmit across workspaces
npm test            # vitest in @obsync/engine
```

The engine has no lint step configured; type-check + tests are the gate.

## Platform purity (the engine must bundle for browser hosts)

The engine is intended to run unchanged in browser-class hosts (the planned
Obsidian plugin / mobile host), so production engine code must avoid Node-only
runtime APIs. Use web-standard globals available in both Node 18+ and the
browser:

- IDs: `globalThis.crypto.randomUUID()` — not `node:crypto`'s `randomUUID`.
- Hashing for change detection: the pure-JS `hashContent` in `util/text.ts`
  (cyrb53) — never `node:crypto` `createHash`.
- base64: `atob`/`btoa` + `TextEncoder`/`TextDecoder` (see `util/text.ts`) —
  never `Buffer`.
- The only allowed `node:` import is `node:path` (a browser bundle aliases it to
  `path-browserify`). No `node:crypto`/`node:fs`/`process`/`__dirname`/`Buffer`
  in production engine src.

Test code (`__tests__/`, `*.test.ts`) runs under Node and may use `Buffer` etc.
freely — it is not bundled into a host. Verify with:

```bash
grep -rnE "from ['\"]node:crypto|Buffer\.(from|alloc)" packages/engine/src --include=*.ts | grep -v '.test.ts\|__tests__'
```

## Anti-patterns

- Omitting the `.js` extension on relative imports (breaks NodeNext ESM resolution).
- Ignoring `T | undefined` from indexing instead of guarding it.
- Declaring a TS interface that mirrors a zod schema (they drift).
- Catch-all `catch {}` that swallows errors silently outside the documented
  best-effort paths (summary/push-back) — elsewhere, surface or log via the
  `Logger` port.
</content>

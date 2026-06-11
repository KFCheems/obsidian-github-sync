# Implement — Platform-pure engine

## Checklist
1. [ ] `util/text.ts`:
   - drop `import { createHash } from 'node:crypto'`; reimplement `hashContent`
     as a pure-JS cyrb53 hex fingerprint (doc: "non-cryptographic, not persisted").
   - reimplement `decodeBase64`/`encodeBase64` without `Buffer` (atob/btoa +
     TextEncoder/TextDecoder; strip whitespace before atob; chunk encode).
2. [ ] `merge/mergeStrategies.ts`: remove `import { hashContent }`; replace the 3
   equality comparisons with direct string equality (`ours === theirs`, etc.).
3. [ ] `sync/SyncEngine.ts`: drop `import { randomUUID } from 'node:crypto'`;
   use `globalThis.crypto.randomUUID()` in `addTracked`.
4. [ ] `util/text.test.ts` (new): base64 round-trip for ASCII + non-ASCII (Chinese),
   embedded-newline decode, and a `hashContent` stability/equality check.
5. [ ] `hashContent` stays exported from `index.ts` (reimplemented). No `index.ts` change.

## Validation
```bash
grep -rn "node:crypto" packages/engine/src          # must be empty
grep -rn "from 'node:" packages/engine/src --include=*.ts | grep -v node:path  # only node:path remains
npm run typecheck                                    # all workspaces
npm test                                             # engine, 61+ green
npm run build:engine                                 # refresh dist (hosts depend on it)
```

## Review gates
- Confirm merge results unchanged: rely on `mergeStrategies.test.ts` +
  `SyncEngine.test.ts` passing untouched.
- Confirm no `EngineDeps` / public-type change (cli + desktop typecheck stay green).

## Rollback
Revert the three engine files; nothing else changed.
</content>

# Schema & Persistence

All persisted state is plain JSON, defined and validated by **zod** schemas in
`packages/engine/src/config/schema.ts`, and read/written exclusively through
`ConfigStore` (`src/config/ConfigStore.ts`).

## Three state files

`ConfigStore` owns exactly three files under `dataDir`:

- `settings.json` — `SettingsSchema` (vault root, github, pushBack, llm,
  schedule, snapshot retention).
- `watch-config.json` — `WatchConfigSchema` (`tracked: TrackedFile[]`).
- `manifest.json` — `ManifestSchema` (`files: Record<unitId, FileManifest>`).

## Validate-on-load, fill defaults

Every load parses through the schema with an empty-object fallback, so a missing
file yields a valid default and a corrupt file fails loudly:

```ts
async loadSettings(): Promise<Settings> {
  return SettingsSchema.parse((await this.loadRaw('settings.json')) ?? {});
}
```

Follow this when adding state:

- Define the shape as a zod schema and `export type X = z.infer<typeof XSchema>`.
  Types are **derived from schemas**, never declared separately.
- Give every field a `.default(...)` so `Schema.parse({})` produces a complete,
  valid object (see `emptyFileManifest()` = `FileManifestSchema.parse({})`).
- Every top-level persisted object carries `schemaVersion: z.literal(1)` so old
  files can be migrated instead of crashing the app.
- Writes go through `fs.writeFileAtomic` with `JSON.stringify(valid, null, 2)`,
  and the value is re-validated before writing (`saveSettings` parses again).

## Secrets are opaque to the engine

Secret fields are stored as `*_encrypted` strings (e.g.
`settings.github.pat_encrypted`, `settings.llm.apiKey_encrypted`) plus a
`patStorageMode` enum. The engine never decrypts them — it asks the
`SecretProvider` port for plaintext. Treat `*_encrypted` as an opaque blob owned
by the host.

## Enums as single sources of truth

Closed sets are declared once as a `const` tuple + zod enum and reused
everywhere, e.g. `MERGE_MODES` / `MergeModeSchema` / `MergeMode`, and
`VERSION_KINDS` / `VersionKindSchema` / `VersionKind`. Add a new value in the
tuple, not by widening a string.

## Anti-patterns

- Hand-writing a TS `interface` for persisted data instead of inferring it from
  a zod schema (the two drift apart and validation is skipped).
- Reading/writing `dataDir` files with `node:fs` instead of going through
  `ConfigStore` + the `Filesystem` port.
- Adding a field without a `.default(...)` — it breaks the empty-object load and
  every `Schema.parse({})` callsite.
- Persisting decrypted secrets, or letting a stale in-memory settings snapshot
  overwrite `*_encrypted` (the desktop host explicitly re-reads and preserves
  secret fields in `saveSettings`).
</content>

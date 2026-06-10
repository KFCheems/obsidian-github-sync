# Adapters & Runner

## Port adapters (`src/nodeAdapters.ts`)

Each engine port gets one small, real implementation:

- `NodeFilesystem implements Filesystem` — backs the port with `node:fs`
  promises. `writeFileAtomic` is genuinely atomic: write to a temp file
  (`.${basename}.${uuid}.tmp`) in the same directory, then `fs.rename` (atomic
  within one filesystem). Honor that contract — never `fs.writeFile` the target
  in place.
- `EnvSecretProvider implements SecretProvider` — reads
  `OBSYNC_GITHUB_TOKEN || GITHUB_TOKEN` and `OBSYNC_LLM_API_KEY ||
  OPENAI_API_KEY`. `null` when unset (engine then runs unauthenticated /
  summaries off).
- `nodeFetch: FetchLike` — native `fetch` cast to the engine's minimal port.
- `consoleLogger: Logger` — `debug` is gated behind `OBSYNC_DEBUG`; others go to
  `console`.

When the engine grows a new port, add its Node adapter here and its Electron
adapter under `packages/desktop/src/main/adapters/`.

## Runner (`src/run.ts`)

- **Argv parsing** is a hand-rolled loop in `parseArgs` supporting both
  `--flag value` and `--flag=value` (`--once`, `--file <id>`, `--data-dir
  <dir>`, `-h/--help`). Keep this dependency-free; do not pull in a CLI
  framework for a tool this small. Update the `HELP` string whenever you add a
  flag.
- **Data dir resolution** order: `--data-dir` → `OBSYNC_DATA_DIR` →
  `defaultDataDir()`. This keeps the CLI pointed at the same state as the GUI.
- **Exit codes are a contract** (schedulers depend on them):
  - `0` — clean run.
  - `1` — at least one `result === 'error'` (or a fatal throw in `main`).
  - `3` — no errors but at least one open conflict ("needs attention but not a
    failure").
  Preserve this mapping; don't collapse conflict into a generic failure.
- **Run log**: every run appends `logs/run-<timestamp>.json` under the data dir
  with `{ ts, results }`. Failing to write the log is non-fatal (warn only).
- `main().catch(...)` prints `[fatal] ...` and sets `process.exitCode = 1`; it
  never `process.exit()`s mid-flight, so buffered output flushes.

## Anti-patterns

- Implementing sync/merge/GitHub logic in the CLI instead of the engine.
- Non-atomic file writes (writing the destination directly).
- Throwing instead of setting `process.exitCode`, or exiting `0` when a unit
  errored / a conflict is open.
- Hardcoding a data dir instead of going through the resolution order (it
  desyncs the CLI from the desktop app).
</content>

# `@obsync/cli` — Headless Host Guidelines

`packages/cli` is a **thin Node host** for the engine: a headless sync runner for
unattended/scheduled use. It is intentionally tiny — two files — and contains
**no sync logic**. All real behavior lives in `@obsync/engine`; the CLI only
provides adapters and a command-line entry point.

## Files

- `src/nodeAdapters.ts` — concrete implementations of the engine ports
  (`NodeFilesystem`, `EnvSecretProvider`, `nodeFetch`, `consoleLogger`) plus
  `defaultDataDir()`.
- `src/run.ts` — the executable (`#!/usr/bin/env node`, built to
  `dist/run.js`): parse argv → `createEngine(...)` → `syncAll()` / `syncEntry()`
  → print results, write a run log, set the exit code.

## The boundary

The CLI depends on `@obsync/engine` and nothing about sync internals. If you find
yourself wanting to implement merge/version/GitHub behavior here, it belongs in
the engine instead — add it there and consume it.

This host shares its data directory with the desktop app on purpose:
`defaultDataDir()` reproduces Electron's `app.getPath('userData')` for app name
`"obsync"`, so the GUI and CLI read the same settings/watch-config/manifest/snapshots.
When using the default path, the CLI also migrates legacy `obsidian-github-sync`
data into `obsync` using the same old-data-wins conflict policy as the desktop host.

## Topics

- [Adapters & runner](./adapters-and-runner.md) — port implementations, argv
  parsing, exit codes, env secrets, and the shared data dir.
</content>

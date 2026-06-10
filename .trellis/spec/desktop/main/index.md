# `@obsync/desktop` — Main Process Guidelines

`packages/desktop/src/main` is the Electron **main process** (Node side): it owns
the window/tray lifecycle, builds the engine with Electron adapters, exposes the
engine to the renderer over IPC, manages secrets, and schedules background syncs.

The renderer is sandboxed (`contextIsolation: true`, `nodeIntegration: false`,
see `main/index.ts` `webPreferences`). It cannot touch Node — everything it does
goes through the typed IPC bridge described in
[ipc-and-contract](./ipc-and-contract.md).

## File map

| File | Responsibility |
|------|----------------|
| `index.ts` | App lifecycle: single-instance lock, window, tray, notifications, `--sync-once` headless mode, wiring the scheduler + IPC. |
| `ipc.ts` | Implements every `ObsyncApi` method and registers `ipcMain.handle` for each. |
| `engineHost.ts` | Lazy singletons: `getEngine()`, `getConfigStore()`, `getFs()`, `getDataDir()`. |
| `adapters/` | Electron implementations of engine ports (`ElectronFilesystem`, `SafeStorageSecret`, `nodeFetch`). |
| `scheduler/` | `IntervalScheduler` (resident timer) + `SchtasksRegistrar` (Windows Task Scheduler). |
| `logger.ts` | `Logger` adapter writing to console + `userData/logs/app.log`. |

## Lifecycle notes (`index.ts`)

- A **single-instance lock** is enforced; a second launch focuses the existing
  window (except in `--sync-once` mode).
- `--sync-once` is the headless path used by the scheduled Windows task: run
  `syncAll()` once, no window/tray, then `app.quit()`.
- Closing the window **minimizes to tray** rather than quitting (when a tray
  exists); real quit goes through the tray menu / `before-quit` (sets
  `quitting = true`).
- After launch, if resident scheduling is on, a sync runs ~10s later so "open
  the app → it auto-updates" works without waiting a full interval.

## Topics

- [IPC & contract](./ipc-and-contract.md) — the single-source-of-truth API bridge.
- [Engine host & secrets](./engine-host-and-secrets.md) — singletons + safeStorage.
- [Scheduling](./scheduling.md) — resident interval vs Windows schtasks.
</content>

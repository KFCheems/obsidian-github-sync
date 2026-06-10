# IPC & The Shared Contract

The renderer↔main bridge has **one source of truth**:
`packages/desktop/src/shared/contract.ts`. Get this pattern right and the three
sides (contract, preload, main) stay in sync by construction.

## The single source of truth

`shared/contract.ts` declares:

- `interface ObsyncApi` — every method the renderer can call, fully typed using
  engine types (`Settings`, `TrackedFile`, `SyncRunResult`, ...) and a few
  desktop-only DTOs (`AppInfo`, `SecretStatus`, `ScheduleStatus`,
  `UpstreamPreview`, ...).
- `const API_METHODS: (keyof ObsyncApi)[]` — the runtime list of method names.

Both the preload bridge and the main-process registration are **generated from
`API_METHODS`** — no hand-maintained per-method wiring:

```ts
// preload/index.ts
for (const m of API_METHODS) api[m] = (...args) => ipcRenderer.invoke(m, ...args);
contextBridge.exposeInMainWorld('obsync', api);

// main/ipc.ts
for (const m of API_METHODS) ipcMain.handle(m, (_e, ...args) => handlers[m](...args));
```

## Adding or changing an API method — the checklist

Do all of these together, or the bridge breaks at runtime:

1. Add the method signature to `interface ObsyncApi` in `shared/contract.ts`.
2. Add its name to the `API_METHODS` array (same file). **Easy to forget** — a
   method missing here is never bridged even though it type-checks.
3. Implement it in the `handlers: ObsyncApi` object in `main/ipc.ts`. Because
   `handlers` is typed as `ObsyncApi`, a missing/mismatched method fails to
   compile — lean on that.
4. Call it from the renderer via `api.<method>(...)` (see
   [renderer/state-and-api](../renderer/state-and-api.md)).

Most handlers are thin delegations to the engine
(`getOverview: () => getEngine().getOverview()`); keep them that way. Desktop-only
concerns (dialogs, `shell.openExternal`, secret status, schtasks) live in the
handler because they need Electron APIs.

## Events (outside the invoke API)

One-way main→renderer events are **not** part of `API_METHODS`. `sync-finished`
is sent with `webContents.send('sync-finished', result)` and subscribed via the
hand-added `onSyncFinished` in `preload/index.ts` (and typed as an extra in
`renderer/src/api.ts`). Add new push events the same way; don't try to force them
through the invoke list.

## Anti-patterns

- Adding a method to `ObsyncApi` but forgetting `API_METHODS` (silently
  unbridged).
- Hand-registering `ipcMain.handle` / `ipcRenderer.invoke` for a single method
  instead of going through the contract list.
- Putting engine business logic in an IPC handler — delegate to `getEngine()`.
- Relaxing `webPreferences` (`contextIsolation`, `nodeIntegration`,
  `sandbox`) to make something easier — the renderer must stay isolated.
</content>

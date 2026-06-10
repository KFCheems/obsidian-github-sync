# State & API

## One stateful shell

`App.tsx` is the only component that owns application state. Everything else is a
presentational view/dialog driven by props. The state is a flat set of
`useState` cells: server snapshots (`overview`, `settings`, `secret`, `schedule`,
`appInfo`, `lastRun`), UI flags (`busy`, `toast`, `tab`), and "which dialog is
open" targets (`addOpen`, `editFor`, `diffTarget`, `historyTarget`,
`conflictTarget`, `subFilesFor`).

Dialogs are rendered conditionally from those target cells (`{diffTarget &&
<DiffDialog .../>}`) and closed by setting the cell back to `null`. Follow this
pattern for a new dialog: add a target cell, render on truthy, pass an `onClose`
that nulls it.

## Talking to main: `src/api.ts`

```ts
import type { ObsyncApi } from '../../shared/contract';
export const api: WithEvents = window.obsync;
```

`api` is the **only** channel to the main process, fully typed from the shared
contract. Always `import { api } from './api'`. The renderer can call a method
only if it exists in `ObsyncApi` + `API_METHODS` — adding a feature means
touching the contract (see [../main/ipc-and-contract](../main/ipc-and-contract.md)).

## The `refresh()` pattern

State is reloaded with a single batched fetch, then committed:

```ts
const refresh = useCallback(async () => {
  const [ov, st, sec, sch, info] = await Promise.all([
    api.getOverview(), api.getSettings(), api.getSecretStatus(),
    api.getScheduleStatus(), api.getAppInfo(),
  ]);
  setOverview(ov); setSettings(st); /* ... */
}, []);
```

Call `refresh()` after any mutation (`syncAll`, `syncEntry`, `updateTracked`,
`removeTracked`, dialog `onSaved`/`onReverted`/`onResolved`). Views never fetch
their own top-level data — they receive it as props and report back via
callbacks.

## Background events

Subscribe to main→renderer pushes in a `useEffect` and **return the unsubscribe**
for cleanup:

```ts
useEffect(() => {
  refresh().catch((e) => showToast(errMsg(e), 'err'));
  const off = api.onSyncFinished((r) => { setLastRun(r); refresh().catch(() => {}); });
  return off;
}, [refresh, showToast]);
```

## Async UX conventions

- Wrap mutating handlers with `setBusy(true)` / `finally setBusy(false)`; gate
  buttons on `busy`.
- Surface errors with `showToast(errMsg(e), 'err')` — `errMsg` and the
  auto-dismissing `toast` are the standard feedback path. Don't let a rejected
  `api` call go unhandled.
- Destructive actions confirm first (`window.confirm`, see `remove`).

## Anti-patterns

- Fetching engine data inside a view instead of receiving props + calling back to
  `App`.
- Calling `window.obsync` / `ipcRenderer` directly instead of `api`.
- Mutating without a following `refresh()` (stale UI).
- Forgetting the `busy` guard or the toast on a failed async call.
- Subscribing to an event without returning its unsubscribe (leak).
</content>

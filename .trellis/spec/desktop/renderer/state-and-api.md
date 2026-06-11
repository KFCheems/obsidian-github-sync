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
- Surface rejected API calls with `showToast(errMsg(e), 'err')` — `errMsg` and
  the auto-dismissing `toast` are the standard feedback path. Don't let a
  rejected `api` call go unhandled.
- For fulfilled sync calls (`syncAll`, `syncEntry`) whose result payload contains
  `result: 'error'`, surface a concise concrete first error from
  `SyncFileResult.error`, `summary.error`, or `pushBack.error`. Do not show only
  aggregate counts like `错误 1` when a real error string exists.
- Destructive actions confirm first (`window.confirm`, see `remove`).

## Sync result errors

`syncAll` and `syncEntry` can fulfill successfully while individual files failed.
Those failures live in the returned `SyncFileResult[]`, not in the rejected
promise path:

```ts
function firstError(rs: SyncFileResult[]): string | null {
  const failed = rs.find((r) => r.error || r.summary?.error || r.pushBack?.error);
  return failed?.error ?? failed?.summary?.error ?? failed?.pushBack?.error ?? null;
}
```

Use this pattern before formatting aggregate result counts, so users see a useful
message such as `GitHub 401: Bad credentials` instead of only `错误 1`. Keep the
message concise in toast UI (truncate long strings rather than adding explanatory
subtitles).

## Anti-patterns

- Fetching engine data inside a view instead of receiving props + calling back to
  `App`.
- Calling `window.obsync` / `ipcRenderer` directly instead of `api`.
- Mutating without a following `refresh()` (stale UI).
- Forgetting the `busy` guard or the toast on a failed async call.
- Showing only aggregate sync error counts when `SyncFileResult` contains a real
  error string.
- Subscribing to an event without returning its unsubscribe (leak).
</content>

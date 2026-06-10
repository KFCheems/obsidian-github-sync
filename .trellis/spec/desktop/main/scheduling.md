# Scheduling

The app has **two independent schedulers**, both driving `syncAll()`.

## 1. Resident interval (`scheduler/IntervalScheduler.ts`)

A simple in-process timer that fires while the app is running. Key behaviors to
preserve:

- `start(intervalMinutes)` calls `stop()` first (idempotent restart) and ignores
  non-positive intervals.
- `tick()` is **non-overlapping**: a `running` guard skips a tick if the previous
  run is still in flight. Keep this — syncs can take longer than the interval.
- Errors inside the task are caught and logged, never thrown out of the timer.

It is wired in `main/index.ts` via `IntervalScheduler(() => runSyncNow(),
logger)` and (re)configured by `rescheduleResident()`, which reads
`settings.schedule.residentEnabled` / `residentIntervalMinutes`. Any settings
save that changes the schedule calls `ctx.rescheduleResident()` (from the
`saveSettings` IPC handler).

## 2. Windows Scheduled Task (`scheduler/SchtasksRegistrar.ts`)

For syncing even when the app is closed. Registers a `schtasks` job that launches
the app's exe with `--sync-once` (the headless path in `index.ts`).

- Shells out with **`execFile('schtasks', [argv...])`** — an argv array, never a
  shell string — so paths/args can't be injected. Keep it that way.
- `registerSchtask` / `unregisterSchtask` / `querySchtask` map to
  `/Create /F`, `/Delete /F`, `/Query`. `/RL LIMITED` runs unprivileged.
- The IPC handlers (`registerSchtask`, `unregisterSchtask`, `getScheduleStatus`)
  are **Windows-only**: they early-return `{ ok: false }` /
  `schtasksSupported: false` when `process.platform !== 'win32'`. Honor that
  platform guard; `querySchtask` is the source of truth for "registered" on
  Windows, the persisted flag elsewhere.

## Anti-patterns

- Allowing overlapping resident runs (drop the `running` guard).
- Building the `schtasks` command as a single shell string (`exec`) instead of
  `execFile` with an args array.
- Running schtasks code paths without the `win32` guard.
- Throwing out of the timer/tick instead of catching + logging.
</content>

# `@obsync/desktop` — Renderer Guidelines

`packages/desktop/src/renderer` is the **React UI** (Vite + React 18, via
`electron-vite`). It is sandboxed: it has no Node access and talks to the main
process only through the `window.obsync` bridge (see
[../main/ipc-and-contract](../main/ipc-and-contract.md)).

## Layout

| Path | Responsibility |
|------|----------------|
| `src/main.tsx` | React entry — mounts `<App/>`. |
| `src/App.tsx` | The single stateful shell: owns app state, runs `refresh()`, hosts every dialog. |
| `src/views/*.tsx` | Feature panels & dialogs (`TrackedFiles`, `SettingsView`, `FileDialog`, `DiffView`, `HistoryView`, `ConflictResolver`, `SubFilesDialog`). |
| `src/components/Modal.tsx` | The shared modal shell used by dialogs. |
| `src/api.ts` | Typed handle to `window.obsync` (the only IPC entry). |
| `src/ui.ts` | Presentation helpers: merge-mode labels, `resultBadge`, `fmtDate`. |
| `src/styles.css` | Single global stylesheet (CSS variables + classNames). |

## Conventions at a glance

- **No state-management library.** Application state lives in `App.tsx` via
  `useState`; data and callbacks flow down through props. Don't add Redux/Zustand
  /Context for this app's size.
- **All IO via `api`.** Import `{ api }` from `./api`; never reach for
  `window.obsync` or `ipcRenderer` directly.
- **`refresh()` after every mutation.** Reload state with one `Promise.all` of
  `api` getters, then `setState`.
- **UI copy is Chinese**; reuse the label maps in `ui.ts` rather than re-typing
  result/mode strings.

## Topics

- [State & api](./state-and-api.md) — the `App.tsx` state model, `refresh`, events, errors.
- [Components & views](./components-and-views.md) — dialogs, the `Modal` shell, styling.
</content>

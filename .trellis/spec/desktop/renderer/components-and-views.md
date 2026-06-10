# Components & Views

## Views are presentational

Files in `src/views/` render UI from props and report user intent via callbacks;
they hold only *local* UI state (form fields, expanded rows), never the
authoritative app state. The prop shape is an explicit `interface ...Props` (see
`TrackedFilesProps` in `TrackedFiles.tsx`) listing data in and `on*` callbacks
out. Keep that contract explicit when adding a view.

Each view imports the types it needs from `@obsync/engine` and the shared
contract, and presentation helpers from `../ui`.

## The shared `Modal` shell

Dialogs wrap their body in `components/Modal.tsx` rather than re-implementing
overlays. `Modal` handles the standard behavior: click the overlay
(`onMouseDown`) to close, while clicks inside `stopPropagation()` so they don't
dismiss. It takes `title`, `onClose`, optional `width` and `footer`. Use it for
any new dialog so close-on-backdrop and layout stay consistent.

## Presentation helpers live in `ui.ts`

Reuse the centralized maps/formatters instead of re-deriving labels:

- `MERGE_LABELS` / `MERGE_SHORT` — merge-mode display text.
- `resultBadge(kind)` → `{ text, cls }` for a sync-result chip.
- `fmtDate(iso)` — date formatting.

(`App.tsx` additionally keeps a local `RESULT_LABEL` / `summarizeCounts` for the
run summary string — extend those when they're about run *aggregation* rather
than a single badge.)

## Styling

- One global stylesheet, `src/styles.css`, using **CSS custom properties**
  (`var(--accent)`, `var(--fg-dim)`, ...) and semantic classNames
  (`app`, `topbar`, `modal`, `toast`, `primary`, `icon-btn`). Style via
  classNames; reach for inline `style={{...}}` only for one-off layout tweaks, as
  the existing views do.
- No CSS-in-JS / styled-components. Add new rules to `styles.css` and reuse the
  existing variables and class vocabulary.

## Anti-patterns

- A view owning or fetching authoritative app state instead of taking props +
  callbacks.
- Hand-rolling a modal/overlay instead of using `Modal`.
- Hardcoding merge-mode / result strings instead of the `ui.ts` maps.
- Introducing a styling library or large inline-style blocks instead of
  `styles.css` + CSS variables.
</content>

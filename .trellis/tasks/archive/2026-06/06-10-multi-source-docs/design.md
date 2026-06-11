# Design: Product Rename and Multi-source Documentation

## Goal

Rename the product from the GitHub-branded `Obsidian × GitHub Sync` / `obsidian-github-sync` identity to `ObSync` / `obsync`, while updating documentation to present GitHub, raw URL, and local file/folder sources as first-class capabilities.

## Boundaries

- Product display name: `ObSync`.
- Machine slug: `obsync`.
- Already aligned identifiers stay unless evidence says otherwise: `@obsync/*`, `obsync-sync`, `com.obsync.desktop`.
- Product code may change for naming, compatibility, and migration only; no new provider, preview, CLI management, or merge behavior is added in this task.
- UI copy should stay concise. Avoid explanatory subtitles.

## Current Identifier Map

| Current | Target | Notes |
|---|---|---|
| `Obsidian × GitHub Sync` | `ObSync` | Window/title/tray/notification/README title. |
| `Obsidian GitHub Sync` | `ObSync` | Electron builder product name. |
| `obsidian-github-sync` | `obsync` | Root package name, app.setName, default data dir, user-agent, artifact/workflow names where not constrained. |
| `ObsidianGithubSync` | `ObSync` | Default scheduled task name. |
| `obsync-sync` | unchanged | Already aligned with ObSync. |
| `@obsync/*` | unchanged | Already aligned with ObSync. |
| `com.obsync.desktop` | unchanged | Already aligned with ObSync and not GitHub-branded. |

## Compatibility and Migration Shape

### Data directory

Desktop currently uses Electron `app.getPath('userData')`; CLI mirrors the old app name manually. After `app.setName('obsync')`, the new default data dir becomes platform-specific `obsync`.

Planned migration:

1. Compute new default data dir (`obsync`) and old data dir (`obsidian-github-sync`).
2. If the old dir exists, merge its contents into the new dir.
3. If the same relative path exists in both directories with different content, treat the old file as authoritative, back up the new file with a `.pre-obsync-migration` suffix/path, then overwrite with the old file.
4. Delete the old dir only after every required file has been copied, overwritten, or backed up successfully.
5. If merge/copy/backup/delete fails, surface/log the failure and keep any not-yet-deleted old data intact.

CLI needs equivalent behavior for its default data dir so GUI and CLI continue sharing state after the rename.

### Scheduled task

Settings default changes from `ObsidianGithubSync` to `ObSync`. Existing migrated `settings.json` may still contain the old default task name.

Planned migration:

- If migrated settings uses the old default `ObsidianGithubSync`, rewrite it to the new default `ObSync`.
- If the user configured a custom scheduled task name, preserve the setting value, but still attempt to clean the old default `ObsidianGithubSync` task if it exists.
- On Windows, remove the old default scheduled task as part of cleanup after the new settings have been migrated; future registration uses the new name.

### Public metadata and user-agent

Update package descriptions, Electron product/copyright metadata, GitHub Actions artifact name, README references, CLI help, and HTTP user-agent strings to `ObSync`/`obsync` wording.

## Documentation Design

README should become the primary product page for `ObSync`:

- Opening: ObSync syncs Markdown from GitHub repos, raw file URLs, and local files/folders into an Obsidian vault.
- Feature list: multi-source tracking, merge modes, AI summaries, GitHub push-back, scheduling, versions/rollback.
- Quick start: configure vault, optional GitHub token/LLM/push-back, add GitHub / URL / local source, sync.
- Capability matrix: provider, file/folder support, branch/ref, preview, auth/network requirements, push-back status.

`docs/EXTENSIBILITY.md` should be updated from “future raw URL/local provider” to “implemented provider baseline” and then list real remaining opportunities.

## Trade-offs

- A thorough rename reduces product confusion but creates compatibility risk for existing data paths and scheduled tasks.
- Automatic cleanup is clean for the user but must be careful not to delete custom data/task state after partial migration failures.
- Old-data-wins conflict handling best preserves established user state, but can overwrite files produced by an early run of the renamed app; backup files make that recoverable.
- Keeping `@obsync/*`, `obsync-sync`, and `com.obsync.desktop` unchanged avoids unnecessary churn because those identifiers already match the new brand.

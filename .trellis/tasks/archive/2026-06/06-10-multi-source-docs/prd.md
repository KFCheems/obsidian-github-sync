# Productize multi-source documentation

## Goal

Update user-facing documentation so the project accurately presents the current multi-source sync capabilities: GitHub repositories, raw file URLs, and local files/folders can all be tracked into an Obsidian vault. Keep the docs aligned with the implemented product, not the older GitHub-only framing.

## User Value

- New users can understand that GitHub is no longer the only supported source.
- Existing users can discover raw URL and local file/folder workflows without reading code.
- Future Trellis/AI sessions can use the docs as reliable product context instead of planning already-completed roadmap items.

## Confirmed Facts From Repository

- `README.md` still opens with GitHub-only positioning and the quick-start flow only describes adding GitHub sources.
- `docs/EXTENSIBILITY.md` still describes raw URL and local-folder providers as future candidates, even though the code now supports `provider: 'github' | 'url' | 'local'`.
- `TrackedFileSchema` supports `kind: 'file' | 'dir'`; `url` sources are file-only; `local` sources require an absolute `localRoot` and can represent files or folders.
- Desktop `FileDialog` exposes source types for GitHub repository, arbitrary file URL, and local file/folder.
- Push-back remains configured as GitHub private repository output; source provider support and push-back provider support are not equivalent.
- Product/name evidence found in repo:
  - Root package name is still `obsidian-github-sync`; root package description says upstream GitHub sources.
  - Electron product name is `Obsidian GitHub Sync`; renderer/window/tray/notification titles use `Obsidian × GitHub Sync`.
  - CLI binary is `obsync-sync`, but CLI help still says `GitHub→Obsidian`.
  - Default data dir/app name is `obsidian-github-sync`; scheduled task default is `ObsidianGithubSync`.
- User wants a more thorough product positioning update than simply keeping the old GitHub-focused title.
- User chose the broad rename scope: update compatibility-sensitive identifiers too, not only public-facing docs/UI copy.
- User chose the new product name `ObSync`; use `obsync` as the stable slug where a machine-readable identifier is needed.
- A compatibility-sensitive rename affects at least data directories, scheduled task defaults, Electron app naming/product names, package/repo metadata, build artifact naming, user-agent strings, and CLI/docs references.
- Existing `@obsync/*` workspace package names and `obsync-sync` CLI binary already align with the chosen name and do not need a breaking rename unless another reason appears.
- UI design preference for this project: avoid explanatory subtitles in UI screens unless explicitly requested.

## Requirements

- Update `README.md` to use a broader multi-source product positioning instead of the old GitHub-only framing.
- Rename product positioning to `ObSync` across documentation, desktop UI shell, CLI help, package metadata, build metadata, and compatibility-sensitive identifiers so the product is no longer GitHub-branded.
- Use `obsync` for machine-readable slugs/paths when renaming identifiers such as default data directory, user-agent strings, artifact names, and package metadata.
- Provide compatibility/migration behavior for existing user data and scheduled task state when renaming data directories and task names.
- Update quick-start instructions to cover adding GitHub, raw URL, and local file/folder sources at a practical level.
- Add or update a capability matrix that clearly distinguishes supported source types and current limits:
  - GitHub: file and folder tracking; branch/ref support; preview support; authenticated/private access via PAT.
  - Raw URL: single-file tracking only; no branch/tree concept.
  - Local: local file and folder tracking; absolute host paths; no network needed.
  - Push-back: currently GitHub private repository output only.
- Update `docs/EXTENSIBILITY.md` so completed provider work is marked as implemented/current state, and remaining roadmap items reflect true next opportunities.
- Keep documentation factual and concise; do not claim support for providers or UI previews that are not implemented.
- Change product code only for approved rename, compatibility migration, and metadata/copy updates; do not add new sync/provider behavior.
- If UI text examples are touched, avoid adding explanatory subtitles; prefer concise labels and existing affordances.

## Out of Scope

- Implementing new provider behavior.
- Adding provider-aware preview for URL/local sources.
- CLI feature expansion.
- Schema migration framework.
- Renaming published npm workspace package scopes (`@obsync/*`) unless explicitly required.
- Reworking UI layout or adding explanatory helper text.

## Acceptance Criteria

- [ ] `README.md` no longer presents the app as GitHub-only; it explains GitHub, raw URL, and local file/folder source support.
- [ ] README quick-start includes a clear path for adding at least one non-GitHub source.
- [ ] README documents current source capability boundaries, including URL file-only behavior and GitHub-only push-back.
- [ ] User-visible desktop shell copy, CLI help, package/build metadata, and artifact naming use `ObSync` / multi-source wording and no longer present the product as GitHub-only.
- [ ] Machine-readable identifiers that are renamed use `obsync` consistently unless an existing identifier already matches (`@obsync/*`, `obsync-sync`, `com.obsync.desktop`).
- [ ] Compatibility-sensitive identifier changes include a documented and implemented migration/compatibility path for existing data directory and scheduled task usage.
- [ ] `docs/EXTENSIBILITY.md` distinguishes implemented provider capabilities from remaining roadmap work.
- [ ] No documentation claims local/raw URL preview support unless code evidence confirms it.
- [ ] A final review checks docs/code for stale GitHub-only branding where multi-source wording is now required.

## Resolved Scope Decisions

- User chose migration strategy: automatically migrate old `obsidian-github-sync` data to new `obsync` data locations and clean up old compatibility artifacts.
- User chose an aggressive cleanup policy: merge old data into the new data directory where possible, remove old directory after successful merge, and clean old scheduled task artifacts rather than leaving a long-lived backup.
- Cleanup must still avoid silent data loss: conflicts, copy failures, or permission failures should be surfaced/logged and should not delete the old data before the new data is complete.
- Data merge conflict policy: old `obsidian-github-sync` data wins because it represents the user's established state; any conflicting new `obsync` file is backed up before being overwritten.

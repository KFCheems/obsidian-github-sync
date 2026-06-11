# Implementation Plan: ObSync Rename and Multi-source Docs

## 1. Identifier constants and migration helpers

- Add a small shared naming/migration utility for desktop/CLI or duplicate minimal constants if package boundaries make sharing impractical.
- Define:
  - display name: `ObSync`
  - slug: `obsync`
  - old slug: `obsidian-github-sync`
  - new scheduled task default: `ObSync`
  - old scheduled task default: `ObsidianGithubSync`
- Implement default data-dir migration for desktop before first `app.getPath('userData')` consumers initialize.
- Implement merge-and-clean migration: merge old `obsidian-github-sync` contents into new `obsync`; when old/new files conflict, back up the new file with a `.pre-obsync-migration` suffix/path, let the old file win, delete the old directory only after successful merge, and log/surface failures.
- Implement equivalent CLI default data-dir migration.

## 2. Settings migration for scheduled task defaults

- Update `SettingsSchema.schedule.schtasksName` default to `ObSync`.
- When loading migrated/merged settings, rewrite old default `ObsidianGithubSync` to `ObSync` while preserving custom user values.
- On Windows desktop startup or schedule status/register flow, attempt to remove the old default `ObsidianGithubSync` scheduled task after migration.
- Add or update tests if the migration is implemented in engine-level config code; otherwise add focused host helper tests if feasible.

## 3. Desktop rename

- Change Electron display names and metadata:
  - `packages/desktop/electron-builder.yml`
  - `packages/desktop/src/main/index.ts`
  - `packages/desktop/src/renderer/index.html`
  - `packages/desktop/src/renderer/src/App.tsx`
- Remove the explanatory `<small>` subtitle in the topbar brand instead of replacing it with another subtitle.
- Update notification/window/tray text to `ObSync`.

## 4. CLI and metadata rename

- Update root `package.json` name/description.
- Update desktop package description/author where GitHub-only wording appears.
- Update CLI help from `GitHub→Obsidian` to multi-source wording.
- Update default data-dir comments and user-agent strings from `obsidian-github-sync` to `obsync`.
- Update GitHub Actions artifact name.

## 5. Documentation rewrite

- Rewrite README opening, feature list, quick start, CLI section, data/security section, directory structure, and development/test counts if stale.
- Add a source capability matrix.
- Update `docs/EXTENSIBILITY.md` to mark GitHub/url/local provider baseline as implemented and reprioritize remaining roadmap.

## 6. Validation

Run:

```bash
npm run typecheck
npm test
npm run build
```

Also run targeted text checks:

```bash
grep -R "Obsidian × GitHub Sync\|Obsidian GitHub Sync\|GitHub→Obsidian\|obsidian-github-sync\|ObsidianGithubSync" -n README.md docs package.json packages .github build-windows.ps1
```

Review any remaining matches and keep only compatibility/migration references that are intentional.

## Rollback Points

- If migration logic becomes too risky, revert to copy-only/no-cleanup and document the limitation before implementation review.
- If changing root package name creates lockfile/build churn beyond scope, keep package name temporarily but ensure public docs/UI are renamed.

# Fix ObSync unusable regression

## Goal

Restore ObSync syncing after the v0.7.0 rename/release regression where existing GitHub tracked files now fail to sync and the UI reports `错误 1`.

## Confirmed Evidence

- User reports ObSync is now completely unusable after release.
- Screenshot shows the desktop UI can launch and load the existing tracked item, but syncing fails:
  - One tracked item: `AI.md`
  - Source: `killop/anything_about_game/AI.md@master`
  - UI shows `上次: 错误 1`
  - Toast says `同步完成：错误 1`
- The item existed before, so the likely regression is in compatibility/migration rather than initial setup UX.

## Requirements

- Diagnose why an existing GitHub tracked item fails after the ObSync rename/migration changes.
- Preserve user data and avoid destructive migration behavior.
- Fix the smallest root cause that restores sync for existing users.
- Do not add explanatory UI subtitles; keep UI brand concise.
- Keep GitHub/url/local source boundaries intact.
- Avoid logging or committing secrets.

## Acceptance Criteria

- [ ] Existing pre-v0.7.0 GitHub tracked entries can sync successfully after migration/rename.
- [ ] Default `obsync` data dir and legacy `obsidian-github-sync` migration behavior still work.
- [ ] Scheduled task compatibility cleanup remains safe.
- [ ] Regression test covers the root cause.
- [ ] `npm run typecheck`, `npm test`, and relevant build/package checks pass.
- [ ] If release assets need replacement, report exact artifact/release steps before publishing.

## Notes

- Screenshot path: `/tmp/uploads/clipboard-1781150953317-0.png`.
- The visible error is aggregate only; inspect engine logs/config compatibility to find the real failing result error.

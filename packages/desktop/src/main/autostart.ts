import { app } from 'electron';

/**
 * "Launch at OS login" via Electron's login item (Windows registry Run key /
 * macOS login items). The OS is the source of truth — read it with
 * `getOpenAtLogin()` rather than trusting a persisted flag, mirroring how the
 * schtasks integration queries the real task state.
 */

/**
 * Arg passed to the login-launched instance so it starts silently in the tray
 * instead of popping a window. `main/index.ts` checks for it (see `startHidden`).
 */
export const LOGIN_HIDDEN_ARG = '--hidden';

/** Login-item control is available on Windows and macOS, not Linux. */
export function openAtLoginSupported(): boolean {
  return process.platform === 'win32' || process.platform === 'darwin';
}

/** Whether the app is currently registered to launch at login. */
export function getOpenAtLogin(): boolean {
  if (!openAtLoginSupported()) return false;
  // Match the args we register with so Windows compares against the same launcher.
  return app.getLoginItemSettings({ args: [LOGIN_HIDDEN_ARG] }).openAtLogin;
}

/** Register / unregister the login item. Hidden start keeps it a background tray app. */
export function setOpenAtLogin(enabled: boolean): void {
  if (!openAtLoginSupported()) return;
  app.setLoginItemSettings({
    openAtLogin: enabled,
    openAsHidden: enabled, // macOS: open hidden (no window)
    args: [LOGIN_HIDDEN_ARG], // Windows: our flag so the launch goes straight to tray
  });
}

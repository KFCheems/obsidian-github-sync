import { app, BrowserWindow, Tray, Menu, nativeImage, Notification } from 'electron';
import path from 'node:path';
import type { SyncRunResult } from '@obsync/engine';
import { registerIpc } from './ipc';
import { getEngine, getConfigStore } from './engineHost';
import { IntervalScheduler } from './scheduler/IntervalScheduler';
import { querySchtask, unregisterSchtask } from './scheduler/SchtasksRegistrar';
import { logger, initLogFile } from './logger';
import { APP_SLUG, LEGACY_DEFAULT_SCHTASKS_NAME, migrateLegacyUserData } from './migration';

app.setName(APP_SLUG);
app.setAppUserModelId('com.obsync.desktop'); // required for Windows notifications

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let scheduler: IntervalScheduler | null = null;
let quitting = false;

const isSyncOnce = process.argv.includes('--sync-once');
// We register the login item with --hidden; a login launch then starts silently
// in the tray. (macOS also reports wasOpenedAtLogin — checked after ready below.)
const launchedHidden = process.argv.includes('--hidden');

function trayImage(): Electron.NativeImage {
  const candidates = [
    path.join(process.resourcesPath ?? '', 'icon.png'),
    path.join(__dirname, '../../build/icon.png'),
    path.join(__dirname, '../../../build/icon.png'),
  ];
  for (const c of candidates) {
    try {
      const img = nativeImage.createFromPath(c);
      if (!img.isEmpty()) return img;
    } catch {
      /* ignore */
    }
  }
  return nativeImage.createEmpty();
}

function showWindow(): void {
  if (!mainWindow) {
    createWindow();
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function notifyRenderer(channel: string, data: unknown): void {
  mainWindow?.webContents.send(channel, data);
}

function notifyChanges(r: SyncRunResult): void {
  const changed = r.results.filter(
    (x) => x.result === 'created' || x.result === 'updated' || x.result === 'merged' || x.result === 'kept-both',
  ).length;
  const conflicts = r.results.filter((x) => x.openConflict).length;
  if (changed === 0 && conflicts === 0) return;
  if (!Notification.isSupported()) return;
  const parts: string[] = [];
  if (changed) parts.push(`${changed} 个文件已更新`);
  if (conflicts) parts.push(`${conflicts} 个冲突待解决`);
  try {
    new Notification({ title: 'ObSync', body: parts.join('，') }).show();
  } catch (e) {
    logger.warn('notification failed', e);
  }
}

async function runSyncNow(): Promise<void> {
  try {
    const r: SyncRunResult = await getEngine().syncAll();
    notifyRenderer('sync-finished', r);
    notifyChanges(r);
    logger.info(`sync finished: ${JSON.stringify(r.counts)}`);
  } catch (e) {
    logger.error('sync failed', e);
  }
}

async function cleanupLegacyScheduledTask(): Promise<void> {
  if (process.platform !== 'win32') return;
  try {
    if (await querySchtask(LEGACY_DEFAULT_SCHTASKS_NAME)) {
      await unregisterSchtask(LEGACY_DEFAULT_SCHTASKS_NAME);
      logger.info(`removed legacy scheduled task: ${LEGACY_DEFAULT_SCHTASKS_NAME}`);
    }
  } catch (e) {
    logger.warn('legacy scheduled task cleanup failed', e);
  }
}

async function rescheduleResident(): Promise<void> {
  if (!scheduler) return;
  try {
    const s = await getConfigStore().loadSettings();
    if (s.schedule.residentEnabled) scheduler.start(s.schedule.residentIntervalMinutes);
    else scheduler.stop();
  } catch (e) {
    logger.error('reschedule failed', e);
  }
}

function createWindow(hidden = false): void {
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 800,
    minWidth: 920,
    minHeight: 600,
    title: 'ObSync',
    autoHideMenuBar: true,
    show: !hidden, // login-launched (hidden) → stay in tray, no window
    backgroundColor: '#1e1e2e',
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.on('close', (e) => {
    // Minimize to tray instead of quitting, if a tray exists.
    if (tray && !quitting) {
      e.preventDefault();
      mainWindow?.hide();
    }
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  if (process.env.ELECTRON_RENDERER_URL) {
    void mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL);
  } else {
    void mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'));
  }
}

function setupTray(): void {
  try {
    tray = new Tray(trayImage());
    tray.setToolTip('ObSync');
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: '打开主界面', click: () => showWindow() },
        { label: '立即同步', click: () => void runSyncNow() },
        { type: 'separator' },
        {
          label: '退出',
          click: () => {
            quitting = true;
            app.quit();
          },
        },
      ]),
    );
    tray.on('double-click', () => showWindow());
  } catch (e) {
    logger.warn('tray unavailable', e);
    tray = null;
  }
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock && !isSyncOnce) {
  app.quit();
} else {
  app.on('second-instance', () => showWindow());

  app.whenReady().then(async () => {
    try {
      await migrateLegacyUserData(logger);
      const settings = await getConfigStore().loadSettings();
      await getConfigStore().saveSettings(settings);
      await cleanupLegacyScheduledTask();
    } catch (e) {
      logger.error('startup migration failed', e);
    }
    initLogFile();

    // Headless scheduled run: sync once, then exit. No window, no tray.
    if (isSyncOnce) {
      logger.info('running --sync-once');
      try {
        const r = await getEngine().syncAll();
        logger.info(`sync-once finished: ${JSON.stringify(r.counts)}`);
      } catch (e) {
        logger.error('sync-once failed', e);
        process.exitCode = 1;
      } finally {
        app.quit();
      }
      return;
    }

    scheduler = new IntervalScheduler(() => runSyncNow(), logger);
    registerIpc({
      rescheduleResident: () => void rescheduleResident(),
      getMainWindow: () => mainWindow,
    });
    // Compute hidden-start after ready (getLoginItemSettings is OS state).
    const startHidden = launchedHidden || app.getLoginItemSettings().wasOpenedAtLogin;
    createWindow(startHidden);
    setupTray();
    // If we started hidden but no tray is available, there'd be no way to reach
    // the app — fall back to showing the window.
    if (startHidden && !tray) showWindow();
    await rescheduleResident();

    // Check upstream shortly after launch (not only after a full interval),
    // so "open the app → it auto-updates" works as expected.
    try {
      const st = await getConfigStore().loadSettings();
      if (st.schedule.residentEnabled) setTimeout(() => void runSyncNow(), 10_000);
    } catch (e) {
      logger.warn('startup check skipped', e);
    }
  });

  app.on('activate', () => {
    if (mainWindow === null) createWindow();
  });

  app.on('before-quit', () => {
    quitting = true;
    scheduler?.stop();
  });

  app.on('window-all-closed', () => {
    // Keep running in the tray on Windows/Linux; only auto-quit if no tray.
    if (!tray && process.platform !== 'darwin') app.quit();
  });
}

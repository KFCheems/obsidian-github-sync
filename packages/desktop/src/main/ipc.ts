import { ipcMain, dialog, shell, app, BrowserWindow } from 'electron';
import { vaultJoin } from '@obsync/engine';
import { API_METHODS, type ObsyncApi } from '../shared/contract';
import { getEngine, getConfigStore, getDataDir } from './engineHost';
import { SafeStorageSecret, encryptSecret, encryptionAvailable } from './adapters/SafeStorageSecret';
import { registerSchtask, unregisterSchtask, querySchtask } from './scheduler/SchtasksRegistrar';
import { openAtLoginSupported, getOpenAtLogin, setOpenAtLogin as applyOpenAtLogin } from './autostart';
import { LEGACY_DEFAULT_SCHTASKS_NAME } from './migration';

export interface IpcContext {
  rescheduleResident: () => void;
  getMainWindow: () => BrowserWindow | null;
}

export function registerIpc(ctx: IpcContext): void {
  const handlers: ObsyncApi = {
    async getAppInfo() {
      return {
        version: app.getVersion(),
        dataDir: getDataDir(),
        platform: process.platform,
        exePath: app.getPath('exe'),
      };
    },

    getSettings: () => getEngine().getSettings(),
    async saveSettings(s) {
      // Secrets are owned by setGithubToken/setLlmApiKey. Preserve whatever is
      // on disk so a stale renderer snapshot can never wipe a saved token/key.
      const cfg = getConfigStore();
      const cur = await cfg.loadSettings();
      s.github.pat_encrypted = cur.github.pat_encrypted;
      s.github.patStorageMode = cur.github.patStorageMode;
      s.llm.apiKey_encrypted = cur.llm.apiKey_encrypted;
      await cfg.saveSettings(s);
      ctx.rescheduleResident();
    },

    getOverview: () => getEngine().getOverview(),
    addTracked: (input) => getEngine().addTracked(input),
    updateTracked: (id, patch) => getEngine().updateTracked(id, patch),
    removeTracked: (id) => getEngine().removeTracked(id),
    listUnits: (id) => getEngine().listUnits(id),
    parseSource: async (input) => getEngine().parseSource(input),
    listBranches: (owner, repo) => getEngine().listBranches(owner, repo),
    previewUpstream: (owner, repo, p, ref) => getEngine().previewUpstream(owner, repo, p, ref),
    previewFolder: (owner, repo, p, ref, glob) => getEngine().previewFolder(owner, repo, p, ref, glob),

    syncAll: () => getEngine().syncAll(),
    syncEntry: (id) => getEngine().syncEntry(id),

    listVersions: (id) => getEngine().listVersions(id),
    getDiff: (id, from, to) => getEngine().getDiff(id, from, to),
    readVersion: (id, v) => getEngine().readVersion(id, v),
    revert: (id, v) => getEngine().revert(id, v).then(() => {}),
    resolveConflict: (id, content) => getEngine().resolveConflict(id, content),

    async getSecretStatus() {
      const s = await getConfigStore().loadSettings();
      return {
        hasGithubToken: !!s.github.pat_encrypted || s.github.patStorageMode === 'env',
        hasLlmApiKey: !!s.llm.apiKey_encrypted,
        encryptionAvailable: encryptionAvailable(),
      };
    },
    async setGithubToken(token) {
      const cfg = getConfigStore();
      const s = await cfg.loadSettings();
      if (!token) {
        s.github.pat_encrypted = null;
        s.github.patStorageMode = 'none';
      } else {
        const { value, mode } = encryptSecret(token);
        s.github.pat_encrypted = value;
        s.github.patStorageMode = mode;
      }
      await cfg.saveSettings(s);
    },
    async setLlmApiKey(key) {
      const cfg = getConfigStore();
      const s = await cfg.loadSettings();
      s.llm.apiKey_encrypted = key ? encryptSecret(key).value : null;
      await cfg.saveSettings(s);
    },
    async testGithubToken() {
      try {
        const secrets = new SafeStorageSecret(() => getConfigStore().loadSettings());
        const token = await secrets.getGithubToken();
        const headers: Record<string, string> = { 'User-Agent': 'obsync' };
        if (token) headers.Authorization = `Bearer ${token}`;
        const res = await fetch('https://api.github.com/user', { headers });
        if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
        const j = (await res.json()) as { login?: string };
        return { ok: true, login: j.login };
      } catch (e) {
        return { ok: false, error: (e as Error).message };
      }
    },

    async getScheduleStatus() {
      const s = await getConfigStore().loadSettings();
      const supported = process.platform === 'win32';
      const registered = supported
        ? await querySchtask(s.schedule.schtasksName)
        : s.schedule.schtasksRegistered;
      return {
        residentEnabled: s.schedule.residentEnabled,
        residentIntervalMinutes: s.schedule.residentIntervalMinutes,
        openAtLogin: getOpenAtLogin(),
        openAtLoginSupported: openAtLoginSupported(),
        schtasksRegistered: registered,
        schtasksName: s.schedule.schtasksName,
        schtasksFrequency: s.schedule.schtasksFrequency,
        schtasksTime: s.schedule.schtasksTime,
        schtasksModifier: s.schedule.schtasksModifier,
        schtasksSupported: supported,
      };
    },
    async setOpenAtLogin(enabled) {
      if (!openAtLoginSupported()) return { ok: false, message: '当前系统不支持开机自启动' };
      try {
        applyOpenAtLogin(enabled);
        // Mirror the intent into settings (OS stays the source of truth).
        const cfg = getConfigStore();
        const s = await cfg.loadSettings();
        s.schedule.openAtLogin = enabled;
        await cfg.saveSettings(s);
        return { ok: true, message: enabled ? '已开启：登录后静默进托盘后台同步' : '已关闭开机自启动' };
      } catch (e) {
        return { ok: false, message: (e as Error).message };
      }
    },
    async registerSchtask() {
      if (process.platform !== 'win32') return { ok: false, message: '仅 Windows 支持计划任务' };
      const cfg = getConfigStore();
      const s = await cfg.loadSettings();
      try {
        if (s.schedule.schtasksName !== LEGACY_DEFAULT_SCHTASKS_NAME) {
          await unregisterSchtask(LEGACY_DEFAULT_SCHTASKS_NAME).catch(() => {});
        }
        const out = await registerSchtask({
          name: s.schedule.schtasksName,
          exePath: app.getPath('exe'),
          frequency: s.schedule.schtasksFrequency,
          modifier: s.schedule.schtasksModifier,
          time: s.schedule.schtasksTime,
        });
        s.schedule.schtasksRegistered = true;
        await cfg.saveSettings(s);
        return { ok: true, message: out || '已注册计划任务' };
      } catch (e) {
        return { ok: false, message: (e as Error).message };
      }
    },
    async unregisterSchtask() {
      if (process.platform !== 'win32') return { ok: false, message: '仅 Windows 支持计划任务' };
      const cfg = getConfigStore();
      const s = await cfg.loadSettings();
      try {
        const out = await unregisterSchtask(s.schedule.schtasksName);
        s.schedule.schtasksRegistered = false;
        await cfg.saveSettings(s);
        return { ok: true, message: out || '已删除计划任务' };
      } catch (e) {
        return { ok: false, message: (e as Error).message };
      }
    },

    async pickVaultFolder() {
      const win = ctx.getMainWindow();
      const r = win
        ? await dialog.showOpenDialog(win, { properties: ['openDirectory'] })
        : await dialog.showOpenDialog({ properties: ['openDirectory'] });
      if (r.canceled || !r.filePaths[0]) return null;
      return r.filePaths[0];
    },
    async openExternal(url) {
      await shell.openExternal(url);
    },
    async openDataDir() {
      await shell.openPath(getDataDir());
    },
    async openVaultFile(rel) {
      const s = await getConfigStore().loadSettings();
      if (!s.vaultRoot) return;
      try {
        await shell.openPath(vaultJoin(s.vaultRoot, rel));
      } catch {
        /* ignore */
      }
    },
  };

  for (const m of API_METHODS) {
    ipcMain.handle(m, (_e, ...args: unknown[]) =>
      (handlers[m] as (...a: unknown[]) => unknown)(...args),
    );
  }
}

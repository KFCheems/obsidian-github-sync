import { contextBridge, ipcRenderer } from 'electron';
import { API_METHODS } from '../shared/contract';

// Build the invoke-based API from the single source of truth (method names).
const api: Record<string, unknown> = {};
for (const m of API_METHODS) {
  api[m as string] = (...args: unknown[]) => ipcRenderer.invoke(m as string, ...args);
}

// Event subscription (not part of the invoke API).
api.onSyncFinished = (cb: (data: unknown) => void) => {
  const listener = (_e: unknown, data: unknown) => cb(data);
  ipcRenderer.on('sync-finished', listener);
  return () => ipcRenderer.removeListener('sync-finished', listener);
};

contextBridge.exposeInMainWorld('obsync', api);

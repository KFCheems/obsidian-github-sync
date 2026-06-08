import { app } from 'electron';
import { createEngine, ConfigStore, systemClock, type SyncEngine } from '@obsync/engine';
import { ElectronFilesystem } from './adapters/ElectronFilesystem';
import { SafeStorageSecret } from './adapters/SafeStorageSecret';
import { nodeFetch } from './adapters/nodeFetch';
import { logger } from './logger';

let engine: SyncEngine | null = null;
let fs: ElectronFilesystem | null = null;
let config: ConfigStore | null = null;

export function getDataDir(): string {
  return app.getPath('userData');
}

export function getFs(): ElectronFilesystem {
  if (!fs) fs = new ElectronFilesystem();
  return fs;
}

export function getConfigStore(): ConfigStore {
  if (!config) config = new ConfigStore(getFs(), getDataDir());
  return config;
}

export function getEngine(): SyncEngine {
  if (!engine) {
    const secrets = new SafeStorageSecret(() => getConfigStore().loadSettings());
    engine = createEngine({
      fs: getFs(),
      clock: systemClock,
      http: nodeFetch,
      secrets,
      dataDir: getDataDir(),
      logger,
    });
  }
  return engine;
}

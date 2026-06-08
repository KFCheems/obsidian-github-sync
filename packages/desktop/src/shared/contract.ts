import type {
  Settings,
  TrackedFile,
  FileManifest,
  VersionEntry,
  SyncFileResult,
  SyncRunResult,
} from '@obsync/engine';

export interface OverviewRow {
  tracked: TrackedFile;
  manifest: FileManifest | null;
}

export interface SecretStatus {
  hasGithubToken: boolean;
  hasLlmApiKey: boolean;
  encryptionAvailable: boolean;
}

export interface ScheduleStatus {
  residentEnabled: boolean;
  residentIntervalMinutes: number;
  schtasksRegistered: boolean;
  schtasksName: string;
  schtasksFrequency: string;
  schtasksTime: string;
  schtasksModifier: number;
  /** True only on Windows where schtasks exists. */
  schtasksSupported: boolean;
}

export interface AppInfo {
  version: string;
  dataDir: string;
  platform: string;
  exePath: string;
}

export interface UpstreamPreview {
  content: string;
  sha: string;
  size: number;
  commits: Array<{
    sha: string;
    message: string;
    authorName: string | null;
    date: string | null;
    htmlUrl: string;
  }>;
}

export interface DiffResult {
  fromContent: string;
  toContent: string;
  patch: string;
  fromLabel: string;
  toLabel: string;
}

export type AddTrackedInput = Partial<TrackedFile> & {
  source: TrackedFile['source'];
  target: TrackedFile['target'];
};

export type VersionSelector = number | 'current';

/** The full API surface exposed on `window.obsync` (preload → main). */
export interface ObsyncApi {
  getAppInfo(): Promise<AppInfo>;

  getSettings(): Promise<Settings>;
  saveSettings(settings: Settings): Promise<void>;

  getOverview(): Promise<OverviewRow[]>;
  addTracked(input: AddTrackedInput): Promise<TrackedFile>;
  updateTracked(id: string, patch: Partial<TrackedFile>): Promise<TrackedFile>;
  removeTracked(id: string): Promise<void>;

  previewUpstream(owner: string, repo: string, path: string, ref?: string): Promise<UpstreamPreview>;

  syncAll(): Promise<SyncRunResult>;
  syncFile(id: string): Promise<SyncFileResult>;

  listVersions(id: string): Promise<VersionEntry[]>;
  getDiff(id: string, from: VersionSelector, to: VersionSelector): Promise<DiffResult>;
  readVersion(id: string, version: VersionSelector): Promise<{ content: string; label: string }>;
  revert(id: string, version: number): Promise<void>;
  resolveConflict(id: string, content: string): Promise<SyncFileResult>;

  getSecretStatus(): Promise<SecretStatus>;
  setGithubToken(token: string | null): Promise<void>;
  setLlmApiKey(key: string | null): Promise<void>;
  testGithubToken(): Promise<{ ok: boolean; login?: string; error?: string }>;

  getScheduleStatus(): Promise<ScheduleStatus>;
  registerSchtask(): Promise<{ ok: boolean; message: string }>;
  unregisterSchtask(): Promise<{ ok: boolean; message: string }>;

  pickVaultFolder(): Promise<string | null>;
  openExternal(url: string): Promise<void>;
  openDataDir(): Promise<void>;
  openVaultFile(relativePath: string): Promise<void>;
}

/** Channel names = method names. Single source of truth for both sides. */
export const API_METHODS: (keyof ObsyncApi)[] = [
  'getAppInfo',
  'getSettings',
  'saveSettings',
  'getOverview',
  'addTracked',
  'updateTracked',
  'removeTracked',
  'previewUpstream',
  'syncAll',
  'syncFile',
  'listVersions',
  'getDiff',
  'readVersion',
  'revert',
  'resolveConflict',
  'getSecretStatus',
  'setGithubToken',
  'setLlmApiKey',
  'testGithubToken',
  'getScheduleStatus',
  'registerSchtask',
  'unregisterSchtask',
  'pickVaultFolder',
  'openExternal',
  'openDataDir',
  'openVaultFile',
];

import type {
  Settings,
  TrackedFile,
  VersionEntry,
  SyncFileResult,
  SyncRunResult,
  OverviewRow,
  UnitInfo,
  ParsedSource,
  TrackedSourceInput,
  TrackedFilePatch,
} from '@obsync/engine';

export type { OverviewRow, UnitInfo, ParsedSource };

export interface SecretStatus {
  hasGithubToken: boolean;
  hasLlmApiKey: boolean;
  encryptionAvailable: boolean;
}

export interface ScheduleStatus {
  residentEnabled: boolean;
  residentIntervalMinutes: number;
  openAtLogin: boolean;
  openAtLoginSupported: boolean;
  schtasksRegistered: boolean;
  schtasksName: string;
  schtasksFrequency: string;
  schtasksTime: string;
  schtasksModifier: number;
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

export interface FolderPreview {
  files: string[];
  total: number;
  truncated: boolean;
}

export interface BranchInfo {
  branches: string[];
  defaultBranch: string | null;
}

export interface DiffResult {
  fromContent: string;
  toContent: string;
  patch: string;
  fromLabel: string;
  toLabel: string;
}

export type AddTrackedInput = Omit<Partial<TrackedFile>, 'source'> & {
  source: TrackedSourceInput;
  target: TrackedFile['target'];
};

export type VersionSelector = number | 'current';

/** The full API surface exposed on `window.obsync`. */
export interface ObsyncApi {
  getAppInfo(): Promise<AppInfo>;

  getSettings(): Promise<Settings>;
  saveSettings(settings: Settings): Promise<void>;

  getOverview(): Promise<OverviewRow[]>;
  addTracked(input: AddTrackedInput): Promise<TrackedFile>;
  updateTracked(id: string, patch: TrackedFilePatch): Promise<TrackedFile>;
  removeTracked(id: string): Promise<void>;
  listUnits(trackedId: string): Promise<UnitInfo[]>;

  parseSource(input: string): Promise<ParsedSource | null>;
  listBranches(owner: string, repo: string): Promise<BranchInfo>;
  previewUpstream(owner: string, repo: string, path: string, ref?: string): Promise<UpstreamPreview>;
  previewFolder(
    owner: string,
    repo: string,
    path: string,
    ref?: string,
    includeGlob?: string,
  ): Promise<FolderPreview>;

  syncAll(): Promise<SyncRunResult>;
  /** Sync one tracked entry (all its units). Returns one result per unit. */
  syncEntry(trackedId: string): Promise<SyncFileResult[]>;

  listVersions(unitId: string): Promise<VersionEntry[]>;
  getDiff(unitId: string, from: VersionSelector, to: VersionSelector): Promise<DiffResult>;
  readVersion(unitId: string, version: VersionSelector): Promise<{ content: string; label: string }>;
  revert(unitId: string, version: number): Promise<void>;
  resolveConflict(unitId: string, content: string): Promise<SyncFileResult>;

  getSecretStatus(): Promise<SecretStatus>;
  setGithubToken(token: string | null): Promise<void>;
  setLlmApiKey(key: string | null): Promise<void>;
  testGithubToken(): Promise<{ ok: boolean; login?: string; error?: string }>;

  getScheduleStatus(): Promise<ScheduleStatus>;
  setOpenAtLogin(enabled: boolean): Promise<{ ok: boolean; message: string }>;
  registerSchtask(): Promise<{ ok: boolean; message: string }>;
  unregisterSchtask(): Promise<{ ok: boolean; message: string }>;

  pickVaultFolder(): Promise<string | null>;
  openExternal(url: string): Promise<void>;
  openDataDir(): Promise<void>;
  openVaultFile(relativePath: string): Promise<void>;
}

export const API_METHODS: (keyof ObsyncApi)[] = [
  'getAppInfo',
  'getSettings',
  'saveSettings',
  'getOverview',
  'addTracked',
  'updateTracked',
  'removeTracked',
  'listUnits',
  'parseSource',
  'listBranches',
  'previewUpstream',
  'previewFolder',
  'syncAll',
  'syncEntry',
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
  'setOpenAtLogin',
  'registerSchtask',
  'unregisterSchtask',
  'pickVaultFolder',
  'openExternal',
  'openDataDir',
  'openVaultFile',
];

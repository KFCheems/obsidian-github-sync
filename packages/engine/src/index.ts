// Public API surface of @obsync/engine.

// Orchestrator
export {
  SyncEngine,
  createEngine,
  type EngineDeps,
  type OverviewRow,
  type UnitInfo,
} from './sync/SyncEngine.js';
export {
  type SyncFileResult,
  type SyncRunResult,
  tally,
} from './sync/SyncResult.js';

// Ports (implemented by hosts)
export type { Filesystem, FileStat } from './ports/Filesystem.js';
export type { SecretProvider } from './ports/SecretProvider.js';
export { type Clock, systemClock } from './ports/Clock.js';
export { type Logger, nullLogger } from './ports/Logger.js';
export type { FetchLike, HttpInit, HttpResponse } from './ports/Http.js';

// Config / schema (shared contract with the host)
export {
  SettingsSchema,
  WatchConfigSchema,
  ManifestSchema,
  TrackedFileSchema,
  FileManifestSchema,
  VersionEntrySchema,
  MergeModeSchema,
  SummaryPlacementSchema,
  KeepBothModeSchema,
  SourceKindSchema,
  SourceProviderSchema,
  emptyFileManifest,
  DEFAULT_SCHTASKS_NAME,
  LEGACY_DEFAULT_SCHTASKS_NAME,
  MERGE_MODES,
  type Settings,
  type WatchConfig,
  type Manifest,
  type TrackedFile,
  type FileManifest,
  type VersionEntry,
  type VersionKind,
  type MergeMode,
  type SummaryPlacement,
  type KeepBothMode,
  type SourceKind,
  type SourceProvider,
  type TrackedSourceInput,
  type TrackedFilePatch,
} from './config/schema.js';
export { ConfigStore } from './config/ConfigStore.js';

// Pure logic (reusable / testable directly)
export {
  decideMerge,
  type MergeDecision,
  type MergeInputs,
  type SyncResultKind,
} from './merge/mergeStrategies.js';
export { threeWayMerge, type ThreeWayResult } from './merge/threeWayMerge.js';
export {
  hasConflictMarkers,
  countConflictMarkers,
  parseConflicts,
  resolveAll,
  wholeFileConflict,
  type ConflictRegion,
} from './merge/conflictMarkers.js';

// GitHub + LLM building blocks (used by the engine, exported for advanced hosts)
export { GithubClient, GithubError, type GithubCommit, type TreeEntry } from './github/GithubClient.js';
export { parseGithubSource, type ParsedSource } from './util/parseGithubSource.js';
export { globToRegExp, matchGlob } from './util/glob.js';
export { GitReader, type UpstreamFile } from './github/GitReader.js';
export { GitWriter, type PushTarget, type PushResult } from './github/GitWriter.js';
export { HttpLlmClient, type LlmClient, type LlmConfig } from './summarize/Summarizer.js';

// Remote source/sink seam (GitHub is the only implementation today)
export type { RemoteSource, RemoteSink } from './remote/RemoteSource.js';

// Utilities a host might reuse
export {
  vaultJoin,
  siblingUpstreamPath,
  siblingSummaryPath,
  pushBackPath,
  stampFromDate,
} from './util/paths.js';
export { detectEol, hashContent } from './util/text.js';

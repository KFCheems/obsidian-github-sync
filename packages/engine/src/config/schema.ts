import path from 'node:path';

import { z } from 'zod';

/**
 * All persisted JSON shapes live here as zod schemas. Every file is validated
 * on load and carries a `schemaVersion` so older files can be migrated rather
 * than crashing the app. The engine never decrypts secrets — `*_encrypted`
 * fields are opaque to it (the host owns encryption).
 */

export const MERGE_MODES = ['overwrite', 'incremental', 'keepBoth'] as const;
export const MergeModeSchema = z.enum(MERGE_MODES);
export type MergeMode = z.infer<typeof MergeModeSchema>;

export const KeepBothModeSchema = z.enum(['latest', 'timestamped']);
export type KeepBothMode = z.infer<typeof KeepBothModeSchema>;

export const SummaryPlacementSchema = z.enum(['callout', 'frontmatter', 'sibling']);
export type SummaryPlacement = z.infer<typeof SummaryPlacementSchema>;

export const DEFAULT_SCHTASKS_NAME = 'ObSync';
export const LEGACY_DEFAULT_SCHTASKS_NAME = 'ObsidianGithubSync';

// ---------------------------------------------------------------------------
// watch-config.json — the list of tracked files
// ---------------------------------------------------------------------------
export const SourceKindSchema = z.enum(['file', 'dir']);
export type SourceKind = z.infer<typeof SourceKindSchema>;

/** Which remote backend addresses a tracked source. */
export const SourceProviderSchema = z.enum(['github', 'url', 'local']);
export type SourceProvider = z.infer<typeof SourceProviderSchema>;

export const TrackedFileSchema = z
  .object({
    id: z.string().min(1),
    /** "file" = one upstream file; "dir" = a folder (synced to many files). */
    kind: SourceKindSchema.default('file'),
    source: z
      .object({
        provider: SourceProviderSchema.default('github'),
        // GitHub addressing (provider === 'github'):
        owner: z.string().default(''),
        repo: z.string().default(''),
        /** File path, or folder path for kind="dir" ("" = repo root). */
        path: z.string().default(''),
        ref: z.string().min(1).default('main'),
        /** Raw-URL addressing (provider === 'url'): one file's absolute URL. */
        url: z.string().default(''),
        /** Local addressing (provider === 'local'): absolute host path to a file or folder. */
        localRoot: z.string().default(''),
      })
      .superRefine((s, ctx) => {
        if (s.provider === 'github') {
          if (!s.owner) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'github source requires owner', path: ['owner'] });
          if (!s.repo) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'github source requires repo', path: ['repo'] });
        } else if (s.provider === 'url') {
          if (!s.url) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'url source requires url', path: ['url'] });
        } else if (s.provider === 'local') {
          if (!s.localRoot) {
            ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'local source requires localRoot', path: ['localRoot'] });
          } else if (!path.isAbsolute(s.localRoot)) {
            ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'local source requires an absolute localRoot', path: ['localRoot'] });
          }
        }
      }),
    target: z.object({
      /** Vault-relative path (POSIX). For kind="dir" this is the destination folder. */
      relativePath: z.string().min(1),
    }),
    /** Only for kind="dir": which files under the folder to sync. */
    includeGlob: z.string().default('**/*.md'),
    mergeMode: MergeModeSchema.default('keepBoth'),
    keepBothMode: KeepBothModeSchema.default('latest'),
    summarize: z.boolean().default(false),
    pushBack: z.boolean().default(false),
    enabled: z.boolean().default(true),
  })
  .superRefine((tf, ctx) => {
    // url sources are single files only (no tree listing).
    if (tf.source.provider === 'url' && tf.kind !== 'file') {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "url sources must use kind 'file'", path: ['kind'] });
    }
  });
export type TrackedFile = z.infer<typeof TrackedFileSchema>;
/**
 * Input shape for creating/patching a tracked source: all fields optional (the
 * schema fills defaults and validates per provider at parse time). Written out
 * explicitly rather than derived from the zod type, which (being a refined
 * object) does not infer cleanly to an all-optional shape. Lets a host pass just
 * `{owner, repo, path, ref}` (github) or `{provider:'url', url}`.
 */
export interface TrackedSourceInput {
  provider?: SourceProvider;
  owner?: string;
  repo?: string;
  path?: string;
  ref?: string;
  url?: string;
  localRoot?: string;
}
/** Patch shape for `updateTracked`: all fields optional; the source is loosened. */
export type TrackedFilePatch = Partial<Omit<TrackedFile, 'source'>> & {
  source?: TrackedSourceInput;
};

export const WatchConfigSchema = z.object({
  schemaVersion: z.literal(1).default(1),
  tracked: z.array(TrackedFileSchema).default([]),
});
export type WatchConfig = z.infer<typeof WatchConfigSchema>;

// ---------------------------------------------------------------------------
// settings.json
// ---------------------------------------------------------------------------
export const SettingsSchema = z.object({
  schemaVersion: z.literal(1).default(1),
  /** Absolute path to the Obsidian vault folder on the host machine. */
  vaultRoot: z.string().default(''),
  github: z
    .object({
      pat_encrypted: z.string().nullable().default(null),
      patStorageMode: z
        .enum(['safeStorage', 'env', 'plaintext-consented', 'none'])
        .default('none'),
      defaultBranchFallback: z.string().default('main'),
    })
    .default({}),
  pushBack: z
    .object({
      enabled: z.boolean().default(false),
      owner: z.string().default(''),
      repo: z.string().default(''),
      branch: z.string().default('main'),
      /** Subfolder in the private repo to mirror into, e.g. "synced/". */
      pathPrefix: z.string().default(''),
    })
    .default({}),
  llm: z
    .object({
      enabled: z.boolean().default(false),
      baseURL: z.string().default('https://api.openai.com/v1'),
      apiKey_encrypted: z.string().nullable().default(null),
      model: z.string().default('gpt-4o-mini'),
      summaryPlacement: SummaryPlacementSchema.default('callout'),
      maxInputChars: z.number().int().positive().default(24000),
    })
    .default({}),
  schedule: z
    .object({
      residentEnabled: z.boolean().default(true),
      residentIntervalMinutes: z.number().int().positive().default(30),
      /** Launch the app at OS login (host-managed login item; intent mirrored here). */
      openAtLogin: z.boolean().default(false),
      schtasksRegistered: z.boolean().default(false),
      schtasksName: z.string().default(DEFAULT_SCHTASKS_NAME),
      schtasksFrequency: z.enum(['MINUTE', 'HOURLY', 'DAILY', 'ONLOGON']).default('DAILY'),
      schtasksModifier: z.number().int().positive().default(1),
      schtasksTime: z.string().default('08:00'),
    })
    .default({}),
  /** Max version snapshots kept per file (plus the current base). */
  snapshotRetention: z.number().int().positive().default(20),
});
export type Settings = z.infer<typeof SettingsSchema>;

// ---------------------------------------------------------------------------
// manifest.json — per-file sync state
// ---------------------------------------------------------------------------
export const VERSION_KINDS = [
  'upstream',
  'local-edit',
  'merged',
  'resolved',
  'backup',
  'reverted',
  'created',
] as const;
export const VersionKindSchema = z.enum(VERSION_KINDS);
export type VersionKind = z.infer<typeof VersionKindSchema>;

export const VersionEntrySchema = z.object({
  version: z.number().int(),
  ts: z.string(),
  kind: VersionKindSchema,
  /** Snapshot path relative to the data dir. */
  snapshotPath: z.string(),
  upstreamSha: z.string().nullable().default(null),
  note: z.string().optional(),
});
export type VersionEntry = z.infer<typeof VersionEntrySchema>;

export const PushBackInfoSchema = z.object({
  ts: z.string(),
  commitSha: z.string().nullable(),
  ok: z.boolean(),
  error: z.string().optional(),
});

export const FileManifestSchema = z.object({
  /** GitHub blob sha of the upstream file last applied. */
  lastSyncedSha: z.string().nullable().default(null),
  lastSyncedAt: z.string().nullable().default(null),
  /** Last time we checked upstream for this file (even if unchanged). */
  lastCheckedAt: z.string().nullable().default(null),
  /** Snapshot path (relative to data dir) of the last-synced upstream = merge base. */
  baseSnapshotPath: z.string().nullable().default(null),
  lastResult: z.string().default('never'),
  openConflict: z.boolean().default(false),
  nextVersion: z.number().int().default(1),
  versionHistory: z.array(VersionEntrySchema).default([]),
  lastPushBack: PushBackInfoSchema.nullable().default(null),
});
export type FileManifest = z.infer<typeof FileManifestSchema>;

export const ManifestSchema = z.object({
  schemaVersion: z.literal(1).default(1),
  files: z.record(z.string(), FileManifestSchema).default({}),
});
export type Manifest = z.infer<typeof ManifestSchema>;

/** A fresh, valid manifest entry for a not-yet-synced file. */
export function emptyFileManifest(): FileManifest {
  return FileManifestSchema.parse({});
}

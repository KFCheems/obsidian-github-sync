import path from 'node:path';
import { createTwoFilesPatch } from 'diff';

import type { Filesystem } from '../ports/Filesystem.js';
import type { Clock } from '../ports/Clock.js';
import type { Logger } from '../ports/Logger.js';
import type { SecretProvider } from '../ports/SecretProvider.js';
import type { FetchLike } from '../ports/Http.js';
import { nullLogger } from '../ports/Logger.js';

import type { GithubCommit } from '../github/GithubClient.js';
import { makeRemote } from '../remote/GithubRemote.js';
import type { RemoteSource, RemoteSink } from '../remote/RemoteSource.js';

import { decideMerge, type MergeDecision } from '../merge/mergeStrategies.js';
import { hasConflictMarkers } from '../merge/conflictMarkers.js';

import { SnapshotStore } from '../versioning/SnapshotStore.js';
import { ConfigStore } from '../config/ConfigStore.js';
import {
  TrackedFileSchema,
  emptyFileManifest,
  type Settings,
  type TrackedFile,
  type TrackedSourceInput,
  type TrackedFilePatch,
  type FileManifest,
  type Manifest,
  type VersionEntry,
  type VersionKind,
} from '../config/schema.js';

import { HttpLlmClient, type LlmClient } from '../summarize/Summarizer.js';
import { buildSummaryMessages } from '../summarize/promptTemplates.js';
import { applyInlineSummary } from '../summarize/summaryWriter.js';

import {
  vaultJoin,
  siblingUpstreamPath,
  siblingSummaryPath,
  pushBackPath,
  stampFromDate,
} from '../util/paths.js';
import { globToRegExp } from '../util/glob.js';
import { parseGithubSource, type ParsedSource } from '../util/parseGithubSource.js';
import { type SyncFileResult, type SyncRunResult, tally } from './SyncResult.js';

export interface EngineDeps {
  fs: Filesystem;
  clock: Clock;
  http: FetchLike;
  secrets: SecretProvider;
  dataDir: string;
  logger?: Logger;
}

interface Clients {
  source: RemoteSource;
  sink: RemoteSink;
  llm: LlmClient | null;
}

/** One upstream file → one vault file. A file entry yields one; a dir entry many. */
interface Unit {
  unitId: string;
  sourcePath: string;
  targetRelPath: string;
  /** Path within the folder (for dir entries); "" for file entries. */
  subPath: string;
  /** Blob sha known cheaply from the tree (dir entries) — lets us skip unchanged files. */
  knownSha?: string;
}

export interface OverviewRow {
  tracked: TrackedFile;
  /** Per-file manifest (file entries only). */
  manifest: FileManifest | null;
  /** Aggregate stats (dir entries only). */
  dir: {
    fileCount: number;
    conflictCount: number;
    lastSyncedAt: string | null;
    lastCheckedAt: string | null;
    counts: Record<string, number>;
  } | null;
}

export interface UnitInfo {
  unitId: string;
  subPath: string;
  targetRelPath: string;
  manifest: FileManifest | null;
}

/** Join a vault-relative base and a sub-path with forward slashes. */
function joinRel(base: string, rel: string): string {
  const b = base.replace(/\/+$/, '');
  const r = rel.replace(/^\/+/, '');
  return b ? `${b}/${r}` : r;
}

function srcLabel(source: TrackedFile['source'], sourcePath: string, ref: string): string {
  switch (source.provider) {
    case 'url':
      return source.url;
    case 'local':
      return sourcePath ? path.join(source.localRoot, sourcePath) : source.localRoot;
    case 'github':
      return `${source.owner}/${source.repo}/${sourcePath}@${ref}`;
    default: {
      const _exhaustive: never = source.provider;
      throw new Error(`unknown source provider: ${String(_exhaustive)}`);
    }
  }
}

export class SyncEngine {
  private readonly fs: Filesystem;
  private readonly clock: Clock;
  private readonly http: FetchLike;
  private readonly secrets: SecretProvider;
  private readonly logger: Logger;
  private readonly config: ConfigStore;
  private readonly snapshots: SnapshotStore;

  constructor(deps: EngineDeps) {
    this.fs = deps.fs;
    this.clock = deps.clock;
    this.http = deps.http;
    this.secrets = deps.secrets;
    this.logger = deps.logger ?? nullLogger;
    this.config = new ConfigStore(deps.fs, deps.dataDir);
    this.snapshots = new SnapshotStore(deps.fs, deps.dataDir);
  }

  // ----- config passthroughs -----
  getSettings() {
    return this.config.loadSettings();
  }
  saveSettings(s: Settings) {
    return this.config.saveSettings(s);
  }
  getWatchConfig() {
    return this.config.loadWatchConfig();
  }
  getManifest() {
    return this.config.loadManifest();
  }

  async getOverview(): Promise<OverviewRow[]> {
    const watch = await this.config.loadWatchConfig();
    const manifest = await this.config.loadManifest();
    return watch.tracked.map((tracked) => {
      if (tracked.kind !== 'dir') {
        return { tracked, manifest: manifest.files[tracked.id] ?? null, dir: null };
      }
      const prefix = tracked.id + '/';
      const counts: Record<string, number> = {};
      let fileCount = 0;
      let conflictCount = 0;
      let lastSyncedAt: string | null = null;
      let lastCheckedAt: string | null = null;
      for (const [key, fm] of Object.entries(manifest.files)) {
        if (!key.startsWith(prefix)) continue;
        fileCount++;
        counts[fm.lastResult] = (counts[fm.lastResult] ?? 0) + 1;
        if (fm.openConflict) conflictCount++;
        if (fm.lastSyncedAt && (!lastSyncedAt || fm.lastSyncedAt > lastSyncedAt)) {
          lastSyncedAt = fm.lastSyncedAt;
        }
        if (fm.lastCheckedAt && (!lastCheckedAt || fm.lastCheckedAt > lastCheckedAt)) {
          lastCheckedAt = fm.lastCheckedAt;
        }
      }
      return {
        tracked,
        manifest: null,
        dir: { fileCount, conflictCount, lastSyncedAt, lastCheckedAt, counts },
      };
    });
  }

  async addTracked(
    input: Omit<Partial<TrackedFile>, 'source'> & { source: TrackedSourceInput; target: TrackedFile['target'] },
  ): Promise<TrackedFile> {
    const watch = await this.config.loadWatchConfig();
    const tf = TrackedFileSchema.parse({ ...input, id: input.id ?? globalThis.crypto.randomUUID() });
    watch.tracked.push(tf);
    await this.config.saveWatchConfig(watch);
    return tf;
  }

  async updateTracked(id: string, patch: TrackedFilePatch): Promise<TrackedFile> {
    const watch = await this.config.loadWatchConfig();
    const idx = watch.tracked.findIndex((t) => t.id === id);
    if (idx < 0) throw new Error(`no tracked entry with id ${id}`);
    const merged = TrackedFileSchema.parse({ ...watch.tracked[idx], ...patch, id });
    watch.tracked[idx] = merged;
    await this.config.saveWatchConfig(watch);
    return merged;
  }

  async removeTracked(id: string): Promise<void> {
    const watch = await this.config.loadWatchConfig();
    watch.tracked = watch.tracked.filter((t) => t.id !== id);
    await this.config.saveWatchConfig(watch);
    const manifest = await this.config.loadManifest();
    let changed = false;
    for (const key of Object.keys(manifest.files)) {
      if (key === id || key.startsWith(id + '/')) {
        delete manifest.files[key];
        changed = true;
      }
    }
    if (changed) await this.config.saveManifest(manifest);
  }

  // ----- syncing -----
  async syncAll(): Promise<SyncRunResult> {
    const startedAt = this.clock.isoNow();
    const settings = await this.config.loadSettings();
    const watch = await this.config.loadWatchConfig();
    const manifest = await this.config.loadManifest();
    const clients = await this.buildClients(settings);
    const results: SyncFileResult[] = [];

    for (const tf of watch.tracked) {
      if (!tf.enabled) {
        results.push(this.skipped(tf));
        continue;
      }
      const ref = tf.source.ref || settings.github.defaultBranchFallback;
      let units: Unit[];
      try {
        units = await this.expandUnits(tf, ref, clients);
      } catch (e) {
        results.push(this.entryError(tf, ref, (e as Error).message));
        continue;
      }
      for (const unit of units) {
        try {
          results.push(await this.syncUnit(tf, unit, ref, settings, manifest, clients));
        } catch (e) {
          this.logger.error(`sync failed: ${unit.unitId}`, e);
          results.push({
            id: unit.unitId,
            relativePath: unit.targetRelPath,
            source: srcLabel(tf.source, unit.sourcePath, ref),
            result: 'error',
            changed: false,
            openConflict: manifest.files[unit.unitId]?.openConflict ?? false,
            error: (e as Error).message,
          });
        }
      }
    }

    await this.config.saveManifest(manifest);
    return { startedAt, finishedAt: this.clock.isoNow(), results, counts: tally(results) };
  }

  /** Sync a single tracked entry (all of its units). */
  async syncEntry(trackedId: string): Promise<SyncFileResult[]> {
    const settings = await this.config.loadSettings();
    const watch = await this.config.loadWatchConfig();
    const manifest = await this.config.loadManifest();
    const tf = watch.tracked.find((t) => t.id === trackedId);
    if (!tf) throw new Error(`no tracked entry with id ${trackedId}`);
    const ref = tf.source.ref || settings.github.defaultBranchFallback;
    const clients = await this.buildClients(settings);
    const results: SyncFileResult[] = [];
    try {
      const units = await this.expandUnits(tf, ref, clients);
      for (const unit of units) {
        try {
          results.push(await this.syncUnit(tf, unit, ref, settings, manifest, clients));
        } catch (e) {
          results.push({
            id: unit.unitId,
            relativePath: unit.targetRelPath,
            source: srcLabel(tf.source, unit.sourcePath, ref),
            result: 'error',
            changed: false,
            openConflict: false,
            error: (e as Error).message,
          });
        }
      }
    } finally {
      await this.config.saveManifest(manifest);
    }
    return results;
  }

  private skipped(tf: TrackedFile): SyncFileResult {
    return {
      id: tf.id,
      relativePath: tf.target.relativePath,
      source: srcLabel(tf.source, tf.source.path, tf.source.ref),
      result: 'skipped',
      changed: false,
      openConflict: false,
    };
  }

  private entryError(tf: TrackedFile, ref: string, message: string): SyncFileResult {
    return {
      id: tf.id,
      relativePath: tf.target.relativePath,
      source: srcLabel(tf.source, tf.source.path, ref),
      result: 'error',
      changed: false,
      openConflict: false,
      error: message,
    };
  }

  private async expandUnits(tf: TrackedFile, ref: string, clients: Clients): Promise<Unit[]> {
    if (tf.kind !== 'dir') {
      // url sources address by `source.url`, not a repo path; only github needs one.
      if (tf.source.provider === 'github' && !tf.source.path) {
        throw new Error('file entry has no source path');
      }
      return [
        {
          unitId: tf.id,
          sourcePath: tf.source.provider === 'local' ? '' : tf.source.path,
          targetRelPath: tf.target.relativePath,
          subPath: '',
        },
      ];
    }
    const tree = await clients.source.listTree(tf.source, ref);
    if (tree.truncated) {
      this.logger.warn(`tree truncated for ${srcLabel(tf.source, tf.source.path, ref)}; some files may be missed`);
    }
    const base = tf.source.provider === 'local' ? '' : tf.source.path.replace(/\/+$/, '');
    const prefix = base ? base + '/' : '';
    const re = globToRegExp(tf.includeGlob);
    const units: Unit[] = [];
    for (const e of tree.entries) {
      if (e.type !== 'blob') continue;
      if (prefix && !e.path.startsWith(prefix)) continue;
      const rel = prefix ? e.path.slice(prefix.length) : e.path;
      if (!rel || !re.test(rel)) continue;
      units.push({
        unitId: `${tf.id}/${rel}`,
        sourcePath: e.path,
        targetRelPath: joinRel(tf.target.relativePath, rel),
        subPath: rel,
        knownSha: e.sha,
      });
    }
    return units;
  }

  private async buildClients(settings: Settings): Promise<Clients> {
    const token = await this.secrets.getGithubToken();
    const { source, sink } = makeRemote({ fetch: this.http, token, logger: this.logger, fs: this.fs });
    let llm: LlmClient | null = null;
    if (settings.llm.enabled) {
      const key = await this.secrets.getLlmApiKey();
      if (key) {
        llm = new HttpLlmClient(this.http, {
          baseURL: settings.llm.baseURL,
          apiKey: key,
          model: settings.llm.model,
        });
      }
    }
    return { source, sink, llm };
  }

  private async syncUnit(
    tf: TrackedFile,
    unit: Unit,
    ref: string,
    settings: Settings,
    manifest: Manifest,
    clients: Clients,
  ): Promise<SyncFileResult> {
    const source = srcLabel(tf.source, unit.sourcePath, ref);
    if (!settings.vaultRoot) throw new Error('vault root is not configured');
    const targetAbs = vaultJoin(settings.vaultRoot, unit.targetRelPath);

    let fm = manifest.files[unit.unitId];
    if (!fm) {
      fm = emptyFileManifest();
      manifest.files[unit.unitId] = fm;
    }

    // Cheap change detection for folder units: the tree gave us the blob sha
    // without downloading. If it matches what we last applied and the local
    // file is still present, there is nothing to do — skip the download.
    if (
      unit.knownSha &&
      fm.lastSyncedSha &&
      unit.knownSha === fm.lastSyncedSha &&
      fm.baseSnapshotPath &&
      (await this.fs.exists(targetAbs))
    ) {
      fm.lastCheckedAt = this.clock.isoNow();
      fm.lastResult = 'unchanged';
      return {
        id: unit.unitId,
        relativePath: unit.targetRelPath,
        source,
        result: 'unchanged',
        changed: false,
        openConflict: fm.openConflict,
        upstreamSha: unit.knownSha,
      };
    }

    const readPath = tf.source.provider === 'local' ? unit.subPath : unit.sourcePath;
    const upstream = await clients.source.read(tf.source, readPath, ref);
    if (!upstream) {
      fm.lastResult = 'error';
      return {
        id: unit.unitId,
        relativePath: unit.targetRelPath,
        source,
        result: 'error',
        changed: false,
        openConflict: fm.openConflict,
        error: `upstream file not found: ${source}`,
      };
    }
    fm.lastCheckedAt = this.clock.isoNow();

    const ours = (await this.fs.exists(targetAbs)) ? await this.fs.readFile(targetAbs) : null;
    const base = await this.snapshots.readIfExists(fm.baseSnapshotPath);
    const decision = decideMerge(tf.mergeMode, { ours, base, theirs: upstream.content });

    let changed = false;
    let message: string | undefined;

    if (decision.writeTarget !== null && ours !== null && decision.writeTarget !== ours) {
      await this.snapshot(unit.unitId, fm, 'backup', ours, null, settings.snapshotRetention);
    }
    if (decision.writeTarget !== null) {
      await this.fs.writeFileAtomic(targetAbs, decision.writeTarget);
      changed = true;
    }

    let siblingAbs: string | null = null;
    if (decision.writeSibling !== null) {
      siblingAbs = siblingUpstreamPath(targetAbs, tf.keepBothMode, stampFromDate(this.clock.now()));
      await this.fs.writeFileAtomic(siblingAbs, decision.writeSibling);
      changed = true;
      message = `upstream copy → ${path.basename(siblingAbs)}`;
    }

    if (decision.advanceBase) {
      const snapRel = await this.snapshot(
        unit.unitId,
        fm,
        'upstream',
        upstream.content,
        upstream.sha,
        settings.snapshotRetention,
      );
      fm.baseSnapshotPath = snapRel;
      fm.lastSyncedSha = upstream.sha;
      fm.lastSyncedAt = this.clock.isoNow();
    }

    let summary: SyncFileResult['summary'];
    if (tf.summarize && settings.llm.enabled && decision.result !== 'conflict' && changed) {
      summary = await this.trySummarize(
        unit,
        settings,
        targetAbs,
        siblingAbs,
        decision,
        upstream.content,
        base,
        clients.llm,
      );
    }

    let pushBack: SyncFileResult['pushBack'];
    const pushable =
      decision.result === 'created' || decision.result === 'updated' || decision.result === 'merged';
    if (tf.pushBack && settings.pushBack.enabled && pushable && decision.writeTarget !== null) {
      pushBack = await this.tryPushBack(unit, settings, targetAbs, clients.sink, fm);
    }

    fm.lastResult = decision.result;
    fm.openConflict = decision.openConflict;

    return {
      id: unit.unitId,
      relativePath: unit.targetRelPath,
      source,
      result: decision.result,
      upstreamSha: upstream.sha,
      changed,
      openConflict: decision.openConflict,
      summary,
      pushBack,
      message,
    };
  }

  private async snapshot(
    unitId: string,
    fm: FileManifest,
    kind: VersionKind,
    content: string,
    upstreamSha: string | null,
    retention: number,
  ): Promise<string> {
    const version = fm.nextVersion;
    fm.nextVersion = version + 1;
    const rel = await this.snapshots.write(unitId, version, kind, content);
    fm.versionHistory.push({ version, ts: this.clock.isoNow(), kind, snapshotPath: rel, upstreamSha });
    await this.prune(fm, retention);
    return rel;
  }

  private async prune(fm: FileManifest, retention: number): Promise<void> {
    if (fm.versionHistory.length <= retention) return;
    const overflow = fm.versionHistory.length - retention;
    const drop = fm.versionHistory.slice(0, overflow);
    const keep = fm.versionHistory.slice(overflow);
    for (const d of drop) {
      if (d.snapshotPath === fm.baseSnapshotPath) {
        keep.unshift(d);
        continue;
      }
      try {
        await this.snapshots.remove(d.snapshotPath);
      } catch {
        /* ignore */
      }
    }
    fm.versionHistory = keep;
  }

  private async trySummarize(
    unit: Unit,
    settings: Settings,
    targetAbs: string,
    siblingAbs: string | null,
    decision: MergeDecision,
    upstreamContent: string,
    base: string | null,
    llm: LlmClient | null,
  ): Promise<{ ok: boolean; error?: string }> {
    try {
      if (!llm) return { ok: false, error: 'LLM not configured (no API key)' };
      const filename = path.basename(targetAbs);
      const isFull = base === null;
      const changeText = isFull
        ? upstreamContent.slice(0, settings.llm.maxInputChars)
        : createTwoFilesPatch(filename, filename, base, upstreamContent, 'previous', 'current').slice(
            0,
            settings.llm.maxInputChars,
          );
      const summaryText = await llm.complete(buildSummaryMessages(filename, changeText, isFull));
      const dateStr = this.clock.isoNow().slice(0, 10);
      const placement = settings.llm.summaryPlacement;

      if (placement === 'sibling') {
        await this.fs.writeFileAtomic(
          siblingSummaryPath(targetAbs),
          `# Summary — ${filename}\n\n_Synced ${dateStr}_\n\n${summaryText}\n`,
        );
        return { ok: true };
      }
      const fileToEdit = decision.writeTarget !== null ? targetAbs : siblingAbs;
      if (fileToEdit && (await this.fs.exists(fileToEdit))) {
        const current = await this.fs.readFile(fileToEdit);
        await this.fs.writeFileAtomic(fileToEdit, applyInlineSummary(current, summaryText, placement, dateStr));
      }
      return { ok: true };
    } catch (e) {
      this.logger.warn(`summary failed for ${unit.unitId}`, e);
      return { ok: false, error: (e as Error).message };
    }
  }

  private async tryPushBack(
    unit: Unit,
    settings: Settings,
    targetAbs: string,
    sink: RemoteSink,
    fm: FileManifest,
  ): Promise<{ ok: boolean; commitSha?: string | null; error?: string }> {
    try {
      const content = await this.fs.readFile(targetAbs);
      const remotePath = pushBackPath(settings.pushBack.pathPrefix, unit.targetRelPath);
      const message = `sync: ${unit.targetRelPath}`;
      const r = await sink.push(
        {
          owner: settings.pushBack.owner,
          repo: settings.pushBack.repo,
          path: remotePath,
          branch: settings.pushBack.branch,
        },
        content,
        message,
      );
      fm.lastPushBack = { ts: this.clock.isoNow(), commitSha: r.commitSha, ok: true };
      return { ok: true, commitSha: r.commitSha };
    } catch (e) {
      const error = (e as Error).message;
      fm.lastPushBack = { ts: this.clock.isoNow(), commitSha: null, ok: false, error };
      this.logger.warn(`push-back failed for ${unit.unitId}`, e);
      return { ok: false, error };
    }
  }

  // ----- units / versions / conflicts -----
  private async resolveUnit(
    unitId: string,
  ): Promise<{ tf: TrackedFile; sourcePath: string; targetRelPath: string; subPath: string }> {
    const watch = await this.config.loadWatchConfig();
    const exact = watch.tracked.find((t) => t.id === unitId);
    if (exact) {
      return {
        tf: exact,
        sourcePath: exact.source.provider === 'local' ? '' : exact.source.path,
        targetRelPath: exact.target.relativePath,
        subPath: '',
      };
    }
    const owner = watch.tracked.find((t) => unitId.startsWith(t.id + '/'));
    if (!owner) throw new Error(`no tracked unit ${unitId}`);
    const subPath = unitId.slice(owner.id.length + 1);
    return {
      tf: owner,
      sourcePath: owner.source.provider === 'local' ? subPath : joinRel(owner.source.path, subPath),
      targetRelPath: joinRel(owner.target.relativePath, subPath),
      subPath,
    };
  }

  async listUnits(trackedId: string): Promise<UnitInfo[]> {
    const watch = await this.config.loadWatchConfig();
    const manifest = await this.config.loadManifest();
    const tf = watch.tracked.find((t) => t.id === trackedId);
    if (!tf) throw new Error(`no tracked entry with id ${trackedId}`);
    if (tf.kind !== 'dir') {
      return [
        {
          unitId: tf.id,
          subPath: '',
          targetRelPath: tf.target.relativePath,
          manifest: manifest.files[tf.id] ?? null,
        },
      ];
    }
    const prefix = tf.id + '/';
    const out: UnitInfo[] = [];
    for (const [key, fm] of Object.entries(manifest.files)) {
      if (!key.startsWith(prefix)) continue;
      const subPath = key.slice(prefix.length);
      out.push({ unitId: key, subPath, targetRelPath: joinRel(tf.target.relativePath, subPath), manifest: fm });
    }
    out.sort((a, b) => a.subPath.localeCompare(b.subPath));
    return out;
  }

  async resolveConflict(unitId: string, resolvedContent: string): Promise<SyncFileResult> {
    if (hasConflictMarkers(resolvedContent)) {
      throw new Error('resolved content still contains conflict markers');
    }
    const settings = await this.config.loadSettings();
    const manifest = await this.config.loadManifest();
    const u = await this.resolveUnit(unitId);
    const ref = u.tf.source.ref || settings.github.defaultBranchFallback;
    let fm = manifest.files[unitId];
    if (!fm) {
      fm = emptyFileManifest();
      manifest.files[unitId] = fm;
    }

    const targetAbs = vaultJoin(settings.vaultRoot, u.targetRelPath);
    if (await this.fs.exists(targetAbs)) {
      await this.snapshot(unitId, fm, 'backup', await this.fs.readFile(targetAbs), null, settings.snapshotRetention);
    }
    await this.fs.writeFileAtomic(targetAbs, resolvedContent);

    const clients = await this.buildClients(settings);
    const upstream = await clients.source.read(u.tf.source, u.tf.source.provider === 'local' ? u.subPath : u.sourcePath, ref);
    if (upstream) {
      const snapRel = await this.snapshot(unitId, fm, 'upstream', upstream.content, upstream.sha, settings.snapshotRetention);
      fm.baseSnapshotPath = snapRel;
      fm.lastSyncedSha = upstream.sha;
      fm.lastSyncedAt = this.clock.isoNow();
    }
    await this.snapshot(unitId, fm, 'resolved', resolvedContent, upstream?.sha ?? null, settings.snapshotRetention);
    fm.openConflict = false;
    fm.lastResult = 'merged';
    await this.config.saveManifest(manifest);

    return {
      id: unitId,
      relativePath: u.targetRelPath,
      source: srcLabel(u.tf.source, u.sourcePath, ref),
      result: 'merged',
      upstreamSha: upstream?.sha,
      changed: true,
      openConflict: false,
    };
  }

  async listVersions(unitId: string): Promise<VersionEntry[]> {
    const manifest = await this.config.loadManifest();
    return manifest.files[unitId]?.versionHistory ?? [];
  }

  async readVersion(unitId: string, version: number | 'current'): Promise<{ content: string; label: string }> {
    if (version === 'current') {
      const settings = await this.config.loadSettings();
      const u = await this.resolveUnit(unitId);
      const abs = vaultJoin(settings.vaultRoot, u.targetRelPath);
      const content = (await this.fs.exists(abs)) ? await this.fs.readFile(abs) : '';
      return { content, label: 'current (vault)' };
    }
    const manifest = await this.config.loadManifest();
    const entry = manifest.files[unitId]?.versionHistory.find((v) => v.version === version);
    if (!entry) throw new Error(`no version ${version} for ${unitId}`);
    return { content: await this.snapshots.read(entry.snapshotPath), label: `v${entry.version} ${entry.kind}` };
  }

  async getDiff(
    unitId: string,
    from: number | 'current',
    to: number | 'current',
  ): Promise<{ fromContent: string; toContent: string; patch: string; fromLabel: string; toLabel: string }> {
    const f = await this.readVersion(unitId, from);
    const t = await this.readVersion(unitId, to);
    const patch = createTwoFilesPatch(f.label, t.label, f.content, t.content, f.label, t.label);
    return { fromContent: f.content, toContent: t.content, patch, fromLabel: f.label, toLabel: t.label };
  }

  async revert(unitId: string, version: number): Promise<string> {
    const settings = await this.config.loadSettings();
    const manifest = await this.config.loadManifest();
    const u = await this.resolveUnit(unitId);
    let fm = manifest.files[unitId];
    if (!fm) {
      fm = emptyFileManifest();
      manifest.files[unitId] = fm;
    }
    const entry = fm.versionHistory.find((v) => v.version === version);
    if (!entry) throw new Error(`no version ${version} for ${unitId}`);
    const content = await this.snapshots.read(entry.snapshotPath);
    const abs = vaultJoin(settings.vaultRoot, u.targetRelPath);
    if (await this.fs.exists(abs)) {
      await this.snapshot(unitId, fm, 'backup', await this.fs.readFile(abs), null, settings.snapshotRetention);
    }
    await this.fs.writeFileAtomic(abs, content);
    await this.snapshot(unitId, fm, 'reverted', content, entry.upstreamSha, settings.snapshotRetention);
    await this.config.saveManifest(manifest);
    return content;
  }

  // ----- "add entry" helpers -----
  parseSource(input: string): ParsedSource | null {
    return parseGithubSource(input);
  }

  async listBranches(
    owner: string,
    repo: string,
  ): Promise<{ branches: string[]; defaultBranch: string | null }> {
    const settings = await this.config.loadSettings();
    const clients = await this.buildClients(settings);
    const [branches, info] = await Promise.all([
      clients.source.listBranches(owner, repo),
      clients.source.getRepoInfo(owner, repo).catch(() => null),
    ]);
    return { branches, defaultBranch: info?.defaultBranch ?? null };
  }

  async previewUpstream(
    owner: string,
    repo: string,
    p: string,
    ref?: string,
  ): Promise<{ content: string; sha: string; size: number; commits: GithubCommit[] }> {
    const settings = await this.config.loadSettings();
    const clients = await this.buildClients(settings);
    const effRef = ref || settings.github.defaultBranchFallback;
    const file = await clients.source.read(
      { provider: 'github', owner, repo, path: p, ref: effRef, url: '', localRoot: '' },
      p,
      effRef,
    );
    if (!file) throw new Error(`upstream file not found: ${owner}/${repo}/${p}@${effRef}`);
    let commits: GithubCommit[] = [];
    try {
      commits = await clients.source.listCommits(owner, repo, p, effRef, 5);
    } catch (e) {
      this.logger.warn('listCommits failed (non-fatal)', e);
    }
    return { content: file.content, sha: file.sha, size: file.size, commits };
  }

  async previewFolder(
    owner: string,
    repo: string,
    p: string,
    ref?: string,
    includeGlob = '**/*.md',
  ): Promise<{ files: string[]; total: number; truncated: boolean }> {
    const settings = await this.config.loadSettings();
    const clients = await this.buildClients(settings);
    const effRef = ref || settings.github.defaultBranchFallback;
    const tree = await clients.source.listTree(
      { provider: 'github', owner, repo, path: p, ref: effRef, url: '', localRoot: '' },
      effRef,
    );
    const base = p.replace(/\/+$/, '');
    const prefix = base ? base + '/' : '';
    const re = globToRegExp(includeGlob);
    const files: string[] = [];
    for (const e of tree.entries) {
      if (e.type !== 'blob') continue;
      if (prefix && !e.path.startsWith(prefix)) continue;
      const rel = prefix ? e.path.slice(prefix.length) : e.path;
      if (!rel || !re.test(rel)) continue;
      files.push(e.path);
    }
    return { files, total: files.length, truncated: tree.truncated };
  }
}

export function createEngine(deps: EngineDeps): SyncEngine {
  return new SyncEngine(deps);
}

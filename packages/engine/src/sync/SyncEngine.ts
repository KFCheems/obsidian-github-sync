import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { createTwoFilesPatch } from 'diff';

import type { Filesystem } from '../ports/Filesystem.js';
import type { Clock } from '../ports/Clock.js';
import type { Logger } from '../ports/Logger.js';
import type { SecretProvider } from '../ports/SecretProvider.js';
import type { FetchLike } from '../ports/Http.js';
import { nullLogger } from '../ports/Logger.js';

import { GithubClient, type GithubCommit } from '../github/GithubClient.js';
import { GitReader } from '../github/GitReader.js';
import { GitWriter } from '../github/GitWriter.js';

import { decideMerge, type MergeDecision } from '../merge/mergeStrategies.js';
import { hasConflictMarkers } from '../merge/conflictMarkers.js';

import { SnapshotStore } from '../versioning/SnapshotStore.js';
import { ConfigStore } from '../config/ConfigStore.js';
import {
  TrackedFileSchema,
  emptyFileManifest,
  type Settings,
  type TrackedFile,
  type FileManifest,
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
import {
  type SyncFileResult,
  type SyncRunResult,
  tally,
} from './SyncResult.js';

export interface EngineDeps {
  fs: Filesystem;
  clock: Clock;
  http: FetchLike;
  secrets: SecretProvider;
  /** Directory holding settings.json, watch-config.json, manifest.json, snapshots/. */
  dataDir: string;
  logger?: Logger;
}

interface Clients {
  reader: GitReader;
  writer: GitWriter;
  gh: GithubClient;
  llm: LlmClient | null;
}

function srcLabel(tf: TrackedFile): string {
  return `${tf.source.owner}/${tf.source.repo}/${tf.source.path}@${tf.source.ref}`;
}

/**
 * The orchestrator. For each tracked file it pulls upstream, decides an action
 * via the pure merge strategy, snapshots, writes, optionally summarizes and
 * pushes back, and updates the manifest. All IO goes through injected ports, so
 * the whole thing is unit-testable headlessly.
 */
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

  // ----- config passthroughs (used by the UI / CLI) -----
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

  /** Tracked + per-file manifest summary, for the main table. */
  async getOverview(): Promise<
    Array<{ tracked: TrackedFile; manifest: FileManifest | null }>
  > {
    const watch = await this.config.loadWatchConfig();
    const manifest = await this.config.loadManifest();
    return watch.tracked.map((tracked) => ({
      tracked,
      manifest: manifest.files[tracked.id] ?? null,
    }));
  }

  async addTracked(input: Partial<TrackedFile> & {
    source: TrackedFile['source'];
    target: TrackedFile['target'];
  }): Promise<TrackedFile> {
    const watch = await this.config.loadWatchConfig();
    const tf = TrackedFileSchema.parse({ ...input, id: input.id ?? randomUUID() });
    watch.tracked.push(tf);
    await this.config.saveWatchConfig(watch);
    return tf;
  }

  async updateTracked(id: string, patch: Partial<TrackedFile>): Promise<TrackedFile> {
    const watch = await this.config.loadWatchConfig();
    const idx = watch.tracked.findIndex((t) => t.id === id);
    if (idx < 0) throw new Error(`no tracked file with id ${id}`);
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
    if (manifest.files[id]) {
      delete manifest.files[id];
      await this.config.saveManifest(manifest);
    }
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
        results.push({
          id: tf.id,
          relativePath: tf.target.relativePath,
          source: srcLabel(tf),
          result: 'skipped',
          changed: false,
          openConflict: false,
        });
        continue;
      }
      try {
        results.push(await this.syncOne(tf, settings, manifest, clients));
      } catch (e) {
        const msg = (e as Error).message;
        this.logger.error(`sync failed: ${tf.id}`, e);
        const fm = manifest.files[tf.id];
        if (fm) fm.lastResult = 'error';
        results.push({
          id: tf.id,
          relativePath: tf.target.relativePath,
          source: srcLabel(tf),
          result: 'error',
          changed: false,
          openConflict: fm?.openConflict ?? false,
          error: msg,
        });
      }
    }

    await this.config.saveManifest(manifest);
    return { startedAt, finishedAt: this.clock.isoNow(), results, counts: tally(results) };
  }

  async syncFile(id: string): Promise<SyncFileResult> {
    const settings = await this.config.loadSettings();
    const watch = await this.config.loadWatchConfig();
    const manifest = await this.config.loadManifest();
    const tf = watch.tracked.find((t) => t.id === id);
    if (!tf) throw new Error(`no tracked file with id ${id}`);
    const clients = await this.buildClients(settings);
    try {
      const res = await this.syncOne(tf, settings, manifest, clients);
      await this.config.saveManifest(manifest);
      return res;
    } catch (e) {
      await this.config.saveManifest(manifest);
      throw e;
    }
  }

  private async buildClients(settings: Settings): Promise<Clients> {
    const token = await this.secrets.getGithubToken();
    const gh = new GithubClient({ fetch: this.http, token, logger: this.logger });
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
    return { reader: new GitReader(gh), writer: new GitWriter(gh), gh, llm };
  }

  private async syncOne(
    tf: TrackedFile,
    settings: Settings,
    manifest: { files: Record<string, FileManifest> },
    clients: Clients,
  ): Promise<SyncFileResult> {
    const src = srcLabel(tf);
    const rel = tf.target.relativePath;
    if (!settings.vaultRoot) throw new Error('vault root is not configured');
    const targetAbs = vaultJoin(settings.vaultRoot, rel);

    let fm = manifest.files[tf.id];
    if (!fm) {
      fm = emptyFileManifest();
      manifest.files[tf.id] = fm;
    }

    const ref = tf.source.ref || settings.github.defaultBranchFallback;
    const upstream = await clients.reader.read(tf.source.owner, tf.source.repo, tf.source.path, ref);
    if (!upstream) {
      fm.lastResult = 'error';
      return {
        id: tf.id,
        relativePath: rel,
        source: src,
        result: 'error',
        changed: false,
        openConflict: fm.openConflict,
        error: `upstream file not found: ${tf.source.path}@${ref}`,
      };
    }

    const ours = (await this.fs.exists(targetAbs)) ? await this.fs.readFile(targetAbs) : null;
    const base = await this.snapshots.readIfExists(fm.baseSnapshotPath);
    const decision = decideMerge(tf.mergeMode, { ours, base, theirs: upstream.content });

    let changed = false;
    let message: string | undefined;

    // Back up the current vault file before overwriting/merging it.
    if (decision.writeTarget !== null && ours !== null && decision.writeTarget !== ours) {
      await this.snapshot(tf.id, fm, 'backup', ours, null, settings.snapshotRetention);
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
        tf.id,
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
        tf,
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
      decision.result === 'created' ||
      decision.result === 'updated' ||
      decision.result === 'merged';
    if (tf.pushBack && settings.pushBack.enabled && pushable && decision.writeTarget !== null) {
      pushBack = await this.tryPushBack(tf, settings, targetAbs, clients.writer, fm);
    }

    fm.lastResult = decision.result;
    fm.openConflict = decision.openConflict;

    return {
      id: tf.id,
      relativePath: rel,
      source: src,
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
    fileId: string,
    fm: FileManifest,
    kind: VersionKind,
    content: string,
    upstreamSha: string | null,
    retention: number,
  ): Promise<string> {
    const version = fm.nextVersion;
    fm.nextVersion = version + 1;
    const rel = await this.snapshots.write(fileId, version, kind, content);
    fm.versionHistory.push({
      version,
      ts: this.clock.isoNow(),
      kind,
      snapshotPath: rel,
      upstreamSha,
    });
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
        keep.unshift(d); // never delete the active merge base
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
    tf: TrackedFile,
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
        const sumPath = siblingSummaryPath(targetAbs);
        await this.fs.writeFileAtomic(
          sumPath,
          `# Summary — ${filename}\n\n_Synced ${dateStr}_\n\n${summaryText}\n`,
        );
        return { ok: true };
      }

      // callout / frontmatter: edit the note. For keep-both leave the user's
      // file untouched and annotate the .upstream copy instead.
      const fileToEdit = decision.writeTarget !== null ? targetAbs : siblingAbs;
      if (fileToEdit && (await this.fs.exists(fileToEdit))) {
        const current = await this.fs.readFile(fileToEdit);
        await this.fs.writeFileAtomic(
          fileToEdit,
          applyInlineSummary(current, summaryText, placement, dateStr),
        );
      }
      return { ok: true };
    } catch (e) {
      this.logger.warn(`summary failed for ${tf.id}`, e);
      return { ok: false, error: (e as Error).message };
    }
  }

  private async tryPushBack(
    tf: TrackedFile,
    settings: Settings,
    targetAbs: string,
    writer: GitWriter,
    fm: FileManifest,
  ): Promise<{ ok: boolean; commitSha?: string | null; error?: string }> {
    try {
      const content = await this.fs.readFile(targetAbs); // post-summary content
      const remotePath = pushBackPath(settings.pushBack.pathPrefix, tf.target.relativePath);
      const message = `sync: ${tf.target.relativePath} ← ${tf.source.owner}/${tf.source.repo}`;
      const r = await writer.push(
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
      this.logger.warn(`push-back failed for ${tf.id}`, e);
      return { ok: false, error };
    }
  }

  // ----- conflict resolution / versions / revert -----
  async resolveConflict(id: string, resolvedContent: string): Promise<SyncFileResult> {
    if (hasConflictMarkers(resolvedContent)) {
      throw new Error('resolved content still contains conflict markers');
    }
    const settings = await this.config.loadSettings();
    const watch = await this.config.loadWatchConfig();
    const manifest = await this.config.loadManifest();
    const tf = watch.tracked.find((t) => t.id === id);
    if (!tf) throw new Error(`no tracked file with id ${id}`);
    let fm = manifest.files[id];
    if (!fm) {
      fm = emptyFileManifest();
      manifest.files[id] = fm;
    }

    const targetAbs = vaultJoin(settings.vaultRoot, tf.target.relativePath);
    if (await this.fs.exists(targetAbs)) {
      const cur = await this.fs.readFile(targetAbs);
      await this.snapshot(id, fm, 'backup', cur, null, settings.snapshotRetention);
    }
    await this.fs.writeFileAtomic(targetAbs, resolvedContent);

    // Advance base to the upstream we are reconciling against.
    const clients = await this.buildClients(settings);
    const ref = tf.source.ref || settings.github.defaultBranchFallback;
    const upstream = await clients.reader.read(
      tf.source.owner,
      tf.source.repo,
      tf.source.path,
      ref,
    );
    if (upstream) {
      const snapRel = await this.snapshot(
        id,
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
    await this.snapshot(id, fm, 'resolved', resolvedContent, upstream?.sha ?? null, settings.snapshotRetention);
    fm.openConflict = false;
    fm.lastResult = 'merged';
    await this.config.saveManifest(manifest);

    return {
      id,
      relativePath: tf.target.relativePath,
      source: srcLabel(tf),
      result: 'merged',
      upstreamSha: upstream?.sha,
      changed: true,
      openConflict: false,
    };
  }

  async listVersions(id: string): Promise<VersionEntry[]> {
    const manifest = await this.config.loadManifest();
    return manifest.files[id]?.versionHistory ?? [];
  }

  async readVersion(id: string, version: number | 'current'): Promise<{ content: string; label: string }> {
    const settings = await this.config.loadSettings();
    const watch = await this.config.loadWatchConfig();
    const manifest = await this.config.loadManifest();
    if (version === 'current') {
      const tf = watch.tracked.find((t) => t.id === id);
      if (!tf) throw new Error(`no tracked file with id ${id}`);
      const abs = vaultJoin(settings.vaultRoot, tf.target.relativePath);
      const content = (await this.fs.exists(abs)) ? await this.fs.readFile(abs) : '';
      return { content, label: 'current (vault)' };
    }
    const entry = manifest.files[id]?.versionHistory.find((v) => v.version === version);
    if (!entry) throw new Error(`no version ${version} for ${id}`);
    return { content: await this.snapshots.read(entry.snapshotPath), label: `v${entry.version} ${entry.kind}` };
  }

  async getDiff(
    id: string,
    from: number | 'current',
    to: number | 'current',
  ): Promise<{ fromContent: string; toContent: string; patch: string; fromLabel: string; toLabel: string }> {
    const f = await this.readVersion(id, from);
    const t = await this.readVersion(id, to);
    const patch = createTwoFilesPatch(f.label, t.label, f.content, t.content, f.label, t.label);
    return { fromContent: f.content, toContent: t.content, patch, fromLabel: f.label, toLabel: t.label };
  }

  async revert(id: string, version: number): Promise<string> {
    const settings = await this.config.loadSettings();
    const watch = await this.config.loadWatchConfig();
    const manifest = await this.config.loadManifest();
    const tf = watch.tracked.find((t) => t.id === id);
    if (!tf) throw new Error(`no tracked file with id ${id}`);
    let fm = manifest.files[id];
    if (!fm) {
      fm = emptyFileManifest();
      manifest.files[id] = fm;
    }
    const entry = fm.versionHistory.find((v) => v.version === version);
    if (!entry) throw new Error(`no version ${version} for ${id}`);
    const content = await this.snapshots.read(entry.snapshotPath);
    const abs = vaultJoin(settings.vaultRoot, tf.target.relativePath);
    if (await this.fs.exists(abs)) {
      const cur = await this.fs.readFile(abs);
      await this.snapshot(id, fm, 'backup', cur, null, settings.snapshotRetention);
    }
    await this.fs.writeFileAtomic(abs, content);
    await this.snapshot(id, fm, 'reverted', content, entry.upstreamSha, settings.snapshotRetention);
    await this.config.saveManifest(manifest);
    return content;
  }

  // ----- helpers for the "add file" UI -----
  async previewUpstream(
    owner: string,
    repo: string,
    p: string,
    ref?: string,
  ): Promise<{ content: string; sha: string; size: number; commits: GithubCommit[] }> {
    const settings = await this.config.loadSettings();
    const clients = await this.buildClients(settings);
    const effRef = ref || settings.github.defaultBranchFallback;
    const file = await clients.reader.read(owner, repo, p, effRef);
    if (!file) throw new Error(`upstream file not found: ${owner}/${repo}/${p}@${effRef}`);
    let commits: GithubCommit[] = [];
    try {
      commits = await clients.gh.listCommits(owner, repo, p, effRef, 5);
    } catch (e) {
      this.logger.warn('listCommits failed (non-fatal)', e);
    }
    return { content: file.content, sha: file.sha, size: file.size, commits };
  }
}

export function createEngine(deps: EngineDeps): SyncEngine {
  return new SyncEngine(deps);
}

import path from 'node:path';
import type { Filesystem } from '../ports/Filesystem.js';
import {
  SettingsSchema,
  WatchConfigSchema,
  ManifestSchema,
  DEFAULT_SCHTASKS_NAME,
  LEGACY_DEFAULT_SCHTASKS_NAME,
  type Settings,
  type WatchConfig,
  type Manifest,
} from './schema.js';

/**
 * Loads/saves the three JSON state files (settings, watch-config, manifest).
 * Every load validates with zod and fills defaults; missing files yield a valid
 * default object. Writes are atomic (delegated to the Filesystem port).
 */
export class ConfigStore {
  constructor(
    private readonly fs: Filesystem,
    private readonly dataDir: string,
  ) {}

  private file(name: string): string {
    return path.join(this.dataDir, name);
  }

  private async loadRaw(name: string): Promise<unknown | null> {
    const p = this.file(name);
    if (!(await this.fs.exists(p))) return null;
    const raw = await this.fs.readFile(p);
    try {
      return JSON.parse(raw) as unknown;
    } catch (e) {
      throw new Error(`corrupt JSON in ${name}: ${(e as Error).message}`);
    }
  }

  private normalizeSettings(s: Settings): Settings {
    if (s.schedule.schtasksName === LEGACY_DEFAULT_SCHTASKS_NAME) {
      s.schedule.schtasksName = DEFAULT_SCHTASKS_NAME;
    }
    return s;
  }

  async loadSettings(): Promise<Settings> {
    return this.normalizeSettings(SettingsSchema.parse((await this.loadRaw('settings.json')) ?? {}));
  }

  async saveSettings(s: Settings): Promise<void> {
    const valid = this.normalizeSettings(SettingsSchema.parse(s));
    await this.fs.writeFileAtomic(this.file('settings.json'), JSON.stringify(valid, null, 2));
  }

  async loadWatchConfig(): Promise<WatchConfig> {
    return WatchConfigSchema.parse((await this.loadRaw('watch-config.json')) ?? {});
  }

  async saveWatchConfig(w: WatchConfig): Promise<void> {
    const valid = WatchConfigSchema.parse(w);
    await this.fs.writeFileAtomic(this.file('watch-config.json'), JSON.stringify(valid, null, 2));
  }

  async loadManifest(): Promise<Manifest> {
    return ManifestSchema.parse((await this.loadRaw('manifest.json')) ?? {});
  }

  async saveManifest(m: Manifest): Promise<void> {
    const valid = ManifestSchema.parse(m);
    await this.fs.writeFileAtomic(this.file('manifest.json'), JSON.stringify(valid, null, 2));
  }
}

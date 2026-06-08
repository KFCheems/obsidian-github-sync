import path from 'node:path';
import type { Filesystem } from '../ports/Filesystem.js';
import type { VersionKind } from '../config/schema.js';

/**
 * Stores timestamped per-file content snapshots under `<dataDir>/snapshots/<id>/`.
 * Paths returned/consumed are RELATIVE to dataDir so the manifest stays portable.
 */
export class SnapshotStore {
  constructor(
    private readonly fs: Filesystem,
    private readonly dataDir: string,
  ) {}

  private dir(fileId: string): string {
    return path.join(this.dataDir, 'snapshots', fileId);
  }

  async write(
    fileId: string,
    version: number,
    kind: VersionKind,
    content: string,
  ): Promise<string> {
    const abs = path.join(this.dir(fileId), `v${version}-${kind}.md`);
    await this.fs.writeFileAtomic(abs, content);
    return path.relative(this.dataDir, abs);
  }

  async read(relativePath: string): Promise<string> {
    return this.fs.readFile(path.join(this.dataDir, relativePath));
  }

  async readIfExists(relativePath: string | null): Promise<string | null> {
    if (!relativePath) return null;
    const abs = path.join(this.dataDir, relativePath);
    if (!(await this.fs.exists(abs))) return null;
    return this.fs.readFile(abs);
  }

  async remove(relativePath: string): Promise<void> {
    await this.fs.remove(path.join(this.dataDir, relativePath));
  }
}

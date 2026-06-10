/**
 * Filesystem port — the only way the engine touches durable storage.
 *
 * Implemented by the host (Electron / Node CLI) with real `fs`, and by an
 * in-memory fake in tests. All paths are absolute and OS-native (the host
 * decides the separator); the engine builds them with `node:path`.
 */
export interface FileStat {
  size: number;
  mtimeMs: number;
  /** True if the path is a directory (needed to walk a local source folder). */
  isDirectory: boolean;
}

export interface Filesystem {
  /** Read a UTF-8 text file. Rejects if it does not exist. */
  readFile(path: string): Promise<string>;
  /**
   * Write a UTF-8 text file atomically (write temp in the same dir, then
   * rename) so a crash mid-write never corrupts the target. Creates parent
   * directories as needed.
   */
  writeFileAtomic(path: string, content: string): Promise<void>;
  exists(path: string): Promise<boolean>;
  /** Recursively create a directory (no error if it already exists). */
  mkdirp(dir: string): Promise<void>;
  /** Remove a file or directory recursively (no error if absent). */
  remove(path: string): Promise<void>;
  /** List immediate entry names in a directory (empty array if absent). */
  list(dir: string): Promise<string[]>;
  /** Stat a path, or null if it does not exist. */
  stat(path: string): Promise<FileStat | null>;
}

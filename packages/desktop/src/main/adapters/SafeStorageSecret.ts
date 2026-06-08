import { safeStorage } from 'electron';
import type { SecretProvider, Settings } from '@obsync/engine';

export function encryptionAvailable(): boolean {
  try {
    return safeStorage.isEncryptionAvailable();
  } catch {
    return false;
  }
}

/** Encrypt a secret; falls back to a flagged plaintext mode if DPAPI is unavailable. */
export function encryptSecret(plain: string): {
  value: string;
  mode: 'safeStorage' | 'plaintext-consented';
} {
  if (encryptionAvailable()) {
    return { value: safeStorage.encryptString(plain).toString('base64'), mode: 'safeStorage' };
  }
  return { value: plain, mode: 'plaintext-consented' };
}

/**
 * SecretProvider backed by Electron safeStorage (Windows DPAPI). Reads the
 * encrypted blobs from settings.json and decrypts on demand; the engine never
 * sees ciphertext.
 */
export class SafeStorageSecret implements SecretProvider {
  constructor(private readonly readSettings: () => Promise<Settings>) {}

  private tryDecrypt(b64: string | null): string | null {
    if (!b64) return null;
    if (encryptionAvailable()) {
      try {
        return safeStorage.decryptString(Buffer.from(b64, 'base64'));
      } catch {
        return b64; // was stored as plaintext (encryption not available at write time)
      }
    }
    return b64;
  }

  async getGithubToken(): Promise<string | null> {
    const s = await this.readSettings();
    if (s.github.patStorageMode === 'env') {
      return process.env.OBSYNC_GITHUB_TOKEN || process.env.GITHUB_TOKEN || null;
    }
    return this.tryDecrypt(s.github.pat_encrypted);
  }

  async getLlmApiKey(): Promise<string | null> {
    const s = await this.readSettings();
    return (
      this.tryDecrypt(s.llm.apiKey_encrypted) ??
      process.env.OBSYNC_LLM_API_KEY ??
      process.env.OPENAI_API_KEY ??
      null
    );
  }
}

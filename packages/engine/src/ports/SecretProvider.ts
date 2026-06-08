/**
 * SecretProvider port — supplies decrypted secrets to the engine on demand.
 *
 * The engine NEVER stores or sees ciphertext. On Windows the Electron host
 * implements this via safeStorage (DPAPI); the CLI implements it via an
 * env var or a PowerShell DPAPI unprotect of the same blob.
 */
export interface SecretProvider {
  /** GitHub PAT (repo scope). null => unauthenticated (public repos only). */
  getGithubToken(): Promise<string | null>;
  /** OpenAI-compatible API key. null => summaries disabled. */
  getLlmApiKey(): Promise<string | null>;
}

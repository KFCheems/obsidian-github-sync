# Engine Host & Secrets

## Lazy singletons (`engineHost.ts`)

The main process holds one engine instance, built lazily and cached:
`getEngine()`, `getConfigStore()`, `getFs()`, `getDataDir()`. The engine is
constructed once with the Electron adapters:

```ts
engine = createEngine({
  fs: getFs(),                 // ElectronFilesystem
  clock: systemClock,
  http: nodeFetch,             // adapters/nodeFetch
  secrets: new SafeStorageSecret(() => getConfigStore().loadSettings()),
  dataDir: getDataDir(),       // app.getPath('userData')
  logger,                      // logger.ts
});
```

Always reach the engine through `getEngine()` (in IPC handlers, the scheduler,
`runSyncNow`) — never `new SyncEngine(...)`. `getDataDir()` is
`app.getPath('userData')`, which the CLI's `defaultDataDir()` deliberately
mirrors so both hosts share state.

## Secrets: `SafeStorageSecret` (`adapters/SafeStorageSecret.ts`)

Implements the engine's `SecretProvider` port using Electron `safeStorage`
(Windows DPAPI). The engine never sees ciphertext — this adapter decrypts on
demand.

- `encryptSecret(plain)` returns `{ value, mode }` — `safeStorage` (base64
  ciphertext) when encryption is available, else a flagged
  `plaintext-consented` fallback. The mode is persisted in
  `settings.github.patStorageMode`.
- `tryDecrypt` is mode-aware:
  - `safeStorage`: decrypt with DPAPI; if decryption fails, return `null` so the
    host does not send ciphertext as a GitHub token.
  - `plaintext-consented`: return the stored value as plaintext.
  - legacy/unknown mode: try DPAPI first, then fall back to the stored value for
    backward compatibility with old plaintext settings.
- GitHub token resolution honors `patStorageMode === 'env'` (read
  `OBSYNC_GITHUB_TOKEN || GITHUB_TOKEN`); the LLM key falls back to env vars too.

## Scenario: SafeStorage decrypt failure must not become a token

### 1. Scope / Trigger

Trigger: changing desktop secret persistence or app identity can make old DPAPI
ciphertext undecryptable. This is a secret-storage contract crossing desktop main,
engine `SecretProvider`, GitHub reads, and persisted settings.

### 2. Signatures

```ts
export function encryptSecret(plain: string): {
  value: string;
  mode: 'safeStorage' | 'plaintext-consented';
};

class SafeStorageSecret implements SecretProvider {
  private tryDecrypt(
    b64: string | null,
    mode?: 'safeStorage' | 'plaintext-consented' | 'env' | 'none',
  ): string | null;

  getGithubToken(): Promise<string | null>;
  getLlmApiKey(): Promise<string | null>;
}
```

### 3. Contracts

- `settings.github.patStorageMode === 'safeStorage'` means `pat_encrypted` is a
  DPAPI ciphertext. If `safeStorage.decryptString(...)` throws, return `null`.
- Never return base64 ciphertext as a GitHub token for explicit `safeStorage`
  mode.
- `plaintext-consented` may return the stored value directly.
- Legacy/unknown mode may attempt DPAPI first and then plaintext fallback.
- `env` mode reads `OBSYNC_GITHUB_TOKEN || GITHUB_TOKEN` and ignores
  `pat_encrypted`.

### 4. Validation & Error Matrix

| Condition | Expected behavior |
|-----------|-------------------|
| `safeStorage` decrypt succeeds | Return plaintext token |
| `safeStorage` decrypt throws | Return `null`; GitHub reads proceed without bogus token |
| `plaintext-consented` value exists | Return stored value |
| legacy mode / missing mode | Try DPAPI, then plaintext fallback |
| `env` mode | Return env token or `null` |

### 5. Good/Base/Bad Cases

Good — explicit safeStorage failure becomes no token:

```ts
if (mode === 'safeStorage') return decryptSafeStorageValue(b64);
```

Base — legacy compatibility remains permissive:

```ts
return decryptSafeStorageValue(b64) ?? b64;
```

Bad — ciphertext sent as token:

```ts
catch {
  return b64;
}
```

### 6. Tests Required

- Unit-test `SafeStorageSecret` behavior when possible with a mocked
  `safeStorage.decryptString` failure.
- Integration/regression coverage can assert GitHub public reads still work when
  a token is rejected with `401`.
- Always run desktop typecheck after touching this adapter.

### 7. Wrong vs Correct

#### Wrong

```ts
// A DPAPI failure leaks ciphertext into the Authorization header.
return safeStorage.decryptString(Buffer.from(b64, 'base64'));
```

#### Correct

```ts
const token = this.tryDecrypt(s.github.pat_encrypted, s.github.patStorageMode);
```

The adapter interprets storage mode before returning a value to the engine.

## Never let a stale snapshot wipe a secret

The renderer holds a full `Settings` object and calls `saveSettings`. Secrets are
owned exclusively by `setGithubToken` / `setLlmApiKey`. So `saveSettings` in
`ipc.ts` **re-reads the on-disk settings and copies the secret fields back**
before saving:

```ts
const cur = await cfg.loadSettings();
s.github.pat_encrypted = cur.github.pat_encrypted;
s.github.patStorageMode = cur.github.patStorageMode;
s.llm.apiKey_encrypted = cur.llm.apiKey_encrypted;
```

Preserve this whenever you touch `saveSettings` — without it, a stale renderer
snapshot would null out a saved token/key.

## Anti-patterns

- Constructing the engine/config store directly instead of via the singletons.
- Returning or logging decrypted secrets across IPC (only *status* booleans
  cross the bridge — see `getSecretStatus`).
- Persisting a renderer-supplied `Settings` without preserving the on-disk
  `*_encrypted` / `patStorageMode` fields.
- Assuming encryption is always available — handle the `plaintext-consented`
  fallback path.
</content>

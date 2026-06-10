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
- `tryDecrypt` is defensive: if `safeStorage.decryptString` throws (e.g. the
  blob was stored as plaintext at write time), it returns the raw value rather
  than crashing.
- GitHub token resolution honors `patStorageMode === 'env'` (read
  `OBSYNC_GITHUB_TOKEN || GITHUB_TOKEN`); the LLM key falls back to env vars too.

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

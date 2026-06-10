/** Dominant line ending of a string. Defaults to '\n' when there are none. */
export function detectEol(s: string): '\r\n' | '\n' {
  return /\r\n/.test(s) ? '\r\n' : '\n';
}

/** Pick CRLF if either side uses it, else LF — used when re-joining merged lines. */
export function chooseEol(a: string, b: string): '\r\n' | '\n' {
  return detectEol(a) === '\r\n' || detectEol(b) === '\r\n' ? '\r\n' : '\n';
}

/**
 * Stable, non-cryptographic content fingerprint for change detection (cyrb53).
 * Pure JS — no `node:crypto` — so the engine bundles for browser / Obsidian
 * hosts. Not persisted and not security-sensitive.
 */
export function hashContent(s: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const ch = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}

/**
 * GitHub Contents API returns base64 that may contain embedded newlines.
 * Uses web-standard `atob` + `TextDecoder` (no `Buffer`) so the engine runs in
 * a browser; whitespace is stripped because `atob` is strict.
 */
export function decodeBase64(b64: string): string {
  const bin = atob(b64.replace(/\s+/g, ''));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

/** UTF-8 string → base64 via web standards (no `Buffer`); chunked for large input. */
export function encodeBase64(s: string): string {
  const bytes = new TextEncoder().encode(s);
  let bin = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(bin);
}

export function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

import { createHash } from 'node:crypto';

/** Dominant line ending of a string. Defaults to '\n' when there are none. */
export function detectEol(s: string): '\r\n' | '\n' {
  return /\r\n/.test(s) ? '\r\n' : '\n';
}

/** Pick CRLF if either side uses it, else LF — used when re-joining merged lines. */
export function chooseEol(a: string, b: string): '\r\n' | '\n' {
  return detectEol(a) === '\r\n' || detectEol(b) === '\r\n' ? '\r\n' : '\n';
}

/** Stable content hash for change detection. */
export function hashContent(s: string): string {
  return createHash('sha256').update(s, 'utf8').digest('hex');
}

/** GitHub Contents API returns base64 that may contain embedded newlines. */
export function decodeBase64(b64: string): string {
  return Buffer.from(b64, 'base64').toString('utf8');
}

export function encodeBase64(s: string): string {
  return Buffer.from(s, 'utf8').toString('base64');
}

export function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

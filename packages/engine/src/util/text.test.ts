import { describe, it, expect } from 'vitest';
import { encodeBase64, decodeBase64, hashContent } from './text.js';

describe('base64 (web-standard, Buffer-free)', () => {
  it('round-trips ASCII', () => {
    const s = '# Hello\n\nplain markdown\n';
    expect(decodeBase64(encodeBase64(s))).toBe(s);
  });

  it('round-trips non-ASCII UTF-8 (Chinese + emoji)', () => {
    const s = '# 标题\n\n中文内容，带标点。🚀\n';
    const b64 = encodeBase64(s);
    expect(decodeBase64(b64)).toBe(s);
    // Sanity: it is valid base64 (decodes to the same bytes as the source).
    expect(new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)))).toBe(s);
  });

  it('decodes base64 with embedded newlines (as GitHub returns it)', () => {
    const s = 'line one\nline two\n';
    const b64 = encodeBase64(s);
    // GitHub Contents API wraps base64 at ~76 cols; emulate embedded whitespace.
    const wrapped = b64.replace(/(.{4})/g, '$1\n');
    expect(decodeBase64(wrapped)).toBe(s);
  });

  it('round-trips a large string without stack overflow', () => {
    const s = '行'.repeat(100_000); // > one 0x8000 chunk, multi-byte
    expect(decodeBase64(encodeBase64(s))).toBe(s);
  });
});

describe('hashContent (change-detection fingerprint)', () => {
  it('is stable for equal input and differs for different input', () => {
    expect(hashContent('abc')).toBe(hashContent('abc'));
    expect(hashContent('abc')).not.toBe(hashContent('abd'));
  });

  it('equality matches string equality (the property merge relies on)', () => {
    const a = '# 文档\n内容\n';
    const b = '# 文档\n内容\n';
    const c = '# 文档\n内容改了\n';
    expect(hashContent(a) === hashContent(b)).toBe(a === b);
    expect(hashContent(a) === hashContent(c)).toBe(a === c);
  });

  it('returns a hex string', () => {
    expect(hashContent('whatever')).toMatch(/^[0-9a-f]+$/);
  });
});

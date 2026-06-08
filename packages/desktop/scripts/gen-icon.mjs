// Generates packages/desktop/build/icon.png (256x256 RGBA) with no dependencies.
// electron-builder auto-converts a 256x256+ build/icon.png to a Windows .ico,
// and the tray uses it too. Run: node scripts/gen-icon.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const W = 256;
const H = 256;

function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

function pixel(x, y) {
  const bg = [0x6d, 0x5c, 0xe0, 255]; // accent purple
  // rounded corners -> transparent outside the radius
  const r = 52;
  const cx = Math.min(x, W - 1 - x);
  const cy = Math.min(y, H - 1 - y);
  if (cx < r && cy < r) {
    const dx = r - cx;
    const dy = r - cy;
    if (dx * dx + dy * dy > r * r) return [0, 0, 0, 0];
  }
  // white ring with two gaps (a "sync" motif)
  const mx = W / 2;
  const my = H / 2;
  const d = Math.hypot(x - mx, y - my);
  if (d < 78 && d > 56) {
    const ang = Math.atan2(y - my, x - mx); // -pi..pi
    const a = ((ang + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2); // 0..1
    const gap = (a > 0.05 && a < 0.18) || (a > 0.55 && a < 0.68);
    if (!gap) return [0xff, 0xff, 0xff, 255];
  }
  // two small arrowheads at the gaps
  return bg;
}

const stride = W * 4 + 1;
const raw = Buffer.alloc(stride * H);
let o = 0;
for (let y = 0; y < H; y++) {
  raw[o++] = 0; // filter: none
  for (let x = 0; x < W; x++) {
    const [r, g, b, a] = pixel(x, y);
    raw[o++] = r;
    raw[o++] = g;
    raw[o++] = b;
    raw[o++] = a;
  }
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(W, 0);
ihdr.writeUInt32BE(H, 4);
ihdr[8] = 8; // bit depth
ihdr[9] = 6; // color type RGBA
const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const png = Buffer.concat([
  sig,
  chunk('IHDR', ihdr),
  chunk('IDAT', deflateSync(raw)),
  chunk('IEND', Buffer.alloc(0)),
]);

mkdirSync(new URL('../build/', import.meta.url), { recursive: true });
writeFileSync(new URL('../build/icon.png', import.meta.url), png);
console.log('wrote build/icon.png', png.length, 'bytes');

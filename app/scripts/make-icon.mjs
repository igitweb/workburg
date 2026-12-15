// Draws the app icon (a little pixel-art isometric building on a rounded tile)
// on a 32x32 grid and writes build/icon.png at 1024x1024. No dependencies.
import fs from 'node:fs';
import zlib from 'node:zlib';

const N = 32;
const SCALE = 32;
const grid = Array.from({ length: N }, () => Array(N).fill(null));
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16), 255];
const put = (x, y, c) => x >= 0 && y >= 0 && x < N && y < N && (grid[y][x] = hex(c));

// Rounded background tile.
for (let y = 1; y < 31; y++) for (let x = 1; x < 31; x++) {
  const corner = (x < 4 || x > 27) && (y < 4 || y > 27) && Math.hypot(Math.min(x - 3.5, 27.5 - x, 0) , Math.min(y - 3.5, 27.5 - y, 0)) > 2.6;
  if (!corner) put(x, y, y < 18 ? '#8ecae6' : '#7fb3d0');
}
// Grass diamond centered at (16, 22).
for (let y = -6; y <= 6; y++) for (let x = -12; x <= 12; x++) if (Math.abs(x) / 12 + Math.abs(y) / 6 <= 1) put(16 + x, 22 + y, Math.abs(x) / 12 + Math.abs(y) / 6 > 0.85 ? '#4f772d' : '#6a994e');
// Building: left face, right face, roof.
const top = 6;
const base = 22;
for (let x = 9; x <= 16; x++) {
  const drop = Math.floor((x - 8) / 2);
  for (let y = top + 4 + drop; y <= base - 2 + drop; y++) put(x, y, '#e07a5f');
}
for (let x = 16; x <= 23; x++) {
  const drop = Math.floor((24 - x) / 2);
  for (let y = top + 4 + drop; y <= base - 2 + drop; y++) put(x, y, '#b85c45');
}
for (let y = 0; y <= 4; y++) for (let x = -2 * y; x <= 2 * y; x++) put(16 + x, top + y, '#f2cc8f');
for (let y = 0; y <= 3; y++) for (let x = -2 * (3 - y) - 1; x <= 2 * (3 - y) + 1; x++) put(16 + x, top + 5 + y, '#f2cc8f');
// Windows.
for (let row = 0; row < 3; row++) {
  for (const x of [11, 14]) { const y = top + 8 + row * 3 + Math.floor((x - 8) / 2); put(x, y, '#ffe8a3'); put(x, y + 1, '#ffe8a3'); }
  for (const x of [18, 21]) { const y = top + 8 + row * 3 + Math.floor((24 - x) / 2); put(x, y, '#5b3a2e'); put(x, y + 1, '#ffe8a3'); }
}
// Door.
put(14, base + 1, '#5b3a2e'); put(14, base + 2, '#5b3a2e'); put(15, base + 1, '#5b3a2e'); put(15, base + 2, '#5b3a2e');
// Outline the building and roof (dark pixel next to a filled one and empty/sky).
const filled = (x, y) => grid[y]?.[x] && ['#e07a5f', '#b85c45', '#f2cc8f', '#ffe8a3', '#5b3a2e'].some((c) => hex(c).every((v, i) => v === grid[y][x][i]));
const outline = [];
for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (!filled(x, y) && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => filled(x + dx, y + dy))) outline.push([x, y]);
for (const [x, y] of outline) put(x, y, '#2b2d42');

// Encode PNG.
const size = N * SCALE;
const raw = Buffer.alloc(size * (size * 4 + 1));
for (let y = 0; y < size; y++) {
  raw[y * (size * 4 + 1)] = 0;
  for (let x = 0; x < size; x++) {
    const c = grid[Math.floor(y / SCALE)][Math.floor(x / SCALE)] ?? [0, 0, 0, 0];
    c.forEach((v, i) => (raw[y * (size * 4 + 1) + 1 + x * 4 + i] = v));
  }
}
const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const body = Buffer.concat([Buffer.from(type), data]); const sum = Buffer.alloc(4); sum.writeUInt32BE(crc(body)); return Buffer.concat([len, body, sum]); };
const header = Buffer.alloc(13);
header.writeUInt32BE(size, 0); header.writeUInt32BE(size, 4); header[8] = 8; header[9] = 6;
fs.mkdirSync('build', { recursive: true });
fs.writeFileSync('build/icon.png', Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
console.log('build/icon.png', size);

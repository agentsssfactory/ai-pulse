// Draws the AI Pulse app icons (PNG) with no dependencies. Run: node scripts/gen-icons.mjs
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
  return Buffer.concat([len, td, c]);
}
function png(size, px) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) { raw[y * (size * 4 + 1)] = 0; px.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

// Pulse line, in unit coordinates (0..1)
const PULSE = [[0.14, 0.54], [0.36, 0.54], [0.44, 0.34], [0.54, 0.72], [0.62, 0.46], [0.68, 0.54], [0.86, 0.54]];
function segDist(px, py, [ax, ay], [bx, by]) {
  const dx = bx - ax, dy = by - ay; const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}
function draw(size, { rounded, glyphScale }) {
  const px = Buffer.alloc(size * size * 4);
  const r = rounded ? 0.22 : 0; const ss = 4; // supersampling
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let cov = 0, line = 0, dot = 0;
    for (let sy = 0; sy < ss; sy++) for (let sx = 0; sx < ss; sx++) {
      const u = (x + (sx + 0.5) / ss) / size, v = (y + (sy + 0.5) / ss) / size;
      // rounded square mask
      const qx = Math.max(r - u, 0, u - (1 - r)), qy = Math.max(r - v, 0, v - (1 - r));
      if (r && Math.hypot(qx, qy) > r) continue;
      cov++;
      const gu = (u - 0.5) / glyphScale + 0.5, gv = (v - 0.5) / glyphScale + 0.5;
      let d = 1; for (let i = 0; i < PULSE.length - 1; i++) d = Math.min(d, segDist(gu, gv, PULSE[i], PULSE[i + 1]));
      if (d < 0.038) line++;
      if (Math.hypot(gu - 0.86, gv - 0.54) < 0.07) dot++;
    }
    const i = (y * size + x) * 4; const n = ss * ss;
    if (!cov) continue;
    // indigo -> violet diagonal gradient
    const t = (x + y) / (2 * size);
    let R = 79 + (124 - 79) * t, G = 70 + (58 - 70) * t, B = 229 + (237 - 229) * t;
    const w = Math.min(1, (line + dot) / cov);
    const acc = dot / cov; // accent dot in cyan
    R = R * (1 - w) + (255 * (w - acc) + 34 * acc); G = G * (1 - w) + (255 * (w - acc) + 211 * acc); B = B * (1 - w) + (255 * (w - acc) + 238 * acc);
    px[i] = R; px[i + 1] = G; px[i + 2] = B; px[i + 3] = Math.round((cov / n) * 255);
  }
  return png(size, px);
}

const out = (f) => new URL(`../icons/${f}`, import.meta.url);
writeFileSync(out('icon-192.png'), draw(192, { rounded: true, glyphScale: 1 }));
writeFileSync(out('icon-512.png'), draw(512, { rounded: true, glyphScale: 1 }));
writeFileSync(out('maskable-512.png'), draw(512, { rounded: false, glyphScale: 0.72 }));
writeFileSync(out('apple-touch-icon.png'), draw(180, { rounded: false, glyphScale: 0.85 }));
writeFileSync(out('favicon-32.png'), draw(32, { rounded: true, glyphScale: 1 }));
console.log('icons written');

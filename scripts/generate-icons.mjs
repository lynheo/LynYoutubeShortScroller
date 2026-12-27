// scripts/generate-icons.mjs — 의존성 0 PNG 아이콘 생성 (YouTube 레드 + 재생 삼각형)
// 사용: npm run icons  →  src/icons/icon{16,32,48,128}.png
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'icons');
// 'Auto' 비트맵 폰트 (글자당 5×7, 글자 사이 간격 1)
const FONT = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  u: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  t: ['00100', '01110', '00100', '00100', '00100', '00100', '00010'],
  o: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
};
const WORD = 'Auto';
function isAutoText(x, y, size) {
  const tx = size * 0.11, tw = size * 0.78;
  const ty = size * 0.07, th = size * 0.34; // 7행이 작은 크기에서도 모두 보이도록 고정 높이
  if (x < tx || x >= tx + tw || y < ty || y >= ty + th) return false;
  const col = Math.floor(((x - tx) / tw) * 23);
  const row = Math.floor(((y - ty) / th) * 7);
  const letter = Math.floor(col / 6), intra = col % 6;
  if (letter >= WORD.length || intra === 5) return false;
  return FONT[WORD[letter]][row][intra] === '1';
}
const RED = [255, 0, 51], WHITE = [255, 255, 255];

function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) { c ^= b; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; }
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const t = Buffer.from(type), len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const crcBuf = Buffer.alloc(4); crcBuf.writeUInt32BE(crc32(Buffer.concat([t, data])));
  return Buffer.concat([len, t, data, crcBuf]);
}
function pointInTriangle(px, py, [x1, y1], [x2, y2], [x3, y3]) {
  const d1 = (px - x2) * (y1 - y2) - (x1 - x2) * (py - y2);
  const d2 = (px - x3) * (y2 - y3) - (x2 - x3) * (py - y3);
  const d3 = (px - x1) * (y3 - y1) - (x3 - x1) * (py - y1);
  const hasNeg = d1 < 0 || d2 < 0 || d3 < 0, hasPos = d1 > 0 || d2 > 0 || d3 > 0;
  return !(hasNeg && hasPos);
}
function makePng(size) {
  const px = Buffer.alloc(size * size * 4);
  const r = size * 0.22; // 둥근 모서리 반경
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = (y * size + x) * 4;
    const inCorner = (cx, cy) => (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
    const inRect = x >= 0 && x < size && y >= 0 && y < size &&
      !(x < r && y < r && !inCorner(r - 0.5, r - 0.5)) &&
      !(x >= size - r && y < r && !inCorner(size - r - 0.5, r - 0.5)) &&
      !(x < r && y >= size - r && !inCorner(r - 0.5, size - r - 0.5)) &&
      !(x >= size - r && y >= size - r && !inCorner(size - r - 0.5, size - r - 0.5));
    if (!inRect) { px[i + 3] = 0; continue; }
    // 재생 삼각형은 'Auto' 글씨 공간을 위해 아래쪽으로 이동
    const [cr, cg, cb] = isAutoText(x, y, size) || pointInTriangle(x / size, y / size,
      [0.36, 0.38], [0.36, 0.80], [0.74, 0.59]) ? WHITE : RED;
    px[i] = cr; px[i + 1] = cg; px[i + 2] = cb; px[i + 3] = 255;
  }
  const raw = Buffer.alloc(size * (1 + size * 4));
  for (let y = 0; y < size; y++) { raw[y * (1 + size * 4)] = 0; px.copy(raw, y * (1 + size * 4) + 1, y * size * 4, (y + 1) * size * 4); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

mkdirSync(OUT_DIR, { recursive: true });
for (const size of [16, 32, 48, 128]) writeFileSync(join(OUT_DIR, `icon${size}.png`), makePng(size));
console.log('✓ icons →', OUT_DIR);

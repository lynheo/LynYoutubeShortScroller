// build.mjs — 의존성 0 빌드. src/ 를 output/ 로 복사하고 output.zip(스토어 업로드용)을 만든다.
// 사용: npm run build   |   npm run watch
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = dirname(fileURLToPath(import.meta.url));
export const SRC = join(ROOT, 'src');
export const OUT = join(ROOT, 'output');

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(buf) {
  let crc = 0xffffffff;
  for (const byte of buf) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function u16(n) { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; }
function u32(n) { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; }

/** STORE(무압축) ZIP — Chrome Web Store 업로드에 그대로 쓸 수 있다. */
export function buildZip(files) {
  const chunks = [], centrals = [];
  let offset = 0;
  for (const { name, data } of files) {
    const nameBuf = Buffer.from(name, 'utf8');
    const crc = crc32(data);
    const local = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), u16(20), u16(0x0800), u16(0), u16(0), u16(0), u32(crc), u32(data.length), u32(data.length), u16(nameBuf.length), u16(0), nameBuf, data]); // STORE: 압축=해제 크기
    chunks.push(local);
    centrals.push(Buffer.concat([Buffer.from([0x50, 0x4b, 0x01, 0x02]), u16(20), u16(20), u16(0x0800), u16(0), u16(0), u16(0), u32(crc), u32(data.length), u32(data.length), u16(nameBuf.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(offset), nameBuf])); // 내부 속성 포함 46바이트 고정 헤더
    offset += local.length;
  }
  const central = Buffer.concat(centrals);
  const end = Buffer.concat([Buffer.from([0x50, 0x4b, 0x05, 0x06]), u16(0), u16(0), u16(files.length), u16(files.length), u32(central.length), u32(offset), Buffer.alloc(2)]); // EOCD 22바이트
  return Buffer.concat([...chunks, central, end]);
}

function collectFiles(dir, base = dir) {
  const out = [];
  for (const entry of readdirSync_(dir)) {
    const p = join(dir, entry);
    if (existsSync(join(p, '.git'))) continue;
    // 디렉토리 재귀
    try {
      const st = statSync_(p);
      if (st.isDirectory()) out.push(...collectFiles(p, base));
      else out.push({ name: relative(base, p).replaceAll('\\', '/'), data: readFileSync(p) });
    } catch { /* ignore */ }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}
// fs import를 위에서 분리하지 않고 동적 require 회피: 아래에서 정의
import { readdirSync, statSync } from 'node:fs';
function readdirSync_(d) { return readdirSync(d); }
function statSync_(p) { return statSync(p); }

export function build() {
  if (existsSync(OUT)) rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  cpSync(SRC, OUT, { recursive: true });
  const manifest = JSON.parse(readFileSync(join(OUT, 'manifest.json'), 'utf8'));
  const files = collectFiles(OUT, OUT).map(f => ({ name: f.name, data: f.data }));
  writeFileSync(join(ROOT, 'output.zip'), buildZip(files));
  const kb = (readFileSync(join(ROOT, 'output.zip')).length / 1024).toFixed(1);
  console.log(`✓ LynYoutubeShortScroller v${manifest.version} → output/ (${files.length} files), output.zip (${kb} KB)`);
  return files;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  build();
  if (process.argv.includes('--watch')) {
    console.log('👀 watching src/ ... (Ctrl+C 종료)');
    // import fs watch — ESM 동적 import 사용
    import('node:fs').then(({ watch }) => watch(SRC, { recursive: true }, () => { try { build(); } catch (e) { console.error(e.message); } }));
  }
}

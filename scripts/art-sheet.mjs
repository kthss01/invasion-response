// 물건·연구 그림 모음표를 PNG 로 뽑는다 (브라우저 없이, 몇 초).
// 사용법: node scripts/art-sheet.mjs <저장 폴더> [--set=guns,gear,things,research] [--w=32 --h=32] [--scale=3] [--cols=9]
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';
import { rolldown } from 'rolldown';

const args = process.argv.slice(2);
const opt = (k, d) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const dir = args.find((a) => !a.startsWith('--')) ?? 'shots';
const [w, h, scale, cols] = [opt('w', 32), opt('h', 32), opt('scale', 3), opt('cols', 9)].map(Number);
mkdirSync(dir, { recursive: true });

const out = join(tmpdir(), `art-sheet-${process.pid}.mjs`);
const b = await rolldown({ input: 'src/presentation/art/preview.ts', logLevel: 'silent' });
await b.write({ file: out, format: 'esm' });
const m = await import(pathToFileURL(out).href);

function png(p, k) {
  const chunk = (t, d) => {
    const body = Buffer.concat([Buffer.from(t), d]);
    const len = Buffer.alloc(4);
    len.writeUInt32BE(d.length);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc32(body));
    return Buffer.concat([len, body, c]);
  };
  const [W, H] = [p.w * k, p.h * k];
  const head = Buffer.alloc(13);
  head.writeUInt32BE(W, 0);
  head.writeUInt32BE(H, 4);
  head.set([8, 6, 0, 0, 0], 8);
  const raw = Buffer.alloc((W * 4 + 1) * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const s = (Math.floor(y / k) * p.w + Math.floor(x / k)) * 4;
      raw.set(p.data.subarray(s, s + 4), y * (W * 4 + 1) + 1 + x * 4);
    }
  }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

for (const set of opt('set', 'guns,gear,things').split(',')) {
  const t0 = performance.now();
  const sheet = set.startsWith('research') ? m.researchSheet(w, h, cols, set.split(':')[1]) : m.itemSheet(m.SETS[set], w, h, cols);
  const ms = performance.now() - t0;
  const file = join(dir, `art-${set.replace(':', '-')}-${w}x${h}.png`);
  writeFileSync(file, png(sheet, scale));
  console.log(file, `${sheet.w}x${sheet.h}`, `${ms.toFixed(0)}ms`);
}
process.exit(0);

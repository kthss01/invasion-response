// 물건·연구 그림 모음표를 PNG 로 뽑는다 (브라우저 없이, 몇 초).
// 사용법: node scripts/art-sheet.mjs <저장 폴더> [--set=guns,gear,things,research] [--w=32 --h=32] [--scale=3] [--cols=9]
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { rolldown } from 'rolldown';
import { png } from './lib/png.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const dir = args.find((a) => !a.startsWith('--')) ?? 'shots';
const [w, h, scale, cols] = [opt('w', 32), opt('h', 32), opt('scale', 3), opt('cols', 9)].map(Number);
mkdirSync(dir, { recursive: true });

const out = join(tmpdir(), `art-sheet-${process.pid}.mjs`);
const b = await rolldown({ input: 'src/presentation/art/preview.ts', logLevel: 'silent' });
await b.write({ file: out, format: 'esm' });
const m = await import(pathToFileURL(out).href);

for (const set of opt('set', 'guns,gear,things').split(',')) {
  const t0 = performance.now();
  const sheet = set.startsWith('research') ? m.researchSheet(w, h, cols, set.split(':')[1]) : m.itemSheet(m.SETS[set], w, h, cols);
  const ms = performance.now() - t0;
  const file = join(dir, `art-${set.replace(':', '-')}-${w}x${h}.png`);
  writeFileSync(file, png(sheet, scale));
  console.log(file, `${sheet.w}x${sheet.h}`, `${ms.toFixed(0)}ms`);
}
process.exit(0);

// 강화 병사 그림 모음표를 PNG 로 뽑는다 (브라우저 없이, 몇 초).
// 사용법: node scripts/enhanced-sheet.mjs <저장 폴더> [--only=mech-dirs,mech-poses] [--scale=3]
// 목록은 src/presentation/enhanced/preview.ts 의 SHEETS. 아트 1px = 배율 1에서 1px (게임 1배 화면은 배율 2와 같다).
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { rolldown } from 'rolldown';
import { png } from './lib/png.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const dir = args.find((a) => !a.startsWith('--')) ?? 'shots';
const scale = Number(opt('scale', 3));
mkdirSync(dir, { recursive: true });

const out = join(tmpdir(), `enhanced-sheet-${process.pid}.mjs`);
const b = await rolldown({ input: 'src/presentation/enhanced/preview.ts', logLevel: 'silent' });
await b.write({ file: out, format: 'esm' });
const { SHEETS } = await import(pathToFileURL(out).href);
const only = opt('only', '').split(',').filter(Boolean);
for (const [name, make] of Object.entries(SHEETS)) {
  if (only.length && !only.includes(name)) continue;
  const t0 = performance.now();
  const p = make();
  const ms = performance.now() - t0;
  const file = join(dir, `${name}.png`);
  writeFileSync(file, png(p, scale));
  console.log(file, `${p.w}x${p.h}`, `${ms.toFixed(0)}ms`);
}
process.exit(0);

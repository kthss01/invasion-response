// 격납고 그림을 PNG 로 뽑는다 (브라우저 없이). 사용법: node scripts/hangar-sheet.mjs <저장 폴더> [crafts|scene]
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { rolldown } from 'rolldown';
import { png } from './lib/png.mjs';

const dir = process.argv[2] ?? 'shots';
const what = process.argv[3] ?? 'crafts';
mkdirSync(dir, { recursive: true });
const out = join(tmpdir(), `hangar-sheet-${process.pid}.mjs`);
const b = await rolldown({ input: 'src/presentation/hangar/preview.ts', logLevel: 'silent' });
await b.write({ file: out, format: 'esm' });
const m = await import(pathToFileURL(out).href);
const save = (name, p, k = 2) => (writeFileSync(join(dir, `${name}.png`), png(p, k)), console.log(name, `${p.w}x${p.h}`));

if (what === 'crafts') {
  const looks = [
    { hullType: 'interceptor', weapon: 'air-cannon', missile: 'air-missile', modules: ['mod-plating'] },
    { hullType: 'interceptor', weapon: 'air-laser', missile: 'air-missile-multi', modules: ['mod-aim'], damage: 2 },
    { hullType: 'interceptor-adv', weapon: 'air-pulse', missile: 'air-missile-heavy', modules: ['mod-track', 'mod-thruster'] },
    { hullType: 'interceptor-adv', weapon: 'air-lance', missile: 'air-missile', modules: ['mod-fcs', 'mod-dodge'] },
  ];
  for (const cam of ['large', 'bay', 'side']) {
    const t0 = performance.now();
    const pics = looks.map((l) => m.renderCraftPicture(l, m.CRAFT_CAMERAS[cam]));
    const w = Math.max(...pics.map((p) => p.w)) + 8;
    const h = Math.max(...pics.map((p) => p.h)) + 8;
    const sheet = new m.Plate(w * 2, h * 2);
    sheet.rect(0, 0, sheet.w, sheet.h, '#18232e');
    pics.forEach((p, i) => sheet.blit(p, (i % 2) * w + 4, Math.floor(i / 2) * h + 4));
    console.log(`${((performance.now() - t0) / 4).toFixed(0)}ms/장`);
    save(`craft-${cam}`, sheet);
  }
} else m.saveScenes(save);
process.exit(0);

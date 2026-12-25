// 움직이는 스킬 그림(src/presentation/stage)의 확인표를 PNG 로 뽑는다. 게임 빌드 없이 장면만 묶어 30초 안에 끝난다.
// 장면마다 네 순간(시작, 가운데, 멈춘 그림, 끝)을 2배로 나란히 찍고 id·이름·설명을 적는다. 한 장에 네 줄씩 <묶음>-<번호>.png.
// 사용법: node scripts/stage-sheet.mjs --only assault,heavy --out <폴더> --port 4541 [--ids heavy_suppress,psi_dread] [--rows 4] [--want]
//   --only  묶음 (assault heavy sniper support mech psi squad command training). 없으면 모두
//   --ids   묶음과 상관없이 이 장면들만 한 표로 (ids-<번호>.png). 아직 없는 id 는 빈 줄로 나온다
//   --want  묶음의 자료에 있는 id 를 모두 줄로 세운다 (아직 그리지 않은 장면이 빨갛게 보인다)
//   --blind 이름과 설명을 가린다 (그림만 보고 무슨 능력인지 맞혀 볼 때)
//   --big  --ids 의 장면마다 한 순간을 6배(960×540)로 (big-<id>.png). --at 1.2 로 시각을 정하고, 없으면 멈춘 그림
//   --strip --ids 의 장면을 재생기가 보여 주는 그대로 12fps 필름 띠로 (strip-<번호>.png): 처음 가리킨 석 장과 이음매 앞뒤 아홉 장
//   --seams 모든 장면의 이음매(끝과 처음)가 다른 몫을 작은 것부터 적는다
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { build } from 'vite';

const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(`--${k}`) ? args[args.indexOf(`--${k}`) + 1] : d);
const list = (k) => (opt(k, '') ?? '').split(',').filter(Boolean);
const out = resolve(opt('out', 'shots/stage'));
const port = Number(opt('port', 4541));
const rows = Number(opt('rows', 4));
const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
mkdirSync(out, { recursive: true });

// 확인표 페이지만 묶는다 (게임 전체를 빌드하지 않는다)
const tmp = mkdtempSync(join(tmpdir(), 'stage-sheet-'));
writeFileSync(join(tmp, 'index.html'), '<!doctype html><meta charset="utf-8"><body style="margin:0;background:#0b1016"><script type="module" src="./main.ts"></script>');
writeFileSync(join(tmp, 'main.ts'), `import ${JSON.stringify(join(root, 'src/presentation/stage/preview.ts').replaceAll('\\', '/'))};\n`);
let server;
let browser;
let failed = false;
try {
  await build({ root: tmp, base: './', configFile: false, mode: 'e2e', logLevel: 'warn', build: { outDir: join(tmp, 'dist'), minify: false, target: 'es2022' } });
  server = spawn(process.execPath, [join(root, 'scripts/serve.mjs'), join(tmp, 'dist'), String(port)], { stdio: ['ignore', 'pipe', 'inherit'], windowsHide: true });
  await new Promise((r) => server.stdout.once('data', r));
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  page.on('pageerror', (e) => {
    failed = true;
    console.log('페이지 오류', e.stack ?? e.message);
  });
  await page.goto(`http://localhost:${port}/invasion-response/`);
  await page.waitForFunction(() => '__stageSheet' in window, null, { timeout: 20000 });

  const save = async (name, ids) => {
    for (let i = 0; i < ids.length; i += rows) {
      const url = await page.evaluate(([part, blind]) => window.__stageSheet.sheet(part, blind), [ids.slice(i, i + rows), args.includes('--blind')]);
      const file = join(out, `${name}-${i / rows + 1}.png`);
      writeFileSync(file, Buffer.from(url.split(',')[1], 'base64'));
      console.log(file, ids.slice(i, i + rows).join(' '));
    }
  };
  const ids = list('ids');
  if (args.includes('--seams')) {
    for (const [id, gap] of await page.evaluate(() => window.__stageSheet.seams())) console.log(`${(gap * 100).toFixed(1).padStart(5)}%  ${id}`);
  } else if (ids.length > 0 && args.includes('--strip')) {
    for (let i = 0; i < ids.length; i += rows) {
      const url = await page.evaluate((part) => window.__stageSheet.strip(part), ids.slice(i, i + rows));
      const file = join(out, `strip-${i / rows + 1}.png`);
      writeFileSync(file, Buffer.from(url.split(',')[1], 'base64'));
      console.log(file, ids.slice(i, i + rows).join(' '));
    }
  } else if (ids.length > 0 && args.includes('--big')) {
    const at = opt('at', null);
    for (const id of ids) {
      const url = await page.evaluate(([i, t]) => window.__stageSheet.big(i, t, 6), [id, at === null ? null : Number(at)]);
      if (!url) console.log(`${id}: 아직 그리지 않았다`);
      else {
        writeFileSync(join(out, `big-${id}.png`), Buffer.from(url.split(',')[1], 'base64'));
        console.log(join(out, `big-${id}.png`));
      }
    }
  } else if (ids.length > 0) await save('ids', ids);
  else {
    const groups = await page.evaluate(() => window.__stageSheet.groups);
    const only = list('only');
    for (const bad of only.filter((g) => !groups.includes(g))) console.log(`모르는 묶음: ${bad} (${groups.join(' ')})`);
    for (const group of groups) {
      if (only.length > 0 && !only.includes(group)) continue;
      const drawn = await page.evaluate((g) => window.__stageSheet.ids(g), group);
      const want = args.includes('--want') ? await page.evaluate((g) => window.__stageSheet.wanted(g), group) : drawn;
      if (want.length === 0) console.log(`${group}: 그린 장면이 없다`);
      else await save(group, want);
    }
  }
  const stats = await page.evaluate(() => window.__stageSheet.stats.cells);
  console.log(`구운 칸 ${stats.baked}개, ${stats.ms.toFixed(0)}ms`);
} finally {
  await browser?.close();
  server?.kill();
  rmSync(tmp, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);

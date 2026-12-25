// 사건 장면 그림을 이름과 함께 한 장에 찍는다 (Vite 개발 서버 + Chrome).
// 사용법: node scripts/event-art-sheet.mjs <저장 폴더> [--port 4551] [--frames <열쇠,열쇠>]
//   sheet-1x.png  전부를 1배로 (나란히 놓고 구별되는지 본다)
//   sheet-N.png   여섯 장씩 2배로. 이름 줄의 흰 눈금 사이가 좁은 카드에 보이는 가운데 240칸이다
//   frames-<열쇠>.png  --frames 를 주면 그 장면의 프레임 전부
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const args = process.argv.slice(2);
const opt = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d);
const out = args[0] && !args[0].startsWith('--') ? args[0] : 'shots';
const port = Number(opt('--port', 4551));
const framesOf = opt('--frames', '');
mkdirSync(out, { recursive: true });

const server = await createServer({ server: { port, strictPort: true }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1320, height: 800 } });
page.on('pageerror', (e) => console.log(`pageerror: ${e.message}`));
await page.route('**/__sheet', (r) => r.fulfill({ contentType: 'text/html', body: '<body style="margin:0;background:#0b1119">' }));
await page.goto(`http://localhost:${port}/__sheet`);

const info = await page.evaluate(async (framesOf) => {
  const art = await import('/src/presentation/command/eventArt/index.ts');
  const { INCIDENTS } = await import('/src/content/incidents.ts');
  const { STORY_BRIEFS } = await import('/src/content/commandLines.ts');
  const names = Object.fromEntries([...INCIDENTS.map((d) => [d.id, d.title]), ...Object.entries(STORY_BRIEFS).map(([n, b]) => [`story-${n}`, b.title])]);
  const keys = Object.keys(names);
  const missing = keys.filter((k) => !art.SCENES[k]);
  const W = art.ART_W;
  const H = art.ART_H;
  const times = [];
  const stills = {};
  for (const k of keys) {
    if (!art.SCENES[k]) continue;
    const t0 = performance.now();
    const base = art.bakeScene(art.SCENES[k]);
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    art.drawFrame(c.getContext('2d'), base, art.SCENES[k], 0);
    const first = performance.now() - t0;
    art.bakeScene(art.SCENES[k]);
    times.push([k, first, performance.now() - t0 - first]);
    stills[k] = { base, c };
  }
  const sheets = [];
  const sheet = (id, list, cols, k, label) => {
    const rows = Math.ceil(list.length / cols);
    const cw = W * k + 12;
    const ch = H * k + 26;
    const c = document.createElement('canvas');
    c.id = id;
    c.width = cols * cw + 12;
    c.height = rows * ch + 8;
    c.style.display = 'block';
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = false;
    g.fillStyle = '#0b1119';
    g.fillRect(0, 0, c.width, c.height);
    list.forEach((item, i) => {
      const x = 12 + (i % cols) * cw;
      const y = 22 + Math.floor(i / cols) * ch;
      g.drawImage(item.c, x, y, W * k, H * k);
      g.fillStyle = '#e4e9e9';
      g.font = '13px sans-serif';
      g.fillText(label(item), x, y - 6);
      g.fillRect(x + 40 * k, y - 3, 1, 3);
      g.fillRect(x + 280 * k, y - 3, 1, 3);
    });
    document.body.append(c);
    sheets.push(id);
  };
  const all = keys.filter((k) => stills[k]).map((k) => ({ k, c: stills[k].c }));
  sheet('sheet-1x', all, 4, 1, (i) => i.k);
  for (let i = 0; i < all.length; i += 6) sheet(`sheet-${i / 6 + 1}`, all.slice(i, i + 6), 2, 2, (it) => `${it.k} — ${names[it.k]}`);
  for (const key of framesOf.split(',').filter((k) => art.SCENES[k])) {
    const scene = art.SCENES[key];
    const list = [];
    for (let f = 0; f < (scene.frames ?? 1); f++) {
      const c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      art.drawFrame(c.getContext('2d'), stills[key].base, scene, f);
      list.push({ k: `${key} #${f}`, c });
    }
    sheet(`frames-${key}`, list, 2, 2, (i) => i.k);
  }
  return { missing, times, sheets };
}, framesOf);

for (const id of info.sheets) await page.locator(`#${id}`).screenshot({ path: join(out, `${id}.png`) });

// 카드가 쓰는 길 그대로: eventArt() 가 바로 준 캔버스를 2배로 붙이고, 움직이는지와 떼어 낸 뒤 멈추는지를 본다
const liveKey = opt('--live', '');
if (liveKey) {
  const live = await page.evaluate(async (key) => {
    document.body.replaceChildren();
    const { eventArt } = await import('/src/presentation/command/eventArt.ts');
    const c = eventArt(key);
    c.id = 'live';
    c.style.cssText += ';display:block;width:640px;height:224px';
    document.body.append(c);
    const look = () => c.toDataURL();
    const blank = look();
    const t0 = performance.now();
    while (look() === blank && performance.now() - t0 < 3000) await new Promise((r) => setTimeout(r, 5));
    const filled = performance.now() - t0;
    const seen = new Set();
    for (let i = 0; i < 12; i++) {
      seen.add(look());
      await new Promise((r) => setTimeout(r, 170));
    }
    return { filled, frames: seen.size };
  }, liveKey);
  await page.locator('#live').screenshot({ path: join(out, `live-${liveKey}.png`) });
  const after = await page.evaluate(async () => {
    const c = document.getElementById('live');
    c.remove();
    await new Promise((r) => setTimeout(r, 400));
    const a = c.toDataURL();
    await new Promise((r) => setTimeout(r, 700));
    return a === c.toDataURL();
  });
  console.log(`live ${liveKey}: 그림이 찬 시간 ${live.filled.toFixed(0)}ms, 2초 동안 본 프레임 ${live.frames}개, 떼어 낸 뒤 멈춤 ${after}`);
}
// 처음 = 굽기 + 첫 프레임 (모듈·지도 격자를 처음 쓰는 값 포함), 다시 = 한 번 더 구운 값
for (const [k, ms, again] of info.times) console.log(`${ms > 30 ? 'SLOW' : 'ok  '} ${k.padEnd(20)} 처음 ${ms.toFixed(1)}ms  다시 ${again.toFixed(1)}ms`);
if (info.missing.length) console.log(`그림 없음: ${info.missing.join(', ')}`);
await browser.close();
await server.close();
process.exit(info.missing.length ? 1 : 0);

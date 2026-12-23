// 장전 전후 비교 캡처 (결정 73): 총 네 종류의 장전 동작을 단계별로, 탄약 표시 상태(가득·부족·비었음·장전 중)를 한 줄로 찍는다.
// 작전을 멈춘 채 상태를 직접 정하므로 컴퓨터가 느려도 같은 장면이 나온다. 새 훅이 없는 옛 빌드에서도 돈다.
// 사용법: node scripts/shots-reload.mjs <URL> <폴더> [접두어]
import { writeFileSync, mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const [url, dir, prefix = ''] = process.argv.slice(2);
mkdirSync(dir, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(url, { waitUntil: 'load' });
await page.waitForFunction(() => '__sl' in window);
await page.evaluate(() => window.__sl.imagesSettled());

const SPECS = [
  { name: '정우진', classId: 'rookie', rank: 0, gun: 'assaultRifle', weapon: 'rifle', fireMode: 'burst', magazine: 30, time: 1.6 },
  { name: '박도현', classId: 'assault', rank: 3, gun: 'pumpShotgun', weapon: 'shotgun', fireMode: 'buckshot', magazine: 6, time: 0.4 },
  { name: '이지안', classId: 'sniper', rank: 4, gun: 'sniperRifle', weapon: 'sniperRifle', fireMode: 'aimed', magazine: 5, time: 2.2 },
  { name: '한서윤', classId: 'heavy', rank: 5, gun: 'hmg', weapon: 'mg', fireMode: 'sustained', magazine: 150, time: 4.5 },
];
await page.evaluate((specs) => {
  const sl = window.__sl;
  sl.app.startRun(11);
  const st = sl.app.state;
  const base = st.squad[0];
  st.squad = specs.map((sp, i) => {
    const s = structuredClone(base);
    Object.assign(s, { ...sp, index: i, id: `rl-${i}`, tier: 'conventional', abilities: [], ammo: sp.magazine, hp: 100, maxHp: 100 });
    s.loadout = { ...s.loadout, weaponTier: 'conventional', gun: sp.gun };
    s.x = st.player.x - 105 + i * 70;
    s.y = st.player.y + 90;
    s.faceX = i % 2 ? -1 : 1;
    s.faceY = 0.3;
    return s;
  });
  st.enemies.length = 0;
  sl.app.pause();
}, SPECS);

/** 네 명의 탄약 상태를 정하고 화면에 반영한다. k 가 null 이면 장전 중이 아님 */
async function pose(states) {
  await page.evaluate((list) => {
    const st = window.__sl.app.state;
    list.forEach((o, i) => {
      const s = st.squad[i];
      const perShell = i === 1;
      s.reloading = o.k !== null && o.k !== undefined;
      if (s.reloading) {
        s.reloadTime = s.time;
        if (perShell) {
          const v = o.k * s.magazine;
          s.ammo = Math.min(s.magazine - 1, Math.floor(v));
          s.reloadLeft = s.time * (1 - (v - s.ammo));
        } else {
          s.ammo = 0;
          s.reloadLeft = s.time * (1 - o.k);
        }
      } else s.ammo = o.ammo;
    });
    window.__slSquadBar.update(st);
    const scr = document.querySelector('.pause-title-note')?.parentElement?.parentElement;
    if (scr) scr.style.visibility = 'hidden';
  }, states);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}
const c = await page.evaluate(() => {
  const b = document.querySelector('canvas').getBoundingClientRect();
  return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
});
const field = { x: Math.round(c.x - 150), y: Math.round(c.y + 40), width: 300, height: 90 };
const bar = await page.evaluate(() => {
  const r = document.querySelector('.squad-bar').getBoundingClientRect();
  return { x: Math.max(0, Math.floor(r.x) - 6), y: 0, width: Math.min(1280, Math.ceil(r.width) + 12), height: Math.ceil(r.bottom) + 14 };
});
/** 여러 장을 세로로 이어 붙여 한 장으로 (최근접 확대) */
async function sheet(name, bufs, scale) {
  const out = await page.evaluate(
    async ({ list, scale }) => {
      const imgs = await Promise.all(list.map(async (b) => { const i = new Image(); i.src = `data:image/png;base64,${b}`; await i.decode(); return i; }));
      const cv = document.createElement('canvas');
      cv.width = Math.max(...imgs.map((i) => i.width)) * scale;
      cv.height = imgs.reduce((a, i) => a + i.height * scale + 4, 0);
      const x = cv.getContext('2d');
      x.imageSmoothingEnabled = false;
      let y = 0;
      for (const i of imgs) { x.drawImage(i, 0, y, i.width * scale, i.height * scale); y += i.height * scale + 4; }
      return cv.toDataURL('image/png').split(',')[1];
    },
    { list: bufs.map((b) => b.toString('base64')), scale },
  );
  writeFileSync(`${dir}/${prefix}${name}.png`, Buffer.from(out, 'base64'));
}

const steps = [0.05, 0.2, 0.4, 0.6, 0.8, 0.95];
const frames = [];
for (const k of steps) {
  await pose(SPECS.map(() => ({ k })));
  frames.push(await page.screenshot({ clip: field }));
}
await sheet('motion', frames, 3);

const rows = [];
const ground = [];
for (const st of [
  SPECS.map((s) => ({ ammo: s.magazine })),
  [{ ammo: 6 }, { ammo: 1 }, { ammo: 1 }, { ammo: 25 }],
  SPECS.map(() => ({ ammo: 0 })),
  SPECS.map(() => ({ k: 0.5 })),
]) {
  await pose(st);
  rows.push(await page.screenshot({ clip: bar }));
  ground.push(await page.screenshot({ clip: field }));
}
await sheet('cards', rows, 1);
await sheet('field', ground, 3);
if (errors.length) console.log('페이지 오류', errors.join(' | '));
await browser.close();
console.log('저장', dir);
process.exit(errors.length ? 1 : 0);

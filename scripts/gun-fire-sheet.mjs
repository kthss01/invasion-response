// 총 9종이 쏘는 모습을 나란히 찍는다 (19 문서 3절, presentation/fx/gunLook.ts 확인용).
// 대원 아홉을 세로로 세워 저마다 오른쪽 표적을 쏘게 하고, 무기 단계(재래식·레이저·펄스)마다
//  - <단계>-flash.png : 모두 같은 순간에 쏜 직후 (총구 불꽃·반동·파면)
//  - <단계>-trail.png : 조금 뒤 (궤적·줄기·탄피)
//  - <단계>-flow.png  : 맞추지 않고 흘러가는 연사 한 장면
// 을 남긴다. 검증 훅이 든 E2E 빌드를 임시 폴더에 만들어 빈 포트로 띄우고 끝나면 닫는다. 1분 안에 끝난다.
// 사용법: node scripts/gun-fire-sheet.mjs [저장 폴더] [단계,단계...]
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer as netServer } from 'node:net';
import { chromium } from 'playwright-core';
import { build, preview } from 'vite';

const outDir = process.argv[2] ?? 'gun-fire-sheet';
const tiers = (process.argv[3] ?? 'conventional,laser,pulse').split(',');
mkdirSync(outDir, { recursive: true });

const freePort = () =>
  new Promise((resolve, reject) => {
    const s = netServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });

const port = await freePort();
// 개발 서버는 모듈을 하나씩 불러 느리고 다른 세션의 수정에 다시 불린다. 한 번 묶어서 띄운다
const dist = mkdtempSync(join(tmpdir(), 'gun-fire-sheet-'));
await build({ mode: 'e2e', logLevel: 'error', build: { outDir: dist, emptyOutDir: true, minify: false, reportCompressedSize: false } });
const server = await preview({ logLevel: 'error', build: { outDir: dist }, preview: { port, strictPort: true, host: '127.0.0.1' } });
const url = `http://127.0.0.1:${port}/`;

const GUNS = [
  ['support', 'assaultRifle', '돌격소총'],
  ['support', 'battleRifle', '전투소총'],
  ['support', 'carbine', '카빈'],
  ['assault', 'pumpShotgun', '펌프 산탄총'],
  ['assault', 'autoShotgun', '자동 산탄총'],
  ['sniper', 'sniperRifle', '저격총'],
  ['sniper', 'dmr', '지정사수 소총'],
  ['heavy', 'lmg', '경기관총'],
  ['heavy', 'hmg', '중기관총'],
];
const ROW = 62;
const W = 1280;
const H = 800;

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const errors = [];
let failed = 0;
try {
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 2 });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => '__sl' in window && '__slFx' in window, null, { timeout: 30000 });
  await page.evaluate(() => window.__sl.imagesSettled());

  for (const tier of tiers) {
    await page.evaluate(
      ({ guns, tier, row }) => {
        const sl = window.__sl;
        cancelAnimationFrame(window.__gunPin);
        document.getElementById('ui').style.visibility = '';
        sl.app.startRun(42);
        const launch = structuredClone(sl.app.state.launch);
        const base = launch.squad[0];
        launch.squad = guns.map(([classId, gun, name], i) => ({
          ...structuredClone(base), id: `gun${i}`, name, classId, aim: 100, abilities: [],
          loadout: { ...base.loadout, gun, weaponTier: tier, items: [] },
        }));
        sl.app.startCampaignRun(launch, 42);
        sl.stressFixture(0, false);
        const st = sl.app.state;
        st.weaponLevels = { projectile: 0, orbit: 0, pulse: 0 };
        const cx = st.player.x;
        const cy = st.player.y;
        const n = st.squad.length;
        // 출격 지점의 수송기를 피해 왼쪽에 세운다
        const spots = st.squad.map((_, i) => ({ x: cx - 470, y: cy + (i - (n - 1) / 2) * row }));
        // 표적: 줄마다 앞뒤 둘 (관통이 보이게). 죽지 않고 움직이지 않는다
        const targets = [];
        for (const p of spots) {
          for (const d of [215, 285]) {
            sl.spawnEnemy('chaser', p.x + d, p.y);
            const e = st.enemies[st.enemies.length - 1];
            e.hp = e.maxHp = 1e9;
            e.speed = 0;
            targets.push({ e, x: p.x + d, y: p.y });
          }
        }
        // 대원과 표적을 제자리에 묶는다 (대형 이동·밀어내기를 지운다)
        const pin = () => {
          if (sl.app.state !== st) return;
          st.squad.forEach((s, i) => {
            s.x = s.lastX = spots[i].x;
            s.y = s.lastY = spots[i].y;
          });
          for (const t of targets) {
            t.e.x = t.x;
            t.e.y = t.y;
          }
          window.__gunPin = requestAnimationFrame(pin);
        };
        pin();
        window.__gunSpots = spots;
      },
      { guns: GUNS, tier, row: ROW },
    );
    const n = await page.evaluate(() => window.__sl.app.state.squad.length);
    if (n !== GUNS.length) {
      failed++;
      console.log(`FAIL  ${tier}: 대원 ${n}명 (기대 ${GUNS.length})`);
    }
    // 자리를 잡고 기관총이 예열될 때까지
    await page.waitForFunction(() => window.__sl.app.state.time > 1.6, null, { timeout: 15000 });
    // 이름표: 전장 좌표를 화면 좌표로 옮겨 대원 왼쪽에 붙인다
    await page.evaluate((guns) => {
      document.getElementById('ui').style.visibility = 'hidden';
      document.getElementById('gun-labels')?.remove();
      const box = document.createElement('div');
      box.id = 'gun-labels';
      const cv = document.querySelector('canvas').getBoundingClientRect();
      const v = window.__slFx.kit.view;
      const k = cv.height / (v.hh * 2);
      window.__gunSpots.forEach((p, i) => {
        const el = document.createElement('div');
        el.textContent = guns[i][2];
        el.style.cssText = `position:fixed;left:${cv.left + cv.width / 2 + (p.x - v.x) * k - 150}px;top:${cv.top + cv.height / 2 + (p.y - v.y) * k - 9}px;width:120px;text-align:right;font:bold 14px sans-serif;color:#fff;text-shadow:0 0 3px #000,0 0 3px #000;z-index:99`;
        box.appendChild(el);
      });
      document.body.appendChild(box);
    }, GUNS);
    const clip = await page.evaluate(() => {
      const cv = document.querySelector('canvas').getBoundingClientRect();
      const v = window.__slFx.kit.view;
      const k = cv.height / (v.hh * 2);
      const p = window.__gunSpots;
      const x = cv.left + cv.width / 2 + (p[0].x - v.x) * k - 160;
      const y = cv.top + cv.height / 2 + (p[0].y - v.y) * k - 40;
      return { x: Math.max(0, x), y: Math.max(0, y), width: 560, height: (p[p.length - 1].y - p[0].y) * k + 80 };
    });
    const snap = (name) => page.screenshot({ path: `${outDir}/${tier}-${name}.png`, clip });
    // 흘러가는 연사
    await snap('flow');
    // 모두 같은 순간에 쏘게 한 뒤, 쏜 틱에서 멈춘다
    await page.evaluate(
      () =>
        new Promise((resolve) => {
          const { app } = window.__sl;
          const st = app.state;
          for (const s of st.squad) {
            s.fireTimer = 0;
            s.aimLeft = 0;
          }
          const until = performance.now() + 3000;
          const frame = () => {
            const fired = st.squad.filter((s) => st.tick - s.firedTick <= 2).length;
            if (fired === st.squad.length || performance.now() > until) {
              app.pause();
              resolve(fired);
              return;
            }
            for (const s of st.squad) if (st.tick - s.firedTick > 2) s.fireTimer = Math.min(s.fireTimer, 0);
            requestAnimationFrame(frame);
          };
          requestAnimationFrame(frame);
        }),
    );
    await page.evaluate(() => {
      const scr = document.querySelector('.pause-title-note')?.parentElement?.parentElement;
      if (scr) scr.style.visibility = 'hidden';
    });
    await page.waitForTimeout(80);
    await snap('flash');
    await page.evaluate(() => window.__sl.app.resume());
    await page.waitForTimeout(110);
    await page.evaluate(() => window.__sl.app.pause());
    await page.waitForTimeout(60);
    await snap('trail');
    await page.evaluate(() => window.__sl.app.resume());
    console.log(`PASS  ${tier}: flow · flash · trail`);
  }
  if (errors.length > 0) {
    failed++;
    console.log(`FAIL  페이지 오류: ${errors.join(' | ')}`);
  }
} finally {
  await browser.close();
  await server.close();
  rmSync(dist, { recursive: true, force: true });
}
console.log(failed === 0 ? `\n저장: ${outDir}` : `\n실패 ${failed}개`);
process.exit(failed === 0 ? 0 : 1);

// 분대 사격 연출 E2E (결정 44, 분대 설계 12.8·12.9): 기관총 예광탄 꼬리, 저격 치명타 "치명!", 기관총 예열 표시.
// 중기관총 대원과 저격병(조준 100)을 적 250 + 보스 앞에 세워 실제 사격으로 확인하고 스크린샷을 남긴다.
// E2E 전용 빌드의 검증 훅(window.__sl, window.__slFireFx)을 쓴다.
// 사용법: node scripts/e2e-fire-fx.mjs <URL> [스크린샷 폴더]
import { chromium } from 'playwright-core';

const url = process.argv[2] ?? 'http://localhost:4174/survivors-lab/';
const shotDir = process.argv[3];
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
const errors = [];
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`));

let failed = 0;
function check(name, ok, detail = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
}
const shot = async (n, clip) => shotDir && page.screenshot({ path: `${shotDir}/${n}.png`, ...(clip ? { clip } : {}) });

await page.goto(url, { waitUntil: 'load' });
await page.waitForFunction(() => '__sl' in window && '__slFireFx' in window);
await page.evaluate(() => window.__sl.imagesSettled());

await page.evaluate(() => {
  const sl = window.__sl;
  sl.app.startRun(5);
  const st = sl.app.state;
  const [h, sn] = st.squad;
  Object.assign(h, { name: '한서윤', classId: 'heavy', gun: 'hmg', fireMode: 'sustained', weapon: 'mg', magazine: 150, ammo: 150, reloading: false, spin: 0 });
  Object.assign(sn, { name: '이지안', classId: 'sniper', gun: 'sniperRifle', fireMode: 'aimed', weapon: 'sniperRifle', magazine: 5, ammo: 5, reloading: false, aim: 100 });
  sl.stressFixture(250, false);
});
// 실제 시간으로 4초 사격
await page.waitForTimeout(4000);
const s1 = await page.evaluate(() => ({ ...window.__slFireFx.stats, spin: window.__sl.app.state.squad[0].spin, fired: window.__sl.app.state.squad[0].shotsFired }));
check('기관총이 쏘고 3발마다 예광탄 연출 (밀집 적이면 탄이 바로 맞아 섬광 선으로 대신)', s1.fired > 6 && s1.tracers >= Math.floor(s1.fired / 3) - 1, JSON.stringify(s1));
check('기관총 예열이 오름 (Soldier.spin)', s1.spin > 0.5, `spin ${s1.spin}`);

// 치명타: 조준 100 저격병의 자연 치명이 없으면 몇 초 더 기다린다
let crits = s1.crits;
for (let i = 0; i < 6 && crits === 0; i++) {
  await page.waitForTimeout(1000);
  crits = await page.evaluate(() => window.__slFireFx.stats.crits);
}
check('저격 치명타 이벤트 → "치명!" 표시 기록', crits > 0, `crits ${crits}`);

// 스크린샷용 정돈된 장면: 적을 멀리(사거리 안) 몇 마리만 세워 탄이 날아가는 모습이 보이게 한다
await page.evaluate(() => {
  const st = window.__sl.app.state;
  const alive = st.enemies.filter((e) => e.alive);
  alive.forEach((e, i) => {
    if (i >= 14) {
      e.alive = false;
      return;
    }
    const a = -0.9 + (i / 13) * 1.8; // 오른쪽 부채꼴
    const r = 300 + (i % 3) * 40;
    e.x = st.player.x + Math.cos(a) * r;
    e.y = st.player.y + Math.sin(a) * r;
    e.speed = 0;
    e.hp = e.maxHp = 1e9;
  });
  st.enemies = st.enemies.filter((e) => e.alive);
  st.squad[0].spin = 1;
});
let linked = 0;
for (let i = 0; i < 20 && linked < 2; i++) {
  await page.waitForTimeout(300);
  linked = await page.evaluate(() => window.__slFireFx.stats.tracersLinked);
}
check('멀리 있는 적에게 쏘면 예광탄이 날아가는 탄에 붙는다', linked >= 2, `linked ${linked}`);
// "치명!"은 0.9초만 떠 있고, 기관총이 장전하는 동안에는 예광탄이 1초 넘게 없을 수 있다. 글자를 먼저 띄우고 예광탄을 기다리면 글자가 사라진다.
// 그래서 예광탄이 날고 있을 때 글자를 띄우고, 둘 다 그려진 바로 그 프레임에서 일시정지한다
const frozen = await page.evaluate(
  () =>
    new Promise((resolve) => {
      const { app } = window.__sl;
      const st = app.state;
      const fx = window.__slFireFx;
      const until = performance.now() + 15000;
      const frame = () => {
        const flying = fx.tracers.some((t) => t.pr && t.pr.alive);
        const drawn = fx.crits.some((c) => c.t0 >= 0);
        if (flying && drawn) {
          app.pause();
          resolve(app.mode === 'paused');
          return;
        }
        if (performance.now() > until) {
          resolve(false);
          return;
        }
        if (flying && fx.crits.length === 0) {
          const e = st.enemies[4];
          st.events.push({ type: 'critHit', index: 1, x: e.x, y: e.y, damage: 140 });
        }
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    }),
);
check('예광탄과 "치명!"이 함께 보이는 순간에 일시정지', frozen);
await page.evaluate(() => {
  const scr = document.querySelector('.pause-title-note')?.parentElement?.parentElement;
  if (scr) scr.style.visibility = 'hidden';
});
await page.waitForTimeout(150);
const vis = await page.evaluate(() => ({ popups: window.__slFireFx.crits.length, tracers: window.__slFireFx.tracers.length, spin: window.__sl.app.state.squad[0].spin }));
check('일시정지 화면에 "치명!"·예광탄 남아 있음', vis.popups > 0 && vis.tracers > 0, JSON.stringify(vis));
const c = await page.evaluate(() => {
  const cv = document.querySelector('canvas').getBoundingClientRect();
  return { cx: cv.left + cv.width / 2, cy: cv.top + cv.height / 2 };
});
await shot('fire-fx-wide', { x: c.cx - 120, y: c.cy - 230, width: 640, height: 460 });
await shot('fire-fx-squad', { x: c.cx - 110, y: c.cy - 80, width: 220, height: 160 });

check('페이지 오류 없음', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(failed === 0 ? '\n모든 항목 통과' : `\n실패 ${failed}개`);
process.exit(failed === 0 ? 0 : 1);

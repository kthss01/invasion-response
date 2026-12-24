// 수송기 엄호 사격 캡처와 화면 검사 (결정 99): 상황 카드 '적 떼 속 탈출'을 실제로 시작해 접근·하강·탑승 장면을 찍는다.
// 엄호 사격이 그려지는지, 무전이 뜨는지, 효과 수가 상한 안인지, 움직임 줄이기에서 탄피가 없는지도 본다.
// 사용법: node scripts/shots-cover.mjs <E2E 빌드 URL> [폴더]
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const [url = 'http://localhost:4174/invasion-response/', dir] = process.argv.slice(2);
if (dir) mkdirSync(dir, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
let failed = 0;
const check = (name, ok, extra = '') => {
  if (!ok) failed++;
  console.log(`${ok ? '통과' : '실패'}  ${name}${extra === '' ? '' : ` — ${extra}`}`);
};

async function scene(calm) {
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.addInitScript((c) => localStorage.setItem('sl-visual', JSON.stringify({ fx: 'normal', shake: 'normal', reduceMotion: c })), calm);
  await page.goto(`${url}?campaign`, { waitUntil: 'load' });
  await page.waitForSelector('.title-screen:not(.hidden) .menu-btn');
  await page.locator('[data-menu="sandbox"]').click();
  await page.locator('[data-scenario="extraction-cover"]').click();
  await page.locator('[data-action="scenario-start"]').click();
  await page.waitForFunction(() => window.__sl.app.mode === 'run' && window.__sl.app.state.dropship);
  await page.evaluate(() => window.__sl.imagesSettled());
  const name = calm ? 'calm' : 'normal';
  const shot = (n) => dir && page.screenshot({ path: `${dir}/${name}-${n}.png` });
  /** 착륙 sec 초 전으로 건너뛰고 분대를 착륙 지점에서 (dx, dy) 떨어진 곳에 둔다 */
  const jump = (sec, dx, dy) =>
    page.evaluate(([t, x, y]) => {
      const sl = window.__sl;
      const s = sl.app.state;
      s.sandbox.invincible = true;
      s.shift.pendingPicks = -1e6; // 캡처 중에는 전술 고르기 창을 열지 않는다
      sl.fastForwardAuto((s.dropship.arriveTick - s.tick) / 60 - t);
      sl.moveSquad(s.dropship.x + x, s.dropship.y + y);
    }, [sec, dx, dy]);
  const info = () =>
    page.evaluate(() => {
      const { app } = window.__sl;
      const s = app.state;
      return { phase: s.dropship?.phase, shots: s.dropship?.cover?.shots ?? 0, kills: s.dropship?.cover?.kills ?? 0, view: app.tactical.dropship.cover.counts(), radio: s.radio.log.some((r) => r.text.includes('엄호 사격 개시')), enemies: s.enemies.length, taken: s.squad.length };
    });
  await jump(10.3, -250, 60);
  await page.waitForTimeout(150);
  const before = await info();
  await shot('0-before');
  await page.waitForFunction(() => (window.__sl.app.state.dropship.cover?.shots ?? 0) > 24, null, { timeout: 20000 });
  const hover = await info();
  await shot('1-cover');
  await page.waitForFunction(() => window.__sl.app.state.dropship.arriveTick - window.__sl.app.state.tick < 5 * 60, null, { timeout: 30000 });
  await shot('2-lane');
  // 분대가 멀리 묶여 있을 때: 수송기는 화면 밖이고, 돌아오는 길의 적을 쏜다
  await jump(4.5, -1300, 120);
  const farBefore = (await info()).kills;
  await page.waitForTimeout(2200);
  const far = await info();
  await shot('5-far');
  check(`${name}: 멀리 있어도 돌아오는 길을 쏜다`, far.kills > farBefore, `${farBefore} → ${far.kills}`);
  await jump(1.6, -90, 30);
  await page.waitForTimeout(500);
  await shot('3-descent');
  await page.waitForFunction(() => window.__sl.app.state.dropship.phase === 'landed', null, { timeout: 20000 });
  await page.waitForTimeout(400);
  const landed = await info();
  await shot('4-landed');
  check(`${name}: 시작 전에는 쏘지 않는다`, before.shots === 0, JSON.stringify(before));
  check(`${name}: 엄호 사격이 그려지고 무전이 남는다`, hover.shots > 20 && hover.view.shots > 0 && hover.view.shots <= 16 && hover.radio, JSON.stringify(hover));
  check(`${name}: 탄피 ${calm ? '없음 (움직임 줄이기)' : '있음'}`, calm ? hover.view.casings === 0 : hover.view.casings > 0);
  check(`${name}: 착륙한 뒤에도 쏜다`, landed.shots > hover.shots, JSON.stringify(landed));
  check(`${name}: 페이지 오류 없음`, errors.length === 0, errors.join(' | '));
  await page.close();
}
// 두 설정을 함께 돌려 시간을 줄인다
await Promise.all([scene(false), scene(true)]);
await browser.close();
process.exit(failed ? 1 : 0);

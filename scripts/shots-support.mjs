// 본부 지원(분대 스킬) 여섯 가지를 시간 순서로 찍는다 (19 문서 4절). 테스트 모드의 상황 카드로 시작해 바로 부르고, 정해 둔 때마다 캡처한다.
// E2E 전용 빌드(vite build --mode e2e)의 검증 훅(window.__sl)을 쓴다.
// 사용법: node scripts/shots-support.mjs <URL> <스크린샷 폴더> [일감...]
//   일감 = 특기[:단계][:indoor][:calm]  예: storm  storm:1  battery:3:indoor  breach:2:calm
//   일감이 없으면 여섯 특기를 3단계 야외로 찍는다
import { chromium } from 'playwright-core';

const [url = 'http://localhost:4561/invasion-response/', dir = '.', ...asked] = process.argv.slice(2);
/** 특기마다 부른 뒤 찍는 때(초): 예고 → 본 효과 → 흔적 */
const TIMES = {
  storm: [0.25, 0.8, 1.2, 1.4, 1.6, 1.9, 2.6, 4.5, 7.5],
  battery: [0.3, 0.7, 1.0, 1.3, 1.8, 2.6, 4, 8],
  drill: [0.3, 0.8, 1.2, 1.6, 2.2, 3, 4.5],
  breach: [0.3, 0.8, 1.4, 2.2, 3.2, 4.5, 6, 9],
  frost: [0.3, 0.8, 1.2, 1.45, 1.8, 2.6, 5, 8],
  sapper: [0.15, 0.4, 0.8, 1.6, 3, 6, 13.2],
};
const jobs = (asked.length > 0 ? asked : Object.keys(TIMES)).map((j) => {
  const [id, ...opt] = j.split(':');
  return { id, rank: Number(opt.find((o) => /^[123]$/.test(o)) ?? 3), indoor: opt.includes('indoor'), calm: opt.includes('calm') };
});

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: Number(process.env.H ?? 720) } });
const errors = [];
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`));
const ev = (fn, arg) => page.evaluate(fn, arg);

/** 상황 카드로 작전을 시작한다 (실내는 카드 설정의 맵을 비행체 안으로 바꾼다) */
async function startCard(id, indoor) {
  await page.goto(`${url}${url.includes('?') ? '&' : '?'}campaign`, { waitUntil: 'load' });
  await page.waitForSelector('.title-screen:not(.hidden) .menu-btn');
  await ev(() => window.__sl.imagesSettled());
  await page.locator('[data-menu="sandbox"]').click();
  await page.locator(`[data-scenario="${id}"]`).click();
  if (indoor) await page.locator('[data-field="q-interior"]').selectOption({ label: '내려앉은 비행체 내부' });
  await page.locator('[data-action="scenario-start"]').click();
  await page.waitForFunction(() => window.__sl.app.mode === 'run');
}

for (const job of jobs) {
  const name = `${job.id}-r${job.rank}${job.indoor ? '-in' : ''}${job.calm ? '-calm' : ''}`;
  await startCard(`squad-${job.id}`, job.indoor);
  if (job.calm) await page.emulateMedia({ reducedMotion: 'reduce' });
  // 적이 다가올 때까지 조금 흘려보낸 뒤 부른다. 전술 고르기 창은 첫 선택지로 넘긴다
  const info = await ev(({ rank, wait }) => {
    const sl = window.__sl;
    const app = sl.app;
    sl.tank();
    for (let i = 0; i < wait * 4; i++) {
      sl.fastForward(0.25);
      if (app.state.phase === 'levelup') app.choose(0);
    }
    sl.tank();
    const run = app.state.squadSkill;
    if (!run) return null;
    if (app.state.shift) app.state.shift.xpNext = 1e9; // 찍는 동안 전술 고르기 창이 뜨지 않게
    run.rank = rank;
    run.cooldownLeft = 0;
    app.state.commands.push({ type: 'callSupport' });
    return { id: run.id, rank: run.rank, indoor: app.state.walls !== null, enemies: app.state.enemies.filter((e) => e.alive).length };
  }, { rank: job.rank, wait: job.indoor ? 6 : 3 });
  console.log(name, JSON.stringify(info));
  const t0 = Date.now();
  for (const t of TIMES[job.id]) {
    // 실제 시간으로 흘려보낸다 (연출은 프레임 시간으로 돈다). 고르기 창이 뜨면 넘기고, 대원은 계속 버티게 한다
    while (Date.now() - t0 < t * 1000) {
      await ev(() => {
        const app = window.__sl.app;
        if (app.state?.phase === 'levelup') app.choose(0);
        window.__sl.tank();
      });
      await page.waitForTimeout(Math.min(60, Math.max(1, t * 1000 - (Date.now() - t0))));
    }
    if (await ev(() => window.__sl.app.state?.phase === 'levelup' && (window.__sl.app.choose(0), true))) await page.waitForTimeout(120);
    await page.screenshot({ path: `${dir}/${name}-${String(Math.round(t * 100)).padStart(4, '0')}.png` });
  }
  const left = await ev(() => {
    const r = window.__sl.app.state.squadSkill;
    return { uses: r.uses, kills: r.kills, bombs: r.bombs.length, burns: r.burns.length, drones: r.drones.length, heli: !!r.heli, crates: r.crates.length, post: !!r.post };
  });
  console.log('  ', JSON.stringify(left));
}
console.log(errors.length === 0 ? '오류 없음' : errors.join('\n'));
// 브라우저가 닫히기를 오래 기다리지 않는다
await Promise.race([browser.close(), new Promise((done) => setTimeout(done, 3000))]);
process.exit(errors.length === 0 ? 0 : 1);

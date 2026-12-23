// 미니맵·목표 방향 안내 화면 캡처와 성능 비교 (결정 66). E2E 빌드의 검증 훅을 쓴다.
// 캡처: node scripts/shots-minimap.mjs shots <URL> <저장 폴더> <접두사> [장면,장면…] [--size=1280x720,1366x768]
// 성능: node scripts/shots-minimap.mjs perf <URL[,URL…]> [측정초] [횟수] [--mode=small|large|hidden]   (적 350마리, 이동 중)
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const args = process.argv.slice(2);
const flag = (name, fallback) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const [mode, url, ...rest] = args.filter((a) => !a.startsWith('--'));
const sizes = flag('size', '1280x720').split(',').map((s) => s.split('x').map(Number));

/** 장면: 작전 종류와, 보여 주고 싶은 상태를 만드는 함수(페이지 안에서 돈다) */
const SCENES = {
  recover: { kind: 'recover' },
  /** 잔해가 화면 안이지만 분대 카드·목표 줄 뒤에 있을 때 */
  hidden: { kind: 'recover', setup: (sl) => sl.moveSquad(sl.app.state.objective.debris[0].x, sl.app.state.objective.debris[0].y + 270) },
  extract: { kind: 'recover', setup: (sl) => { sl.completeObjective(); sl.moveSquad(0, 0); } },
  capture: { kind: 'capture', at: 75 },
  rescue: { kind: 'rescue' },
  destroy: { kind: 'destroy' },
  defuse: { kind: 'defuse' },
  escort: { kind: 'escort', setup: (sl) => { const o = sl.app.state.objective; sl.moveSquad(o.vehicle.x + o.dirX * 700, o.vehicle.y + o.dirY * 700 + 60); } },
  /** 야간 시야: 시민이 화면 안이지만 어둠에 가린다 */
  night: { story: 'ch4-night-of-fear', kind: 'rescue', setup: (sl) => { const c = sl.app.state.objective.civilians[0]; sl.moveSquad(c.x - 430, c.y - 60); } },
  /** 쓰러진 대원을 두고 떨어졌을 때 */
  downed: { kind: 'recover', setup: (sl) => { const s = sl.app.state; const m = s.squad[3]; Object.assign(m, { hp: 0, state: 'downed', bleed: 25, bleedMax: 25 }); sl.moveSquad(s.player.x + 900, s.player.y); m.x -= 900; } },
};

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const errors = [];
async function open(w, h, at = url) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`));
  await page.goto(at, { waitUntil: 'load' });
  await page.waitForFunction(() => '__sl' in window);
  await page.evaluate(() => window.__sl.imagesSettled());
  return page;
}

if (mode === 'shots') {
  const [dir, prefix, only] = rest;
  mkdirSync(dir, { recursive: true });
  const queue = sizes.flatMap(([w, h]) => (only ? only.split(',') : Object.keys(SCENES)).map((name) => [w, h, name]));
  // 페이지 셋이 장면을 나눠 찍는다 (장면끼리는 서로 기대지 않는다)
  await Promise.all(Array.from({ length: Math.min(3, queue.length) }, async () => {
    const page = await open(...sizes[0]);
    for (let job = queue.shift(); job; job = queue.shift()) {
      const [w, h, name] = job;
      await page.setViewportSize({ width: w, height: h });
      const sc = SCENES[name];
      await page.evaluate(
        ([kind, story, at, setup]) => {
          const sl = window.__sl;
          sl.app.startRun(42); // 기본 분대를 빌려 쓴다
          const squad = sl.app.state.launch.squad;
          const mission = { id: 'shot', kind, title: '', region: '', difficulty: 1, story: !!story, chapterId: story, rewards: {}, threatOnIgnore: 0, seed: 42 };
          sl.app.startCampaignRun({ mission, squad, threat: 2 }, 42);
          sl.tank(400);
          sl.fastForward(at);
          if (setup) new Function(`return (${setup})`)()(sl);
          sl.fastForward(0.5);
        },
        [sc.kind, sc.story, sc.at ?? 20, sc.setup?.toString()],
      );
      await page.waitForTimeout(350);
      await page.screenshot({ path: `${dir}/${prefix}-${name}-${w}.png` });
    }
    await page.close();
  }));
} else if (mode === 'perf') {
  // 빌드들을 번갈아 재서 컴퓨터의 다른 부하가 한쪽에만 걸리지 않게 한다
  const seconds = Number(rest[0] ?? 4);
  const rounds = Number(rest[1] ?? 3);
  const view = flag('mode', null);
  const pages = [];
  for (const u of url.split(',')) {
    const page = await open(...sizes[0], u);
    await page.evaluate((view) => {
      const sl = window.__sl;
      sl.startChapter(2, 42); // 회수 작전: 목표와 전리품이 함께 있다
      sl.stressFixture(350, true);
      for (let i = 0; i < 60; i++) sl.app.state.loot.drops.push({ id: 9000 + i, x: Math.cos(i) * (200 + i * 20), y: Math.sin(i) * (200 + i * 20), key: 'sample', amount: 1, alive: true, tick: 0 });
      if (view) sl.app.minimap?.setMode(view);
    }, view);
    pages.push({ u, page });
  }
  for (let r = 1; r <= rounds; r++) {
    for (const { u, page } of pages) {
      await page.bringToFront();
      await page.evaluate(() => window.__sl.app.resume());
      await page.keyboard.down(r % 2 ? 'KeyD' : 'KeyA');
      await page.waitForTimeout(700);
      await page.evaluate(() => window.__sl.startMetrics());
      await page.waitForTimeout(seconds * 1000);
      const m = await page.evaluate(() => window.__sl.stopMetrics());
      await page.keyboard.up(r % 2 ? 'KeyD' : 'KeyA');
      console.log(`${r}회 ${new URL(u).port}  프레임 간격 p50 ${m.frame.p50} p95 ${m.frame.p95}  그리기 p50 ${m.render.p50} p95 ${m.render.p95}  (프레임 ${m.frame.n}, 적 ${m.enemies})`);
    }
  }
  // 새로 더한 일만 따로: 미니맵 한 번 그리기와 화살표 한 프레임 (ms)
  for (const { u, page } of pages) {
    const cost = await page.evaluate(() => {
      const { app } = window.__sl;
      if (!app.minimap) return null;
      const med = (fn) => {
        const t = [];
        for (let i = 0; i < 300; i++) {
          const a = performance.now();
          for (let k = 0; k < 5; k++) fn();
          t.push((performance.now() - a) / 5);
        }
        return +t.sort((a, b) => a - b)[150].toFixed(3);
      };
      const view = { cx: 640, cy: 360, halfW: 640, halfH: 360, scale: 1 };
      const ctx = document.getElementById('game').getContext('2d');
      return { small: med(() => app.minimap.draw(app.state, 'small')), large: med(() => app.minimap.draw(app.state, 'large')), arrows: med(() => app.compass.layer(ctx, app.state, view)) };
    });
    if (cost) console.log(`${new URL(u).port}  미니맵 한 번: 작게 ${cost.small}ms, 크게 ${cost.large}ms (초당 10번)  화살표 한 프레임: ${cost.arrows}ms`);
  }
}
if (errors.length) console.log('오류:', errors.join(' | '));
// 부하가 크면 브라우저를 닫는 데 오래 걸린다. 5초만 기다리고 끝낸다 (남은 브라우저는 playwright 가 프로세스 종료 때 함께 끈다)
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 5000))]);
process.exit(errors.length ? 1 : 0);

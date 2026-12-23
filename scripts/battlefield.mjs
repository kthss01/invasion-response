// 전장 바닥 확인·측정 (E2E 빌드의 검증 훅 사용).
// 장소별 스크린샷:  node scripts/battlefield.mjs shots <URL> <저장 폴더> [접두사] [장소,장소…] [--clean|--crowd] [--size=1366x768]
// 프레임 비용:      node scripts/battlefield.mjs perf <URL> [장소] [측정초]
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

/** 장소를 고르는 미션 입력 (src/presentation/terrain/places.ts 와 같은 규칙) */
const MISSIONS = {
  suburb: { story: true, chapterId: 'ch1-first-signal' },
  crash: { story: true, chapterId: 'ch2-crash-site', kind: 'recover' },
  forest: { story: true, chapterId: 'ch3-hunt', kind: 'capture' },
  downtown: { story: true, chapterId: 'ch4-night-of-fear', kind: 'rescue' },
  outpost: { story: true, chapterId: 'ch5-backtrace', kind: 'destroy' },
  nest: { story: true, chapterId: 'ch6-nest' },
  source: { story: true, chapterId: 'ch7-source' },
  industrial: { region: '외곽 정유 단지' },
  research: { region: '대학 연구동' },
  farmland: { region: '농업 연구 단지' },
};

const [mode, url, ...rest] = process.argv.slice(2);
const flags = rest.filter((a) => a.startsWith('--'));
const args = rest.filter((a) => !a.startsWith('--'));
const size = (flags.find((f) => f.startsWith('--size='))?.slice(7) ?? '1366x768').split('x').map(Number);

const start = (page, place, seed = 42) =>
  page.evaluate(
    ([m, seed]) => {
      const sl = window.__sl;
      sl.app.startRun(seed); // 기본 분대를 빌려 쓴다
      const squad = sl.app.state.launch.squad;
      const mission = { id: 'shot', kind: 'eliminate', title: '', region: '', difficulty: 1, story: false, rewards: {}, threatOnIgnore: 0, seed, ...m };
      sl.app.startCampaignRun({ mission, squad, threat: 0 }, seed);
      sl.tank();
    },
    [MISSIONS[place], seed],
  );

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const errors = [];
const open = async (w, h) => {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`));
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => '__sl' in window);
  await page.evaluate(() => window.__sl.imagesSettled());
  return page;
};

if (mode === 'shots') {
  const dir = args[0] ?? 'screenshots';
  const prefix = args[1] ?? 'after';
  const places = args[2] ? args[2].split(',') : Object.keys(MISSIONS);
  mkdirSync(dir, { recursive: true });
  // 장소마다 독립된 페이지에서 동시에 찍는다
  await Promise.all(
    places.map(async (place) => {
      const page = await open(size[0], size[1]);
      await start(page, place);
      if (flags.includes('--crowd')) {
        // 적 200 + 보스 돌진 예고: 배경 위에서 유닛·예고가 먼저 보이는지 확인한다
        await page.evaluate(() => {
          const sl = window.__sl;
          sl.stressFixture(200, true);
          sl.fastForwardAuto(1.5);
          const { boss, player } = sl.app.state;
          boss.x = player.x + 330;
          boss.y = player.y - 90;
          // 촬영용: 피격 섬광·출현 배너가 화면을 덮지 않게 한다
          Object.defineProperty(sl.app.renderer, 'hurtFlash', { get: () => 0, set: () => {} });
          document.querySelectorAll('.banner').forEach((e) => { e.style.visibility = 'hidden'; });
          if (boss.brain) Object.assign(boss.brain, { mode: 'telegraph', timer: 0.2, dirX: -0.965, dirY: 0.263 });
        });
        await page.waitForTimeout(150);
      } else if (!flags.includes('--clean')) await page.evaluate(() => window.__sl.fastForwardAuto(55));
      else await page.evaluate(() => { window.__sl.app.state.time = 10; });
      if (!flags.includes('--crowd')) await page.waitForTimeout(700);
      await page.screenshot({ path: `${dir}/${prefix}-${place}.jpg`, type: 'jpeg', quality: 84 });
      await page.close();
    }),
  );
  console.log(`저장: ${dir}/${prefix}-*.jpg (${places.length}장)`);
} else {
  const place = args[0] ?? 'suburb';
  const sec = Number(args[1] ?? 12);
  const page = await open(1280, 720);
  await start(page, place);
  await page.evaluate(() => window.__sl.stressFixture(350, true));
  // 구획이 계속 새로 그려지도록 한 방향으로 달린다
  await page.keyboard.down('KeyD');
  await page.waitForTimeout(3000);
  await page.evaluate(() => window.__sl.startMetrics());
  await page.waitForTimeout(sec * 1000);
  const r = await page.evaluate(() => window.__sl.stopMetrics());
  const terrain = await page.evaluate(() => window.__sl.sprites().terrain ?? null);
  console.log(JSON.stringify({ place, frame: r.frame, render: r.render, sim: r.simPerFrame, dropped: r.droppedFrames, enemies: r.enemies, terrain }));
}
// 고부하 페이지를 닫을 때 종료 응답이 늦어도 멈춰 있지 않게 한다 (브라우저는 프로세스가 끝날 때 함께 정리된다)
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 5000))]);
if (errors.length) console.log(`오류: ${errors.slice(0, 5).join(' | ')}`);
process.exit(errors.length ? 1 : 0);

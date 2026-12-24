// 공중전 브라우저 성능 측정. 고정 부하 fixture(무적, 죽지 않는 요격정 n 기, 보스 + 쉬지 않는 탄막, 보조 화기 최대)를
// 실시간 봇 조종으로 돌리며 frame/sim/render 시간 분포와 동시 개체 수를 기록한다.
// 사용법: node scripts/perf-air.mjs <e2e 빌드 URL> [warmup초] [측정초] [--headed] [--only=이름 일부]
import { chromium } from 'playwright-core';

const url = process.argv[2] ?? 'http://localhost:4174/invasion-response/';
const warmup = Number(process.argv[3] ?? 4);
const measure = Number(process.argv[4] ?? 12);
const headed = process.argv.includes('--headed');
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7);
const scenarios = [
  { name: 'normal (요격정 80 + 보스 탄막)', n: 80, weapon: 'air-missile', hull: 'interceptor' },
  { name: 'stress (요격정 160 상한 + 보스 탄막, 기관포 최대)', n: 160, weapon: 'air-cannon', hull: 'interceptor' },
  { name: 'stress (요격정 160 + 레이저)', n: 160, weapon: 'air-laser', hull: 'interceptor-adv' },
  { name: 'bullet-cap (요격정 160 + 적 탄 500 상한)', n: 160, weapon: 'air-pulse', hull: 'interceptor-adv', shots: 480 },
  { name: 'wing (편대 3기 + 요격정 80 + 보스 탄막)', n: 80, weapon: 'air-laser', hull: 'interceptor', missile: 'air-missile-multi', wing: ['air-cannon+air-missile', 'air-pulse+air-missile-heavy'] },
].filter((s) => !only || s.name.includes(only));

const browser = await chromium.launch({ channel: 'chrome', headless: !headed });
const results = [];
for (const sc of scenarios) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => '__air' in window);
  await page.evaluate((o) => window.__air.start({ ufo: 'command', weapon: o.weapon, missile: o.missile, wing: o.wing, hull: o.hull, bot: true, seed: 9 }), sc);
  await page.waitForFunction(() => window.__air.handle?.screen === 'run');
  await page.evaluate(([n, shots]) => window.__air.stress(n, shots), [sc.n, sc.shots ?? 0]);
  await page.waitForTimeout(warmup * 1000);
  await page.evaluate(() => window.__air.startMetrics());
  // 측정 중 최대 동시 개체 수
  const peak = { escorts: 0, enemyShots: 0, playerShots: 0 };
  const t0 = Date.now();
  while (Date.now() - t0 < measure * 1000) {
    const s = await page.evaluate(() => window.__air.snapshot());
    peak.escorts = Math.max(peak.escorts, s.escorts);
    peak.enemyShots = Math.max(peak.enemyShots, s.enemyShots);
    peak.playerShots = Math.max(peak.playerShots, s.playerShots);
    await page.waitForTimeout(500);
  }
  const r = await page.evaluate(() => window.__air.stopMetrics());
  const dpr = await page.evaluate(() => window.devicePixelRatio);
  results.push({ scenario: sc.name, dpr, peak, ...r });
  console.log(sc.name, JSON.stringify({ peak, frame: r.frame, sim: r.simPerFrame, render: r.render, dropped: r.droppedFrames }));
  await page.close();
}
await browser.close();
console.log(JSON.stringify({ headed, warmup, measure, results }, null, 2));

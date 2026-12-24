// 적 600마리와 일반인이 함께 있을 때의 프레임 시간 (결정 85). 같은 장면에서 일반인을 켠 구간과 끈 구간을 번갈아 잰다.
// 사용법: node scripts/perf-bystanders.mjs <e2e 빌드 URL> [적 수] [구간 초] [반복]
import { chromium } from 'playwright-core';

const url = process.argv[2] ?? 'http://localhost:4752/invasion-response/';
const n = Number(process.argv[3] ?? 600);
const sec = Number(process.argv[4] ?? 7);
const rounds = Number(process.argv[5] ?? 3);
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.goto(url, { waitUntil: 'load' });
await page.waitForFunction(() => '__sl' in window);
await page.evaluate(() => window.__sl.app.sandbox.open());
await page.locator('[data-scenario="bystander-street"]').click();
await page.locator('[data-action="head-start"]').click();
await page.waitForFunction(() => window.__sl.app.mode === 'run');
await page.evaluate((count) => {
  window.__sl.stressFixture(count, false);
  window.__run = window.__sl.app.state.bystanders;
  // 최악의 경우를 유지한다: 사람이 늘 상한 가까이 있게 채우고, 닿아도 쓰러지지 않게 한다
  setInterval(() => {
    const b = window.__run;
    b.wavesLeft = 9;
    if (b.people.length < 10) b.waveIn = 0;
    for (const p of b.people) p.hurt = false;
  }, 100);
}, n);
await page.keyboard.down('KeyD');
await page.waitForTimeout(3000);
const rows = [];
for (let r = 0; r < rounds; r++) for (const on of r % 2 ? [true, false] : [false, true]) {
  await page.evaluate((v) => {
    const s = window.__sl.app.state;
    if (v) s.bystanders = window.__run;
    else delete s.bystanders;
  }, on);
  await page.waitForTimeout(800);
  await page.evaluate(() => window.__sl.startMetrics());
  await page.waitForTimeout(sec * 1000);
  const m = await page.evaluate(() => ({ ...window.__sl.stopMetrics(), people: window.__sl.app.state.bystanders?.people.length ?? 0 }));
  rows.push({ on, ...m });
  console.log(on ? '켬' : '끔', `사람 ${m.people} 적 ${m.enemies} | 프레임 p50 ${m.frame.p50} p95 ${m.frame.p95} | 틱 p50 ${m.tick.p50} p95 ${m.tick.p95} | 그리기 p50 ${m.render.p50} p95 ${m.render.p95} (ms)`);
}
const avg = (on, f) => (rows.filter((r) => r.on === on).reduce((a, r) => a + f(r), 0) / rounds).toFixed(2);
for (const [name, f] of [['프레임 p50', (r) => r.frame.p50], ['프레임 p95', (r) => r.frame.p95], ['틱 p50', (r) => r.tick.p50], ['틱 p95', (r) => r.tick.p95], ['그리기 p50', (r) => r.render.p50], ['그리기 p95', (r) => r.render.p95]]) console.log(`${name}: 끔 ${avg(false, f)} → 켬 ${avg(true, f)} ms`);
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 5000))]); // 부하가 걸린 화면은 닫는 데 오래 걸릴 때가 있다
process.exit(0);

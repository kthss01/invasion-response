// 엄호 사격의 프레임 비용 (결정 99): 적 600, 뱀서 전환 장면에서 사격과 그림을 켠 것과 끈 것을 번갈아 잰다.
// 처치 수가 달라 적이 줄지 않게 계속 채운다(lib/fx-scene.mjs). 수송기는 두 조건 모두 떠 있는 채로 둔다.
// 사용법: node scripts/perf-cover.mjs <E2E 빌드 URL> [--enemies 600] [--measure 6] [--rounds 2]
import { chromium } from 'playwright-core';
import { fxScene } from './lib/fx-scene.mjs';

const args = process.argv.slice(2);
const url = args.find((a) => a.startsWith('http')) ?? 'http://localhost:4174/invasion-response/';
const opt = (name, def) => (args.includes(name) ? Number(args[args.indexOf(name) + 1]) : def);
const enemies = opt('--enemies', 600);
const measure = opt('--measure', 6);
const rounds = opt('--rounds', 2);
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const all = { off: [], on: [] };
for (let r = 0; r < rounds; r++) {
  // 순서를 번갈아 앞뒤 조건의 치우침을 줄인다
  for (const mode of r % 2 ? ['on', 'off'] : ['off', 'on']) {
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
    await page.goto(url, { waitUntil: 'load' });
    await page.waitForFunction(() => '__sl' in window);
    await page.evaluate(() => window.__sl.imagesSettled());
    await page.evaluate(() => {
      const app = window.__sl.app;
      const start = app.startCampaignRun.bind(app);
      app.startCampaignRun = (l, s) => start({ ...l, survivorShift: {} }, s);
    });
    await page.evaluate(fxScene, { enemies, boss: false, explosions: false, hp: 40 });
    await page.evaluate((m) => {
      const { app } = window.__sl;
      const s = app.state;
      s.shift.pendingPicks = -1e6;
      s.commands.push({ type: 'requestExtraction' });
      clearInterval(window.__shipTimer);
      window.__shipTimer = setInterval(() => {
        const ship = s.dropship;
        if (!ship) return;
        // 착륙 지점을 분대 위에 두고 착륙을 계속 미룬다: 재는 내내 쏜다
        ship.x = s.player.x + 60;
        ship.y = s.player.y;
        ship.arriveTick = s.tick + 6 * 60;
        if (m === 'off' && ship.cover) ship.cover.cooldown = 1e9;
      }, 30);
    }, mode);
    await page.waitForTimeout(2500);
    const shots0 = await page.evaluate(() => (window.__sl.startMetrics(), window.__sl.app.state.dropship.cover?.shots ?? 0));
    await page.waitForTimeout(measure * 1000);
    const m = await page.evaluate(() => ({ ...window.__sl.stopMetrics(), shots: window.__sl.app.state.dropship.cover?.shots ?? 0 }));
    all[mode].push(m);
    console.log(`엄호 ${mode === 'on' ? '켬' : '끔'} ${r + 1}회 | 그리기 p50 ${m.render.p50} p95 ${m.render.p95} | 프레임 p50 ${m.frame.p50} p95 ${m.frame.p95} | 규칙 p95 ${m.simPerFrame.p95} | 적 ${m.enemies} 발 ${m.shots - shots0} 프레임 ${m.frame.n}`);
    await page.close();
  }
}
await browser.close();
const mean = (a) => (a.reduce((x, y) => x + y, 0) / a.length).toFixed(2);
for (const [k, rs] of Object.entries(all)) console.log(`엄호 ${k === 'on' ? '켬' : '끔'} 평균: 그리기 p50 ${mean(rs.map((x) => x.render.p50))} p95 ${mean(rs.map((x) => x.render.p95))} | 프레임 p95 ${mean(rs.map((x) => x.frame.p95))} | 규칙 p95 ${mean(rs.map((x) => x.simPerFrame.p95))}`);

// 뱀서 전환의 많은 적 측정: 적 600 유지(계속 처치·보충), 지원 화기와 강화 모두 3단계(실제로는 여섯 종류씩이라 더 무거운 조건이다), 조각이 계속 쏟아지는 장면.
// 같은 장면에서 화면 효과(shift/ 와 무리 줄이기)를 켠 것과 끈 것을 번갈아 재서 이 효과가 더하는 비용을 가른다.
// 사용법: node scripts/perf-shift.mjs <E2E 빌드 URL> [--enemies 600] [--measure 6] [--rounds 2] [--shot 파일.png]
import { chromium } from 'playwright-core';
import { fxScene } from './lib/fx-scene.mjs';

const args = process.argv.slice(2);
const url = args.find((a) => a.startsWith('http')) ?? 'http://localhost:4174/invasion-response/';
const opt = (name, def) => (args.includes(name) ? Number(args[args.indexOf(name) + 1]) : def);
const enemies = opt('--enemies', 600);
const measure = opt('--measure', 6);
const rounds = opt('--rounds', 2);
const shot = args.includes('--shot') ? args[args.indexOf('--shot') + 1] : null;
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const all = { on: [], off: [] };
for (let r = 0; r < rounds; r++) {
  for (const mode of ['on', 'off']) {
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
    await page.goto(url, { waitUntil: 'load' });
    await page.waitForFunction(() => '__sl' in window);
    await page.evaluate(() => window.__sl.imagesSettled());
    // 출격 데이터에 뱀서 전환을 넣은 뒤 이펙트 측정과 같은 장면을 만든다
    await page.evaluate(() => {
      const app = window.__sl.app;
      const start = app.startCampaignRun.bind(app);
      app.startCampaignRun = (l, s) => start({ ...l, survivorShift: {} }, s);
    });
    await page.evaluate(fxScene, { enemies, boss: true, explosions: false, hp: 40 });
    await page.evaluate((m) => {
      const { app } = window.__sl;
      const s = app.state;
      for (const k of Object.keys(s.shift.tactics)) s.shift.tactics[k] = 3;
      s.weaponLevels.orbit = s.weaponLevels.pulse = 3;
      s.shift.pendingPicks = -1e6; // 측정 중에는 고르기 창을 열지 않는다
      if (m === 'off') for (const k of ['handle', 'drawUnder', 'drawMid', 'drawTop']) app.renderer.shift[k] = () => {};
    }, mode);
    await page.waitForTimeout(2500);
    const k0 = await page.evaluate(() => (window.__sl.startMetrics(), window.__sl.app.state.kills));
    await page.waitForTimeout(measure * 1000);
    const m = await page.evaluate(() => ({ ...window.__sl.stopMetrics(), kills: window.__sl.app.state.kills, shards: window.__sl.app.state.shift.shards.length, fx: window.__sl.app.renderer.shift.counts() }));
    if (mode === 'on' && r === 0 && shot) await page.screenshot({ path: shot });
    all[mode].push(m);
    console.log(`효과 ${mode === 'on' ? '켬' : '끔'} ${r + 1}회 | 그리기 p50 ${m.render.p50} p95 ${m.render.p95} p99 ${m.render.p99} | 프레임 p50 ${m.frame.p50} p95 ${m.frame.p95} 최대 ${m.frame.max} | 규칙 p95 ${m.simPerFrame.p95} | 적 ${m.enemies} 처치 ${m.kills - k0} 조각 ${m.shards} 프레임 ${m.frame.n}`);
    await page.close();
  }
}
await browser.close();
const med = (a) => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)];
for (const [k, rs] of Object.entries(all)) console.log(`효과 ${k === 'on' ? '켬' : '끔'} 중앙값: 그리기 p50 ${med(rs.map((x) => x.render.p50))} p95 ${med(rs.map((x) => x.render.p95))} | 프레임 p95 ${med(rs.map((x) => x.frame.p95))}`);

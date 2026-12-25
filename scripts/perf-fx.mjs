// 지상 전투 이펙트 비용 측정: 적 350(--enemies 로 바꾼다) 유지(계속 처치·보충) + 분대 6명(총기 4계열 × 단계 3종) + 보스 + 주기적 폭발.
// 빌드 두 개(작업 전·후)를 번갈아 재서 다른 작업의 부하가 한쪽에만 실리지 않게 한다.
// render = 그리기 명령 시간(JS), frame = 프레임 제한을 푼 상태의 전체 프레임 간격(래스터 포함).
// 사용법: node scripts/perf-fx.mjs <URL A> [URL B] [--rounds 2] [--measure 8] [--enemies 350] [--reduced] [--fx low|high] [--capped]
import { chromium } from 'playwright-core';
import { fxScene } from './lib/fx-scene.mjs';

const args = process.argv.slice(2);
const urls = args.filter((a) => a.startsWith('http'));
const opt = (name, def) => (args.includes(name) ? Number(args[args.indexOf(name) + 1]) : def);
const rounds = opt('--rounds', 2);
const measure = opt('--measure', 8);
const enemies = opt('--enemies', 350);
const level = args.includes('--fx') ? args[args.indexOf('--fx') + 1] : null;
const reduced = args.includes('--reduced');
const flags = args.includes('--capped') ? [] : ['--disable-frame-rate-limit', '--disable-gpu-vsync'];
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: flags });
const results = [];
for (let r = 0; r < rounds; r++) {
  for (const [i, url] of urls.entries()) {
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, reducedMotion: reduced ? 'reduce' : 'no-preference' });
    if (level) await page.addInitScript((fx) => localStorage.setItem('sl-visual', JSON.stringify({ fx })), level);
    await page.goto(url, { waitUntil: 'load' });
    await page.waitForFunction(() => '__sl' in window);
    await page.evaluate(() => window.__sl.imagesSettled());
    await page.evaluate(fxScene, { enemies, boss: true, explosions: true });
    await page.waitForTimeout(2500);
    await page.evaluate(() => window.__sl.startMetrics());
    await page.waitForTimeout(measure * 1000);
    const m = await page.evaluate(() => ({ ...window.__sl.stopMetrics(), kills: window.__sl.app.state.kills, fx: window.__slFx?.counts?.() ?? null }));
    results.push({ build: 'AB'[i], round: r + 1, ...m });
    console.log('AB'[i], r + 1, `render p50 ${m.render.p50} p95 ${m.render.p95} p99 ${m.render.p99} | frame p50 ${m.frame.p50} p95 ${m.frame.p95} | sim p95 ${m.simPerFrame.p95} | 적 ${m.enemies} 처치 ${m.kills} 프레임 ${m.frame.n}`, m.fx ? JSON.stringify(m.fx) : '');
    await page.close();
  }
}
await browser.close();
const med = (a) => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)];
for (const b of ['A', 'B'].slice(0, urls.length)) {
  const rs = results.filter((x) => x.build === b);
  console.log(`${b} 중앙값: render p50 ${med(rs.map((x) => x.render.p50))} p95 ${med(rs.map((x) => x.render.p95))} | frame p50 ${med(rs.map((x) => x.frame.p50))} p95 ${med(rs.map((x) => x.frame.p95))}`);
}

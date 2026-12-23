// 외계인 그림 프레임 비용 전후 비교: 같은 부하(적 n + 보스)에서 두 빌드를 번갈아 재고 render CPU 시간과 프레임 간격을 비교한다.
// 사용법: node scripts/alien-art-perf.mjs <변경 전 URL> <변경 후 URL> [적 수=350] [되풀이=2] [측정초=5]
// 번갈아 재는 이유: 다른 프로그램의 부하가 시간에 따라 변해도 두 빌드에 비슷하게 섞이게 한다.
import { chromium } from 'playwright-core';

const urls = { before: process.argv[2], after: process.argv[3] };
const n = Number(process.argv[4] ?? 350);
const rounds = Number(process.argv[5] ?? 2);
const sec = Number(process.argv[6] ?? 5);
const browser = await chromium.launch({ channel: 'chrome', headless: true });
for (let i = 0; i < rounds; i++) {
  for (const name of i % 2 ? ['after', 'before'] : ['before', 'after']) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    await page.goto(urls[name], { waitUntil: 'load' });
    await page.waitForFunction(() => '__sl' in window);
    const r = await page.evaluate(async ([count, seconds]) => {
      const sl = window.__sl;
      const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
      await sl.imagesSettled();
      sl.app.startRun(42);
      sl.stressFixture(count, true);
      // 첫 1.5초는 처음 보는 칸을 굽는 구간, 그 뒤가 평상시
      sl.startMetrics();
      await wait(1500);
      const first = sl.stopMetrics();
      await wait(1500);
      sl.startMetrics();
      await wait(seconds * 1000);
      const steady = sl.stopMetrics();
      const s = sl.sprites();
      return { enemies: steady.enemies, buildMs: s.buildMs, mb: +(s.bytes / 1048576).toFixed(1), first: first.render, render: steady.render, frame: steady.frame };
    }, [n, sec]);
    const f = (x) => `${x.p50}/${x.p95}/${x.max}`;
    console.log(`${name.padEnd(6)} 적 ${r.enemies} 준비 ${r.buildMs}ms ${r.mb}MB | render p50/p95/최대 첫1.5초 ${f(r.first)} 평상시 ${f(r.render)} | 프레임 간격 ${f(r.frame)} (${r.frame.n}장)`);
    await page.close();
  }
}
await Promise.race([browser.close(), new Promise((ok) => setTimeout(ok, 2000))]);
process.exit(0);

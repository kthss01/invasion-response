// 브라우저 성능 측정 (docs/architecture/04-performance.md 의 normal/stress 시나리오 축약판).
// e2e 빌드에서 고정 부하 fixture 를 만들고 warmup 후 frame/sim/render 시간 분포를 기록한다.
// 사용법: node scripts/perf.mjs <e2e 빌드 URL> [warmup초] [측정초] [--headed] [--no-sprites]
// --no-sprites: 스프라이트 캐시 대신 도형 폴백 경로로 그려 비교한다.
import { chromium } from 'playwright-core';

const url = process.argv[2] ?? 'http://localhost:4174/invasion-response/';
const warmup = Number(process.argv[3] ?? 5);
const measure = Number(process.argv[4] ?? 20);
const headed = process.argv.includes('--headed');
const sprites = !process.argv.includes('--no-sprites');
const scenarios = [
  { name: 'normal (적 250 + 보스)', n: 250, boss: true },
  { name: 'threat-cap (적 350 + 보스, 위협도 상한 6.13)', n: 350, boss: true },
  { name: 'stress (적 500 + 보스)', n: 500, boss: true },
  { name: 'expansion (적 1000)', n: 1000, boss: false },
];

const browser = await chromium.launch({ channel: 'chrome', headless: !headed });
const results = [];
for (const sc of scenarios) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => '__sl' in window);
  await page.evaluate(([n, boss, on]) => {
    window.__sl.setSprites(on);
    window.__sl.app.startRun(42);
    window.__sl.stressFixture(n, boss);
  }, [sc.n, sc.boss, sprites]);
  // 플레이어를 원형으로 이동시켜 카메라·추적이 계속 변하게 한다
  await page.keyboard.down('KeyD');
  await page.waitForTimeout(warmup * 1000);
  await page.evaluate(() => window.__sl.startMetrics());
  await page.waitForTimeout(measure * 1000);
  await page.keyboard.up('KeyD');
  const r = await page.evaluate(() => window.__sl.stopMetrics());
  const dpr = await page.evaluate(() => window.devicePixelRatio);
  const spriteInfo = await page.evaluate(() => window.__sl.sprites());
  results.push({ scenario: sc.name, dpr, sprites: spriteInfo.active, ...r });
  console.log(sc.name, JSON.stringify(r));
  await page.close();
}
await browser.close();
console.log(JSON.stringify({ headed, sprites, warmup, measure, results }, null, 2));

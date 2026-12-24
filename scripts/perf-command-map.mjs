// 지휘소 지도 프레임 시간 측정 (결정 74 전후 비교). E2E 빌드를 띄운 뒤:
//   node scripts/perf-command-map.mjs [URL] [초]
// 시험용 지휘소(commandMock)를 1366×768 로 열고, 매 프레임 지도 그리기(CommandScreen.drawMap: 캔버스 + 핀 자리)의
// 걸린 시간과 실제 프레임 간격을 잰다. 다른 세션이 함께 돌면 CPU 부하가 커서 절댓값보다 같은 조건의 전후 비교로 읽는다.
import { chromium } from 'playwright-core';

const url = process.argv[2] ?? 'http://localhost:4421/invasion-response/';
const seconds = Number(process.argv[3] ?? 4);
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  await page.goto(url);
  await page.waitForFunction(() => window.__sl?.commandMock);
  await page.evaluate(() => window.__sl.commandMock());
  await page.waitForTimeout(800);
  const r = await page.evaluate(async (sec) => {
    const s = window.__slCommand.screen;
    const orig = s.drawMap.bind(s);
    const work = [];
    s.drawMap = (...a) => {
      const t0 = performance.now();
      orig(...a);
      work.push(performance.now() - t0);
    };
    const gaps = [];
    let last = 0;
    const end = performance.now() + sec * 1000;
    await new Promise((done) => {
      const tick = (ts) => {
        if (last) gaps.push(ts - last);
        last = ts;
        if (ts < end) requestAnimationFrame(tick);
        else done();
      };
      requestAnimationFrame(tick);
    });
    s.drawMap = orig;
    const q = (arr, p) => {
      const v = arr.slice().sort((a, b) => a - b);
      return v[Math.min(v.length - 1, Math.floor(v.length * p))];
    };
    return {
      frames: gaps.length,
      fps: +(1000 / (gaps.reduce((a, b) => a + b, 0) / gaps.length)).toFixed(1),
      gapP95: +q(gaps, 0.95).toFixed(2),
      drawMedian: +q(work, 0.5).toFixed(3),
      drawP95: +q(work, 0.95).toFixed(3),
      drawMax: +Math.max(...work).toFixed(3),
    };
  }, seconds);
  console.log(JSON.stringify(r));
} finally {
  await browser.close();
}

// 기지 방어전의 끊김과 부하 측정 (E2E 빌드의 검증 훅 사용).
// 첫 사용 끊김: node scripts/perf-hitch.mjs hitch <URL> [회차]
//   회차마다 새 브라우저(셰이더 캐시 없음)로 켜서 출격하고, 80ms 넘게 걸린 GPU 처리와 50ms 넘는 프레임 간격을 적는다.
//   GPU 처리의 "캔버스"는 전장 그림, "화면 요소"는 HUD 등 DOM 이다. 캔버스가 출격 뒤에 나오면 src/presentation/shaderWarmup.ts 에 빠진 조합이 있다.
// 적 수별 비용:   node scripts/perf-hitch.mjs load <URL> [측정초] [적 수,적 수…]
//   보통 기지 시설 방에서 좌우로 걸으며 잰다 (분대 칸이 바뀔 때마다 길을 새로 계산한다).
//   CPU 는 컴퓨터 전체 사용률이다. 브라우저를 켜기 전 값이 높으면 다른 작업 때문에 느려진 측정이다.
// URL 에 ?campaign 을 붙이면 배포 빌드와 같은 타이틀에서 시작한다.
import { cpus } from 'node:os';
import { chromium } from 'playwright-core';

const [mode, url, a, b] = process.argv.slice(2);

/** 컴퓨터 전체 CPU 사용률(%)을 재는 함수를 돌려준다. 부르면 처음 만든 때부터 지금까지의 평균 */
function cpuMeter() {
  const read = () => cpus().reduce((n, { times: t }) => ({ idle: n.idle + t.idle, all: n.all + t.user + t.nice + t.sys + t.idle + t.irq }), { idle: 0, all: 0 });
  const from = read();
  return () => {
    const to = read();
    return Math.round(100 * (1 - (to.idle - from.idle) / Math.max(1, to.all - from.all)));
  };
}

async function open(browser) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', (e) => console.log(`pageerror: ${e.message}`));
  return page;
}

async function launch(page) {
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => '__sl' in window);
  await page.evaluate(() => window.__sl.imagesSettled());
  await page.waitForTimeout(1500); // 타이틀을 보는 시간
  await page.evaluate(() => window.__sl.app.sandbox.open());
  await page.locator('[data-lab="ground"]').click();
  await page.locator('[data-preset="defend-base"]').click();
  await page.evaluate(() => performance.mark('launch'));
  await page.locator('[data-action="launch-ground"]').click();
  await page.waitForFunction(() => window.__sl.app.mode === 'run' && window.__sl.app.state?.objective.kind === 'defend');
}

/** 분대와 장치가 버티게 하고, 2막 침입 지점을 연다 */
const holdOut = (page) =>
  page.evaluate(() => {
    const sl = window.__sl;
    const s = sl.app.state;
    sl.tank();
    for (const g of s.garrison?.groups ?? []) for (const a of g.members) a.hp = a.maxHp = 1e12;
    for (const d of s.objective.devices) d.hp = d.maxHp = 1e12;
    for (const br of s.objective.breaches) if (br.act === 2) br.openTick = s.tick;
  });

if (mode === 'hitch') {
  for (let i = 1; i <= Number(a ?? 3); i++) {
    const browser = await chromium.launch({ channel: 'chrome', headless: true });
    const page = await open(browser);
    const cdp = await page.context().newCDPSession(page);
    const events = [];
    cdp.on('Tracing.dataCollected', (d) => events.push(...d.value));
    await cdp.send('Tracing.start', { transferMode: 'ReportEvents', categories: 'gpu,blink.user_timing' });
    await launch(page);
    await holdOut(page);
    const gaps = await page.evaluate(async () => {
      const sl = window.__sl;
      const s = sl.app.state;
      const p = s.objective.devices[3];
      sl.moveSquad(p.x + 60, p.y + 60);
      sl.stressFixture(200, false);
      const out = [];
      let last = performance.now();
      const end = last + 6000;
      while (last < end) {
        const now = await new Promise((r) => requestAnimationFrame(r));
        if (now - last > 50) out.push(`작전 ${s.time.toFixed(2)}초에 ${Math.round(now - last)}ms`);
        last = now;
      }
      return out;
    });
    const done = new Promise((r) => cdp.once('Tracing.tracingComplete', r));
    await cdp.send('Tracing.end');
    await done;
    const t0 = events.find((e) => e.name === 'launch').ts;
    const flush = events.filter((e) => e.name === 'RasterDecoderImpl::DoEndRasterCHROMIUM::Flush' && e.dur > 80000).sort((x, y) => x.ts - y.ts);
    const who = (g) => (events.some((e) => e.name === 'RendererMainThread' && e.pid === g.pid && e.tid === g.tid && e.ts <= g.ts && e.ts + e.dur >= g.ts + g.dur) ? '캔버스' : '화면 요소');
    const list = (gs) => gs.map((g) => `${who(g)} ${Math.round(g.dur / 1000)}ms(${((g.ts - t0) / 1e6).toFixed(1)}초)`).join(', ') || '없음';
    console.log(`${i}회차\n  GPU, 출격 전: ${list(flush.filter((g) => g.ts < t0))}\n  GPU, 출격 후: ${list(flush.filter((g) => g.ts >= t0))}\n  50ms 넘는 간격: ${gaps.join(', ') || '없음'}`);
    await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 4000))]);
  }
} else {
  const sec = Number(a ?? 6);
  const before = cpuMeter();
  await new Promise((r) => setTimeout(r, 3000));
  console.log(`브라우저를 켜기 전 CPU ${before()}%`);
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  for (const n of (b ?? '0,100,200,350,500').split(',').map(Number)) {
    const page = await open(browser);
    await launch(page);
    await holdOut(page);
    await page.evaluate((n) => {
      const sl = window.__sl;
      const p = sl.app.state.objective.devices[1];
      sl.moveSquad(p.x + 60, p.y + 80);
      sl.stressFixture(n, false);
    }, n);
    const walk = async (ms) => {
      for (let t = 0, k = 0; t < ms; t += 500, k++) {
        const key = k % 2 ? 'KeyA' : 'KeyD';
        await page.keyboard.down(key);
        await page.waitForTimeout(500);
        await page.keyboard.up(key);
      }
    };
    await walk(1500);
    const cpu = cpuMeter();
    await page.evaluate(() => window.__sl.startMetrics());
    await walk(sec * 1000);
    const busy = cpu();
    const r = await page.evaluate(() => {
      const w = window.__sl.app.state.walls;
      return { ...window.__sl.stopMetrics(), alive: window.__sl.app.state.enemies.filter((e) => e.alive).length, builds: w.squadField.builds };
    });
    const f = (m) => `${m.p50} / ${m.p95} / ${m.p99} / ${m.max}`;
    console.log(`적 ${n} (끝에 ${r.alive}) | 시뮬레이션 ${f(r.simPerFrame)} | 그리기 ${f(r.render)} | 간격 ${f(r.frame)} | 버린 프레임 ${r.droppedFrames} | 길 계산 ${r.builds}번 | CPU ${busy}%`);
    await page.close();
  }
  console.log('값은 ms, 중앙값 / 상위 5% / 상위 1% / 최대');
  await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 4000))]);
}
process.exit(0);

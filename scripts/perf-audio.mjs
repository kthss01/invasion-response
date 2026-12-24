// 사운드 성능 측정: 적 250 + 보스 고정 부하에서 소리 켬/끔의 프레임 시간과 프레임당 오디오 처리 시간을 비교한다.
// 결정 72: 소리 켬을 배경음 판(이전 v1·새 v2)과 품질(full·lite)별로 나눠 잰다.
// 사용법: npm run build:e2e && node scripts/serve.mjs dist-e2e 4191 &
//         node scripts/perf-audio.mjs [URL] [warmup초] [측정초] [--headed] [--variants off,v1,v2,v2-lite]
// 자동 재생 정책을 끄고(Chrome 플래그) 첫 입력 없이도 AudioContext 를 실행한다.
import { chromium } from 'playwright-core';

const url = process.argv[2] ?? 'http://localhost:4191/invasion-response/';
const warmup = Number(process.argv[3] ?? 4);
const measure = Number(process.argv[4] ?? 15);
const headed = process.argv.includes('--headed');
const vi = process.argv.indexOf('--variants');
const variants = (vi >= 0 ? process.argv[vi + 1] : 'off,v2').split(',').map((v) => {
  if (v === 'off') return { withAudio: false, score: null, quality: null };
  const [score, quality] = v.split('-');
  return { withAudio: true, score, quality: quality ?? 'full' };
});

const browser = await chromium.launch({
  channel: 'chrome',
  headless: !headed,
  args: ['--autoplay-policy=no-user-gesture-required'],
});

const pct = (arr, p) => {
  if (!arr.length) return 0;
  const s = arr.slice().sort((a, b) => a - b);
  return +s[Math.min(s.length - 1, Math.floor(p * s.length))].toFixed(3);
};

const results = [];
for (const { withAudio, score, quality } of variants) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => '__sl' in window && '__slAudio' in window);
  if (!withAudio) {
    // 비교 기준: 잠금 해제를 막아 AudioContext 를 만들지 않는다
    await page.evaluate(() => {
      window.__slAudio.engine.unlock = () => undefined;
    });
  } else {
    // 실제 입력으로 잠금 해제하고 모든 효과음 굽기를 기다린다
    await page.mouse.click(5, 5);
    const bake = await page.evaluate(async () => {
      const t0 = performance.now();
      await window.__slAudio.engine.whenReady();
      return { ms: performance.now() - t0, state: window.__slAudio.engine.ctx?.state };
    });
    console.log('효과음 굽기', JSON.stringify(bake));
    await page.evaluate(
      ({ score, quality }) => {
        window.__slAudio.engine.setMusicScore(score);
        window.__slAudio.engine.setMusicQuality(quality);
      },
      { score, quality },
    );
  }
  await page.evaluate(() => {
    window.__sl.app.startRun(42);
    window.__sl.stressFixture(250, true);
  });
  await page.keyboard.down('KeyD');
  await page.waitForTimeout(warmup * 1000);
  await page.evaluate(() => {
    window.__slAudio.metrics = [];
    window.__sl.startMetrics();
  });
  await page.waitForTimeout(measure * 1000);
  await page.keyboard.up('KeyD');
  const r = await page.evaluate(() => {
    const a = window.__slAudio;
    const am = a.metrics ?? [];
    a.metrics = null;
    return {
      app: window.__sl.stopMetrics(),
      audio: am,
      counters: { ...a.engine.counters },
      rejected: { ...a.engine.limiter.rejected },
      track: a.engine.musicTrack,
      score: a.engine.musicScore,
      quality: a.engine.musicQuality,
      // Chrome 실험 기능이 있으면 출력 끊김 통계
      playout: a.engine.ctx?.playoutStats ? { fallbackFrames: a.engine.ctx.playoutStats.fallbackFramesEvents, fallbackSec: a.engine.ctx.playoutStats.fallbackDuration } : null,
      ctx: a.engine.ctx?.state ?? 'none',
    };
  });
  const row = {
    audio: withAudio,
    ctx: r.ctx,
    track: r.track,
    score: r.score,
    quality: r.quality?.active,
    playout: r.playout,
    frameP50: r.app.frame.p50,
    frameP95: r.app.frame.p95,
    simP95: r.app.simPerFrame.p95,
    renderP95: r.app.render.p95,
    dropped: r.app.droppedFrames,
    audioP50: pct(r.audio, 0.5),
    audioP95: pct(r.audio, 0.95),
    audioMax: pct(r.audio, 1),
    requested: r.counters.requested,
    started: r.counters.started,
    rejected: r.rejected,
    errors,
  };
  results.push(row);
  console.log(JSON.stringify(row));
  await page.close();
}
await browser.close();

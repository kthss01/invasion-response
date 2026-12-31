// 몹이 가장 많은 전투의 끊김 측정 (결정 119, 설계 19 문서 11절). 적 600 + 연막 + 불길 + 병과 스킬 + 지원 화기 여섯을 겹쳐 놓고 걸으며 싸운다.
// 사용법: node scripts/perf-crowd.mjs <E2E 빌드 URL> [--enemies 600] [--sec 8] [--cpu 1] [--profile] [--card class-engineer-0] [--shot 파일]
//   --cpu N      브라우저의 CPU 를 N 배 느리게 한다 (느린 컴퓨터 흉내)
//   --size WxHxD 화면 크기와 배율 (기본 1366x768x1)
//   --trace      브라우저가 한 일(스크립트·스타일·배치·칠하기·합성·GPU)을 프레임당 평균으로 적는다. --profile 과 따로 쓴다
//   --profile    느린 프레임에 돌던 함수를 시간이 큰 순서로 적는다. 이름이 보이게 하려면 --minify false 로 빌드한다
import { chromium } from 'playwright-core';

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i < 0 ? def : args.splice(i, 2)[1];
};
const trace = args.includes('--trace') && args.splice(args.indexOf('--trace'), 1);
const has = args.includes('--profile') && args.splice(args.indexOf('--profile'), 1);
const [enemies, sec, cpu, card, shot] = [Number(opt('enemies', 600)), Number(opt('sec', 8)), Number(opt('cpu', 1)), opt('card', 'class-engineer-0'), opt('shot')];
const [vw, vh, dpr] = opt('size', '1366x768x1').split('x').map(Number);
const warm = Number(opt('warm', 2.1)); // 재기 전에 싸우는 시간(초). 자동 조절이 자리 잡는 것까지 보려면 6
const level = opt('level'); // 0~2: 자동 조절을 끄고 그 단계로 고정
const [url] = args;

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: vw, height: vh }, deviceScaleFactor: dpr || 1 });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(`${url}?campaign`);
await page.waitForSelector('.title-screen:not(.hidden) .menu-btn');
await page.waitForTimeout(1500); // 켠 직후의 준비 그리기가 끝나게 둔다
await page.locator('[data-menu="sandbox"]').click();
await page.locator('[data-view="cards"]').click();
await page.locator(`[data-scenario="${card}"]`).click();
await page.locator('.sbx-head [data-action="head-start"]').click();
await page.waitForFunction(() => window.__sl.app.mode === 'run');
const cdp = await page.context().newCDPSession(page);
if (cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu });

if (level !== undefined) await page.evaluate((n) => window.__sl.loadLevel(n), Number(level));

await page.evaluate((count) => {
  Object.assign(window, { __gap: [], __log: [], __t0: performance.now() });
  let last = performance.now();
  const f = (t) => { window.__gap.push(t - last); const lv = window.__sl.loadLevel?.() ?? 0; if (t - last > 100 || lv !== window.__lv) window.__log.push(`${((t - window.__t0) / 1000).toFixed(1)}초 ${Math.round(t - last)}ms 단계${lv}`); window.__lv = lv; last = t; if (window.__gap) window.__raf = requestAnimationFrame(f); };
  window.__raf = requestAnimationFrame(f);
  const sl = window.__sl;
  const st = sl.app.state;
  sl.tank();
  st.shift.pendingPicks = -1e6; // 고르기 창이 측정을 끊지 않게 한다
  for (const id of ['barrage', 'flameRing', 'escortDrone', 'shockwave', 'arcBolt', 'mineTrail']) st.shift.tactics[id] = 4;
  let k = 0;
  const kinds = ['chaser', 'chaser', 'runner', 'chaser', 'brute'];
  const fill = () => {
    if (sl.app.state !== st || sl.app.mode !== 'run') return;
    for (let n = 0; st.enemies.length < count && n < 80; n++) {
      const a = (k * 2.399963) % 6.283;
      const d = 170 + ((k * 37) % 330);
      if (!sl.spawnEnemy(kinds[k++ % kinds.length], st.player.x + Math.cos(a) * d, st.player.y + Math.sin(a) * d * 0.7)) break;
    }
    for (const s of st.squad) for (const a of s.abilityStates) a.cooldownLeft = Math.min(a.cooldownLeft, 3);
    if (st.squadFx.smokes.length < 2) for (const x of [-180, 180]) st.squadFx.smokes.push({ x: st.player.x + x, y: st.player.y, radius: 90, left: 6, reduction: 0.5 });
    if (st.squadFx.fires.length < 3) st.squadFx.fires.push({ x: st.player.x, y: st.player.y + 160, radius: 85, left: 6, tickLeft: 1, damage: 0, owner: 0 });
  };
  for (let i = 0; i < 12; i++) fill();
  window.__fill = setInterval(fill, 100);
}, enemies);

const walk = async (ms) => {
  const keys = ['d', 's', 'a', 'w'];
  for (let i = 0, t = 0; t < ms; i++, t += 700) {
    await page.keyboard.down(keys[i % 4]);
    await page.waitForTimeout(700);
    await page.keyboard.up(keys[i % 4]);
  }
};
await walk(warm * 1000);
if (trace) await browser.startTracing(page, { categories: ['devtools.timeline', 'toplevel', 'gpu', 'viz', 'cc', '__metadata'] });
if (has) {
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 500 });
  await cdp.send('Profiler.start');
}
await page.evaluate(() => {
  window.__first = window.__gap;
  window.__gap = [];
  window.__sl.startMetrics();
});
await walk(sec * 1000);
const m = await page.evaluate(() => {
  cancelAnimationFrame(window.__raf);
  const g = window.__gap.slice(2);
  const early = window.__first.slice(1);
  const cv = [...document.querySelectorAll('canvas')].sort((a, b) => b.width - a.width)[0];
  return { log: window.__log.join(', '), canvas: `${cv.width}×${cv.height}`, early: `${early.filter((x) => x > 25).length}/${early.length}, 가장 긴 ${Math.round(Math.max(...early))}`, ...window.__sl.stopMetrics(), slow: g.filter((x) => x > 25).length, worst: Math.round(Math.max(...g)), n: g.length, fill: window.__sl.app.state.enemies.length };
});
const row = (k) => `${k} ${m[k].p50}/${m[k].p95}/${m[k].p99}`;
console.log(`적 ${m.fill} CPU×${cpu} 캔버스 ${m.canvas} | p50/p95/p99 ms: ${['frame', 'render', 'simPerFrame'].map(row).join(' | ')} | 25ms 넘은 프레임 ${m.slow}/${m.n}, 가장 긴 ${m.worst} | 처음 ${warm}초 ${m.early} | 버린 시뮬레이션 ${m.droppedFrames}`);
if (has) {
  const { profile } = await cdp.send('Profiler.stop');
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  const up = new Map();
  for (const n of profile.nodes) for (const c of n.children ?? []) up.set(c, n.id);
  const self = new Map();
  const total = new Map();
  const add = (map, k, v) => map.set(k, (map.get(k) ?? 0) + v);
  const name = (n) => `${n.callFrame.functionName || '(익명)'}:${n.callFrame.lineNumber + 1}`;
  let all = 0;
  profile.samples.forEach((s, i) => {
    const dt = profile.timeDeltas[i] / 1000;
    all += dt;
    add(self, name(byId.get(s)), dt);
    const seen = new Set();
    for (let c = s; c !== undefined; c = up.get(c)) {
      const k = name(byId.get(c));
      if (seen.has(k)) continue;
      seen.add(k);
      add(total, k, dt);
    }
  });
  const list = (map, n) => [...map].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `  ${((v / m.n) || 0).toFixed(2)}ms ${k}`).join('\n');
  console.log(`프레임당 평균 (전체 ${Math.round(all)}ms)\n자기 시간\n${list(self, 28)}\n합계\n${list(total, 60)}`);
}
if (m.log) console.log(`  100ms 넘은 멈춤과 단계 변화: ${m.log}`);
if (trace) {
  const ev = JSON.parse((await browser.stopTracing()).toString()).traceEvents;
  const threads = new Map(ev.filter((e) => e.name === 'thread_name').map((e) => [`${e.pid}:${e.tid}`, e.args.name]));
  const sum = new Map();
  for (const e of ev) {
    if (e.ph !== 'X' || !e.dur) continue;
    const k = `${threads.get(`${e.pid}:${e.tid}`) ?? '?'} / ${e.name}`;
    const v = sum.get(k) ?? { ms: 0, n: 0 };
    v.ms += e.dur / 1000;
    v.n++;
    sum.set(k, v);
  }
  console.log([...sum].sort((a, b) => b[1].ms - a[1].ms).slice(0, 45).map(([k, v]) => `  ${(v.ms / m.n).toFixed(2)}ms ×${(v.n / m.n).toFixed(1)} ${k}`).join('\n'));
}
if (shot) await page.screenshot({ path: shot });
console.log(errors.length ? `오류 ${errors.length}: ${errors[0]}` : '오류 없음');
await browser.close();

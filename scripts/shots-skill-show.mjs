// 적이 몰린 화면에서 병과의 새 행동이 보이는지 찍고(설계 19 문서 10절), 같은 장면의 그리기 시간을 잰다.
// 병과 카드(테스트 모드)를 띄워 적을 240명으로 채우고, 정해 둔 능력이 나간 지 0.3초 뒤 그 프레임에서 멈춰 찍는다.
// 고치기 전과 뒤의 빌드를 같은 방법으로 돌려 견준다.
// 사용법: node scripts/shots-skill-show.mjs <E2E 빌드 URL> <폴더> [infantry-0,engineer-1] [--perf 초] [--enemies 240] [--jobs 4]
// 찍을 때는 장면을 나눠 동시에 돌린다. 시간을 잴 때(--perf)는 서로 간섭하지 않게 하나씩 돌린다.
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const args = process.argv.slice(2);
const take = (name, def) => {
  const i = args.indexOf(name);
  return i < 0 ? def : Number(args.splice(i, 2)[1]);
};
const perf = take('--perf', 0);
const enemies = take('--enemies', 240);
const jobs = perf ? 1 : take('--jobs', 4);
const [url, dir, onlyArg] = args;
const only = onlyArg?.split(',');
/** 카드 → 기다릴 새 행동 */
const SCENES = {
  'assault-0': ['assault_slug', 'assault_dragon_breath'],
  'infantry-0': ['infantry_hold_line'],
  'infantry-1': ['infantry_flash_shell', 'infantry_grenade_volley'],
  'rocketeer-0': ['rocketeer_swarm'],
  'rocketeer-1': ['rocketeer_guided', 'rocketeer_top_attack'],
  'heavy-0': ['heavy_suppress', 'heavy_ring_fire'],
  'heavy-1': ['heavy_gun_shield'],
  'sniper-0': ['sniper_breath'],
  'sniper-1': ['sniper_flare', 'sniper_watch_zone'],
  'support-1': ['support_drone_emp', 'support_drone_overdrive'],
  'engineer-0': ['engineer_heavy_turret'],
  'engineer-1': ['engineer_claymore', 'engineer_barricade', 'engineer_line_charge'],
};
mkdirSync(dir, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: perf ? ['--disable-frame-rate-limit', '--disable-gpu-vsync'] : [] });
const errors = [];

/** 무리를 채우고, 지원 화기를 넷 들리고, 능력이 나가는 순간을 지켜본다 (페이지 안에서 돈다) */
function setup({ count, wait }) {
  const sl = window.__sl;
  const st = sl.app.state;
  sl.tank();
  for (const [id, r] of [['barrage', 2], ['flameRing', 2], ['escortDrone', 2], ['shockwave', 1]]) st.shift.tactics[id] = r;
  // 고르기 창과 줍는 물건이 장면을 끊지 않게 한다
  st.shift.levels = false;
  let seed = 11;
  const rnd = () => {
    let t = (seed = (seed + 0x6d2b79f5) | 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const fill = (near) => {
    while (st.enemies.length < count) {
      const kind = ['chaser', 'chaser', 'runner', 'brute'][Math.floor(rnd() * 4)];
      const a = rnd() * 6.283;
      const d = near ? 50 + rnd() * 380 : 300 + rnd() * 260; // 처음부터 분대 둘레가 빽빽하다
      if (!sl.spawnEnemy(kind, st.player.x + Math.cos(a) * d, st.player.y + Math.sin(a) * d * 0.75)) break;
      const e = st.enemies.at(-1);
      e.hp = e.maxHp = kind === 'brute' ? 160 : 60;
      e.speed = kind === 'runner' ? 90 : 45;
      if (kind === 'brute' && rnd() < 0.15) e.variant = 'elite';
    }
  };
  fill(true);
  clearInterval(window.__show?.timer);
  const seen = {};
  const lead = st.squad[0];
  for (const a of lead.abilityStates) if (wait.includes(a.id)) a.cooldownLeft = 0; // 띄우는 사이에 이미 나갔을 수 있다
  const show = (window.__show = { timer: setInterval(() => sl.app.state === st && sl.app.mode === 'run' && fill(false), 60), hit: null, done: [], stop: false });
  const last = new Map();
  const frame = () => {
    if (show.stop || sl.app.state !== st) return;
    if (st.phase === 'levelup') st.shift.pendingPicks = 0;
    for (const a of lead.abilityStates) {
      const p = last.get(a.id);
      if (p && (a.cooldownLeft > p.cd + 0.5 || (a.activeLeft > 0 && p.on <= 0))) seen[a.id] = st.time;
      last.set(a.id, { cd: a.cooldownLeft, on: a.activeLeft });
    }
    if (sl.app.mode === 'run') {
      const id = wait.find((w) => !show.done.includes(w) && seen[w] !== undefined && st.time - seen[w] >= 0.3 && st.time - seen[w] < 1);
      if (id) {
        show.done.push(id);
        show.hit = id;
        sl.app.pause();
      }
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

async function scene(page, id, wait) {
  await page.waitForSelector('.title-screen:not(.hidden) .menu-btn', { timeout: 10000 });
  await page.locator('[data-menu="sandbox"]').click();
  await page.waitForSelector('.sandbox-screen:not(.hidden) [data-scenario]');
  await page.locator(`[data-scenario="class-${id}"]`).click();
  await page.locator('[data-action="scenario-start"]').click();
  await page.waitForFunction(() => window.__sl.app.mode === 'run');
  await page.evaluate(setup, { count: enemies, wait: perf ? [] : wait });
  if (perf) {
    await page.waitForTimeout(2500);
    await page.evaluate(() => window.__sl.startMetrics());
    await page.waitForTimeout(perf * 1000);
    const m = await page.evaluate(() => window.__sl.stopMetrics());
    console.log(`${id}: render p50 ${m.render.p50} p95 ${m.render.p95} p99 ${m.render.p99} | frame p50 ${m.frame.p50} p95 ${m.frame.p95} p99 ${m.frame.p99} | 적 ${m.enemies} 프레임 ${m.frame.n}`);
  } else {
    for (let i = 0; i < wait.length; i++) {
      const ok = await page.waitForFunction(() => window.__show.hit, null, { timeout: 9000 }).then(() => true, () => false);
      if (!ok) {
        console.log(`${id}: 나가지 않음 (남은 것 ${await page.evaluate((w) => w.filter((x) => !window.__show.done.includes(x)).join(' '), wait)})`);
        break;
      }
      await page.evaluate(() => {
        const scr = document.querySelector('.pause-title-note')?.parentElement?.parentElement;
        if (scr) scr.style.visibility = 'hidden';
      });
      await page.waitForTimeout(120);
      const info = await page.evaluate(() => ({ hit: window.__show.hit, n: window.__sl.app.state.enemies.length, tags: window.__slFx.callouts.items.map((it) => it.text ?? it.key) }));
      await page.screenshot({ path: `${dir}/${id}-${info.hit}.png` });
      console.log(`${id}: ${info.hit}, 적 ${info.n}, 떠 있는 표식 ${info.tags.join(', ') || '없음'}`);
      await page.evaluate(() => {
        window.__show.hit = null;
        window.__sl.app.resume();
        const scr = document.querySelector('.pause-title-note')?.parentElement?.parentElement;
        if (scr) scr.style.visibility = '';
      });
    }
  }
  await page.evaluate(() => {
    window.__show.stop = true;
    clearInterval(window.__show.timer);
    window.__sl.app.toTitle();
  });
}

const queue = Object.entries(SCENES).filter(([k]) => !only || only.includes(k));
await Promise.all(
  Array.from({ length: Math.min(jobs, queue.length) }, async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    await page.goto(`${url}?campaign`, { waitUntil: 'load' });
    for (let next = queue.shift(); next; next = queue.shift()) await scene(page, ...next);
    await page.close();
  }),
);
console.log(errors.length ? `오류 ${errors.length}: ${errors.slice(0, 5).join(' | ')}` : '오류 없음');
await browser.close();

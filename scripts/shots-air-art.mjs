// 공중전 그림 전후 비교용 캡처. 같은 시드·같은 진행 시간의 장면을 멈춘 채 찍고, 요격기·모선·작은 비행체를 3배로 확대해 함께 남긴다.
// 사용법: node scripts/shots-air-art.mjs <E2E 빌드 URL> <저장 폴더> <접두어(before|after)> [장면 이름,...]
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';

const url = process.argv[2] ?? 'http://localhost:4521/invasion-response/';
const dir = process.argv[3] ?? 'docs/worklogs/img/2026-12-23-air-art';
const prefix = process.argv[4] ?? 'after';
const only = process.argv[5]?.split(',');
mkdirSync(dir, { recursive: true });

const SCENES = [
  { name: 'scout', ufo: 'scoutSmall', hull: 'interceptor', weapon: 'air-missile', seed: 1, ff: 9 },
  { name: 'scout-large', ufo: 'scoutLarge', hull: 'interceptor', weapon: 'air-cannon', seed: 2, ff: 14 },
  { name: 'abductor', ufo: 'abductor', hull: 'interceptor', weapon: 'air-laser', seed: 3, ff: 12 },
  { name: 'transport', ufo: 'transport', hull: 'interceptor', weapon: 'air-laser', seed: 4, ff: 16 },
  { name: 'warship', ufo: 'warship', hull: 'interceptor-adv', weapon: 'air-pulse', seed: 5, ff: 20 },
  { name: 'command', ufo: 'command', hull: 'interceptor-adv', weapon: 'air-lance', seed: 6, ff: 22 },
  { name: 'command-hurt', ufo: 'command', hull: 'interceptor-adv', weapon: 'air-disruptor', seed: 7, ff: 12, bossHp: 0.25, hull01: 0.3 },
  { name: 'crash', ufo: 'warship', hull: 'interceptor-adv', weapon: 'air-pulse', seed: 7, ff: 12, dying: 0.12 },
  // 추락 연출(결정 48)의 단계: dying 은 멈출 진행 비율. 지역은 시드로 갈린다 (바다·땅 비교)
  { name: 'crash-fall', ufo: 'warship', hull: 'interceptor-adv', weapon: 'air-pulse', seed: 7, ff: 12, dying: 0.6 },
  { name: 'crash-ground', ufo: 'warship', hull: 'interceptor-adv', weapon: 'air-pulse', seed: 7, ff: 12, dying: 0.975 },
  { name: 'crash-sea', ufo: 'transport', hull: 'interceptor', weapon: 'air-laser', seed: 2, ff: 12, dying: 0.975 },
  { name: 'hunter', ufo: 'hunter', hull: 'interceptor-adv', weapon: 'air-disruptor', seed: 8, ff: 10 },
  // 편대 3기, 부서진 포탑·출격구, 적 유도 미사일과 유인탄 (결정 56)
  { name: 'wing', ufo: 'warship', hull: 'interceptor', weapon: 'air-laser', missile: 'air-missile-heavy', wing: ['air-cannon+air-missile-multi', 'air-laser+air-missile'], seed: 6, ff: 6, parts: true },
  { name: 'wing-adv', ufo: 'command', hull: 'interceptor-adv', weapon: 'air-lance', missile: 'air-missile', wing: ['air-pulse+air-missile-heavy', 'air-disruptor+air-missile-multi'], seed: 3, ff: 5, parts: true },
];

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const list = SCENES.filter((s) => !only || only.includes(s.name));
const errors = [];
async function capture(sc) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', (e) => errors.push(`${sc.name}: ${e.message}`));
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => '__air' in window);
  await page.evaluate((o) => window.__air.start({ ...o, bossHpFrac: o.bossHp ?? 1 }), sc);
  await page.waitForFunction(() => window.__air.handle?.screen === 'run');
  await page.evaluate((o) => {
    window.__air.fastForwardAuto(o.ff);
    const h = window.__air.handle;
    if (o.hull01) h.state.craft[0].hull = h.state.craft[0].hullMax * o.hull01;
    h.state.craft[0].invuln = 0;
    if (o.parts) {
      const s = h.state;
      const b = s.boss;
      for (const kind of ['turret', 'hangar']) {
        const p = b.parts.find((q) => q.kind === kind);
        if (p) p.alive = false;
      }
      // HUD 에 가리지 않게 모선과 편대를 화면 가운데로 모으고, 첫 안내와 배너를 치운다
      const c = s.craft[0];
      s.time = Math.max(s.time, 11);
      s.enemyShots.length = 0;
      s.enemyMissiles.length = 0;
      Object.assign(b, { x: c.x, y: c.y - 300, vx: 0, vy: 0, shielded: false, shieldPending: 0, attack: null, hitFlash: 0 });
      s.craft.forEach((w, i) => Object.assign(w, { x: c.x + [0, -85, 85][i], y: c.y + [0, 45, 45][i], vx: 0, vy: 0, heading: -Math.PI / 2, missileCooldown: 0, missileWarn: 0, dashLeft: 0, invuln: 0 }));
      h.renderer.banner('', 0);
      s.flares.push({ x: c.x - 45, y: c.y + 85, vx: 0, vy: 0, life: 2 }, { x: c.x + 30, y: c.y + 95, vx: 0, vy: 0, life: 2 });
      s.enemyMissiles.push({ id: 9001, x: c.x + 130, y: c.y - 70, vx: 0, vy: 0, heading: 2.5, speed: 0, radius: 8, hp: 9, damage: 1, life: 5, target: c, flare: null, alive: true });
    }
    h.timeScale = 0; // 장면을 멈추고 카메라만 따라오게 한다
  }, sc);
  if (sc.dying) {
    // 격추 순간을 실시간으로 조금 진행한 뒤 멈춘다
    await page.evaluate(() => {
      const h = window.__air.handle;
      h.state.craft[0].hull = h.state.craft[0].hullMax * 0.5;
      h.state.boss.hp = 1;
      h.state.boss.shielded = false;
      h.state.pendingSwarms = [];
      h.state.pendingFormations = [];
      h.state.pendingMines = [];
      for (const e of h.state.escorts) e.alive = false;
      h.state.craft[0].x = h.state.boss.x;
      h.state.craft[0].y = h.state.boss.y + h.state.boss.radius + 170;
      h.timeScale = 1;
    });
    await page.waitForFunction(() => window.__air.handle.state.boss.dyingLeft >= 0, null, { timeout: 15000 });
    // 정한 진행 비율까지 화면을 그리며 진행한 뒤 멈춘다 (연기와 파편이 쌓이도록 실시간으로)
    await page.evaluate((at) => {
      const h = window.__air.handle;
      const total = h.state.boss.dyingLeft;
      return new Promise((done) => {
        const step = () => {
          if (1 - h.state.boss.dyingLeft / total < at) return requestAnimationFrame(step);
          h.timeScale = 0;
          done(null);
        };
        step();
      });
    }, sc.dying);
  } else await page.waitForTimeout(1600);
  const png = await page.screenshot({ path: `${dir}/${prefix}-${sc.name}.png` });
  // 3배 확대: 요격기, 모선, 가장 가까운 작은 비행체
  const crops = await page.evaluate(async (b64) => {
    const h = window.__air.handle;
    const s = h.state;
    const o = h.renderer.screenToWorld(0, 0);
    const c = s.craft[0];
    const esc = s.escorts.filter((e) => e.alive).map((e) => ({ x: e.x - o.x, y: e.y - o.y }));
    const onScreen = (p) => p.x > 60 && p.x < 1220 && p.y > 100 && p.y < 660;
    const near = esc.filter(onScreen).sort((a, b) => Math.hypot(a.x - 640, a.y - 360) - Math.hypot(b.x - 640, b.y - 360))[0];
    const targets = [{ n: 'craft', x: c.x - o.x, y: c.y - o.y, r: 60 }];
    for (const w of s.craft.slice(1)) if (w.alive) targets.push({ n: 'wing', x: w.x - o.x, y: w.y - o.y, r: 60 });
    if (s.boss) targets.push({ n: 'boss', x: s.boss.x - o.x, y: s.boss.y - o.y, r: 120 });
    if (near) targets.push({ n: 'escort', x: near.x, y: near.y, r: 60 });
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const H = 720;
    const W = targets.reduce((w, t) => w + (t.r * 6 + 12), -12);
    const cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    const g = cv.getContext('2d');
    g.imageSmoothingEnabled = false;
    g.fillStyle = '#05080c';
    g.fillRect(0, 0, W, H);
    let x = 0;
    for (const t of targets) {
      const size = t.r * 2;
      g.drawImage(img, Math.round(t.x - t.r), Math.round(t.y - t.r), size, size, x, (H - size * 3) / 2, size * 3, size * 3);
      x += size * 3 + 12;
    }
    return cv.toDataURL('image/png').split(',')[1];
  }, png.toString('base64'));
  writeFileSync(`${dir}/${prefix}-${sc.name}-x3.png`, Buffer.from(crops, 'base64'));
  console.log(sc.name, JSON.stringify(await page.evaluate(() => window.__air.snapshot().sprites)));
  await page.close();
}
// 한 번에 3장면씩 (컴퓨터를 함께 쓰는 다른 세션을 배려)
for (let i = 0; i < list.length; i += 3) await Promise.all(list.slice(i, i + 3).map(capture));
// 브라우저 종료가 늦어져도 스크립트는 바로 끝낸다
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 3000))]);
if (errors.length) console.log('페이지 오류:', errors.join(' | '));
process.exit(errors.length ? 1 : 0);

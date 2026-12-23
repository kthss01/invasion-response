// 응답회·비밀 작전 장치 그림 확인용 촬영 (E2E 빌드의 검증 훅 사용).
// 사용법: node scripts/rival-art-shots.mjs <e2e 빌드 URL> <저장 폴더> <접두어> [장면,장면...]
// 장면: cards(상황 카드 6장), lineup(병과 일곱을 걷기·조준·사격·특수 동작으로 세움), fall(쓰러지는 과정), fight(실제로 벌어진 교전),
//       beacons(신호기: 켜짐·맞음·꺼짐), hideout(숨은 요원), relay(중계 장치: 첫 장치·잃은 장치), room(기록실), hall(수신실의 수석 응답자)
// 상태를 고친 장면은 시뮬레이션을 멈춘 채 렌더러만 불러 찍으므로 전후가 같은 배치다. 장면마다 새 탭에서 동시에 찍는다.
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';

const url = process.argv[2] ?? 'http://localhost:4533/';
const dir = process.argv[3] ?? 'shots';
const prefix = process.argv[4] ?? 'after';
const want = (process.argv[5] ?? 'cards,lineup,fall,fight,beacons,hideout,relay,room,hall').split(',');
mkdirSync(dir, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const errors = [];
const CARDS = ['rival-cell', 'rival-mixed', 'rival-beacons', 'covert-extract', 'covert-defend', 'covert-base'];
const SCENARIO = { lineup: 'rival-cell', fall: 'rival-cell', fight: 'rival-mixed', beacons: 'rival-beacons', hideout: 'covert-extract', relay: 'covert-defend', room: 'covert-base', hall: 'covert-base' };
const save = (name, dataUrl) => writeFileSync(`${dir}/${prefix}-${name}`, Buffer.from(dataUrl.split(',')[1], 'base64'));

async function open(name, viewport) {
  const page = await browser.newPage({ viewport });
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => '__sl' in window);
  await page.evaluate(async () => { await window.__sl.imagesSettled(); window.__sl.app.sandbox.open(); });
  await page.waitForSelector('.sbx-card', { state: 'attached' });
  return page;
}

async function cards() {
  const page = await open('cards', { width: 1366, height: 768 });
  for (const id of CARDS) {
    await page.locator(`[data-scenario="${id}"]`).click();
    const img = `.sbx-detail[data-detail="${id}"] .sbx-thumb.big [data-thumb-ready]`;
    await page.waitForSelector(img, { timeout: 25000 });
    save(`card-${id}.jpg`, await page.locator(img).getAttribute('src'));
  }
  await page.close();
}

async function scene(name) {
  const page = await open(name, { width: 1280, height: 720 });
  await page.locator(`[data-scenario="${SCENARIO[name]}"]`).click();
  const out = await page.evaluate(async (scene) => {
    const sl = window.__sl;
    const app = sl.app;
    app.sandbox.launchGround();
    const s = app.state;
    for (let i = 0; i < 40 && s.time < 4; i++) sl.fastForward(0.25);
    sl.tank();
    /** 시뮬레이션을 돌리지 않고 지금 상태를 그린다. steps 번 조금씩 시간을 흘려 걷는 동작과 연출을 띄운다 */
    app.sandbox.paused = true; // 프레임은 돌되 시뮬레이션은 멈춘다: 분대 그림이 지금 상태로 맞춰진다
    const draw = async (steps = 3, each = () => undefined) => {
      for (let i = 0; i < 3; i++) await new Promise((f) => requestAnimationFrame(f));
      for (let i = 0; i < steps; i++) { each(i); s.time += 0.05; app.renderer.render(s, s.time); }
      return app.canvas.toDataURL('image/png');
    };
    const p = s.player;
    const people = () => s.enemies.filter((e) => e.alive && e.rival);
    const waitPeople = (ready) => { for (let i = 0; i < 240 && !ready(); i++) sl.fastForward(0.25); };
    if (scene === 'lineup' || scene === 'fall') {
      waitPeople(() => people().length > 0);
      const base = people()[0];
      const R = { agent: 12, shield: 14, gunner: 14, marksman: 12, medic: 12, leader: 13, chief: 20 };
      const list = [];
      const put = (branch, x, y, o, more = {}) => {
        const e = { ...base, id: 90000 + list.length, role: `rival_${branch}`, radius: R[branch], x: p.x + x, y: p.y + y, hp: 1000, maxHp: 1000, hitFlash: 0, ...more };
        const facing = x < 0 ? 0 : Math.PI;
        e.rival = { ...base.rival, branch, mode: 'move', attack: 'rifle', timer: 0, fleeing: false, channel: false, healId: -1, shieldHp: branch === 'shield' ? 80 : 0, guard: facing, dirX: Math.cos(facing), dirY: Math.sin(facing), ...o };
        list.push(e);
        return e;
      };
      const kinds = Object.keys(R);
      if (scene === 'fall') kinds.forEach((b, i) => put(b, -198 + i * 66, i % 2 ? -100 : 90, {}));
      else {
        kinds.forEach((b, i) => put(b, -198 + i * 66, -112, {})); // 윗줄: 걷기
        const aim = { agent: ['rifle', 0.5], shield: ['shotgun', 0.4], gunner: ['suppress', 0.8], marksman: ['snipe', 1.1], leader: ['volley', 0.9], chief: ['suppress', 0.8] };
        ['agent', 'shield', 'gunner', 'marksman'].forEach((b, i) => put(b, i < 2 ? -205 + i * 70 : 65 + i * 35, i % 2 ? 55 : 10, { mode: 'aim', attack: aim[b][0], timer: aim[b][1] }));
        const hurt = put('agent', -60, 108, {}, { hp: 400, hitFlash: 0 });
        put('medic', -130, 108, { healId: hurt.id });
        put('leader', 60, 108, { mode: 'aim', attack: 'volley', timer: 0.9 });
        put('chief', 175, 108, { channel: true });
        put('shield', -205, 108, { shieldHp: 0 });
      }
      s.enemies = list;
      s.squad.forEach((m, i) => { m.x = p.x - 36 + (i % 2) * 72; m.y = p.y - 26 + Math.floor(i / 2) * 60; });
      if (scene === 'lineup') return [await draw(4, () => { for (const e of list) if (e.y < p.y - 90) e.x += 3; })];
      await draw(2);
      // 왼쪽부터 차례로 0.12초씩 먼저 쓰러뜨려 한 장에 과정을 담는다
      const shots = [];
      for (let i = 0; i < 7; i++) {
        const e = list[6 - i];
        e.alive = false;
        app.renderer.handleEvents([{ type: 'enemyKilled', id: e.id, kind: e.kind, stableId: e.role, x: e.x, y: e.y, explosive: false }]);
        shots.push(await draw(3));
      }
      return [shots.at(-1)];
    }
    if (scene === 'fight') {
      const near = () => people().filter((e) => Math.abs(e.x - p.x) < 560 && Math.abs(e.y - p.y) < 300);
      waitPeople(() => near().length >= 4 && near().some((e) => e.rival.mode === 'aim' && e.rival.timer > 0.3));
      // 확대는 화면 안의 조원들 쪽으로 옮겨 찍는다
      const mean = (k) => near().reduce((n, e) => n + e[k] - p[k], 0) / Math.max(1, near().length);
      window.__shift = [mean('x') * 0.85, mean('y') * 0.85];
      return [await draw(1)];
    }
    if (scene === 'beacons') {
      const b = s.rival.beacons;
      const shift = (q, x, y) => { q.x = p.x + x; q.y = p.y + y; const e = s.enemies.find((v) => v.id === q.enemyId); if (e) { e.x = q.x; e.y = q.y; } return e; };
      s.enemies = s.enemies.filter((e) => b.some((q) => q.enemyId === e.id));
      shift(b[0], -170, 10);
      const e = shift(b[1], 0, -105); if (e) { e.hp = e.maxHp * 0.5; e.hitFlash = 0.05; }
      const off = shift(b[2], 170, 10); b[2].on = false; if (off) { off.alive = false; s.enemies = s.enemies.filter((q) => q !== off); }
      return [await draw(5)];
    }
    const o = s.objective;
    s.enemies = s.enemies.filter((e) => e.rival);
    const center = (x, y) => { const dx = x - p.x; const dy = y - p.y; p.x += dx; p.y += dy; for (const m of s.squad) { m.x += dx; m.y += dy; } };
    if (scene === 'hideout') { center(o.hideout.x + 95, o.hideout.y + 30); return [await draw(4)]; }
    if (scene === 'relay') {
      const [a, b] = o.relays;
      center(a.x + 90, a.y + 60);
      const first = await draw(4);
      Object.assign(b, { x: a.x + 180, y: a.y });
      a.lost = true;
      return [first, await draw(2)];
    }
    if (scene === 'room') { center(o.room.x, o.room.y + 40); o.stage = 1; return [await draw(4)]; }
    center(o.hall.x, o.hall.y + 60);
    o.stage = 3;
    return [await draw(4)];
  }, name);
  // 전체 화면과 가운데 3배 확대
  for (const [i, src] of out.entries()) {
    const tag = out.length > 1 ? `${name}${i + 1}` : name;
    save(`${tag}-1x.png`, src);
    save(`${tag}-3x.png`, await page.evaluate(async (src) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const c = document.createElement('canvas');
      const [w, h] = [Math.round(img.width / 2.6), Math.round(img.height / 2.6)];
      c.width = w * 3; c.height = h * 3;
      const g = c.getContext('2d');
      g.imageSmoothingEnabled = false;
      const at = (full, part, d) => Math.max(0, Math.min(full - part, Math.round((full - part) / 2 + d)));
      const [dx, dy] = window.__shift ?? [0, 0];
      g.drawImage(img, at(img.width, w, dx), at(img.height, h, dy), w, h, 0, 0, c.width, c.height);
      return c.toDataURL('image/png');
    }, src));
  }
  await page.close();
}

const done = await Promise.allSettled(want.map((n) => (n === 'cards' ? cards() : scene(n))));
done.forEach((r, i) => console.log(r.status === 'fulfilled' ? 'ok' : 'FAIL', want[i], r.reason?.message?.split('\n')[0] ?? ''));
if (errors.length) console.log(errors.join('\n'));
await browser.close();
process.exit(errors.length || done.some((r) => r.status === 'rejected') ? 1 : 0);

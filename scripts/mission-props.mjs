// 임무 물체 그림 확인·측정 (E2E 빌드의 검증 훅 사용): 확산 저지 전원 장치·본체, 호송 차량·막힌 길, 거점 구조물,
// 비행체 돌입 제어반·문, 기지 방어전 장치·침입 지점. 환경 변수 KINDS=raid,defend 처럼 임무를 고를 수 있다.
// 상태 표 (1배·3배):  node scripts/mission-props.mjs sheet <URL> <저장 폴더> [접두사]
// 실제 임무 화면:      node scripts/mission-props.mjs shots <URL> <저장 폴더> [접두사]
// 프레임 비용:         node scripts/mission-props.mjs perf <URL> [측정초]
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';

const [mode, url, ...args] = process.argv.slice(2);
const KINDS = (process.env.KINDS ?? 'defuse,escort,destroy,raid,defend').split(',');

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const errors = [];
const open = async (kind, w = 1280, h = 720) => {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`));
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => '__sl' in window);
  await page.evaluate(() => window.__sl.imagesSettled());
  if (kind === 'defend') {
    // 테스트 모드의 "기지 방어 · 보통 기지" 프리셋
    await page.evaluate(() => { window.__sl.app.toTitle(); window.__sl.app.sandbox.open(); });
    await page.locator('[data-lab="ground"]').click();
    await page.locator('[data-preset="defend-base"]').click();
    await page.locator('[data-action="launch-ground"]').click();
    await page.waitForFunction(() => window.__sl.app.mode === 'run' && window.__sl.app.state?.objective.kind === 'defend');
    await page.evaluate(() => { window.__sl.tank(); window.__sl.fastForwardAuto(0.1); });
    return page;
  }
  await page.evaluate((kind) => {
    const sl = window.__sl;
    sl.app.startRun(42);
    const squad = sl.app.state.launch.squad;
    const mission = { id: 'shot', kind, title: '', region: '', difficulty: 1, story: false, rewards: {}, threatOnIgnore: 0, seed: 42 };
    sl.app.startCampaignRun({ mission, squad, threat: 0 }, 42);
    sl.tank();
    sl.fastForwardAuto(0.1);
    if (sl.app.state.objective.kind !== kind) throw new Error(`임무 종류가 다르다: ${sl.app.state.objective.kind}`);
  }, kind);
  return page;
};

/** 상태를 직접 만들고 그 물체를 화면 가운데에 둔 뒤 캔버스에서 잘라 온다. 시뮬레이션은 멈춰 둔다 */
const CASES = {
  defuse: ['node-on', 'node-hold', 'node-off', 'node-destroyed', 'core-shield', 'core-open', 'core-urgent', 'core-off', 'core-destroyed'],
  escort: ['truck-right', 'truck-left', 'truck-up', 'truck-down', 'truck-halt', 'truck-hurt', 'truck-critical', 'truck-wreck', 'block-side', 'block-half', 'block-front', 'block-cleared'],
  destroy: ['spire', 'spire-hurt', 'spire-destroyed'],
  raid: ['console-on', 'console-cut1', 'console-cut2', 'console-off', 'door-closed', 'door-opening', 'door-opening2', 'door-open', 'door-broken'],
  defend: [
    'device-hangar', 'device-command', 'device-lab', 'device-workshop', 'device-power', 'device-uplink',
    'device-hangar-hit', 'device-command-hurt', 'device-lab-hurt', 'device-workshop-hurt', 'device-power-hurt', 'device-uplink-hurt',
    'device-hangar-lost', 'device-command-lost', 'device-lab-lost', 'device-workshop-lost', 'device-power-lost', 'device-uplink-lost',
    'breach-0-early', 'breach-0-warning', 'breach-0-open', 'breach-0-done', 'breach-1-warning', 'breach-1-open', 'breach-3-warning', 'breach-3-open', 'breach-4-warning', 'breach-4-open',
  ],
};
/** 잘라 올 크기 (월드 단위)와 확대 배율, 한 줄 칸 수 */
const CROP = { raid: [200, 270, 2, 5], defend: [250, 230, 2, 6] };

if (mode === 'sheet') {
  const dir = args[0] ?? 'screenshots';
  const prefix = args[1] ?? 'after';
  mkdirSync(dir, { recursive: true });
  await Promise.all(
    KINDS.map(async (kind) => {
      const page = await open(kind);
      await page.evaluate(() => {
        const s = window.__sl.app.state;
        for (const e of s.enemies) if (!e.fixed) e.alive = false;
        window.__sl.app.pause();
        window.__base = structuredClone(['defuse', 'escort'].includes(s.objective.kind) ? s.objective : null);
      });
      const data = await page.evaluate(async ([cases, [W, H, Z, cols]]) => {
        const app = window.__sl.app;
        const s = app.state;
        const o = s.objective;
        const src = document.querySelector('canvas');
        const rows = Math.ceil(cases.length / cols);
        const out = document.createElement('canvas');
        out.width = cols * (W * Z + W + 24);
        out.height = rows * (H * Z + 26);
        const c = out.getContext('2d');
        c.imageSmoothingEnabled = false;
        c.fillStyle = '#0b0e14';
        c.fillRect(0, 0, out.width, out.height);
        const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const face = (dx, dy) => { o.dirX = dx; o.dirY = dy; };
        const reset = () => {
          if (!window.__base) return;
          const b = structuredClone(window.__base);
          for (const k of Object.keys(b)) if (k !== 'def') o[k] = b[k];
        };
        for (let i = 0; i < cases.length; i++) {
          const id = cases[i];
          reset();
          let at;
          if (id.startsWith('node')) {
            at = o.nodes[0];
            if (id === 'node-hold') at.ticks = at.need * 0.6;
            if (id === 'node-off') { at.done = true; o.cut = 1; }
            if (id === 'node-destroyed') o.failed = true;
          } else if (id.startsWith('core')) {
            at = o.core;
            if (id !== 'core-shield') o.cut = o.def.required;
            if (id === 'core-urgent') o.leftTicks = 1;
            if (id === 'core-off') at.done = true;
            if (id === 'core-destroyed') { o.failed = true; o.leftTicks = 0; }
          } else if (id.startsWith('truck')) {
            for (const b of o.blocks) b.done = true;
            at = o.vehicle;
            const d = { right: [1, 0], left: [-1, 0], up: [0, -1], down: [0, 1] }[id.slice(6)] ?? [1, 0];
            face(...d);
            if (id === 'truck-halt') at.halt = 'squad';
            if (id === 'truck-hurt') at.hp = at.maxHp * 0.5;
            if (id === 'truck-critical') at.hp = at.maxHp * 0.2;
            if (id === 'truck-wreck') { at.hp = 0; o.failed = true; }
          } else if (id.startsWith('block')) {
            at = o.blocks[0];
            face(...(id === 'block-front' ? [0, 1] : [1, 0]));
            if (id === 'block-half') at.ticks = at.need * 0.6;
            if (id === 'block-cleared') { at.done = true; at.ticks = at.need; }
          } else if (id.startsWith('console')) {
            at = o.consoles[0];
            at.done = id === 'console-off';
            at.ticks = at.need * ({ cut1: 0.3, cut2: 0.8, off: 1 }[id.slice(8)] ?? 0);
          } else if (id.startsWith('door')) {
            // 그림만 확인하므로 판정(칸)은 건드리지 않고 문의 상태 값만 바꾼다
            const d = s.walls.grid.doors[0];
            const { originX, originY } = s.walls.layout;
            at = { x: originX + (d.def.cx + d.def.w / 2) * 40, y: originY + (d.def.cy + d.def.h / 2) * 40 };
            d.state = 'closed';
            if (id !== 'door-closed') {
              s.player.x = at.x;
              s.player.y = at.y + 110;
              await frame();
              d.state = id === 'door-broken' ? 'broken' : 'open';
              await frame();
            }
          } else if (id.startsWith('device')) {
            const [, room, what] = id.split('-');
            const list = o.devices;
            at = room === 'hangar' ? list[0] : room === 'command' ? list[3] : list[1];
            if (list[1] === at) s.launch.defense.rooms[at.room].facility = room;
            o.act = 2;
            at.hp = at.maxHp * (what === 'lost' ? 0 : what === 'hurt' ? 0.25 : what === 'hit' ? 0.6 : 1);
            at.hitTick = what === 'hit' ? s.tick : -1;
          } else if (id.startsWith('breach')) {
            const [, n, what] = id.split('-');
            at = o.breaches[n];
            at.state = what === 'early' ? 'warning' : what;
            at.openTick = s.tick + (what === 'early' ? 280 : 60);
          } else {
            const e = o.structures[0];
            at = e;
            if (id === 'spire-hurt') e.hp = e.maxHp * 0.5;
            if (id === 'spire-destroyed') { e.alive = false; e.hp = 0; }
          }
          // 분대가 물체를 가리지 않게 아래쪽으로 비켜 둔다
          s.player.x = at.x;
          s.player.y = at.y + 110;
          for (const m of s.squad) { m.x = at.x - 600; m.y = at.y; }
          s.time = id === 'door-opening' ? s.time + 0.25 : id === 'door-opening2' ? s.time + 0.45 : 20 + i * 1.13;
          await frame();
          await frame();
          const k = app.renderer.scale;
          const sx = src.width / 2 - (W / 2) * k;
          const sy = src.height / 2 - (110 + 12 + H / 2) * k;
          const x = (i % cols) * (W * Z + W + 24);
          const y = Math.floor(i / cols) * (H * Z + 26);
          c.drawImage(src, sx, sy, W * k, H * k, x, y + 20, W * Z, H * Z);
          c.drawImage(src, sx, sy, W * k, H * k, x + W * Z + 6, y + 20, W, H);
          c.fillStyle = '#e8ecf4';
          c.font = 'bold 15px sans-serif';
          c.fillText(id, x + 4, y + 15);
        }
        return out.toDataURL('image/png');
      }, [CASES[kind], CROP[kind] ?? [150, 130, 3, 3]]);
      writeFileSync(`${dir}/${prefix}-${kind}.png`, Buffer.from(data.split(',')[1], 'base64'));
      await page.close();
    }),
  );
  console.log(`저장: ${dir}/${prefix}-*.png`);
} else if (mode === 'shots') {
  const dir = args[0] ?? 'screenshots';
  const prefix = args[1] ?? 'after';
  mkdirSync(dir, { recursive: true });
  const SCENES = [
    ['defuse', 'node'], ['defuse', 'core'], ['escort', 'move'], ['escort', 'block'], ['destroy', 'spire'],
    ['raid', 'console'], ['raid', 'door'], ['raid', 'opened'], ['defend', 'hangar'], ['defend', 'facility'], ['defend', 'command'],
  ].filter(([kind]) => KINDS.includes(kind));
  await Promise.all(
    SCENES.map(async ([kind, scene]) => {
      const page = await open(kind);
      await page.evaluate((scene) => {
        const sl = window.__sl;
        const s = sl.app.state;
        const o = s.objective;
        const go = (p, dx, dy) => sl.moveSquad(p.x + dx, p.y + dy);
        if (o.kind === 'raid' || o.kind === 'defend') {
          sl.tank(1e7);
          if (scene === 'console') { go(o.consoles[0], -110, 10); sl.fastForwardAuto(o.def.holdTime * 0.45); }
          if (scene === 'door' || scene === 'opened') {
            const d = s.walls.grid.doors[0].def;
            const at = { x: s.walls.layout.originX + d.cx * 40, y: s.walls.layout.originY + (d.cy + d.h / 2) * 40 };
            go(at, -190, 30);
            sl.fastForwardAuto(6);
            if (scene === 'opened') for (const c of o.consoles) c.ticks = c.need - 1;
            if (scene === 'opened') { for (const c of o.consoles) { go(c, -40, 60); sl.fastForwardAuto(0.1); } go(at, -190, 30); sl.fastForwardAuto(2); }
          }
          for (const d of o.devices ?? []) if (scene !== 'hangar') d.hp = d.maxHp * 0.6;
          if (scene === 'hangar') { go(o.devices[0], -130, 20); sl.fastForwardAuto(20); }
          if (scene === 'facility') { go(o.devices[1], -130, 20); sl.fastForwardAuto(110 - s.time); }
          if (scene === 'command') { go(o.devices[3], -130, 20); sl.fastForwardAuto(262 - s.time); }
          return;
        }
        sl.fastForwardAuto(12);
        if (scene === 'node') go(o.nodes[0], -70, 40);
        if (scene === 'core') { for (const n of o.nodes.slice(0, o.def.required)) n.done = true; o.cut = o.def.required; go(o.core, -80, 50); }
        if (scene === 'move') { for (const b of o.blocks) b.done = true; go(o.vehicle, 40, 90); }
        if (scene === 'block') { const b = o.blocks[0]; o.vehicle.traveled = b.at - 70; o.vehicle.hp = o.vehicle.maxHp * 0.5; go(b, 30, 90); }
        if (scene === 'spire') { o.structures[1].alive = false; go(o.structures[0], -150, 70); }
        sl.fastForwardAuto(4);
      }, scene);
      await page.waitForTimeout(600);
      await page.screenshot({ path: `${dir}/${prefix}-${kind}-${scene}.jpg`, type: 'jpeg', quality: 86 });
      await page.close();
    }),
  );
  console.log(`저장: ${dir}/${prefix}-*.jpg (${SCENES.length}장)`);
} else {
  const sec = Number(args[0] ?? 8);
  for (const kind of KINDS) {
    const page = await open(kind);
    const r = await page.evaluate(async ([kind, sec]) => {
      const sl = window.__sl;
      const s = sl.app.state;
      const o = s.objective;
      const p = { defuse: () => o.core, escort: () => o.vehicle, destroy: () => o.structures[0], raid: () => o.consoles[0], defend: () => o.devices[3] }[kind]();
      sl.moveSquad(p.x + 60, p.y + 60);
      sl.stressFixture(200, false);
      // 측정하는 동안 목표가 끝나거나 실패하지 않게 한다. 차량은 손상 연기까지 나오는 상태로 둔다
      if (kind === 'defuse') o.leftTicks = 1e9;
      if (kind === 'escort') { o.vehicle.maxHp = 1e12; o.vehicle.hp = 2e11; o.blocks[0].x = p.x + o.dirX * 90; o.blocks[0].y = p.y + o.dirY * 90; o.blocks[0].need = 1e9; }
      if (kind === 'raid') { o.consoles[0].need = 1e9; o.consoles[0].ticks = 5e8; }
      if (kind === 'defend') for (const d of o.devices) { d.maxHp = 1e12; d.hp = 3e11; }
      if (kind === 'defend') for (const b of o.breaches) if (b.act === 2) b.openTick = s.tick;
      if (kind === 'destroy') o.structures[0].hp = o.structures[0].maxHp = 1e12;
      await new Promise((r) => setTimeout(r, 1500));
      sl.startMetrics();
      await new Promise((r) => setTimeout(r, sec * 1000));
      return sl.stopMetrics();
    }, [kind, sec]);
    console.log(JSON.stringify({ kind, render: r.render, frame: r.frame, dropped: r.droppedFrames }));
    await page.close();
  }
}
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 5000))]);
if (errors.length) console.log(`오류: ${errors.slice(0, 5).join(' | ')}`);
process.exit(errors.length ? 1 : 0);

// 군중 역할 행동 확인용 촬영 (03 3.6.4, E2E 빌드의 검증 훅 사용). 같은 시드·같은 진행이라 전후를 나란히 비교할 수 있다.
// 사용법: node scripts/crowd-roles-shots.mjs <e2e 빌드 URL> <저장 폴더> [장면,장면...]
// 장면: off(무리장 끔 = 개정 전), pack(무리장과 무리원), frozen(무리장 처치 직후 굳은 무리),
//       armor-intact(갑주 돌격체 5기, 깨지기 전), armor-broken(같은 배치에서 3기가 깨짐),
//       flank-off(추진 척후체 곧장 = 개정 전), flank(측면 우회) — 3.5초 동안 지나간 길을 선으로 덧그린다
// 컴퓨터 부하를 줄이려고 장면을 한 탭씩 차례로 찍는다.
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const url = process.argv[2] ?? 'http://localhost:4591/invasion-response/';
const dir = process.argv[3] ?? 'docs/worklogs/img/2026-12-23-crowd-roles';
const want = (process.argv[4] ?? 'off,pack,frozen').split(',');
mkdirSync(dir, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const errors = [];

async function scene(name) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => '__sl' in window);
  const info = await page.evaluate(async (scene) => {
    const sl = window.__sl;
    await sl.imagesSettled();
    if (scene === 'breaker-pair') {
      // 돌파체 두 기가 같은 대원을 노릴 때: 두 번째 예고는 stagger(0.5초) 뒤에 시작한다. 두 띠가 함께 보이는 0.2초 창에서 찍는다
      sl.startChapter(5, 42);
      const s = sl.app.state;
      s.balance = structuredClone(s.balance);
      for (const seg of s.balance.spawn.schedule) seg.rate = 0;
      s.balance.run.bossTime = 1e9;
      s.balance.structure.spawnInterval = 1e6;
      s.chapter = { ...s.chapter, linkers: undefined, repairDrones: undefined, troopers: undefined, breakers: undefined };
      for (const w of Object.values(s.balance.squadWeapons)) w.damage = 0;
      s.balance.classKits.rocket.damage = 0;
      for (const m of s.squad) m.hp = m.maxHp = 1e9;
      sl.fastForward(8);
      s.chapter = { ...s.chapter, breakers: { from: s.time + 1 / 60, interval: 1000, count: 2, replaces: 0 } };
      sl.fastForward(2 / 60);
      const bs = s.enemies.filter((x) => x.alive && x.role === 'breaker');
      bs.forEach((e, i) => { e.x = s.player.x + 250; e.y = s.player.y - 110 + i * 170; e.speed = 0; e.breach.target = s.squad.length - 1; e.breach.timer = 0.5; });
      s.moveX = 0; s.moveY = 0;
      for (let i = 0; i < 160 && !bs.every((e) => e.breach.phase === 'aim'); i++) await new Promise((r) => setTimeout(r, 10));
      s.balance.breaker.aimTime = 1e6;
      for (const e of bs) e.breach.timer += 1e6; // 공통 대기 동안 예고 상태로 둔다
      return { phases: bs.map((e) => e.breach.phase).join(','), target: bs.map((e) => e.breach.target).join(',') };
    }
    if (scene.startsWith('breaker')) {
      // 돌파체 (breaker-aim = 고정한 대원을 향한 돌진 예고, breaker-dash = 돌진 중). 실제 게임 고리로 돌려 이벤트 그림까지 나오게 한다
      sl.startChapter(5, 42);
      const s = sl.app.state;
      s.balance = structuredClone(s.balance);
      for (const seg of s.balance.spawn.schedule) seg.rate = 0;
      s.balance.run.bossTime = 1e9;
      s.balance.structure.spawnInterval = 1e6;
      s.chapter = { ...s.chapter, linkers: undefined, repairDrones: undefined, troopers: undefined };
      for (const w of Object.values(s.balance.squadWeapons)) w.damage = 0;
      s.balance.classKits.rocket.damage = 0;
      for (const m of s.squad) m.hp = m.maxHp = 1e9;
      sl.fastForward(8);
      s.chapter = { ...s.chapter, breakers: { from: s.time + 1 / 60, interval: 1000, count: 1, replaces: 0 } };
      sl.fastForward(2 / 60);
      const e = s.enemies.find((x) => x.alive && x.role === 'breaker');
      e.x = s.player.x + 260;
      e.y = s.player.y - 40;
      e.breach.target = s.squad.length - 1; // 맨 끝 대원에게 고정 (광분)
      e.breach.timer = 0.5;
      s.moveX = 0; s.moveY = 0;
      const want = scene === 'breaker-dash' ? 'dash' : 'aim';
      for (let i = 0; i < 120 && e.breach.phase !== want; i++) await new Promise((r) => setTimeout(r, 25));
      if (want === 'dash') await new Promise((r) => setTimeout(r, 120));
      else await new Promise((r) => setTimeout(r, 200));
      s.balance.breaker.aimTime = 1e6; // 공통 대기 0.6초 동안 그 상태로 둔다
      if (want === 'aim') e.breach.timer += 0.6; // 이미 줄고 있는 남은 시간도 늘린다 (alien-art 참고)
      s.balance.breaker.dashSpeed = want === 'dash' ? 1e-3 : s.balance.breaker.dashSpeed;
      return { phase: e.breach.phase, target: e.breach.target };
    }
    if (scene.startsWith('trooper')) {
      // 강습체 2기가 뭉친 분대에 투척탄 (trooper-throw = 착탄 원 예고 중, trooper-roar = 곁 동료가 죽어 포효한 직후). 테스트 모드와 같은 생성 함수
      sl.startChapter(5, 42);
      const s = sl.app.state;
      s.balance = structuredClone(s.balance);
      for (const seg of s.balance.spawn.schedule) seg.rate = 0;
      s.balance.run.bossTime = 1e9;
      s.balance.structure.spawnInterval = 1e6;
      s.chapter = { ...s.chapter, linkers: undefined, repairDrones: undefined };
      for (const w of Object.values(s.balance.squadWeapons)) w.damage = 0;
      s.balance.classKits.rocket.damage = 0;
      for (const m of s.squad) m.hp = m.maxHp = 1e9;
      sl.fastForward(8);
      s.chapter = { ...s.chapter, troopers: { from: s.time + 1 / 60, interval: 1000, count: 2, replaces: 0 } };
      sl.fastForward(2 / 60);
      const ts = s.enemies.filter((e) => e.alive && e.role === 'trooper');
      ts.forEach((e, i) => { e.x = s.player.x + 230; e.y = s.player.y - 70 + i * 130; e.speed = 0; e.assault.throwCd = 0.5 + i * 0.4; }); // 첫 프레임 화면 초기화와 겹치면 그 탄이 안 그려지므로 0.5초 늦춘다 (alien-art)
      s.moveX = 0; s.moveY = 0;
      if (scene === 'trooper-roar') for (const e of ts) e.assault.roarLeft = s.balance.trooper.roarTime; // 포효 상태 (그림은 roarLeft 를 읽는다. 포효 조건은 단위 테스트)
      // 투척탄 그림은 이벤트(grenadeThrown)로 그려지므로 빨리 감기 대신 실제 게임 고리로 돌린다 (공통 대기 0.6초가 뒤따른다)
      for (let i = 0; i < 80 && !s.hazards.some((h) => h.kind === 'grenade' && h.delayLeft < 1.15); i++) await new Promise((r) => setTimeout(r, 25));
      return { troopers: ts.length, grenades: s.hazards.filter((h) => h.kind === 'grenade').length, roar: ts.map((e) => +e.assault.roarLeft.toFixed(2)).join(',') };
    }
    if (scene.startsWith('mind')) {
      // 챕터 6: 분대 오른쪽 위 통제체 1기 (mind-aim = 정신 교란 예고 중, mind-struck = 교란이 걸린 직후)
      sl.startChapter(6, 42);
      const s = sl.app.state;
      s.balance = structuredClone(s.balance);
      for (const seg of s.balance.spawn.schedule) seg.rate = 0;
      s.balance.run.bossTime = 1e9;
      s.chapter = { ...s.chapter, linkers: undefined, controllers: undefined };
      for (const w of Object.values(s.balance.squadWeapons)) w.damage = 0;
      s.balance.classKits.rocket.damage = 0;
      for (const m of s.squad) m.hp = m.maxHp = 1e9;
      sl.fastForward(8);
      s.chapter = { ...s.chapter, controllers: { from: s.time + 1 / 60, interval: 1000, count: 1, replaces: 0 } };
      sl.fastForward(2 / 60);
      const c = s.enemies.find((e) => e.alive && e.role === 'controller');
      c.x = s.player.x + 210;
      c.y = s.player.y - 90;
      c.speed = 0;
      c.mind.timer = 0.05;
      s.moveX = 0;
      s.moveY = 0;
      if (scene === 'mind-resist') for (const m of s.squad) m.will = 200; // 판정이 늘 성공하게 (촬영 전용)
      const want = scene === 'mind-aim' ? () => c.mind.phase === 'aim' && c.mind.timer < 0.5 : () => s.squad.some((m) => m.mindLeft > 0);
      if (scene === 'mind-resist') {
        // 빨리 감기(fastForward)는 이벤트를 그림 쪽에 넘기지 않으므로, 실제 게임 고리로 돌려 "저항!" 외침까지 확인한다
        const seen = [];
        const orig = sl.app.renderer.handleEvents.bind(sl.app.renderer);
        sl.app.renderer.handleEvents = (evs, t) => {
          for (const v of evs) if (v.type === 'mindStruck') seen.push({ resisted: v.resisted, t, now: s.time });
          return orig(evs, t);
        };
        for (let i = 0; i < 100 && !want(); i++) await new Promise((r) => setTimeout(r, 50));
        // 외침은 0.9초 동안 뜬다. 촬영 전 공통 대기(0.6초)가 있으므로 여기서는 더 기다리지 않는다
        return { phase: c.mind.phase, seen, shouts: sl.app.renderer.aliens.mind.shouts, time: s.time, mind: s.squad.map((m) => +(m.mindLeft ?? 0).toFixed(2)).join(',') };
      }
      if (scene !== 'mind-resist') for (let i = 0; i < 300 && !want(); i++) sl.fastForward(1 / 60);
      return { phase: c.mind.phase, target: c.mind.target, mind: s.squad.map((m) => +(m.mindLeft ?? 0).toFixed(2)).join(',') };
    }
    if (scene.startsWith('glider')) {
      // 챕터 4: 분대 오른쪽에 강하체 3기 (glider-off = 강하 없이 사수처럼만 = 개정 전, glider-air = 비행 중·착지 원, glider-stall = 분대 뒤 착지 직후)
      sl.startChapter(4, 42);
      const s = sl.app.state;
      s.balance = structuredClone(s.balance);
      for (const seg of s.balance.spawn.schedule) seg.rate = 0;
      s.balance.run.bossTime = 1e9;
      s.chapter = { ...s.chapter, linkers: undefined, gliders: undefined };
      for (const w of Object.values(s.balance.squadWeapons)) w.damage = 0;
      s.balance.classKits.rocket.damage = 0;
      for (const m of s.squad) m.hp = m.maxHp = 1e9;
      sl.fastForward(8);
      s.chapter = { ...s.chapter, gliders: { from: s.time + 1 / 60, interval: 1000, count: 3 } };
      sl.fastForward(2 / 60);
      const gs = s.enemies.filter((e) => e.alive && e.role === 'glider');
      gs.forEach((e, i) => {
        e.x = s.player.x + 230 + i * 30;
        e.y = s.player.y - 60 + i * 60;
        if (scene === 'glider-off') e.glide = undefined;
        else e.glide.timer = 0.05 + i * 0.25;
      });
      s.moveX = 0;
      s.moveY = 0;
      const trails = new Map();
      const until = scene === 'glider-stall' ? (e) => e.glide?.phase === 'stall' : scene === 'glider-air' ? (e) => e.glide?.phase === 'air' && e.glide.timer < 0.5 : () => false;
      for (let i = 0; i < (scene === 'glider-off' ? 150 : 400) && !until(gs[0]); i++) {
        sl.fastForward(1 / 60);
        for (const e of gs) (trails.get(e) ?? trails.set(e, []).get(e)).push([e.x, e.y]);
      }
      sl.app.renderer.addWorldLayer('under', (ctx) => {
        ctx.save();
        ctx.lineWidth = 2;
        ctx.strokeStyle = 'rgba(255,214,90,0.75)';
        for (const pts of trails.values()) {
          ctx.beginPath();
          pts.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
          ctx.stroke();
        }
        ctx.restore();
      });
      sl.fastForward(1 / 60);
      return { phases: gs.map((e) => e.glide?.phase ?? 'none').join(','), landing: s.hazards.filter((h) => h.kind === 'landing').length };
    }
    if (scene.startsWith('infest')) sl.startChapter(4, 42);
    else if (scene.startsWith('drone')) sl.startChapter(5, 42);
    else sl.app.startRun(42);
    const s = sl.app.state;
    s.balance = structuredClone(s.balance);
    if (scene.startsWith('drone')) {
      // 챕터 5: 구조물 곁 보수 드론 (drone-off = 드론 없음 = 개정 전, drone = 반쯤 부서진 구조물을 고치는 중)
      for (const seg of s.balance.spawn.schedule) seg.rate = 0;
      s.balance.structure.spawnInterval = 1e6;
      s.balance.run.bossTime = 1e9;
      for (const w of Object.values(s.balance.squadWeapons)) w.damage = 0;
      s.balance.classKits.rocket.damage = 0;
      for (const m of s.squad) m.hp = m.maxHp = 1e9;
      if (scene === 'drone-off') s.chapter = { ...s.chapter, repairDrones: undefined };
      sl.fastForward(31);
      const st = s.objective.structures[0];
      st.hp = st.maxHp * 0.5;
      const dx = st.x - 170 - s.player.x;
      const dy = st.y + 30 - s.player.y;
      s.player.x += dx; s.player.y += dy;
      for (const m of s.squad) { m.x += dx; m.y += dy; }
      sl.fastForward(0.6);
      return { drones: s.enemies.filter((e) => e.alive && e.role === 'repair_drone').length, hp: Math.round(st.hp) };
    }
    if (scene.startsWith('infest')) {
      // 챕터 4: 시민 곁에 번식체 3기 (infest-approach = 붙잡기 직전, infest-host = 숙주가 된 뒤 부화 1.5초 전)
      for (const seg of s.balance.spawn.schedule) seg.rate = 0;
      s.balance.run.bossTime = 1e9;
      for (const w of Object.values(s.balance.squadWeapons)) w.damage = 0;
      s.balance.classKits.rocket.damage = 0;
      for (const m of s.squad) m.hp = m.maxHp = 1e9;
      sl.fastForward(8);
      const civ = s.objective.civilians;
      const c = civ[0];
      // 분대를 시민 근처로 옮긴다 (시민은 아직 숨어 기다린다)
      const dx = c.x - 160 - s.player.x;
      const dy = c.y - 20 - s.player.y;
      s.player.x += dx; s.player.y += dy;
      for (const m of s.squad) { m.x += dx; m.y += dy; }
      for (let i = 0; i < 3; i++) {
        sl.spawnEnemy('runner', c.x + 150 + i * 30, c.y - 70 + i * 60);
        const e = s.enemies[s.enemies.length - 1];
        e.role = 'infector';
        e.speed = s.balance.enemies.runner.speed;
        e.hp = e.maxHp = 1e6;
      }
      sl.fastForward(scene === 'infest-host' ? 1.4 : 0.45);
      if (scene === 'infest-host') {
        for (const e of s.enemies) if (e.role === 'infector') e.speed = 0;
        for (const e of s.enemies) if (e.role === 'host') e.hatchLeft = 1.5;
        sl.fastForward(1 / 60);
      }
      return { civilians: civ.map((x) => x.state).join(','), hosts: s.enemies.filter((e) => e.alive && e.role === 'host').length };
    }
    if (scene.startsWith('armor')) {
      // 갑주 돌격체 5기를 분대 둘레에 세운다. 깨짐은 combat.ts onCrowdDamaged 와 같은 상태 변화만 흉내 낸다 (촬영 전용)
      for (const seg of s.balance.spawn.schedule) seg.rate = 0;
      for (const w of Object.values(s.balance.squadWeapons)) w.damage = 0;
      s.balance.classKits.rocket.damage = 0;
      for (const m of s.squad) m.hp = m.maxHp = 1e9;
      sl.fastForward(8); // 투입 수송기가 떠난 뒤
      const p = s.player;
      for (let i = 0; i < 5; i++) sl.spawnEnemy('brute', p.x + 70 + (i % 3) * 52, p.y - 60 + Math.floor(i / 3) * 70 + (i % 2) * 14);
      const brutes = s.enemies.filter((e) => e.alive && e.kind === 'brute');
      if (scene === 'armor-broken') for (const e of brutes.slice(0, 3)) e.armorBroken = true;
      sl.fastForward(1 / 60);
      return { brutes: brutes.length, broken: brutes.filter((e) => e.armorBroken).length };
    }
    if (scene.startsWith('flank')) {
      // 추진 척후체 한 무리를 생성 표로 내보내고 3.5초 동안 지나간 길을 선으로 덧그린다 (flank-off = 우회 각도 0 = 개정 전)
      for (const w of Object.values(s.balance.squadWeapons)) w.damage = 0;
      s.balance.classKits.rocket.damage = 0;
      for (const m of s.squad) m.hp = m.maxHp = 1e9;
      s.balance.spawn.schedule = [{ from: 0, to: 1000, rate: 0, weights: { runner: 1 } }];
      sl.fastForward(8); // 투입 수송기가 떠난 뒤
      if (scene === 'flank-off') s.balance.crowdRoles.flank.angleDeg = 0;
      s.balance.spawn.schedule = [
        { from: 0, to: s.time, rate: 0, weights: { runner: 1 } },
        { from: s.time, to: s.time + 1.2, rate: 10, weights: { runner: 1 } },
        { from: s.time + 1.2, to: 1000, rate: 0, weights: { runner: 1 } },
      ];
      const trails = new Map();
      for (let i = 0; i < 210; i++) {
        sl.fastForward(1 / 60);
        for (const e of s.enemies) if (e.alive && e.kind === 'runner') (trails.get(e) ?? trails.set(e, []).get(e)).push([e.x, e.y]);
      }
      sl.app.renderer.addWorldLayer('under', (ctx) => {
        ctx.save();
        ctx.lineWidth = 2;
        for (const [e, pts] of trails) {
          ctx.strokeStyle = e.flankSide === 1 ? 'rgba(255,214,90,0.8)' : e.flankSide === -1 ? 'rgba(90,200,255,0.8)' : 'rgba(255,255,255,0.7)';
          ctx.beginPath();
          pts.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
          ctx.stroke();
        }
        ctx.restore();
      });
      sl.fastForward(1 / 60);
      return { runners: trails.size, flank: [...trails.keys()].filter((e) => e.flankSide).length, angle: s.balance.crowdRoles.flank.angleDeg };
    }
    // 잿빛 척후체만, 무리장 0초부터 (off 장면은 끈다). 대원은 죽지 않고 쏘지 않는다
    s.balance.spawn.schedule = [{ from: 0, to: 1000, rate: 6, weights: { chaser: 1 } }];
    s.balance.crowdRoles.packs.from = scene === 'off' ? 1e9 : 0;
    s.balance.crowdRoles.packs.every = 4;
    s.balance.crowdRoles.packs.maxLeaders = 4;
    for (const w of Object.values(s.balance.squadWeapons)) w.damage = 0;
    s.balance.classKits.rocket.damage = 0;
    for (const m of s.squad) m.hp = m.maxHp = 1e9;
    sl.fastForward(9);
    const leaders = s.enemies.filter((e) => e.alive && e.pack && e.pack.leaderId === e.id);
    // 3배 확대 칸에 들어오게 가장 가까운 무리를 통째로 분대 오른쪽 위로 옮긴다 (촬영 전용, 무리 대형은 그대로)
    const d = (e) => Math.hypot(e.x - s.player.x, e.y - s.player.y);
    const l = leaders.slice().sort((a, b) => d(a) - d(b))[0];
    if (l) {
      const ox = s.player.x + 120 - l.x;
      const oy = s.player.y - 40 - l.y;
      for (const m of s.enemies) if (m.alive && m.pack && m.pack.leaderId === l.id) { m.x += ox; m.y += oy; }
      sl.fastForward(1 / 60);
    }
    if (scene === 'frozen') {
      // 무리장 처치를 흉내 낸다 (combat.ts onCrowdEnemyKilled 와 같은 상태 변화, 촬영 전용)
      for (const m of s.enemies) if (m.alive && m.pack && m.pack.leaderId === l.id && m !== l) { m.pack.leaderId = -1; m.pack.frozen = 1; }
      l.alive = false;
      sl.fastForward(0.1);
    }
    return { enemies: s.enemies.filter((e) => e.alive).length, leaders: leaders.length, frozen: s.enemies.filter((e) => e.alive && e.pack && e.pack.frozen > 0).length };
  }, name);
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${dir}/${name}-1x.png` });
  // 3배 확대: 화면 가운데를 최근접으로 키운다
  const clip = { x: 640 - 210, y: 360 - 118, width: 420, height: 236 };
  const buf = await page.screenshot({ clip });
  const big = await browser.newPage({ viewport: { width: 1260, height: 708 } });
  await big.setContent(`<body style="margin:0;background:#000"><img style="width:1260px;image-rendering:pixelated" src="data:image/png;base64,${buf.toString('base64')}">`);
  await big.waitForTimeout(80);
  await big.screenshot({ path: `${dir}/${name}-3x.png` });
  await big.close();
  await page.close();
  console.log(name, JSON.stringify(info));
}
for (const name of want) await scene(name);
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 2000))]);
if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
process.exit(0);

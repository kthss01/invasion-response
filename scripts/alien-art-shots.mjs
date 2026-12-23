// 외계인 그림 확인용 촬영 (E2E 빌드의 검증 훅 사용): 전투 장면 1배·3배, 보스 예고.
// 사용법: node scripts/alien-art-shots.mjs <e2e 빌드 URL> <저장 폴더> <접두어> [장면,장면...]
// 장면: ch1 ch4 ch5 ch6 boss, armor(갑주가 차례로 깨지는 순간), host(숙주: 평소·부화 예고·터진 직후), drone(보수 드론: 위는 수리, 아래는 자폭 예고), flank(옆으로 도는 척후체), glider(강하체: 땅·상승·비행·착지 뒤 멈춤), grab(번식체: 왼쪽은 붙잡음, 오른쪽은 쫓는 중), mind(통제체: 왼쪽은 평소, 오른쪽은 교란 예고, 교란된 대원과 저항), 챕터 보스 brood walker nest overseer origin (기본 묶음 밖). 같은 시드·같은 배치라 전후를 나란히 비교할 수 있다. 장면마다 새 탭에서 동시에 찍는다.
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const url = process.argv[2] ?? 'http://localhost:4531/survivors-lab/';
const dir = process.argv[3] ?? 'shots';
const prefix = process.argv[4] ?? 'after';
const want = (process.argv[5] ?? 'ch1,ch4,ch5,ch6,boss').split(',');
mkdirSync(dir, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const errors = [];

/** 챕터 보스 장면: 챕터 번호, 남은 HP 비율(겉모습 단계), 보스 행동 타이머 */
const LATE = {
  brood: { chapter: 4, hp: 0.5, ai: { timerA: 4.6 } },
  walker: { chapter: 5, hp: 0.5, ai: { timerA: 3.4 } },
  nest: { chapter: 6, hp: 0.5, ai: { timerA: 11, timerB: 6.2 } },
  overseer: { chapter: 7, hp: 0.5, ai: { timerB: 7 } },
  origin: { chapter: 7, hp: 0.3, ai: { timerA: 1.6 }, stage: true },
};

async function scene(name) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => '__sl' in window);
  const late = LATE[name];
  if (name === 'grab') await page.evaluate(async () => {
    const sl = window.__sl;
    await sl.imagesSettled();
    sl.startChapter(4, 42);
    const s = sl.app.state;
    s.balance = structuredClone(s.balance);
    for (const seg of s.balance.spawn.schedule) seg.rate = 0;
    for (const w of Object.values(s.balance.squadWeapons)) w.damage = 0;
    s.balance.infestation.grabTime = 20;
    sl.fastForward(0.1);
    const p = s.player;
    // 왼쪽 시민은 곧바로 붙잡히고, 오른쪽 시민에게는 번식체가 달려간다 (촬영 전용)
    [[-130, 60], [185, -70]].forEach(([x, y], i) => Object.assign(s.objective.civilians[i], { x: p.x + x, y: p.y + y }));
    for (const [x, y, speed] of [[-150, 60, 100], [110, 85, 40]]) {
      sl.spawnEnemy('runner', p.x + x, p.y + y);
      Object.assign(s.enemies[s.enemies.length - 1], { role: 'infector', speed, hp: 1e6, maxHp: 1e6 });
    }
  });
  else if (late) await page.evaluate(async (c) => {
    const sl = window.__sl;
    await sl.imagesSettled();
    sl.startChapter(c.chapter, 42);
    const s = sl.app.state;
    s.balance = structuredClone(s.balance);
    for (const seg of s.balance.spawn.schedule) seg.rate = 0;
    for (const m of s.squad) m.hp = m.maxHp = 1e9;
    sl.fastForward(0.1);
    const p = s.player;
    const st = s.objective.structures ?? [];
    st.forEach((e, i) => { e.x = p.x + [-250, 60, 330][i]; e.y = p.y + [-60, -190, 150][i]; e.hp = e.maxHp * [1, 0.5, 0.2][i]; });
    s.tick = Math.round(s.balance.run.bossTime / s.balance.run.fixedDt) - 1;
    if (c.stage) { s.bossSpawned = true; s.chapterRun.stageTick = s.tick; }
    sl.fastForward(0.05);
    const b = s.boss;
    b.maxHp = 1e9; b.hp = 1e9 * c.hp;
    b.x = p.x + 170; b.y = p.y + 10;
    Object.assign(b.ai, c.ai);
    const kinds = ['chaser', 'runner', 'chaser', 'brute'];
    for (let i = 0; i < 16; i++) { const a = i * 2.399963; sl.spawnEnemy(kinds[i % 4], p.x + Math.cos(a) * (180 + i * 14), p.y + Math.sin(a) * (120 + i * 8)); }
    const crowd = s.enemies.filter((e) => e.kind === 'chaser' && !e.role);
    const pair = crowd.slice(0, 2);
    pair.forEach((e, i) => { e.role = 'linker'; e.radius = 11; e.x = p.x - 130; e.y = p.y - 40 + i * 90; e.speed = 0; e.link = { partnerId: pair[1 - i].id, targetId: -1, delayLeft: i ? 0 : 0.2, source: i === 0, prefer: i === 0 && c.chapter === 6 ? b.id : -1 }; });
  }, late);
  else await page.evaluate(async (scene) => {
    const sl = window.__sl;
    await sl.imagesSettled();
    sl.app.startRun(42);
    const s = sl.app.state;
    s.balance = structuredClone(s.balance);
    for (const seg of s.balance.spawn.schedule) seg.rate = 0;
    for (const m of s.squad) m.hp = m.maxHp = 1e9;
    const family = { ch4: 'infested', ch5: 'machine', ch6: 'mixed' }[scene] ?? 'vanguard';
    sl.app.renderer.setCrowdFamily(family);
    const kinds = ['chaser', 'chaser', 'runner', 'chaser', 'brute', 'runner'];
    const n = scene === 'boss' ? 10 : 46;
    for (let i = 0; i < n; i++) {
      const a = i * 2.399963;
      const d = 95 + Math.sqrt(i / n) * 330;
      sl.spawnEnemy(kinds[i % kinds.length], s.player.x + Math.cos(a) * d * 1.35, s.player.y + Math.sin(a) * d * 0.8);
    }
    if (scene === 'armor') {
      // 갑주 돌격체 여섯을 세우고 0.1초 간격으로 절반 아래로 다치게 한다: 한 장에 깨지는 과정이 차례로 담긴다
      for (const e of s.enemies) e.alive = false;
      const p = s.player;
      const list = Array.from({ length: 6 }, (_, i) => { sl.spawnEnemy('brute', p.x - 170 + (i % 3) * 170, p.y + (i < 3 ? -75 : 85)); return s.enemies[s.enemies.length - 1]; });
      for (const w of Object.values(s.balance.squadWeapons)) w.damage = 0;
      for (const [i, e] of list.entries()) { e.speed = 0; e.maxHp = 1000; e.hp = 1000; setTimeout(() => { e.hp = 400; e.armorBroken = true; }, 400 + i * 100); }
      return;
    }
    if (scene === 'host') {
      for (const e of s.enemies) e.alive = false;
      for (const w of Object.values(s.balance.squadWeapons)) w.damage = 0;
      const p = s.player;
      [6, 1.7, 0.5, 0.4, 0.3, 0.2].forEach((left, i) => {
        sl.spawnEnemy('chaser', p.x - 150 + (i % 3) * 150, p.y + (i < 3 ? -75 : 85));
        Object.assign(s.enemies[s.enemies.length - 1], { role: 'host', radius: 14, speed: 0, hatchLeft: left });
      });
      return;
    }
    if (['drone', 'flank', 'glider', 'mind'].includes(scene)) {
      for (const e of s.enemies) e.alive = false;
      for (const w of Object.values(s.balance.squadWeapons)) w.damage = 0;
      const p = s.player;
      const add = (kind, x, y, o) => { sl.spawnEnemy(kind, p.x + x, p.y + y); return Object.assign(s.enemies[s.enemies.length - 1], o); };
      if (scene === 'drone') {
        const m = add('brute', 130, -20, { role: 'outpost_spire', radius: 30, fixed: true, speed: 0, contactDamage: 0, hp: 400, maxHp: 1000 });
        const drone = (mode, armLeft) => ({ role: 'repair_drone', radius: 9, contactDamage: 0, hp: 1e6, maxHp: 1e6, drone: { homeId: m.id, mode, armLeft, repairingId: -1 } });
        for (const [x, y] of [[60, -60], [190, -70], [190, 60]]) add('runner', x, y, drone('repair', 0));
        // 남은 시간을 길게 잡아 깜빡임의 붉은 쪽·평소 쪽을 한 장에 담는다 (촬영 전용)
        [6, 6.17, 6.33].forEach((t, i) => add('runner', -160 + i * 45, 80, drone('arming', t)));
      } else if (scene === 'mind') {
        // 규칙이 도는 빌드에서도 같은 장면이 나오게 상태를 길게 고정한다 (촬영 전용)
        const c = (mind) => ({ role: 'controller', radius: 15, speed: 0, hp: 1e6, maxHp: 1e6, mind });
        add('chaser', -150, -10, c({ phase: 'idle', timer: 99, target: -1, hpAtAim: 1e6 }));
        add('chaser', 150, 30, c({ phase: 'aim', timer: 99, target: 1, hpAtAim: 1e6 }));
        s.squad[1].mindLeft = 99;
        s.squad[2].mindLeft = 99;
        setTimeout(() => sl.app.renderer.aliens.mind.noteResist(2, s.time), 4200);
      } else if (scene === 'glider') {
        // 단계 시간을 늘려 네 상태를 한 장에 담는다 (촬영 전용)
        Object.assign(s.balance.glider, { riseTime: 1.6, landTime: 20, stallTime: 20 });
        const g = (phase, timer, tx = 0, ty = 0) => ({ role: 'glider', radius: 12, speed: 0, hp: 1e6, maxHp: 1e6, glide: { phase, timer, tx: p.x + tx, ty: p.y + ty } });
        [['ground', 99], ['rise', 1.3], ['air', 19, 400, -30], ['stall', 19]].forEach(([phase, t, tx, ty], i) => {
          add('chaser', -165 + i * 110, i % 3 ? 85 : 40, g(phase, t, tx, ty));
          add('runner', -165 + i * 110, i % 3 ? -80 : -40, { ...g(phase, t, tx, ty), role: 'heavy_glider', radius: 16 });
        });
      } else {
        s.balance.crowdRoles.flank.straightDistance = 0;
        for (const x of [-150, 150]) for (const side of [1, -1]) add('runner', x, side * 30, { flankSide: side, speed: 24, hp: 1e6, maxHp: 1e6 });
      }
      return;
    }
    // 정예·사수·지휘 개체는 시뮬레이션 상태만 흉내 낸다 (촬영 전용)
    const es = s.enemies.filter((e) => e.kind !== 'boss');
    if (es[2]) { es[2].variant = 'elite'; es[2].radius *= 1.12; }
    if (es[4]) { es[4].variant = 'elite'; es[4].radius *= 1.12; }
    for (const i of [1, 7, 9]) if (es[i]) es[i].ranged = { kind: 'spitter', mode: i === 7 ? 'aim' : 'move', timer: 0, dirX: -1, dirY: 0 };
    if (scene === 'ch1' && es[10]) {
      es[10].radius = 24; es[10].commander = true;
      es[10].elite = { shield: 60, shieldMax: 80, regenDelay: 3, regenRate: 20, sinceHit: 0 };
    }
    if (scene === 'boss') {
      s.tick = Math.round(s.balance.run.bossTime / s.balance.run.fixedDt) - 1;
      sl.fastForward(0.05);
      const b = s.boss;
      b.hp = b.maxHp = 1e9;
      b.x = s.player.x + 210; b.y = s.player.y + 20;
    }
  }, name);
  await page.waitForTimeout(late ? 700 : name === 'armor' ? 880 : name === 'mind' ? 4500 /* 수송기가 떠난 뒤 */ : 900);
  const clip = { x: 640 - 210, y: 360 - 118, width: 420, height: 236 };
  await page.screenshot({ path: `${dir}/${prefix}-${name}-1x.png` });
  // 3배 확대: 브라우저 배율이 아니라 화면 픽셀을 최근접으로 키운다
  const buf = await page.screenshot({ clip });
  const big = await browser.newPage({ viewport: { width: 1260, height: 708 } });
  await big.setContent(`<body style="margin:0;background:#000"><img style="width:1260px;image-rendering:pixelated" src="data:image/png;base64,${buf.toString('base64')}">`);
  await big.waitForTimeout(80);
  await big.screenshot({ path: `${dir}/${prefix}-${name}-3x.png` });
  await big.close();
  await page.close();
}
await Promise.all(want.map(scene));
// 부하가 큰 컴퓨터에서는 브라우저 종료가 수십 초 걸린다. 파일은 이미 저장했으므로 2초만 기다리고 끝낸다
// (playwright 가 프로세스 종료 시 자기가 띄운 브라우저를 함께 끝낸다)
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 2000))]);
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
console.log('ok', want.join(' '));
process.exit(0);

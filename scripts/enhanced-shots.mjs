// 강화 병사 전투 장면 촬영 (E2E 빌드의 검증 훅 사용): 1366×768 1배 전체 화면과 가운데 3배 확대.
// 사용법: node scripts/enhanced-shots.mjs <e2e 빌드 URL> <저장 폴더> <접두어> [장면,장면...]
// 장면: mech(기갑병 셋이 주먹·화염·유탄·기뢰·안개를 쓰는 전투), shock(충격파와 슈트 잔해·쓰러진 기갑병 수리),
//       psi(파열·지배·공포·방어 구역·저항), wave(용기의 파동), rift(균열), mind(적 통제체의 교란과 아군 감응을 나란히), gel(겔 통 세 상태와 유전자 강화 대원), live·livemech·liverift(감응병·기갑병·균열이 실제 규칙으로 능력을 쓴 직후)
// live 가 아닌 장면은 상태와 이벤트를 흉내 내 넣으므로 그림만 확인한다 (규칙은 규칙 세션의 검사가 본다). 같은 시드·같은 배치라 전후를 비교할 수 있다.
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const url = process.argv[2] ?? 'http://localhost:4701/invasion-response/';
const dir = process.argv[3] ?? 'shots';
const prefix = process.argv[4] ?? 'after';
const want = (process.argv[5] ?? 'mech,shock,psi,wave,rift,mind,gel,live,livemech,liverift').split(',');
mkdirSync(dir, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const errors = [];

async function scene(name) {
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => '__sl' in window);
  await page.evaluate(async (scene) => {
    const sl = window.__sl;
    await sl.imagesSettled();
    sl.app.startRun(42);
    const s = sl.app.state;
    s.balance = structuredClone(s.balance);
    for (const seg of s.balance.spawn.schedule) seg.rate = 0;
    for (const w of Object.values(s.balance.squadWeapons)) w.damage = 0;
    const classes = ['assault', 'heavy', 'support', 'sniper'];
    s.squad.forEach((m, i) => { m.hp = m.maxHp = 1e9; m.classId = classes[i]; });
    s.balance.squad.formationSpacing = scene === 'mech' || scene === 'shock' ? 78 : 50;
    for (const m of s.squad) m.hp = m.maxHp = 1e9;
    sl.fastForward(8); // 도입부 수송기와 포격 고리가 걷힌 뒤
    for (const e of s.enemies) e.alive = false;
    const p = s.player;
    const kinds0 = ['chaser', 'chaser', 'runner', 'chaser', 'brute', 'runner'];
    const kinds = kinds0;
    const n = 44;
    for (let i = 0; i < n; i++) {
      const a = i * 2.399963;
      const d = 120 + Math.sqrt(i / n) * 330;
      sl.spawnEnemy(kinds[i % kinds.length], p.x + Math.cos(a) * d * 1.35, p.y + Math.sin(a) * d * 0.8);
    }
    for (const e of s.enemies) { e.speed *= 0.15; e.hp = e.maxHp = 1e6; }
    const fire = (...ev) => sl.app.renderer.handleEvents(ev);
    const suit = (i, stage, abilities, o = {}) => {
      const m = s.squad[i];
      m.radius = 17 + stage;
      s.mechFx ??= { mines: [], mists: [], frontX: 1, frontY: 0, nextId: 100 };
      m.abilities = abilities;
      m.mech = { suit: stage, lost: false, repairsLeft: 1, hatch: 0, repair: 0, dash: null, flameLeft: 0, flameX: 0, flameY: 0, ...o };
      return m;
    };
    const near = (k) => s.enemies.filter((e) => e.alive).sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[k];
    if (scene.startsWith('live')) {
      // 실제 규칙: 강화 병사를 넣어 다시 출격하고, 능력을 쓴 직후를 찍는다
      const launch = structuredClone(s.launch);
      const deploy = (i, classId, extra) => Object.assign(launch.squad[i], { classId }, extra);
      deploy(0, 'assault', scene === 'livemech' ? { mech: { suit: 3, picks: ['mech_charge_punch', 'mech_grenade', 'mech_mines'] }, abilities: [] } : {});
      deploy(1, 'heavy', scene === 'livemech' ? { mech: { suit: 2, picks: ['mech_flamer', 'mech_repair_mist'] }, abilities: [] } : {});
      deploy(2, 'support', { psi: { level: 3, picks: scene === 'liverift' ? ['psi_rift'] : ['psi_dread', 'psi_ward'] } });
      launch.gelCans = 2;
      sl.app.startCampaignRun(launch, 42);
      const r = sl.app.state;
      for (const m of r.squad) m.hp = m.maxHp = 1e9;
      sl.fastForward(8);
      for (let i = 0; i < 40; i++) sl.spawnEnemy(kinds0[i % 6], r.player.x + Math.cos(i * 2.4) * (190 + i * 3), r.player.y + Math.sin(i * 2.4) * (130 + i * 2));
      const seen = new Set();
      window.__casts = seen;
      const orig = sl.app.renderer.handleEvents.bind(sl.app.renderer);
      sl.app.renderer.handleEvents = (ev) => { for (const e of ev) if (e.type === 'psiCast' || (e.type === 'abilityTriggered' && e.abilityId.startsWith('mech_'))) seen.add(e.abilityId); orig(ev); };
      return;
    }
    if (scene === 'gel') {
      const can = (x, y, ticks, broken) => ({ x: p.x + x, y: p.y + y, ticks, need: 6000, done: false, amount: 6, left: 1800, broken });
      s.gel = { rng: null, next: 99, angle: 0, cans: [can(-130, -110, 0, false), can(95, -60, 3300, false), can(95, 70, 0, true)] };
      s.launch.squad[0].genes = { eyes: 'far_eye', heart: 'second_heart' };
      return;
    }
    if (scene === 'mech' || scene === 'shock') {
      suit(0, 1, ['mech_charge_punch']);
      suit(1, 2, ['mech_flamer', 'mech_grenade'], scene === 'mech' ? { flameLeft: 9, flameX: 0.97, flameY: 0.24 } : {});
      suit(2, 3, ['mech_charge_punch', 'mech_repair_mist', 'mech_shock']);
    }
    if (scene === 'mech') {
      const v = s.squad[0];
      s.mechFx = { ...s.mechFx, mines: [[-150, 70, 0], [-120, 105, 0], [-175, 110, 1]].map(([x, y, arm], id) => ({ id, x: p.x + x, y: p.y + y, armLeft: arm, left: 20, owner: 0 })), mists: [{ x: s.squad[2].x, y: s.squad[2].y + 20, radius: 90, left: 6, owner: 2 }] };
      setTimeout(() => fire({ type: 'mechPunch', index: 0, x: v.x - 40, y: v.y - 10, radius: 60, x0: v.x + 130, y0: v.y - 10, dirX: -1, dirY: 0, width: 36 }), 830);
      setTimeout(() => fire({ type: 'explosion', x: p.x + 60, y: p.y - 130, radius: 70 }), 760);
    } else if (scene === 'shock') {
      const v = s.squad[0];
      v.mech.repair = 0.6;
      setInterval(() => { v.state = 'downed'; v.bleed = 20; v.hp = 0; }, 1);
      const w = s.squad[3];
      const look = suit(3, 2, ['mech_flamer', 'mech_mines']);
      setTimeout(() => { fire({ type: 'mechEjected', index: 3, by: 1, x: w.x + 100, y: w.y + 40 }); look.mech.lost = true; look.radius = 12; }, 300);
      setTimeout(() => fire({ type: 'mechShock', index: 2, x: s.squad[2].x, y: s.squad[2].y, radius: 120, sec: 1.8, arcs: [[s.squad[2].x, s.squad[2].y, s.squad[2].x + 70, s.squad[2].y - 30, s.squad[2].x + 130, s.squad[2].y + 20]] }), 820);
    } else {
      s.squad[2].psi = { level: 3, abilities: [], uses: 0, courageLeft: 0 };
      const c = s.squad[2];
      const cast = (abilityId, tx, ty, radius) => ({ type: 'psiCast', index: 2, abilityId, reason: abilityId === 'psi_dread' ? 'swarm' : 'strong', x: c.x, y: c.y, tx, ty, radius, targets: 1, resisted: 0 });
      if (scene === 'psi' || scene === 'mind') {
        const [a, b, d] = [near(3), near(6), near(9)];
        a.psi = { fearLeft: 0, dominateLeft: 6, dominateMax: 9, by: 2, attackLeft: 0 };
        for (const e of [b, d, near(11)]) e.psi = { fearLeft: 3, dominateLeft: 0, dominateMax: 0, by: 2, attackLeft: 0 };
        if (scene === 'psi') s.psi = { wards: [{ x: p.x, y: p.y, radius: 110, left: 5, max: 8, strength: 60, strengthMax: 100, by: 2 }] };
        setTimeout(() => { const t = near(1); fire(cast('psi_rupture', t.x, t.y, 0), { type: 'psiResisted', id: 0, x: near(2).x, y: near(2).y }, { type: 'psiWardBlocked', x: p.x + 95, y: p.y - 50, dash: false }); }, 760);
        if (scene === 'mind') {
          for (const [x, y] of [[190, -90], [-200, 60]]) {
            sl.spawnEnemy('chaser', p.x + x, p.y + y);
            Object.assign(s.enemies[s.enemies.length - 1], { role: 'controller', radius: 15, speed: 0, hp: 1e6, maxHp: 1e6, mind: { phase: 'aim', timer: 99, target: 1, hpAtAim: 1e6 } });
          }
          setInterval(() => { s.squad[0].mindLeft = 1.5; }, 1);
        }
      } else if (scene === 'wave') {
        for (const m of s.squad) m.steadyLeft = 6;
        setTimeout(() => fire(cast('psi_courage', c.x, c.y, 170)), 640);
      } else setTimeout(() => fire(cast('psi_rift', p.x + 130, p.y - 40, 210)), 300);
    }
  }, name);
  await page.waitForTimeout(950);
  if (name.startsWith('live')) {
    await page.waitForFunction((n) => (n ? window.__casts.size >= n : window.__casts.has('psi_rift')), { live: 2, livemech: 4, liverift: 0 }[name], { timeout: 20000 });
    if (name === 'liverift') await page.waitForFunction(() => window.__sl.app.state.psi.rifts.length === 0, null, { timeout: 5000, polling: 'raf' }); // 판정이 들어간 순간
    console.log(`${name}: 실제 규칙에서 쓴 능력:`, await page.evaluate(() => [...window.__casts].join(', ')));
    await page.waitForTimeout(180);
  }
  await page.evaluate(() => { window.requestAnimationFrame = () => 0; }); // 화면을 멈추고 찍는다
  await page.waitForTimeout(60);
  await page.screenshot({ path: `${dir}/${prefix}-${name}-1x.png` });
  const clip = { x: 683 - 210, y: 384 - 130, width: 420, height: 236 };
  const buf = await page.screenshot({ clip });
  const big = await browser.newPage({ viewport: { width: 1260, height: 708 } });
  await big.setContent(`<body style="margin:0;background:#000"><img style="width:1260px;image-rendering:pixelated" src="data:image/png;base64,${buf.toString('base64')}">`);
  await big.waitForTimeout(80);
  await big.screenshot({ path: `${dir}/${prefix}-${name}-3x.png` });
  await big.close();
  await page.close();
}
for (const w of want) await scene(w);
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 2000))]);
if (errors.length) { console.error([...new Set(errors)].join('\n')); process.exit(1); }
console.log('ok', want.join(' '));
process.exit(0);

// 강화 병사 효과의 첫 사용 끊김: 회차마다 새 브라우저(셰이더 캐시 없음)에서 효과를 0.7초 간격으로 처음 켜고,
// 그 순간의 GPU 처리(40ms 넘음)와 프레임 간격(50ms 넘음)을 효과별로 적는다.
// 그림 코드의 시간(효과별 render 최대)도 함께 적어, 다른 프로그램의 부하로 생긴 간격과 구별한다. 규칙: docs/architecture/04-performance.md
// 사용법: node scripts/enhanced-hitch.mjs <e2e 빌드 URL> [회차=1] [off]   (off = 효과를 켜지 않는 대조군)
import { chromium } from 'playwright-core';

const url = process.argv[2] ?? 'http://localhost:4701/invasion-response/';
const rounds = Number(process.argv[3] ?? 1);
const on = process.argv[4] !== 'off';
for (let i = 1; i <= rounds; i++) {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  page.on('pageerror', (e) => console.log(`pageerror: ${e.message}`));
  const cdp = await page.context().newCDPSession(page);
  const events = [];
  cdp.on('Tracing.dataCollected', (d) => events.push(...d.value));
  await cdp.send('Tracing.start', { transferMode: 'ReportEvents', categories: 'gpu,blink.user_timing' });
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => '__sl' in window);
  const out = await page.evaluate(async (run) => {
    const sl = window.__sl;
    const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
    await sl.imagesSettled();
    await wait(1200);
    sl.app.startRun(42);
    const s = sl.app.state;
    for (const m of s.squad) m.hp = m.maxHp = 1e9;
    sl.fastForward(6);
    sl.stressFixture(120, false);
    await wait(2500); // 보통 전투에서 처음 나오는 것들이 지나간 뒤
    const gaps = [];
    const render = [];
    let last = performance.now();
    let name = '시작';
    let stop = false;
    const tick = (now) => { if (now - last > 50) gaps.push(`${name} ${Math.round(now - last)}ms`); last = now; if (!stop) requestAnimationFrame(tick); };
    requestAnimationFrame((now) => { last = now; requestAnimationFrame(tick); });
    const p = s.player;
    const fire = (...e) => sl.app.renderer.handleEvents(e);
    s.mechFx ??= { mines: [], mists: [], frontX: 1, frontY: 0, nextId: 100 };
    const suit = (i, stage, abilities) => { const m = s.squad[i]; m.abilities = abilities; m.radius = 17 + stage; m.mech = { suit: stage, lost: false, repairsLeft: 1, hatch: 0, repair: 0, dash: null, flameLeft: 0, flameX: 0, flameY: 0 }; };
    const cast = (abilityId, radius) => fire({ type: 'psiCast', index: 2, abilityId, reason: 'swarm', x: s.squad[2].x, y: s.squad[2].y, tx: p.x + 120, ty: p.y, radius, targets: 1, resisted: 0 });
    const steps = {
      '기갑병 등장': () => { suit(0, 2, ['mech_flamer', 'mech_grenade']); suit(1, 3, ['mech_charge_punch', 'mech_repair_mist', 'mech_shock']); },
      '화염 방사': () => Object.assign(s.squad[0].mech, { flameLeft: 0.6, flameX: 1 }),
      '주먹': () => fire({ type: 'mechPunch', index: 1, x: p.x + 60, y: p.y, radius: 60, x0: p.x - 110, y0: p.y, dirX: 1, dirY: 0, width: 36 }),
      '충격파': () => fire({ type: 'mechShock', index: 1, x: p.x, y: p.y, radius: 120, sec: 1.8, arcs: [[p.x, p.y, p.x + 70, p.y - 30, p.x + 130, p.y + 20], [p.x, p.y, p.x - 60, p.y + 40, p.x - 120, p.y - 10]] }),
      '안개와 기뢰': () => { s.mechFx = { ...s.mechFx, mines: [{ id: 1, x: p.x - 80, y: p.y + 70, armLeft: 0, left: 9, owner: 0 }], mists: [{ x: p.x, y: p.y, radius: 90, left: 5, owner: 1 }] }; },
      '정신 파열': () => cast('psi_rupture', 0),
      '용기': () => { cast('psi_courage', 170); for (const m of s.squad) m.steadyLeft = 3; },
      '공포와 지배': () => { cast('psi_dread', 190); s.enemies.filter((e) => e.alive).slice(0, 10).forEach((e, j) => { e.psi = { fearLeft: j ? 2 : 0, dominateLeft: j ? 0 : 6, dominateMax: 8, by: 2, attackLeft: 1e9 }; }); },
      '방어 구역': () => { s.psi = { ...(s.psi ?? {}), wards: [{ x: p.x, y: p.y, radius: 150, left: 5, max: 7, strength: 9, strengthMax: 14, by: 2, blocked: new Set() }] }; },
      '균열': () => cast('psi_rift', 210),
    };
    for (const [k, fn] of Object.entries(steps)) {
      name = k;
      performance.mark(`step:${k}`);
      sl.startMetrics();
      if (run) fn();
      await wait(700);
      render.push(`${k} ${sl.stopMetrics().render.max}`);
    }
    stop = true;
    return { gaps, render };
  }, on);
  const done = new Promise((r) => cdp.once('Tracing.tracingComplete', r));
  await cdp.send('Tracing.end');
  await done;
  const marks = events.filter((e) => e.name?.startsWith('step:')).sort((a, b) => a.ts - b.ts);
  const slow = events.filter((e) => e.name === 'RasterDecoderImpl::DoEndRasterCHROMIUM::Flush' && e.dur > 40000 && marks.length && e.ts >= marks[0].ts);
  const at = (e) => marks.filter((m) => m.ts <= e.ts).pop()?.name.slice(5);
  console.log(`${i}회차 ${on ? '효과 켬' : '대조군'} | GPU 40ms 초과: ${slow.map((e) => `${at(e)} ${Math.round(e.dur / 1000)}ms`).join(', ') || '없음'} | 50ms 넘는 간격: ${out.gaps.join(', ') || '없음'}\n    render 최대(ms): ${out.render.join(', ')}`);
  await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 3000))]);
}
process.exit(0);

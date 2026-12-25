// 강화 병사 그림의 프레임 비용: 적 200마리 전투에서 강화 없음 ↔ 기갑병 2명 + 감응병을 번갈아 잰다 (E2E 빌드).
// 강화 쪽은 실제 규칙으로 싸우면서, 0.4초마다 큰 효과(돔·안개·화염·충격파·파동)를 겹쳐 켜 가장 붐비는 순간을 이어 간다.
// 사용법: node scripts/enhanced-perf.mjs <e2e 빌드 URL> [적 수=200] [되풀이=3] [측정초=5]
// 같은 빌드, 같은 시드, 같은 부하에서 번갈아 재므로 컴퓨터의 다른 부하가 두 쪽에 비슷하게 섞인다. 약 1분 걸린다.
import { chromium } from 'playwright-core';

const url = process.argv[2] ?? 'http://localhost:4701/invasion-response/';
const [n, rounds, sec] = [process.argv[3] ?? 200, process.argv[4] ?? 3, process.argv[5] ?? 5].map(Number);
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const all = { plain: [], enhanced: [] };
for (let i = 0; i < rounds; i++) {
  for (const mode of i % 2 ? ['enhanced', 'plain'] : ['plain', 'enhanced']) {
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
    page.on('pageerror', (e) => console.log(`pageerror: ${e.message}`));
    await page.goto(url, { waitUntil: 'load' });
    await page.waitForFunction(() => '__sl' in window);
    const r = await page.evaluate(async ([count, seconds, on]) => {
      const sl = window.__sl;
      const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
      await sl.imagesSettled();
      sl.app.startRun(42);
      if (on) {
        // 실제 출격: 2단계(화염·유탄)와 3단계(주먹·안개·충격파) 기갑병, 감응병
        const launch = structuredClone(sl.app.state.launch);
        Object.assign(launch.squad[0], { mech: { suit: 2, picks: ['mech_flamer', 'mech_grenade'] }, abilities: [] });
        Object.assign(launch.squad[1], { mech: { suit: 3, picks: ['mech_charge_punch', 'mech_repair_mist', 'mech_shock'] }, abilities: [] });
        launch.squad[2].psi = { level: 3, picks: ['psi_dread', 'psi_ward'] };
        sl.app.startCampaignRun(launch, 42);
      }
      const s = sl.app.state;
      for (const m of s.squad) m.hp = m.maxHp = 1e9;
      sl.fastForward(6);
      sl.stressFixture(count, false);
      let timer = 0;
      if (on) {
        const c = s.squad[2];
        let k = 0;
        const beat = () => {
          const p = s.player;
          s.mechFx.mists = [{ x: p.x, y: p.y, radius: 120, left: 6, owner: 1 }];
          s.squad[0].mech.flameLeft = 1;
          s.psi = { ...(s.psi ?? {}), wards: [{ x: p.x, y: p.y, radius: 150, left: 5, max: 7, strength: 9, strengthMax: 14, by: 2, blocked: new Set() }] };
          const near = s.enemies.filter((e) => e.alive).slice(0, 14);
          near.forEach((e, j) => { e.psi = { fearLeft: j ? 2 : 0, dominateLeft: j ? 0 : 6, dominateMax: 8, by: 2, attackLeft: 1e9 }; });
          const t = near[3] ?? c;
          const cast = (abilityId, radius) => ({ type: 'psiCast', index: 2, abilityId, reason: 'swarm', x: c.x, y: c.y, tx: t.x, ty: t.y, radius, targets: 1, resisted: 0 });
          const m = s.squad[1];
          sl.app.renderer.handleEvents([[cast('psi_rupture', 0), { type: 'mechPunch', index: 1, x: m.x + 40, y: m.y, radius: 60, x0: m.x - 130, y0: m.y, dirX: 1, dirY: 0, width: 36 }], [cast('psi_dread', 190), { type: 'mechShock', index: 1, x: m.x, y: m.y, radius: 120, sec: 1.8, arcs: [near.slice(0, 5).flatMap((e) => [e.x, e.y]), near.slice(5, 10).flatMap((e) => [e.x, e.y])].filter((a) => a.length >= 4) }], [cast('psi_courage', 170), { type: 'psiWardBlocked', x: p.x + 150, y: p.y, dash: false }]][k++ % 3]);
        };
        beat();
        timer = setInterval(beat, 400);
      }
      sl.startMetrics();
      await wait(1500);
      const first = sl.stopMetrics();
      sl.startMetrics();
      await wait(seconds * 1000);
      const steady = sl.stopMetrics();
      clearInterval(timer);
      return { enemies: steady.enemies, first: first.render, render: steady.render, frame: steady.frame };
    }, [n, sec, mode === 'enhanced']);
    all[mode].push(r);
    const f = (x) => `${x.p50}/${x.p95}/${x.max}`;
    console.log(`${mode.padEnd(8)} 적 ${r.enemies} | render p50/p95/최대(ms) 첫 1.5초 ${f(r.first)} 이후 ${f(r.render)} | 프레임 간격 ${f(r.frame)} (${r.frame.n}장)`);
    await page.close();
  }
}
const mid = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
for (const [k, rs] of Object.entries(all)) console.log(`${k} 가운데값: render p50 ${mid(rs.map((r) => r.render.p50))} p95 ${mid(rs.map((r) => r.render.p95))} | 간격 p50 ${mid(rs.map((r) => r.frame.p50))} p95 ${mid(rs.map((r) => r.frame.p95))} | 프레임 ${mid(rs.map((r) => r.frame.n))}장`);
await Promise.race([browser.close(), new Promise((ok) => setTimeout(ok, 2000))]);
process.exit(0);

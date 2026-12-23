// 강화 병사 그림의 프레임 비용: 적 200마리 전투에서 강화 없음 ↔ 기갑병 2명 + 감응 효과를 번갈아 잰다 (E2E 빌드).
// 사용법: node scripts/enhanced-perf.mjs <e2e 빌드 URL> [적 수=200] [되풀이=3] [측정초=5]
// 같은 빌드, 같은 시드, 같은 부하에서 번갈아 재므로 컴퓨터의 다른 부하가 두 쪽에 비슷하게 섞인다. 약 1분 걸린다.
import { chromium } from 'playwright-core';

const url = process.argv[2] ?? 'http://localhost:4701/survivors-lab/';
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
      sl.fastForward(6);
      sl.stressFixture(count, false);
      const s = sl.app.state;
      let timer = 0;
      if (on) {
        const mech = (i, suit, abilities, o) => { const m = s.squad[i]; m.radius = 17 + suit; m.abilities = abilities; m.mech = { suit, lost: false, repairsLeft: 1, hatch: 0, repair: 0, dash: null, flameLeft: 0, flameX: 0, flameY: 0, ...o }; };
        mech(0, 2, ['mech_flamer', 'mech_grenade'], { flameLeft: 1e9, flameX: 1, flameY: 0 });
        mech(1, 3, ['mech_charge_punch', 'mech_repair_mist', 'mech_shock'], {});
        const c = s.squad[2];
        c.psi = { level: 3, abilities: [], uses: 0, gapLeft: 1e9 };
        let k = 0;
        const beat = () => {
          const p = s.player;
          s.mechFx = { mines: [0, 1, 2, 3].map((id) => ({ id, x: p.x - 120 + id * 70, y: p.y + 90, armLeft: 0, left: 20, owner: 0 })), mists: [{ x: p.x, y: p.y, radius: 90, left: 6, owner: 1 }] };
          s.psi = { ...(s.psi ?? {}), wards: [{ x: p.x, y: p.y, radius: 150, left: 5, max: 7, strength: 9, strengthMax: 14, by: 2, blocked: new Set() }] };
          const near = s.enemies.filter((e) => e.alive).slice(0, 14);
          near.forEach((e, j) => { e.psi = { fearLeft: j ? 2 : 0, dominateLeft: j ? 0 : 6, dominateMax: 8, by: 2, attackLeft: 1e9 }; });
          const t = near[3] ?? c;
          const cast = (abilityId, radius) => ({ type: 'psiCast', index: 2, abilityId, reason: 'swarm', x: c.x, y: c.y, tx: t.x, ty: t.y, radius, targets: 1, resisted: 0 });
          const m = s.squad[1];
          sl.app.renderer.handleEvents([[cast('psi_rupture', 0), { type: 'mechPunch', index: 1, x: m.x + 40, y: m.y, radius: 60 }], [cast('psi_dread', 190), { type: 'mechShock', index: 1, x: m.x, y: m.y, radius: 120 }], [cast('psi_courage', 170), { type: 'psiWardBlocked', x: p.x + 150, y: p.y, dash: false }]][k++ % 3]);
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

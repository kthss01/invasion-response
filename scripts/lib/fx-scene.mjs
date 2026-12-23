// 이펙트 검증·측정용 장면. page.evaluate(fxScene, 옵션)로 페이지 안에서 실행되므로 바깥 변수를 쓰지 않는다.
// 작업 전 빌드에서도 돌도록 기존 검증 훅(window.__sl)만 쓴다.
export function fxScene({ enemies = 350, boss = true, explosions = false, hp = null }) {
  const sl = window.__sl;
  sl.app.startRun(42);
  // 여섯 병과·총기·단계를 섞은 출격 정보로 다시 시작한다
  const launch = structuredClone(sl.app.state.launch);
  const base = launch.squad[0];
  const spec = [
    ['support', 'assaultRifle', 'conventional'],
    ['assault', 'pumpShotgun', 'conventional'],
    ['heavy', 'hmg', 'laser'],
    ['sniper', 'sniperRifle', 'laser'],
    ['heavy', 'hmg', 'pulse'],
    ['assault', 'autoShotgun', 'pulse'],
  ];
  launch.squad = spec.map(([classId, gun, weaponTier], i) => ({
    ...structuredClone(base), id: `fx${i}`, name: `대원${i + 1}`, classId, aim: 85, abilities: [],
    loadout: { ...base.loadout, gun, weaponTier, fireMode: undefined, items: [] },
  }));
  sl.app.startCampaignRun(launch, 42);
  sl.stressFixture(0, boss);
  const st = sl.app.state;
  let seed = 7;
  const rnd = () => ((seed = (Math.imul(seed, 48271) & 0x7fffffff) || 1) / 0x7fffffff);
  const stats = { chaser: [25, 75], runner: [15, 150], brute: [90, 50] };
  const kinds = ['chaser', 'runner', 'brute'];
  const add = (near) => {
    const kind = kinds[Math.floor(rnd() * 3)];
    const a = rnd() * Math.PI * 2;
    const d = near ? 90 + rnd() * 560 : 420 + rnd() * 260;
    sl.spawnEnemy(kind, st.player.x + Math.cos(a) * d, st.player.y + Math.sin(a) * d * 0.7);
    const e = st.enemies[st.enemies.length - 1];
    e.hp = e.maxHp = hp ?? stats[kind][0];
    e.speed = stats[kind][1];
  };
  while (st.enemies.length < enemies) add(true);
  clearInterval(window.__fxTimer);
  let n = 0;
  window.__fxTimer = setInterval(() => {
    if (sl.app.state !== st || sl.app.mode !== 'run') return;
    while (st.enemies.length < enemies) add(false);
    if (explosions && ++n % 8 === 0) {
      const a = rnd() * 6.28;
      st.events.push({ type: 'explosion', x: st.player.x + Math.cos(a) * 220, y: st.player.y + Math.sin(a) * 160, radius: 85 });
    }
  }, 50);
}

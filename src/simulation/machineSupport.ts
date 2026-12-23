// 보수 드론 (docs/design/03-enemies.md 3.6.4 E, 개정 3·결정 58, 챕터 5) [잠정].
// 기계(거점 구조물·중보행 포대) 곁을 돌며 고치고, 고칠 기계가 없으면 대원에게 날아가 예고 뒤 자폭한다 — 드론부터 끊어라.
// enemies.ts 는 이 파일의 함수만 부른다. 드론은 moveEnemies 가 아니라 여기서 움직인다. 난수를 쓰지 않는다.
import { distSq } from '../core/math';
import { armHazard } from './chapterThreats';
import { countNormalAlive, createEnemy, enemyTarget } from './enemies';
import type { Enemy, RunState } from './state';

/** 드론이 고치는 기계인가 */
export function isMachine(e: Enemy): boolean {
  return e.alive && (e.role === 'outpost_spire' || e.role === 'walker');
}

/** 드론을 만든다 (집 기계 곁) */
export function createRepairDrone(state: RunState, home: Enemy): Enemy {
  const c = state.balance.repairDrone;
  const a = (home.id * 2.399963 + state.tick * 0.618) % (Math.PI * 2);
  const r = home.radius + c.orbit * 0.5;
  const e = createEnemy(state, 'runner', home.x + Math.cos(a) * r, home.y + Math.sin(a) * r);
  e.role = 'repair_drone';
  e.hp = e.maxHp = c.hp;
  e.speed = c.speed;
  e.radius = c.radius;
  e.contactDamage = 0;
  e.drone = { homeId: home.id, mode: 'repair', armLeft: 0, repairingId: -1 };
  return e;
}

function stepToward(e: Enemy, x: number, y: number, dist: number): void {
  const dx = x - e.x;
  const dy = y - e.y;
  const d = Math.hypot(dx, dy);
  if (d < 1e-6) return;
  const s = Math.min(dist, d);
  e.x += (dx / d) * s;
  e.y += (dy / d) * s;
}

/** 매 틱 이동 전에 부른다: 드론 보충, 수리, 돌진, 자폭 */
export function updateRepairDrones(state: RunState, dt: number): void {
  const plan = state.chapter.repairDrones;
  let machines: Enemy[] | null = null;
  // 보충: interval 초마다 기계마다 perMachine 기까지 하나씩
  if (plan && !state.sandbox?.spawnPaused && state.tick % Math.max(1, Math.round(plan.interval / state.balance.run.fixedDt)) === 0) {
    machines = state.enemies.filter(isMachine);
    for (const m of machines) {
      let n = 0;
      for (const e of state.enemies) if (e.alive && e.drone && e.drone.homeId === m.id) n++;
      if (n < plan.perMachine && countNormalAlive(state) < state.balance.spawn.maxActive) createRepairDrone(state, m);
    }
  }
  const c = state.balance.repairDrone;
  const rangeSq = c.range * c.range;
  for (const e of state.enemies) {
    const dr = e.drone;
    if (!e.alive || !dr) continue;
    if (dr.mode === 'arming') {
      dr.armLeft -= dt;
      if (dr.armLeft <= 0) e.alive = false; // 구역 피해는 armHazard 가 같은 틱에 터뜨린다 (처치로 세지 않는다)
      continue;
    }
    machines ??= state.enemies.filter(isMachine);
    // 반경 안에서 가장 많이 다친 기계를 고친다
    let fix: Enemy | null = null;
    let worst = 1;
    for (const m of machines) {
      if (!m.alive || distSq(m.x, m.y, e.x, e.y) > rangeSq) continue;
      const frac = m.hp / m.maxHp;
      if (frac < worst) {
        worst = frac;
        fix = m;
      }
    }
    if (fix) fix.hp = Math.min(fix.maxHp, fix.hp + fix.maxHp * c.repairFrac * dt);
    dr.repairingId = fix ? fix.id : -1;
    // 집 기계가 없으면 남은 기계 중 가장 가까운 곳을 집으로
    let home = machines.find((m) => m.id === dr.homeId && m.alive) ?? null;
    if (!home && machines.length > 0) {
      home = machines.reduce((a, m) => (distSq(m.x, m.y, e.x, e.y) < distSq(a.x, a.y, e.x, e.y) ? m : a));
      dr.homeId = home.id;
    }
    if (home) {
      // 집 둘레를 돈다 (id 로 정한 자리에서 천천히 회전)
      dr.mode = 'repair';
      const a = e.id * 2.399963 + state.time * 0.8;
      const r = home.radius + c.orbit;
      stepToward(e, home.x + Math.cos(a) * r, home.y + Math.sin(a) * r, e.speed * dt);
      continue;
    }
    // 고칠 기계가 없다: 가장 가까운 대원에게 돌진해 자폭
    dr.mode = 'hunt';
    const t = enemyTarget(state, e);
    stepToward(e, t.x, t.y, e.speed * dt);
    if (distSq(t.x, t.y, e.x, e.y) <= c.armReach * c.armReach) {
      dr.mode = 'arming';
      dr.armLeft = c.armTime;
      armHazard(state, { x: e.x, y: e.y, radius: c.blastRadius, inner: 0, delayLeft: c.armTime, damage: Math.round(c.blastDamage * state.balance.spawn.threatDamageMul), kind: 'selfDestruct' });
    }
  }
}

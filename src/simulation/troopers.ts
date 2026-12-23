// 강습체 (docs/design/03-enemies.md 3.6.4·5.3 7번) [잠정].
// 땅에서는 잿빛 사수 사격을 빌려 거리를 두고 쏜다. 활동 대원 clumpMin 명 이상이 반경 clumpRadius 안에 뭉쳐 있으면
// throwInterval 초마다 그 중심에 플라스마 투척탄을 던진다(구역 예고 'grenade', fuse 초 뒤 반경 blastRadius 피해 blastDamage).
// 반경 roarRadius 안의 다른 적이 죽으면 포효한다: roarTime 초 동안 이동·사격 × roarMul (끝난 뒤 roarCooldown 초 동안 다시 하지 않음).
// enemies.ts·combat.ts 는 이 파일의 함수만 부른다. 난수를 쓰지 않는다.
import { distSq } from '../core/math';
import { armHazard } from './chapterThreats';
import { countNormalAlive, createRangedEnemy, spawnPoint } from './enemies';
import { isPsiHeld } from './psi';
import type { Enemy, RunState } from './state';

/** 강습체를 만든다 (사수 사격을 빌리고 몸·수치를 덮어쓴다) */
export function createTrooper(state: RunState, x: number, y: number): Enemy {
  const c = state.balance.trooper;
  const e = createRangedEnemy(state, 'spitter', x, y);
  e.role = 'trooper';
  e.hp = e.maxHp = c.hp;
  e.speed = c.speed;
  e.contactDamage = c.contactDamage;
  e.xp = c.xp;
  e.radius = c.radius;
  // 첫 투척을 id 로 엇갈린다. roarCd 는 다시 포효할 수 있을 때까지 남은 초
  e.assault = { throwCd: c.throwInterval * (0.4 + (e.id % 5) * 0.1), poseLeft: 0, roarLeft: 0, roarCd: 0 };
  return e;
}

/** 포효 중 이동 배율 (enemies.ts 가 곱한다) */
export function assaultSpeedMul(state: RunState, e: Enemy): number {
  return e.assault && e.assault.roarLeft > 0 ? state.balance.trooper.roarMul : 1;
}

/** 뭉친 대원의 중심. clumpMin 명 이상이 한 대원 둘레 clumpRadius 안에 있으면 그 무리의 평균 위치 (같으면 index 가 작은 대원 기준) */
function clumpCenter(state: RunState): { x: number; y: number } | null {
  const c = state.balance.trooper;
  const rSq = c.clumpRadius * c.clumpRadius;
  let best: { x: number; y: number; n: number } | null = null;
  for (const a of state.squad) {
    if (a.state !== 'active') continue;
    let n = 0;
    let sx = 0;
    let sy = 0;
    for (const b of state.squad) {
      if (b.state !== 'active' || distSq(a.x, a.y, b.x, b.y) > rSq) continue;
      n++;
      sx += b.x;
      sy += b.y;
    }
    if (n >= c.clumpMin && (!best || n > best.n)) best = { x: sx / n, y: sy / n, n };
  }
  return best;
}

/** 매 틱 이동 전에 부른다: 강습체 보충(작전 데이터가 있을 때), 투척, 포효 시간 */
export function updateTroopers(state: RunState, dt: number): void {
  const plan = state.chapter.troopers;
  const c = state.balance.trooper;
  if (plan && !state.sandbox?.spawnPaused && state.time >= plan.from) {
    const every = Math.max(1, Math.round(plan.interval / state.balance.run.fixedDt));
    const since = state.tick - Math.round(plan.from / state.balance.run.fixedDt);
    if (since % every === 0) {
      for (let i = 0; i < plan.count && countNormalAlive(state) < state.balance.spawn.maxActive; i++) {
        const pt = spawnPoint(state);
        createTrooper(state, pt.x, pt.y);
        state.spawnBudget -= plan.replaces; // 기존 적을 대신한다
      }
    }
  }
  let clump: { x: number; y: number } | null | undefined;
  const rangeSq = c.throwRange * c.throwRange;
  for (const e of state.enemies) {
    const a = e.assault;
    if (!e.alive || !a || isPsiHeld(e)) continue;
    if (a.poseLeft > 0) a.poseLeft = Math.max(0, a.poseLeft - dt);
    if (a.roarLeft > 0) {
      a.roarLeft = Math.max(0, a.roarLeft - dt);
      if (e.ranged && e.ranged.mode === 'move') e.ranged.timer += dt * (c.roarMul - 1); // 사격 주기도 빨라진다
      if (a.roarLeft === 0) a.roarCd = c.roarCooldown;
    } else if (a.roarCd > 0) a.roarCd = Math.max(0, a.roarCd - dt);
    a.throwCd -= dt;
    if (a.throwCd > 0 || e.ranged?.mode === 'aim' || (e.fx?.jamLeft ?? 0) > 0) continue;
    if (clump === undefined) clump = clumpCenter(state);
    if (!clump || distSq(clump.x, clump.y, e.x, e.y) > rangeSq) {
      a.throwCd = 0.5; // 뭉친 대원이 없거나 멀면 조금 뒤 다시 본다
      continue;
    }
    a.throwCd = c.throwInterval;
    a.poseLeft = c.poseTime;
    armHazard(state, { x: clump.x, y: clump.y, radius: c.blastRadius, inner: 0, delayLeft: c.fuse, damage: Math.round(c.blastDamage * state.balance.spawn.threatDamageMul), kind: 'grenade' });
    state.events.push({ type: 'grenadeThrown', id: e.id, x: e.x, y: e.y, tx: clump.x, ty: clump.y });
  }
}

/** 적이 죽을 때 combat.ts 가 부른다: 반경 안 강습체가 포효한다 */
export function onAssaultAllyKilled(state: RunState, dead: Enemy): void {
  const c = state.balance.trooper;
  const rSq = c.roarRadius * c.roarRadius;
  for (const e of state.enemies) {
    const a = e.assault;
    if (!e.alive || !a || e === dead || a.roarLeft > 0 || a.roarCd > 0) continue;
    if (distSq(e.x, e.y, dead.x, dead.y) > rSq) continue;
    a.roarLeft = c.roarTime;
    state.events.push({ type: 'trooperRoar', id: e.id, x: e.x, y: e.y });
  }
}

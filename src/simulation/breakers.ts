// 돌파체 (docs/design/03-enemies.md 5.3 8번, R7 광폭 돌진 근접형) [잠정].
// 평시에는 표적을 향해 걷는다. 표적 규칙 lastAttacker(03 2.1): 피해를 받으면 자신을 맞힌 대원으로 표적을 고정하고(광분),
// 그 대원이 쓰러지거나·업히거나·연막 안에 있으면 고정이 풀려 가장 가까운 대원(nearest)으로 돌아간다.
// interval 초마다 표적이 dashRange 안이면 aimTime 동안 멈춰 방향을 잠그고(붉은 직선 예고), dashSpeed 로 dashDistance 만큼 직선 돌진한다.
// 다른 돌파체가 예고를 시작한 지 stagger 초가 안 됐으면 기다린다(두 돌진선을 따로 읽고 비킬 수 있게).
// 돌진 길의 다른 적은 옆으로 밀치고, 닿은 대원은 한 돌진에 한 번 dashDamage 피해와 knockback 만큼 밀려난다. 받는 피해 × damageMul.
// enemies.ts·combat.ts 는 이 파일의 함수만 부른다. 난수를 쓰지 않는다.
import { distSq } from '../core/math';
import { inSmoke } from './controllers';
import { countNormalAlive, createEnemy, enemyTarget, spawnPoint } from './enemies';
import { isStunned } from './crowdControl';
import { isPsiHeld, wardStopsDash } from './psi';
import { softenTouch } from './shiftHorde';
import { damageSoldier } from './squad';
import type { Enemy, RunState, Soldier } from './state';
import { shove } from './walls';

const scratch: Enemy[] = [];

/** 돌파체를 만든다 (갑주 돌격체 몸을 빌리고 수치를 덮어쓴다) */
export function createBreaker(state: RunState, x: number, y: number): Enemy {
  const c = state.balance.breaker;
  const e = createEnemy(state, 'brute', x, y);
  e.role = 'breaker';
  e.hp = e.maxHp = c.hp;
  e.speed = c.speed;
  e.contactDamage = c.contactDamage;
  e.xp = c.xp;
  e.radius = c.radius;
  // 첫 돌진을 id 로 엇갈린다. hit 은 이번 돌진에 이미 맞은 대원(비트)
  e.breach = { phase: 'walk', timer: c.interval * (0.5 + (e.id % 5) * 0.1), dirX: 1, dirY: 0, left: 0, target: -1, hit: 0 };
  return e;
}

/** 돌진 예고·돌진 중에는 enemies.ts 의 보통 이동을 건너뛴다 */
export function isBreaching(e: Enemy): boolean {
  return !!e.breach && e.breach.phase !== 'walk';
}

/** 받는 피해 배율 (combat.ts 가 곱한다) */
export function breakerDamageMul(state: RunState, e: Enemy): number {
  return e.breach ? state.balance.breaker.damageMul : 1;
}

/** 고정이 유지되는 대원인가: 활동 중이고 연막 밖 */
function lockable(state: RunState, s: Soldier | undefined): s is Soldier {
  return !!s && s.state === 'active' && !inSmoke(state, s);
}

/** 돌파체의 이동 표적: 고정한 대원, 없으면 보통 표적(가장 가까운 대원) */
export function breakerTarget(state: RunState, e: Enemy): { x: number; y: number } {
  const b = e.breach!;
  const s = b.target >= 0 ? state.squad[b.target] : undefined;
  return lockable(state, s) ? s : enemyTarget(state, e);
}

/** 피해를 받은 뒤 combat.ts 가 부른다: 맞힌 대원으로 표적을 고정한다 (lastAttacker) */
export function onBreakerDamaged(state: RunState, e: Enemy, owner: number): void {
  const b = e.breach;
  if (!b || owner < 0 || b.target === owner || !e.alive) return;
  if (!lockable(state, state.squad[owner])) return;
  b.target = owner;
  state.events.push({ type: 'breakerLock', id: e.id, target: owner });
}

/** 매 틱 이동 전에 부른다: 보충(작전 데이터가 있을 때), 고정 해제, 돌진 예고·돌진 */
export function updateBreakers(state: RunState, dt: number): void {
  const plan = state.chapter.breakers;
  const c = state.balance.breaker;
  if (plan && !state.sandbox?.spawnPaused && state.time >= plan.from) {
    const every = Math.max(1, Math.round(plan.interval / state.balance.run.fixedDt));
    const since = state.tick - Math.round(plan.from / state.balance.run.fixedDt);
    if (since % every === 0) {
      for (let i = 0; i < plan.count && countNormalAlive(state) < state.balance.spawn.maxActive; i++) {
        const pt = spawnPoint(state);
        createBreaker(state, pt.x, pt.y);
        state.spawnBudget -= plan.replaces; // 기존 적을 대신한다
      }
    }
  }
  for (const e of state.enemies) {
    const b = e.breach;
    if (!e.alive || !b || isPsiHeld(e)) continue;
    // 표적이 쓰러지거나·업히거나·연막 안이면 고정이 풀린다
    if (b.target >= 0 && !lockable(state, state.squad[b.target])) b.target = -1;
    if (b.phase === 'walk') {
      if (isStunned(e)) continue; // 멈춘 동안에는 다음 돌진까지의 시간도 멈춘다. 예고 중이던 돌진은 멈출 때 끊긴다 (psi.ts interrupt)
      b.timer -= dt;
      if (b.timer > 0) continue;
      const t = breakerTarget(state, e);
      const d = Math.sqrt(distSq(t.x, t.y, e.x, e.y));
      if (d > c.dashRange || d < 1e-6) {
        b.timer = 0.5; // 멀면 조금 뒤 다시 본다
        continue;
      }
      const wait = staggerWait(state, e);
      if (wait > 0) {
        b.timer = wait; // 다른 돌파체의 예고와 엇갈린다
        continue;
      }
      // 예고 시작 때의 방향으로 잠근다 (선봉 돌파체와 같은 규칙)
      b.phase = 'aim';
      b.timer = c.aimTime;
      b.dirX = (t.x - e.x) / d;
      b.dirY = (t.y - e.y) / d;
      state.events.push({ type: 'breakerAim', id: e.id, x: e.x, y: e.y, dirX: b.dirX, dirY: b.dirY, length: c.dashDistance });
      continue;
    }
    if (b.phase === 'aim') {
      b.timer -= dt;
      if (b.timer > 0) continue;
      b.phase = 'dash';
      b.left = c.dashDistance;
      b.hit = 0;
      state.events.push({ type: 'breakerDash', id: e.id });
      continue;
    }
    // 돌진
    const stepLen = Math.min(c.dashSpeed * dt, b.left);
    const fromX = e.x;
    const fromY = e.y;
    shove(state, e, b.dirX * stepLen, b.dirY * stepLen);
    b.left -= stepLen;
    if (wardStopsDash(state, e, fromX, fromY)) b.left = 0; // 감응병의 방어 구역
    sweepEnemies(state, e);
    hitSoldiers(state, e);
    if (b.left <= 1e-6) {
      b.phase = 'walk';
      b.timer = c.interval;
    }
  }
}

/** 다른 돌파체가 예고를 시작한 지 stagger 초가 안 됐으면 남은 초 (같은 틱에 먼저 시작한 것도 센다) */
function staggerWait(state: RunState, self: Enemy): number {
  const c = state.balance.breaker;
  let wait = 0;
  for (const o of state.enemies) {
    if (o === self || !o.alive || o.breach?.phase !== 'aim') continue;
    wait = Math.max(wait, c.stagger - (c.aimTime - o.breach.timer));
  }
  return wait;
}

/** 돌진 길의 다른 적을 돌진 방향의 옆으로 밀어낸다 */
function sweepEnemies(state: RunState, e: Enemy): void {
  const b = e.breach!;
  state.hash.query(e.x, e.y, e.radius, scratch, state.balance.boss.radius);
  for (const o of scratch) {
    if (o === e || !o.alive || o.fixed || o.kind === 'boss') continue;
    const rr = e.radius + o.radius;
    const dx = o.x - e.x;
    const dy = o.y - e.y;
    if (dx * dx + dy * dy >= rr * rr) continue;
    // 진행 방향의 왼쪽·오른쪽 중 이미 있는 쪽으로 rr 만큼 비켜 세운다
    const side = dx * -b.dirY + dy * b.dirX >= 0 ? 1 : -1;
    const along = dx * b.dirX + dy * b.dirY;
    shove(state, o, e.x + b.dirX * along - b.dirY * side * rr - o.x, e.y + b.dirY * along + b.dirX * side * rr - o.y);
  }
}

/** 닿은 대원: 한 돌진에 한 번 피해 + 넉백 */
function hitSoldiers(state: RunState, e: Enemy): void {
  const b = e.breach!;
  const c = state.balance.breaker;
  state.squad.forEach((s, i) => {
    if (s.state !== 'active' || b.hit & (1 << i)) return;
    const rr = e.radius + s.radius;
    if (distSq(s.x, s.y, e.x, e.y) > rr * rr) return;
    b.hit |= 1 << i;
    if (s.invuln <= 0) softenTouch(state, s, e); // 뱀서 전환과 체력 칸을 함께 켠 런
    damageSoldier(state, s, Math.round(c.dashDamage * state.balance.spawn.threatDamageMul), false, true, 'melee');
    shove(state, s, b.dirX * c.knockback, b.dirY * c.knockback);
    state.events.push({ type: 'breakerHit', id: e.id, target: i, x: s.x, y: s.y });
  });
}

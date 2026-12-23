// 응답회의 조준과 발사 (계획 12 의 3.3·3.4). 공정성 원칙은 ranged.ts 와 같다: 예고를 시작할 때 방향을 고정하고, 예고 동안 멈춘다.
import { BALANCE } from '../../content/balance';
import { RIVAL } from '../../content/rival';
import { distSq } from '../../core/math';
import { squadSpeed } from '../squad';
import type { Enemy, RunState } from '../state';
import type { RivalAttack } from './cell';

/** 능력으로 멈췄거나 조준이 막혔는가 (경직탄·탄막, 결정 54) */
export function pinned(e: Enemy): boolean {
  return (e.fx?.stunLeft ?? 0) > 0 || (e.fx?.jamLeft ?? 0) > 0;
}

/** 위협도에 따른 피해 (외계인 원거리 피해와 같은 배율) */
export function rivalDamage(state: RunState, base: number): number {
  return Math.round(base * (state.balance.spawn.threatDamageMul / BALANCE.spawn.threatDamageMul));
}

const SPEED: Record<RivalAttack, number> = {
  rifle: RIVAL.fire.speed,
  volley: RIVAL.volley.speed,
  shotgun: RIVAL.shotgun.speed,
  suppress: RIVAL.suppress.speed,
  snipe: RIVAL.snipe.speed,
};

export const TELEGRAPH: Record<RivalAttack, number> = {
  rifle: RIVAL.fire.telegraph,
  volley: RIVAL.volley.telegraph,
  shotgun: RIVAL.shotgun.telegraph,
  suppress: RIVAL.suppress.telegraph,
  snipe: RIVAL.snipe.telegraph,
};

/** 이동을 그대로 이어 간다고 볼 때 sec 초 뒤의 자리 */
export function leadPoint(state: RunState, t: { x: number; y: number }, sec: number): { x: number; y: number } {
  const v = squadSpeed(state) * sec;
  return { x: t.x + state.moveX * v, y: t.y + state.moveY * v };
}

export function startAim(state: RunState, e: Enemy, target: { x: number; y: number }, attack: RivalAttack): void {
  const a = e.rival!;
  const lead = attack === 'volley' ? RIVAL.lead.volley : attack === 'rifle' && a.slot & 1 ? RIVAL.lead.odd : RIVAL.lead.even;
  // 예고 시간 + 탄이 날아가는 시간 뒤의 자리
  const p = leadPoint(state, target, lead * (TELEGRAPH[attack] + Math.hypot(target.x - e.x, target.y - e.y) / SPEED[attack]));
  const dx = p.x - e.x;
  const dy = p.y - e.y;
  const d = Math.hypot(dx, dy);
  a.dirX = d > 1e-6 ? dx / d : 1;
  a.dirY = d > 1e-6 ? dy / d : 0;
  a.mode = 'aim';
  a.timer = 0;
  a.attack = attack;
  state.events.push({ type: 'enemyAim', x: e.x, y: e.y });
}

/** 예고나 연속 사격을 끊는다 */
export function cancelAim(e: Enemy): void {
  const a = e.rival!;
  a.mode = 'move';
  a.timer = 0;
  a.attack = 'rifle';
  a.burstLeft = 0;
}

/** 탄 하나. angle = 고정한 방향에서 벗어난 각도 */
function push(state: RunState, e: Enemy, angle: number, damage: number, speed: number, range: number, heavy = false): boolean {
  if (state.enemyShots.length >= state.balance.enemyShots.maxActive) {
    state.stats.enemyShotsSkipped += 1;
    return false;
  }
  const a = e.rival!;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const ux = a.dirX * c - a.dirY * s;
  const uy = a.dirX * s + a.dirY * c;
  state.enemyShots.push({
    x: e.x + ux * e.radius,
    y: e.y + uy * e.radius,
    vx: ux * speed,
    vy: uy * speed,
    radius: RIVAL.fire.radius,
    damage: rivalDamage(state, damage),
    travelLeft: range,
    alive: true,
    source: 'rival',
    ...(heavy ? { heavy: true as const } : {}), // 체력 칸 규칙에서 2칸
  });
  return true;
}

/** 예고가 끝났다: 고른 공격을 쏜다. 제압 사격은 이어 쏘기를 시작한다 */
export function release(state: RunState, e: Enemy): void {
  const a = e.rival!;
  const attack = a.attack;
  if (attack === 'suppress') {
    a.mode = 'burst';
    a.timer = RIVAL.suppress.gap;
    a.burstLeft = RIVAL.suppress.shots;
    return;
  }
  a.mode = 'move';
  a.timer = 0;
  a.attack = 'rifle';
  let fired = false;
  if (attack === 'shotgun') {
    const g = RIVAL.shotgun;
    for (let i = 0; i < g.pellets; i++) fired = push(state, e, g.cone * (i / (g.pellets - 1) - 0.5), g.damage, g.speed, g.range) || fired;
  } else if (attack === 'snipe') {
    fired = push(state, e, 0, RIVAL.snipe.damage, RIVAL.snipe.speed, RIVAL.snipe.range, true);
  } else {
    const g = attack === 'volley' ? RIVAL.volley : RIVAL.fire;
    fired = push(state, e, 0, g.damage, g.speed, RIVAL.fire.range);
  }
  if (fired) state.events.push({ type: 'enemyShot', x: e.x, y: e.y });
}

/** 제압 사격을 한 틱 이어 간다. 부채꼴 안을 좌우로 훑는다 */
export function tickBurst(state: RunState, e: Enemy): void {
  const a = e.rival!;
  const g = RIVAL.suppress;
  if (pinned(e) || a.burstLeft <= 0) return cancelAim(e);
  if (a.timer < g.gap) return;
  a.timer -= g.gap;
  const k = (g.shots - a.burstLeft) % 6; // 0..5 → 왼쪽 끝에서 오른쪽 끝까지
  a.burstLeft -= 1;
  if (push(state, e, g.cone * (k / 5 - 0.5), g.damage, g.speed, g.range)) state.events.push({ type: 'enemyShot', x: e.x, y: e.y });
}

/** 제압 사격 부채꼴 안에 있는가 (표시와 감속이 같은 판정을 쓴다) */
export function inSuppressCone(e: Enemy, x: number, y: number): boolean {
  const a = e.rival!;
  const dx = x - e.x;
  const dy = y - e.y;
  const d = Math.hypot(dx, dy);
  if (d > RIVAL.suppress.range || d < 1e-6) return false;
  return (dx * a.dirX + dy * a.dirY) / d >= Math.cos(RIVAL.suppress.cone / 2);
}

/** (x, y)가 아군 연막 안인가: 관측 사수의 조준을 끊는다 */
export function inSquadSmoke(state: RunState, x: number, y: number): boolean {
  return state.squadFx.smokes.some((z) => distSq(z.x, z.y, x, y) <= z.radius * z.radius);
}

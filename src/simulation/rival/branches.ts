// 응답회 병과별 행동 (계획 12 의 3.3). cell.ts 가 조원마다 한 틱에 한 번 부른다.
import { RIVAL, RIVAL_STATS } from '../../content/rival';
import { distSq } from '../../core/math';
import { armHazard } from '../chapterThreats';
import { nearestActiveSoldier } from '../squad';
import type { Enemy, Projectile, RunState, Soldier } from '../state';
import { radioOnce, type RivalCell, type RivalRun } from './cell';
import { cancelAim, inSquadSmoke, inSuppressCone, leadPoint, pinned, rivalDamage, startAim } from './fire';

/** 지금 떠 있는 큰 예고 수 (집중 사격은 여럿이 겨눠도 하나) */
export function bigTelegraphs(state: RunState): number {
  let n = state.hazards.length;
  let volley = false;
  for (const e of state.enemies) {
    const a = e.rival;
    if (!e.alive || !a || a.mode === 'move') continue;
    if (a.attack === 'volley') volley = true;
    else if (a.attack === 'snipe' || a.attack === 'suppress') n++;
  }
  return n + (volley ? 1 : 0);
}

function roomForBig(state: RunState): boolean {
  return bigTelegraphs(state) < RIVAL.maxBigTelegraphs;
}

/** 방패를 가까운 대원 쪽으로 천천히 돌린다. 옆으로 돌면 따라오지 못한다 */
function turnShield(state: RunState, e: Enemy, dt: number): void {
  const a = e.rival!;
  const t = nearestActiveSoldier(state, e.x, e.y);
  if (!t || a.shieldHp <= 0) return;
  const want = Math.atan2(t.y - e.y, t.x - e.x);
  const diff = Math.atan2(Math.sin(want - a.guard), Math.cos(want - a.guard));
  const step = RIVAL.shield.turn * dt;
  a.guard += Math.max(-step, Math.min(step, diff));
}

/** 방패에 막혔으면 true. 저격탄과 폭발(여기로 오지 않는다)은 막지 못한다 */
export function shieldBlocks(state: RunState, e: Enemy, pr: Projectile): boolean {
  const a = e.rival;
  if (!a || a.shieldHp <= 0 || pr.kind === 'sniperRifle') return false;
  const v = Math.hypot(pr.vx, pr.vy) || 1;
  const facing = -(pr.vx * Math.cos(a.guard) + pr.vy * Math.sin(a.guard)) / v;
  if (facing < Math.cos(RIVAL.shield.arc / 2)) return false;
  a.shieldHp = Math.max(0, a.shieldHp - pr.damage);
  state.events.push({ type: 'enemyHit', id: e.id, kind: e.kind, stableId: e.role, x: e.x + Math.cos(a.guard) * e.radius, y: e.y + Math.sin(a.guard) * e.radius, amount: 0, shielded: true });
  if (a.shieldHp <= 0) state.events.push({ type: 'armorBroken', id: e.id, x: e.x, y: e.y });
  return true;
}

/** 관측 사수의 표적: 오래 멈춘 대원 → 가장 가까운 대원. 아군 연막 안은 고르지 않는다 */
export function snipeTarget(state: RunState, e: Enemy): Soldier | null {
  const r2 = RIVAL_STATS.marksman.fireRange ** 2;
  let best: Soldier | null = null;
  let bestScore = Infinity;
  for (const s of state.squad) {
    if (s.state !== 'active' || inSquadSmoke(state, s.x, s.y)) continue;
    const d = distSq(e.x, e.y, s.x, s.y);
    const score = d + (s.stillTime >= RIVAL.snipe.stillSec ? 0 : 1e9);
    if (d <= r2 && score < bestScore) {
      bestScore = score;
      best = s;
    }
  }
  return best;
}

/** range 안에서 가장 다친 동료 (남은 체력 비율) */
export function woundedMate(e: Enemy, members: readonly Enemy[], range: number = RIVAL.heal.range): Enemy | null {
  let best: Enemy | null = null;
  let frac = 1;
  for (const m of members) {
    if (m === e || m.hp >= m.maxHp || distSq(m.x, m.y, e.x, e.y) > range * range) continue;
    if (m.hp / m.maxHp < frac) {
      frac = m.hp / m.maxHp;
      best = m;
    }
  }
  return best;
}

function updateMedic(run: RivalRun, cell: RivalCell, e: Enemy, members: readonly Enemy[], dt: number): void {
  const a = e.rival!;
  a.healId = -1;
  // 맞으면(hitFlash 는 맞은 틱에 0.1) 잠시 손을 놓는다
  if (e.hitFlash > 0) a.cool = RIVAL.heal.block;
  else if (a.cool > 0) a.cool -= dt;
  // 연막: 첫 동료가 쓰러졌을 때 한 번, 가장 다친 동료 자리에 (없으면 자기 자리)
  if (!cell.smokeUsed && members.length < cell.startSize) {
    cell.smokeUsed = true;
    const at = woundedMate(e, members) ?? e;
    run.smokes.push({ x: at.x, y: at.y, radius: RIVAL.smoke.radius, left: RIVAL.smoke.sec });
  }
  if (a.cool > 0 || pinned(e)) return;
  const m = woundedMate(e, members);
  if (!m) return;
  m.hp = Math.min(m.maxHp, m.hp + RIVAL.heal.rate * dt);
  a.healId = m.id;
  run.stats.healed += RIVAL.heal.rate * dt;
}

/**
 * 병과 행동. 이번 틱에 멈춰 있어야 하면 true (조준을 시작했다).
 * 침투원·조장의 교대 사격과 집중 사격은 cell.ts 가 맡는다.
 */
export function updateBranch(state: RunState, run: RivalRun, cell: RivalCell, e: Enemy, members: readonly Enemy[], dt: number): boolean {
  const a = e.rival!;
  if (a.branch === 'medic') {
    updateMedic(run, cell, e, members, dt);
    return false;
  }
  if (a.branch === 'shield') turnShield(state, e, dt);
  if (cell.phase !== 'engage' || a.fleeing || run.hackLeft > 0) return false;
  const t = nearestActiveSoldier(state, e.x, e.y);
  if (!t) return false;
  const d = Math.hypot(t.x - e.x, t.y - e.y);
  if (a.branch === 'shield') {
    if (d > RIVAL_STATS.shield.fireRange || a.timer < RIVAL.shotgun.interval || pinned(e)) return false;
    startAim(state, e, t, 'shotgun');
    return true;
  }
  if (a.branch === 'gunner') {
    a.rocket -= dt;
    if (a.rocket <= 0 && d <= RIVAL.rocket.range && !pinned(e) && roomForBig(state)) fireRocket(state, e, t);
    if (d > RIVAL_STATS.gunner.fireRange || a.timer < RIVAL.suppress.interval || pinned(e) || !roomForBig(state)) return false;
    startAim(state, e, t, 'suppress');
    return true;
  }
  if (a.branch === 'marksman') {
    if (a.cool > 0) {
      a.cool -= dt;
      return false;
    }
    if (a.timer < RIVAL.snipe.interval || pinned(e) || !roomForBig(state)) return false;
    const s = snipeTarget(state, e);
    if (!s) return false;
    startAim(state, e, s, 'snipe');
    a.targetIndex = s.index;
    a.cool = RIVAL.snipe.relocate; // 쏘고 나서 쓴다
    return true;
  }
  return false;
}

/** 로켓: 분대가 가는 쪽을 조금 앞서 겨눈다. 원은 외계 포격과 같은 예고를 쓴다 */
export function fireRocket(state: RunState, e: Enemy, t: { x: number; y: number }): void {
  const p = leadPoint(state, t, RIVAL.rocket.lead * RIVAL.rocket.telegraph);
  armHazard(state, { x: p.x, y: p.y, radius: RIVAL.rocket.radius, inner: 0, delayLeft: RIVAL.rocket.telegraph, damage: rivalDamage(state, RIVAL.rocket.damage), kind: 'artillery' });
  e.rival!.rocket = RIVAL.rocket.interval;
}

/** 조준 중에 표적이 연막으로 들어가면 저격을 그만둔다 */
export function breakSnipe(state: RunState, e: Enemy): boolean {
  const a = e.rival!;
  if (a.attack !== 'snipe') return false;
  const s = state.squad[a.targetIndex];
  if (!s || s.state !== 'active' || !inSquadSmoke(state, s.x, s.y)) return false;
  cancelAim(e);
  return true;
}

/** 분대 이동 배율: 제압 사격 부채꼴 안에 있으면 느려진다 */
export function rivalSlowMul(state: RunState): number {
  if (!state.rival) return 1;
  for (const e of state.enemies) {
    if (e.alive && e.rival?.mode === 'burst' && inSuppressCone(e, state.player.x, state.player.y)) return RIVAL.suppress.slow;
  }
  return 1;
}

/** 응답회 연막 안의 적을 겨눌 때 총알 퍼짐 배율 */
export function rivalSmokeSpread(state: RunState, t: Enemy): number {
  const run = state.rival;
  if (!run || !t.rival) return 1;
  return run.smokes.some((z) => distSq(z.x, z.y, t.x, t.y) <= z.radius * z.radius) ? RIVAL.smoke.spreadMul : 1;
}

/** 조장이 쓰러지면 지시가 끊긴다 */
export function leaderLost(state: RunState, cell: RivalCell, members: readonly Enemy[]): boolean {
  if (!cell.led || members.some((m) => m.rival!.branch === 'leader')) return false;
  radioOnce(state, RIVAL.radio.leaderDown);
  return true;
}

// 뱀서 전환 런의 감응 (docs/design/18-identity-overhaul.md 6절) [잠정]: 감응병은 무리의 마음을 다룬다. 수치는 content/psi.ts PSI_BALANCE.crowd.
// - 정신 파열: 몰린 무리를 띄웠다 내리꽂는다. 끌어모으지 않는다 (전술 "중력 덫"과 다른 점)
// - 공포의 파동: 달아나는 무리가 곁의 무리에게 공포를 옮긴다. 겁먹은 적은 피해를 더 받는다
// - 방어 구역: 걸어오는 무리를 경계에서 밀어낸다. 정예는 느리게 지나온다
// - 지배: 정예와 둘레의 무리가 함께 편을 바꾼다
// 뱀서 전환을 끈 런(기지 방어, 은밀 작전)은 이 파일을 쓰지 않는다: psi.ts 의 예전 규칙 그대로다.
// 표적과 자리는 적의 배치에서 정하고 같으면 id 가 빠른 쪽을 쓴다. 난수는 정예가 버티는 판정(psi.ts resists)에만 쓴다.
import { distSq } from '../core/math';
import { enemyFx } from './abilities';
import { damageEnemy } from './combat';
import { isShoved, pushWeight, stunEnemy } from './crowdControl';
import { isPackLeader } from './crowdRoles';
import { isAirborne } from './gliders';
import { dominable, interrupt, isDominated, isPsiHeld, mindless, near, notable, psiDamage, psiOf, resists, timesOf, type Cast } from './psi';
import { crowdSpots } from './shiftTactics';
import type { Enemy, RunState, Soldier } from './state';
import { sees } from './walls';

/** 정신 파열이 띄운 무리 하나 (state.psi.lifts). 그림은 적마다 Enemy.psi.liftLeft 를 봐도 된다 */
export interface PsiLift {
  x: number;
  y: number;
  /** 띄운 무리를 감싸는 반경 */
  radius: number;
  /** 내리꽂을 때까지 남은 시간과 전체 시간(초) */
  left: number;
  max: number;
  by: number;
  enemies: Enemy[];
}

/** 공포를 옮기고 상대를 다시 고르는 간격(초) */
const CHECK_SEC = 0.25;

interface Spot {
  x: number;
  y: number;
}

/** 감응에 휩쓸리는 무리인가. 보스·정예·특수 개체와 정신이 없는 기계는 아니다 */
export function isCrowd(e: Enemy): boolean {
  return !notable(e) && !mindless(e);
}

/** at 둘레 r 안에서 지금 감응을 걸 수 있는 무리. 가까운 순서, 같으면 id 가 빠른 쪽 */
function crowdNear(state: RunState, at: Spot, r: number): Enemy[] {
  return near(state, at.x, at.y, r)
    .filter((e) => isCrowd(e) && !isPsiHeld(e) && !((e.psi?.liftLeft ?? 0) > 0) && sees(state, at, e))
    .sort((a, b) => distSq(at.x, at.y, a.x, a.y) - distSq(at.x, at.y, b.x, b.y) || a.id - b.id);
}

/** 매 틱: 떠 있는 무리, 번지는 공포, 돔의 경계 (psi.ts updatePsi) */
export function updatePsiCrowd(state: RunState, dt: number): void {
  tickLifts(state, dt);
  spreadFear(state, dt);
  pushFromWards(state);
}

// ─── 정신 파열: 띄웠다 내리꽂기 ─────────────────────────────

/** at 둘레의 무리를 가까운 쪽부터 n 기까지 띄운다. min 기가 안 되면 아무도 띄우지 않는다 */
export function liftCrowd(state: RunState, s: Soldier, at: Spot, r: number, n: number, min = 1): PsiLift | null {
  const c = state.balance.psi.crowd.lift;
  const able = crowdNear(state, at, r).filter((e) => (e.fx?.stunRest ?? 0) <= 0); // 막 멈췄다 풀린 적은 다시 띄우지 않는다
  if (able.length < min) return null;
  const up = able.slice(0, n);
  let radius = 0;
  for (const e of up) {
    stunEnemy(state, e, c.sec, true);
    const p = psiOf(e);
    p.liftLeft = p.liftMax = c.sec;
    radius = Math.max(radius, Math.sqrt(distSq(at.x, at.y, e.x, e.y)) + e.radius);
  }
  const lift: PsiLift = { x: at.x, y: at.y, radius, left: c.sec, max: c.sec, by: s.index, enemies: up };
  state.psi!.lifts.push(lift);
  return lift;
}

/** 가장 몰린 자리의 무리를 띄운다. 수는 감응 단계를 따른다 */
export function castLift(state: RunState, s: Soldier): Cast | null {
  const c = state.balance.psi.crowd.lift;
  const at = crowdSpots(state, 1, state.balance.psi.rupture.range, c.radius)[0];
  if (!at) return null;
  const up = liftCrowd(state, s, at, c.radius, c.counts[s.psi!.level - 1], c.min);
  return up && { reason: 'dense', tx: at.x, ty: at.y, radius: up.radius, targets: up.enemies.length, resisted: 0, ids: up.enemies.map((e) => e.id) };
}

function tickLifts(state: RunState, dt: number): void {
  const run = state.psi!;
  if (run.lifts.length === 0) return;
  const damage = state.balance.psi.crowd.lift.damage;
  for (const l of run.lifts) {
    l.left = l.left - dt <= 1e-9 ? 0 : l.left - dt;
    for (const e of l.enemies) e.psi!.liftLeft = l.left;
    if (l.left > 0) continue;
    const down = l.enemies.filter((e) => e.alive && !e.suppressed);
    if (down.length === 0) continue;
    state.events.push({ type: 'psiSlam', x: l.x, y: l.y, radius: l.radius, points: down.flatMap((e) => [e.x, e.y]) });
    for (const e of down) damageEnemy(state, e, psiDamage(state, l.by, damage), l.by);
  }
  run.lifts = run.lifts.filter((l) => l.left > 0);
}

// ─── 공포의 파동: 번지는 공포 ───────────────────────────────

/** 겁을 먹는다: 분대 반대쪽으로 달아나고 피해를 더 받는다 */
export function frighten(e: Enemy, sec: number): void {
  const p = psiOf(e);
  p.fearLeft = sec;
  p.fearPassed = false;
  enemyFx(e); // 받는 피해 배율은 fx 가 있는 적만 본다 (abilities.ts enemyDamageTakenMul)
}

/** 공포의 파동을 썼다: 이번에 옮길 수 있는 수를 채운다. 처음 옮기는 것은 달아나기 시작한 뒤다 */
export function beginSpread(state: RunState): void {
  state.psi!.fearRoom = state.balance.psi.crowd.dread.spreadMax;
  state.psi!.fearTimer = CHECK_SEC;
}

/** 겁먹은 적이 받는 피해 배율 (abilities.ts) */
export function fearDamageMul(state: RunState, e: Enemy): number {
  return state.shift && (e.psi?.fearLeft ?? 0) > 0 ? state.balance.psi.crowd.dread.damageTaken : 1;
}

/** 달아나는 무리가 가장 가까운 멀쩡한 무리 하나에게 공포를 옮긴다. 한 기가 한 번씩, 한 번 쓸 때마다 정한 수까지 */
function spreadFear(state: RunState, dt: number): void {
  const run = state.psi!;
  if (run.fearRoom <= 0) return;
  run.fearTimer -= dt;
  if (run.fearTimer > 1e-9) return;
  run.fearTimer = CHECK_SEC;
  const c = state.balance.psi.crowd.dread;
  // 이번에 옮은 적은 다음 차례부터 옮긴다: 공포가 한 겹씩 퍼진다
  const from = state.enemies.filter((e) => e.alive && !e.suppressed && (e.psi?.fearLeft ?? 0) > 0 && !e.psi!.fearPassed && isCrowd(e));
  for (const e of from) {
    if (run.fearRoom <= 0) return;
    const to = crowdNear(state, e, c.reach)[0]; // 겁먹은 자신은 빠진다
    if (!to) continue;
    e.psi!.fearPassed = true;
    frighten(to, c.spreadSec);
    run.fearRoom -= 1;
    state.events.push({ type: 'psiFearSpread', from: e.id, to: to.id, x: e.x, y: e.y, tx: to.x, ty: to.y });
  }
}

// ─── 방어 구역: 무리를 미는 경계 ─────────────────────────────

/** (x, y) 에서 먼 쪽으로 dist 만큼 밀려나게 한다 (수류탄과 같은 움직임, crowdControl.ts updatePushes). 무거운 적은 덜 밀린다 */
export function pushAway(state: RunState, e: Enemy, x: number, y: number, dist: number): void {
  const d = Math.sqrt(distSq(x, y, e.x, e.y));
  const a = e.id * 2.399963; // 딱 겹친 적은 id 로 방향을 정한다
  const far = dist * pushWeight(state, e);
  const fx = enemyFx(e);
  fx.pushX = (d > 1e-6 ? (e.x - x) / d : Math.cos(a)) * far;
  fx.pushY = (d > 1e-6 ? (e.y - y) / d : Math.sin(a)) * far;
  fx.pushLeft = state.balance.items.pushSec;
}

/** 돔에 들어온 무리를 경계 밖으로 밀어낸다. 한 기를 밀 때마다 돔이 버티는 힘이 준다 */
function pushFromWards(state: RunState): void {
  const c = state.balance.psi.crowd.ward;
  for (const w of state.psi!.wards) {
    const points: number[] = [];
    for (const e of near(state, w.x, w.y, w.radius)) {
      if (w.strength <= 0) break;
      if (!isCrowd(e) || isPsiHeld(e) || isShoved(e) || (e.psi?.liftLeft ?? 0) > 0) continue;
      points.push(e.x, e.y);
      pushAway(state, e, w.x, w.y, w.radius + e.radius - Math.sqrt(distSq(w.x, w.y, e.x, e.y)) + c.push);
      w.strength = w.strength - c.pushCost < 1e-9 ? 0 : w.strength - c.pushCost;
    }
    if (points.length > 0) state.events.push({ type: 'psiWardPush', x: w.x, y: w.y, radius: w.radius, points });
  }
}

/** 돔 안에서는 느리게 걷는다 (abilities.ts enemySpeedMul): 밀리지 않는 정예가 천천히 지나온다. 보스에게는 듣지 않는다 */
export function wardSpeedMul(state: RunState, e: Enemy): number {
  if (!state.shift || !state.psi || e.kind === 'boss') return 1;
  return state.psi.wards.some((w) => distSq(w.x, w.y, e.x, e.y) < (w.radius + e.radius) ** 2) ? state.balance.psi.crowd.ward.slow : 1;
}

// ─── 지배: 무리째 편을 바꾸기 ───────────────────────────────

/** 가장 튼튼한 정예와 그 둘레의 무리가 함께 편을 바꾼다. 정예가 버티면 다음 정예를 노리고, 끝내 정예를 얻지 못하면 가장 몰린 자리의 무리만 바꾼다 */
export function castTurn(state: RunState, s: Soldier): Cast | null {
  const c = state.balance.psi.crowd.dominate;
  if (state.enemies.some(isDominated)) return null;
  /** 편을 바꾼 뒤에도 상대가 crowd 기 남게, at 둘레에서 함께 데려갈 수 있는 수 (음수면 상대가 모자란다) */
  const room = (at: Spot): number => near(state, at.x, at.y, c.crowdRadius).length - c.crowd;
  const elites = near(state, s.x, s.y, c.range).filter((e) => dominable(e) && sees(state, s, e) && room(e) >= 1).sort((a, b) => b.maxHp - a.maxHp || a.id - b.id);
  let resisted = 0;
  for (const e of elites.slice(0, c.tries)) {
    if (resists(state, s, e)) {
      resisted++;
      continue;
    }
    return turn(state, s, 'elite', e, [e, ...followers(state, e, room(e) - 1)], resisted);
  }
  const at = crowdSpots(state, 1, c.range, c.followRadius)[0];
  const band = at ? followers(state, at, room(at)) : [];
  if (at && band.length >= c.followers) return turn(state, s, 'dense', at, band, resisted);
  if (resisted === 0) return null;
  return { reason: 'elite', tx: elites[0].x, ty: elites[0].y, radius: 0, targets: 0, resisted, cooldownMul: c.resistCooldownMul };
}

/** 함께 편을 바꿀 무리: at 에서 가까운 순서로 room 기까지. 무리장은 빼어 둔다 (편을 바꾼 동안 잡을 수 없어 무리가 굳지 않는다) */
function followers(state: RunState, at: Spot, room: number): Enemy[] {
  const c = state.balance.psi.crowd.dominate;
  return crowdNear(state, at, c.followRadius).filter((e) => !isPackLeader(e)).slice(0, Math.max(0, Math.min(c.followers, room)));
}

function turn(state: RunState, s: Soldier, reason: Cast['reason'], at: Spot, band: Enemy[], resisted: number): Cast {
  const c = state.balance.psi.crowd.dominate;
  const sec = timesOf(state, 'psi_dominate').durationSec!;
  const { x, y } = at;
  band.forEach((e, i) => {
    interrupt(state, e);
    const p = psiOf(e);
    p.dominateLeft = p.dominateMax = sec;
    p.by = s.index;
    p.attackLeft = c.everySec * (1 + i / band.length); // 한꺼번에 치지 않게 엇갈린다
    e.suppressed = true;
  });
  return { reason, tx: x, ty: y, radius: c.followRadius, targets: band.length, resisted, ids: band.map((e) => e.id) };
}

/** 편을 바꾼 적이 칠 상대: 잠깐마다 다시 고르고, 되도록 다른 아군이 맡지 않은 가까운 적을 고른다 */
export function foeOf(state: RunState, e: Enemy, dt: number): Enemy | null {
  const p = e.psi!;
  p.foeLeft = (p.foeLeft ?? 0) - dt;
  if (p.foeLeft > 0 && (!p.foe || (p.foe.alive && !p.foe.suppressed))) return p.foe ?? null;
  p.foeLeft = CHECK_SEC;
  const taken = new Set<Enemy>();
  for (const o of state.enemies) if (o !== e && isDominated(o) && o.psi!.foe) taken.add(o.psi!.foe);
  const seek = state.balance.psi.crowd.dominate.seek ** 2;
  let best: Enemy | null = null;
  let bestSq = seek;
  let shared: Enemy | null = null;
  let sharedSq = seek;
  for (const o of state.enemies) {
    if (!o.alive || o.suppressed || isAirborne(o)) continue;
    const d = distSq(e.x, e.y, o.x, o.y);
    const own = !taken.has(o);
    if (d >= (own ? bestSq : sharedSq) || !sees(state, e, o)) continue;
    if (own) {
      best = o;
      bestSq = d;
    } else {
      shared = o;
      sharedSq = d;
    }
  }
  p.foe = best ?? shared ?? undefined;
  return p.foe ?? null;
}

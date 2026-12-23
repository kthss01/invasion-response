// 응답회 조 단위 행동 (계획 12 의 3.4, 1단계): 접근 → 교전(교대 사격·재배치·집중 사격) → 이탈.
// state.sandbox.rivalCrowd 가 있는 런(테스트 모드)에서만 동작한다. 그 밖의 런은 상태·난수가 그대로다.
// 공정성 원칙은 ranged.ts 와 같다: 예고를 시작할 때 방향을 고정하고, 예고 동안 멈춘다.
import { BALANCE } from '../../content/balance';
import { RIVAL } from '../../content/rival';
import { distSq } from '../../core/math';
import { Rng } from '../../core/rng';
import { enemySpeedMul } from '../abilities';
import { createEnemy } from '../enemies';
import { nearestActiveSoldier, squadSpeed } from '../squad';
import type { Enemy, RunState, Soldier } from '../state';

/** 침투원 개인 상태 */
export interface RivalAgent {
  cellId: number;
  slot: number;
  mode: 'move' | 'aim';
  timer: number;
  /** 예고를 시작할 때 고정한 방향 */
  dirX: number;
  dirY: number;
  /** 집중 사격 예고 중 */
  volley: boolean;
  /** 후퇴 중 (표시용) */
  fleeing: boolean;
}

export type RivalPhase = 'approach' | 'engage' | 'withdraw';

export interface RivalCell {
  id: number;
  phase: RivalPhase;
  startSize: number;
  /** 교대 사격: 지난 시간과 바꾼 횟수 */
  swapTimer: number;
  swaps: number;
  volleyTimer: number;
  /** 직전 집중 사격 대상 (같은 대원을 연속으로 고르지 않는다) */
  lastVolleyTarget: number;
  /** 교전 시작 틱 (-1 = 아직) */
  engagedTick: number;
}

/** 런 전체의 응답회 상태 */
export interface RivalRun {
  rng: Rng;
  /** 지금 전장에 있는 조 (1단계는 한 번에 한 조) */
  cell: RivalCell | null;
  nextId: number;
  nextTick: number;
  /** 달아난 사람 수: 다음 조에 더해진다 */
  returning: number;
  /** 측정·결과 요약용 */
  stats: { cells: number; arrived: number; escaped: number; volleys: number; fightSec: number[] };
}

const RIVAL_SEED_SALT = 0x5bd1e995;

function createRivalRun(state: RunState): RivalRun {
  return {
    rng: new Rng((state.seed ^ RIVAL_SEED_SALT) >>> 0),
    cell: null,
    nextId: 1,
    nextTick: Math.round(RIVAL.cell.firstArrival / state.balance.run.fixedDt),
    returning: 0,
    stats: { cells: 0, arrived: 0, escaped: 0, volleys: 0, fightSec: [] },
  };
}

/** 일반 적 생성 속도 배율. 응답회가 없는 런은 1 */
export function rivalCrowdMul(state: RunState): number {
  return state.sandbox?.rivalCrowd ?? 1;
}

function radio(state: RunState, text: string): void {
  if (state.radio.log.some((m) => m.text === text)) return; // 작전마다 한 번만
  state.radio.log.push({ tick: state.tick, text });
  state.events.push({ type: 'radio', text });
}

/** 등장 방향: 분대가 움직이는 쪽 앞, 멈춰 있으면 무작위 */
function arrivalAngle(state: RunState, run: RivalRun): number {
  const spread = run.rng.range(-0.6, 0.6);
  if (state.moveX !== 0 || state.moveY !== 0) return Math.atan2(state.moveY, state.moveX) + spread;
  return run.rng.range(0, Math.PI * 2);
}

/** 조원 자리: 화면 밖 거리에 옆으로 늘어선다 */
function placeAt(state: RunState, angle: number, i: number, n: number): { x: number; y: number } {
  const d = state.balance.world.spawnDistanceMin;
  const side = (i - (n - 1) / 2) * RIVAL.cell.lateral;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return { x: state.player.x + c * d - s * side, y: state.player.y + s * d + c * side };
}

function spawnCell(state: RunState, run: RivalRun): void {
  const size = Math.min(RIVAL.cell.maxSize, RIVAL.cell.size + run.returning);
  run.returning = 0;
  const cell: RivalCell = { id: run.nextId++, phase: 'approach', startSize: size, swapTimer: 0, swaps: 0, volleyTimer: 0, lastVolleyTarget: -1, engagedTick: -1 };
  const angle = arrivalAngle(state, run);
  const hp = Math.round(RIVAL.agent.hp * state.balance.spawn.objectiveHpMul); // 난이도·위협도 HP 배율
  for (let i = 0; i < size; i++) {
    const p = placeAt(state, angle, i, size);
    const e = createEnemy(state, 'chaser', p.x, p.y);
    e.role = 'rival_agent';
    e.hp = e.maxHp = hp;
    e.speed = RIVAL.agent.speed;
    e.radius = RIVAL.agent.radius;
    e.contactDamage = 0;
    e.xp = 0;
    e.rival = { cellId: cell.id, slot: i, mode: 'move', timer: 0, dirX: 1, dirY: 0, volley: false, fleeing: false };
  }
  run.cell = cell;
  run.stats.cells += 1;
  run.stats.arrived += size;
  radio(state, RIVAL.radio.arrive);
}

function setPhase(state: RunState, cell: RivalCell, members: Enemy[], phase: RivalPhase): void {
  cell.phase = phase;
  if (phase === 'engage' && cell.engagedTick < 0) cell.engagedTick = state.tick;
  if (phase !== 'withdraw') return;
  for (const e of members) {
    const a = e.rival!;
    a.mode = 'move';
    a.volley = false;
    a.fleeing = true;
  }
  radio(state, RIVAL.radio.withdraw);
}

/** 능력으로 멈췄거나 조준이 막혔는가 (경직탄·탄막, 결정 54) */
function pinned(e: Enemy): boolean {
  return (e.fx?.stunLeft ?? 0) > 0 || (e.fx?.jamLeft ?? 0) > 0;
}

function startAim(state: RunState, e: Enemy, target: { x: number; y: number }, volley: boolean): void {
  const a = e.rival!;
  const cfg = volley ? RIVAL.volley : RIVAL.fire;
  const lead = volley ? RIVAL.lead.volley : a.slot & 1 ? RIVAL.lead.odd : RIVAL.lead.even;
  // 예고 시간 + 탄이 날아가는 시간 뒤의 자리 (지금 이동 입력을 그대로 이어 간다고 본다)
  const sec = lead * (cfg.telegraph + Math.hypot(target.x - e.x, target.y - e.y) / cfg.speed);
  const v = squadSpeed(state) * sec;
  const dx = target.x + state.moveX * v - e.x;
  const dy = target.y + state.moveY * v - e.y;
  const d = Math.hypot(dx, dy);
  a.dirX = d > 1e-6 ? dx / d : 1;
  a.dirY = d > 1e-6 ? dy / d : 0;
  a.mode = 'aim';
  a.timer = 0;
  a.volley = volley;
  state.events.push({ type: 'enemyAim', x: e.x, y: e.y });
}

function shoot(state: RunState, e: Enemy): void {
  const a = e.rival!;
  const volley = a.volley;
  a.mode = 'move';
  a.timer = 0;
  a.volley = false;
  if (state.enemyShots.length >= state.balance.enemyShots.maxActive) {
    state.stats.enemyShotsSkipped += 1;
    return;
  }
  const speed = volley ? RIVAL.volley.speed : RIVAL.fire.speed;
  const damage = volley ? RIVAL.volley.damage : RIVAL.fire.damage;
  state.enemyShots.push({
    x: e.x + a.dirX * e.radius,
    y: e.y + a.dirY * e.radius,
    vx: a.dirX * speed,
    vy: a.dirY * speed,
    radius: RIVAL.fire.radius,
    damage: Math.round(damage * (state.balance.spawn.threatDamageMul / BALANCE.spawn.threatDamageMul)),
    travelLeft: RIVAL.fire.range,
    alive: true,
    source: 'rival',
  });
  state.events.push({ type: 'enemyShot', x: e.x, y: e.y });
}

/** 집중 사격 대상: 조 중심에서 가까운 활동 대원. 다른 대원이 있으면 직전 대상은 거른다 */
function volleyTarget(state: RunState, cell: RivalCell, cx: number, cy: number): Soldier | null {
  let best: Soldier | null = null;
  let bestScore = Infinity;
  for (const s of state.squad) {
    if (s.state !== 'active') continue;
    const score = distSq(cx, cy, s.x, s.y) + (s.index === cell.lastVolleyTarget ? 1e9 : 0);
    if (score < bestScore) {
      bestScore = score;
      best = s;
    }
  }
  return best;
}

/** 집중 사격 시작. 쏠 수 있는 사람이 모자라면 다음 틱에 다시 본다 */
function tryVolley(state: RunState, run: RivalRun, cell: RivalCell, members: Enemy[], cx: number, cy: number): void {
  const t = volleyTarget(state, cell, cx, cy);
  if (!t) return;
  const r = RIVAL.agent.fireRange;
  const ready = members.filter((e) => e.rival!.mode === 'move' && !pinned(e) && distSq(e.x, e.y, t.x, t.y) <= r * r);
  if (ready.length < RIVAL.volley.minShooters) return;
  for (const e of ready.slice(0, RIVAL.volley.maxShooters)) startAim(state, e, t, true);
  cell.volleyTimer = 0;
  cell.lastVolleyTarget = t.index;
  run.stats.volleys += 1;
}

/** 이동: 유지 거리 띠 안에서는 옆으로 돌고, 밖이면 들어오거나 물러난다. 조원끼리는 벌어진다 */
function moveAgent(state: RunState, e: Enemy, members: Enemy[], swaps: number, dt: number): void {
  const a = e.rival!;
  let vx: number;
  let vy: number;
  let speed = e.speed * enemySpeedMul(state, e);
  if (a.fleeing) {
    vx = e.x - state.player.x;
    vy = e.y - state.player.y;
    speed *= RIVAL.withdraw.speedMul;
  } else {
    const t = nearestActiveSoldier(state, e.x, e.y) ?? state.player;
    const d = Math.hypot(e.x - t.x, e.y - t.y) || 1;
    const rx = (e.x - t.x) / d;
    const ry = (e.y - t.y) / d;
    const { holdDistance, holdBand } = RIVAL.agent;
    const radial = d > holdDistance + holdBand ? -1 : d < holdDistance - holdBand ? 1 : 0;
    const turn = ((a.slot + (swaps >> 1)) & 1 ? 1 : -1) * (radial === 0 ? 1 : 0.35);
    vx = rx * radial - ry * turn;
    vy = ry * radial + rx * turn;
    for (const m of members) {
      if (m === e) continue;
      const mx = e.x - m.x;
      const my = e.y - m.y;
      const md = Math.hypot(mx, my);
      if (md > 1e-6 && md < RIVAL.cell.spacing) {
        const k = 1 - md / RIVAL.cell.spacing;
        vx += (mx / md) * k;
        vy += (my / md) * k;
      }
    }
  }
  const l = Math.hypot(vx, vy);
  if (l < 1e-6) return;
  e.x += (vx / l) * speed * dt;
  e.y += (vy / l) * speed * dt;
}

/** 이번 교대에 쏠 사람인가: 살아 있는 순서로 하나 걸러, 최대 maxShooters 명 */
function isShooter(order: number, swaps: number): boolean {
  const k = order - (swaps & 1);
  return k >= 0 && k % 2 === 0 && k / 2 < RIVAL.fire.maxShooters;
}

function updateAgent(state: RunState, cell: RivalCell, e: Enemy, order: number, members: Enemy[], volleyOn: boolean, dt: number): void {
  const a = e.rival!;
  a.timer += dt;
  if (a.mode === 'aim') {
    if (pinned(e)) {
      a.mode = 'move'; // 조준이 끊긴다
      a.timer = 0;
      a.volley = false;
    } else if (a.timer >= (a.volley ? RIVAL.volley.telegraph : RIVAL.fire.telegraph)) shoot(state, e);
    return; // 예고 동안과 쏘는 틱에는 움직이지 않는다
  }
  if (cell.phase === 'engage' && !volleyOn && isShooter(order, cell.swaps)) {
    const t = nearestActiveSoldier(state, e.x, e.y);
    const d = t ? Math.hypot(t.x - e.x, t.y - e.y) : Infinity;
    // 물러나야 할 만큼 가까우면 쏘지 않고 움직인다
    if (t && d <= RIVAL.agent.fireRange && d >= RIVAL.agent.holdDistance - RIVAL.agent.holdBand) {
      if (a.timer >= RIVAL.fire.interval && !pinned(e)) startAim(state, e, t, false);
      return;
    }
  }
  moveAgent(state, e, members, cell.swaps, dt);
}

/** 수송기가 내렸거나 곧 내리는가 */
function leavingSoon(state: RunState): boolean {
  const ship = state.dropship;
  if (!ship) return false;
  return ship.phase !== 'inbound' || (ship.arriveTick - state.tick) * state.balance.run.fixedDt < RIVAL.cell.lastCall;
}

const members: Enemy[] = [];

/** 한 틱 진행. 일반 적 이동 직후에 호출한다 */
export function updateRival(state: RunState, dt: number): void {
  if (state.sandbox?.rivalCrowd === undefined) return;
  const run = (state.rival ??= createRivalRun(state));
  const cell = run.cell;
  if (!cell) {
    if (state.tick >= run.nextTick && !leavingSoon(state)) spawnCell(state, run);
    return;
  }
  members.length = 0;
  let cx = 0;
  let cy = 0;
  for (const e of state.enemies) {
    if (!e.alive || e.rival?.cellId !== cell.id) continue;
    members.push(e);
    cx += e.x;
    cy += e.y;
  }
  if (members.length === 0) {
    if (cell.engagedTick >= 0) run.stats.fightSec.push((state.tick - cell.engagedTick) * dt);
    run.cell = null;
    run.nextTick = state.tick + Math.round(RIVAL.cell.nextDelay / dt);
    return;
  }
  cx /= members.length;
  cy /= members.length;
  const dist = Math.hypot(cx - state.player.x, cy - state.player.y);

  if (cell.phase !== 'withdraw') {
    if (members.length <= cell.startSize * RIVAL.withdraw.atFrac) setPhase(state, cell, members, 'withdraw');
    else if (dist > RIVAL.cell.regroupDistance) {
      const angle = arrivalAngle(state, run);
      members.forEach((e, i) => Object.assign(e, placeAt(state, angle, i, members.length)));
      members.forEach((e) => Object.assign(e.rival!, { mode: 'move', timer: 0, volley: false }));
      setPhase(state, cell, members, 'approach');
      return;
    } else if (cell.phase === 'approach' && dist <= RIVAL.cell.engageDistance) setPhase(state, cell, members, 'engage');
  }

  let volleyOn = members.some((e) => e.rival!.volley);
  if (cell.phase === 'engage') {
    cell.swapTimer += dt;
    if (cell.swapTimer >= RIVAL.fire.swapTime) {
      cell.swapTimer = 0;
      cell.swaps += 1;
      for (const e of members) if (e.rival!.mode === 'move') e.rival!.timer = -(e.rival!.slot % 3) * RIVAL.fire.stagger; // 둘이 동시에 쏘지 않게
    }
    if (!volleyOn) cell.volleyTimer += dt;
    if (cell.volleyTimer >= RIVAL.volley.interval) tryVolley(state, run, cell, members, cx, cy);
    volleyOn = members.some((e) => e.rival!.volley);
  }
  members.forEach((e, i) => updateAgent(state, cell, e, i, members, volleyOn, dt));

  if (cell.phase === 'withdraw') {
    const hw = state.balance.world.viewWidth / 2 + RIVAL.withdraw.offscreen;
    const hh = state.balance.world.viewHeight / 2 + RIVAL.withdraw.offscreen;
    for (const e of members) {
      if (Math.abs(e.x - state.player.x) < hw && Math.abs(e.y - state.player.y) < hh) continue;
      e.alive = false; // 처치가 아니라 이탈: 처치 수·전리품에 넣지 않는다
      run.returning += 1;
      run.stats.escaped += 1;
    }
  }
}

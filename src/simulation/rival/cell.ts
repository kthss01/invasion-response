// 응답회 조 단위 행동 (계획 12 의 3.4): 접근 → 교전(교대 사격·재배치·집중 사격) → 이탈.
// 테스트 모드에서 켠 런과 비밀 작전에서만 동작한다. 그 밖의 런은 상태·난수가 그대로다.
// 병과별 행동은 branches.ts, 조준·발사는 fire.ts, 신호기와 무리는 beacon.ts.
import { RIVAL, RIVAL_STATS, RIVAL_TEAMS, type RivalBranch } from '../../content/rival';
import { distSq } from '../../core/math';
import { Rng } from '../../core/rng';
import { enemySpeedMul } from '../abilities';
import { createEnemy } from '../enemies';
import { nearestActiveSoldier } from '../squad';
import type { Enemy, RunState, Soldier } from '../state';
import { placeBeacons, rivalActive, updateBeacons, type RivalBeacon, rivalHpMul } from './beacon';
import { breakSnipe, leaderLost, updateBranch, woundedMate } from './branches';
import { updateChief } from './chief';
import { cancelAim, pinned, release, startAim, TELEGRAPH, tickBurst } from './fire';

export type RivalAttack = 'rifle' | 'volley' | 'shotgun' | 'suppress' | 'snipe';

/** 조원 개인 상태 */
export interface RivalAgent {
  cellId: number;
  slot: number;
  branch: RivalBranch;
  /** aim = 예고(정지, 방향 고정), burst = 제압 사격을 이어 쏘는 중 */
  mode: 'move' | 'aim' | 'burst';
  timer: number;
  /** 예고 중이거나 쏘는 공격 */
  attack: RivalAttack;
  burstLeft: number;
  /** 예고를 시작할 때 고정한 방향 */
  dirX: number;
  dirY: number;
  /** 후퇴 중 (표시용) */
  fleeing: boolean;
  /** 방패 남은 내구도와 방패가 보는 각도 (방패수) */
  shieldHp: number;
  guard: number;
  /** 병과별 남은 시간: 자리 옮기기(관측 사수), 치료 끊김(응급수), 상태 전환(수석 응답자) */
  cool: number;
  /** 다음 로켓까지 (제압수·수석 응답자) */
  rocket: number;
  /** 저격 표적 대원 index, 치료 중인 동료 id (없으면 -1) */
  targetIndex: number;
  healId: number;
  /** 수석 응답자가 신호기를 켜고 있는가 */
  channel: boolean;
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
  /** 조장이 이끄는 조인가: 조장이 쓰러지면 물러난다 */
  led: boolean;
  smokeUsed: boolean;
  /** 침투 목표 지점 (자료 지키기의 중계 장치). 한 명이 그리로 간다 */
  goal: { x: number; y: number } | null;
  /** 침투를 맡은 조원 id (-1 = 없음) */
  hackerId: number;
  /** 집중 사격으로 노리는 대원 index (요원). -1 이면 가까운 대원 */
  hunt: number;
  /** 물러나지 않는 조 (본부의 정예 조) */
  steadfast: boolean;
}

/** 새 조의 조건. 생략하면 테스트 모드의 자동 등장과 같다 */
export interface CellOptions {
  branches?: readonly RivalBranch[];
  /** 이 지점 방향의 화면 밖에서 나타난다 */
  from?: { x: number; y: number };
  goal?: { x: number; y: number };
  hunt?: number;
  steadfast?: boolean;
  elite?: boolean;
}

/** 런 전체의 응답회 상태 */
export interface RivalRun {
  rng: Rng;
  /** 지금 전장에 있는 조 (최대 RIVAL.cell.maxCells) */
  cells: RivalCell[];
  /** 조가 저절로 이어서 오는가. 비밀 작전은 목표가 부를 때만 온다 */
  auto: boolean;
  nextId: number;
  nextTick: number;
  /** 달아난 사람 수: 다음 조에 더해진다 */
  returning: number;
  beacons: RivalBeacon[];
  /** 응급수의 연막 */
  smokes: { x: number; y: number; radius: number; left: number }[];
  /** 해킹 효과 남은 시간: 외계 무리 생성과 응답회 사격이 멈춘다 */
  hackLeft: number;
  /** 수석 응답자가 신호기를 켰다: 무리가 크게 는다 */
  surge: boolean;
  /** 측정·결과 요약용 */
  stats: { cells: number; arrived: number; escaped: number; volleys: number; fightSec: number[]; beacons: number; healed: number };
}

const RIVAL_SEED_SALT = 0x5bd1e995;

function createRivalRun(state: RunState): RivalRun {
  const run: RivalRun = {
    rng: new Rng((state.seed ^ RIVAL_SEED_SALT) >>> 0),
    cells: [],
    auto: state.objective.kind !== 'covert',
    nextId: 1,
    nextTick: Math.round(RIVAL.cell.firstArrival / state.balance.run.fixedDt),
    returning: 0,
    beacons: [],
    smokes: [],
    hackLeft: 0,
    surge: false,
    stats: { cells: 0, arrived: 0, escaped: 0, volleys: 0, fightSec: [], beacons: 0, healed: 0 },
  };
  const n = run.auto ? (state.sandbox?.rivalBeacons ?? 0) : 0;
  if (n > 0) {
    placeBeacons(state, run, n, true);
    radioOnce(state, RIVAL.radio.beacons);
  }
  return run;
}

/** 응답회 진행 상태. 응답회가 나오는 런에서만 부른다 */
export function rivalRun(state: RunState): RivalRun {
  return (state.rival ??= createRivalRun(state));
}

/** 같은 무전은 작전마다 한 번만 */
export function radioOnce(state: RunState, text: string): void {
  if (state.radio.log.some((m) => m.text === text)) return;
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

/** 테스트 모드에서 고른 편성의 다음 조. 조원 수는 4명, 돌아온 사람이 있으면 5명까지 */
function autoBranches(state: RunState, run: RivalRun): readonly RivalBranch[] {
  const teams = RIVAL_TEAMS[state.sandbox?.rivalTeam ?? (run.auto ? 'agents' : 'mixed')];
  const size = Math.min(RIVAL.cell.maxSize, RIVAL.cell.size + run.returning);
  run.returning = 0;
  return teams[(run.nextId - 1) % teams.length].slice(0, size);
}

/** 조 하나를 부른다. 전장에 이미 조가 가득하면 null */
export function callCell(state: RunState, opts: CellOptions = {}): RivalCell | null {
  const run = rivalRun(state);
  if (run.cells.length >= RIVAL.cell.maxCells) return null;
  const branches = opts.branches ?? autoBranches(state, run);
  const size = branches.length;
  const cell: RivalCell = {
    id: run.nextId++,
    phase: 'approach',
    startSize: size,
    swapTimer: 0,
    swaps: 0,
    volleyTimer: 0,
    lastVolleyTarget: -1,
    engagedTick: -1,
    led: branches.includes('leader') && !opts.steadfast,
    smokeUsed: false,
    goal: opts.goal ?? null,
    hackerId: -1,
    hunt: opts.hunt ?? -1,
    steadfast: opts.steadfast ?? false,
  };
  const angle = opts.from ? Math.atan2(opts.from.y - state.player.y, opts.from.x - state.player.x) + run.rng.range(-0.3, 0.3) : arrivalAngle(state, run);
  const hpMul = rivalHpMul(state) * (opts.elite ? RIVAL.elite.hpMul : 1); // 난이도·위협도 HP 배율
  branches.forEach((branch, i) => {
    const p = placeAt(state, angle, i, size);
    const st = RIVAL_STATS[branch];
    const e = createEnemy(state, 'chaser', p.x, p.y);
    e.role = `rival_${branch}`;
    e.hp = e.maxHp = Math.round(st.hp * (branch === 'chief' ? rivalHpMul(state) : hpMul));
    e.speed = st.speed;
    e.radius = st.radius;
    e.contactDamage = 0;
    e.xp = 0;
    if (opts.elite && branch !== 'chief') e.variant = 'elite';
    e.rival = {
      cellId: cell.id,
      slot: i,
      branch,
      mode: 'move',
      timer: 0,
      attack: 'rifle',
      burstLeft: 0,
      dirX: 1,
      dirY: 0,
      fleeing: false,
      shieldHp: branch === 'shield' ? Math.round(RIVAL.shield.hp * hpMul) : 0,
      guard: angle + Math.PI, // 분대 쪽
      cool: branch === 'chief' ? RIVAL.chief.fightSec : 0,
      rocket: RIVAL.rocket.first,
      targetIndex: -1,
      healId: -1,
      channel: false,
    };
  });
  run.cells.push(cell);
  run.stats.cells += 1;
  run.stats.arrived += size;
  radioOnce(state, RIVAL.radio.arrive);
  return cell;
}

/** 그 조가 아직 전장에 있는가 */
export function cellPresent(state: RunState, id: number): boolean {
  return state.rival?.cells.some((c) => c.id === id) ?? false;
}

function setPhase(state: RunState, cell: RivalCell, members: Enemy[], phase: RivalPhase): void {
  cell.phase = phase;
  if (phase === 'engage' && cell.engagedTick < 0) cell.engagedTick = state.tick;
  if (phase !== 'withdraw') return;
  for (const e of members) {
    cancelAim(e);
    e.rival!.fleeing = true;
  }
  radioOnce(state, RIVAL.radio.withdraw);
}

/** 남은 조를 모두 물러나게 한다 (수석 응답자가 쓰러졌을 때) */
export function orderRetreat(state: RunState): void {
  for (const cell of rivalRun(state).cells) {
    if (cell.phase !== 'withdraw') setPhase(state, cell, state.enemies.filter((e) => e.alive && e.rival?.cellId === cell.id), 'withdraw');
  }
}

/** 집중 사격 대상: 노리는 대원, 아니면 조 중심에서 가까운 활동 대원. 다른 대원이 있으면 직전 대상은 거른다 */
function volleyTarget(state: RunState, cell: RivalCell, cx: number, cy: number): Soldier | null {
  const prey = state.squad[cell.hunt];
  if (prey?.state === 'active' && cell.lastVolleyTarget !== prey.index) return prey;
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

/** 소총을 든 사람: 교대 사격과 집중 사격에 낀다 */
function isRifle(e: Enemy): boolean {
  const b = e.rival!.branch;
  return b === 'agent' || b === 'leader';
}

/** 집중 사격 시작. 쏠 수 있는 사람이 모자라면 다음 틱에 다시 본다 */
function tryVolley(state: RunState, run: RivalRun, cell: RivalCell, members: Enemy[], cx: number, cy: number): void {
  const t = volleyTarget(state, cell, cx, cy);
  if (!t) return;
  const ready = members.filter((e) => {
    const r = RIVAL_STATS[e.rival!.branch].fireRange;
    return isRifle(e) && e.id !== cell.hackerId && e.rival!.mode === 'move' && !pinned(e) && distSq(e.x, e.y, t.x, t.y) <= r * r;
  });
  if (ready.length < RIVAL.volley.minShooters) return;
  for (const e of ready.slice(0, RIVAL.volley.maxShooters)) startAim(state, e, t, 'volley');
  cell.volleyTimer = 0;
  cell.lastVolleyTarget = t.index;
  run.stats.volleys += 1;
}

/** 유지 거리: 분대가 화면 가운데 있으므로 그 방향의 화면 가장자리 안쪽으로 줄인다 */
function holdFor(state: RunState, e: Enemy, rx: number, ry: number): number {
  const w = state.balance.world;
  const edge = Math.min((w.viewWidth / 2 - 40) / Math.max(1e-6, Math.abs(rx)), (w.viewHeight / 2 - 40) / Math.max(1e-6, Math.abs(ry)));
  return Math.min(RIVAL_STATS[e.rival!.branch].hold, edge);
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
    const hold = holdFor(state, e, rx, ry);
    const band = RIVAL.agent.holdBand;
    const radial = d > hold + band ? -1 : d < hold - band ? 1 : 0;
    const turn = ((a.slot + (swaps >> 1)) & 1 ? 1 : -1) * (radial === 0 ? 1 : 0.35);
    vx = rx * radial - ry * turn;
    vy = ry * radial + rx * turn;
    // 응급수는 옆으로 도는 대신 다친 동료를 따라간다
    const hurt = a.branch === 'medic' ? woundedMate(e, members, RIVAL.cell.regroupDistance) : null;
    if (hurt) {
      const hd = Math.hypot(hurt.x - e.x, hurt.y - e.y) || 1;
      const pull = hd > RIVAL.heal.range * 0.6 ? 1 : 0;
      vx = rx * radial + ((hurt.x - e.x) / hd) * pull;
      vy = ry * radial + ((hurt.y - e.y) / hd) * pull;
    }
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

/** 침투를 맡은 조원: 싸우지 않고 장치 곁으로 가서 머문다 */
function moveHacker(state: RunState, e: Enemy, goal: { x: number; y: number }, dt: number): void {
  const dx = goal.x - e.x;
  const dy = goal.y - e.y;
  const d = Math.hypot(dx, dy);
  if (d <= RIVAL.cell.hackerReach) return;
  const step = Math.min(d, e.speed * enemySpeedMul(state, e) * dt);
  e.x += (dx / d) * step;
  e.y += (dy / d) * step;
}

/** 이번 교대에 쏠 사람인가: 살아 있는 순서로 하나 걸러, 최대 maxShooters 명 */
function isShooter(order: number, swaps: number): boolean {
  const k = order - (swaps & 1);
  return k >= 0 && k % 2 === 0 && k / 2 < RIVAL.fire.maxShooters;
}

function updateAgent(state: RunState, run: RivalRun, cell: RivalCell, e: Enemy, order: number, members: Enemy[], volleyOn: boolean, dt: number): void {
  const a = e.rival!;
  a.timer += dt;
  if (a.mode === 'burst') return tickBurst(state, e);
  if (a.mode === 'aim') {
    if (pinned(e) || run.hackLeft > 0) cancelAim(e); // 조준이 끊긴다
    else if (!breakSnipe(state, e) && a.timer >= TELEGRAPH[a.attack]) release(state, e);
    return; // 예고 동안과 쏘는 틱에는 움직이지 않는다
  }
  if (cell.goal && e.id === cell.hackerId && !a.fleeing) return moveHacker(state, e, cell.goal, dt);
  if (a.branch === 'chief' ? updateChief(state, run, cell, e, dt) : updateBranch(state, run, cell, e, members, dt)) return;
  if (cell.phase === 'engage' && order >= 0 && !volleyOn && run.hackLeft <= 0 && isShooter(order, cell.swaps)) {
    const t = nearestActiveSoldier(state, e.x, e.y);
    const d = t ? Math.hypot(t.x - e.x, t.y - e.y) : Infinity;
    // 물러나야 할 만큼 가까우면 쏘지 않고 움직인다
    if (t && d <= RIVAL_STATS[a.branch].fireRange && d >= holdFor(state, e, (e.x - t.x) / (d || 1), (e.y - t.y) / (d || 1)) - RIVAL.agent.holdBand) {
      if (a.timer >= RIVAL.fire.interval && !pinned(e)) startAim(state, e, t, 'rifle');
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

/** 한 틱 진행. 일반 적 이동 직후에 호출한다 */
export function updateRival(state: RunState, dt: number): void {
  if (!rivalActive(state)) return;
  const run = rivalRun(state);
  if (run.hackLeft > 0) run.hackLeft = Math.max(0, run.hackLeft - dt);
  for (const z of run.smokes) z.left -= dt;
  if (run.smokes.length > 0) run.smokes = run.smokes.filter((z) => z.left > 0);
  updateBeacons(state, run);
  run.surge = state.enemies.some((e) => e.alive && e.rival?.channel);
  if (run.auto && run.cells.length === 0) {
    if (state.tick >= run.nextTick && !leavingSoon(state)) callCell(state);
    return;
  }
  for (const cell of run.cells.slice()) updateCell(state, run, cell, dt);
}

function updateCell(state: RunState, run: RivalRun, cell: RivalCell, dt: number): void {
  const members: Enemy[] = [];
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
    run.cells = run.cells.filter((c) => c !== cell);
    run.nextTick = state.tick + Math.round(RIVAL.cell.nextDelay / dt);
    return;
  }
  cx /= members.length;
  cy /= members.length;
  const dist = Math.hypot(cx - state.player.x, cy - state.player.y);

  if (cell.phase !== 'withdraw') {
    if (!cell.steadfast && (members.length <= cell.startSize * RIVAL.withdraw.atFrac || leaderLost(state, cell, members))) setPhase(state, cell, members, 'withdraw');
    else if (!cell.goal && dist > RIVAL.cell.regroupDistance) {
      const angle = arrivalAngle(state, run);
      members.forEach((e, i) => {
        Object.assign(e, placeAt(state, angle, i, members.length));
        cancelAim(e);
      });
      setPhase(state, cell, members, 'approach');
      return;
    } else if (cell.phase === 'approach' && dist <= RIVAL.cell.engageDistance) setPhase(state, cell, members, 'engage');
  }

  // 장치로 갈 사람: 맡은 사람이 쓰러지면 다음 침투원이 이어받는다 (침투원이 없으면 아무나)
  if (cell.goal && !members.some((e) => e.id === cell.hackerId)) {
    const next = members.find((e) => e.rival!.branch === 'agent') ?? members[0];
    cell.hackerId = next.id;
    cancelAim(next);
  }

  let volleyOn = members.some((e) => e.rival!.attack === 'volley');
  if (cell.phase === 'engage' && run.hackLeft <= 0) {
    cell.swapTimer += dt;
    if (cell.swapTimer >= RIVAL.fire.swapTime) {
      cell.swapTimer = 0;
      cell.swaps += 1;
      for (const e of members) if (isRifle(e) && e.rival!.mode === 'move') e.rival!.timer = -(e.rival!.slot % 3) * RIVAL.fire.stagger; // 둘이 동시에 쏘지 않게
    }
    if (!volleyOn) cell.volleyTimer += dt;
    if (cell.volleyTimer >= RIVAL.volley.interval) tryVolley(state, run, cell, members, cx, cy);
    volleyOn = members.some((e) => e.rival!.attack === 'volley');
  }
  let order = 0;
  for (const e of members) updateAgent(state, run, cell, e, isRifle(e) && e.id !== cell.hackerId ? order++ : -1, members, volleyOn, dt);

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

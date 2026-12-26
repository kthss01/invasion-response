// 맵에서 줍는 물건 (docs/design/19-modern-squad-combat.md 5.2절, 결정 114). 수치는 content/fieldSupply.ts [잠정].
// state.shift.supply 에만 상태를 둔다. 난수를 따로 써서 적 생성·전술 후보·전리품의 난수열을 바꾸지 않는다.
// 흐름: 군용 물건이 앞쪽에 놓임 → 탄·폭발·발에 부서짐 → 물건 하나 → 줍기. 정예나 시간이 보급 상자를 부른다 → 떨어짐 → 열림 → 전술이 오름.
import { SUPPLY, SUPPLY_KINDS, type SupplyKind } from '../content/fieldSupply';
import { SHIFT, TACTIC_MAX_RANK, type TacticId } from '../content/survivorShift';
import { distSq } from '../core/math';
import { Rng } from '../core/rng';
import { CELL } from '../interior/layout';
import { damageEnemy } from './combat';
import { isAirborne } from './gliders';
import { cellsOn, healCells, healShare } from './healthCells';
import { completesCombo, gainTactic, openSlot, rankValue, type ShiftRun } from './shift';
import { damageOf } from './shiftTactics';
import { nearestActiveSoldier } from './squad';
import type { Enemy, RunState } from './state';
import { sees } from './walls';

/** 부술 수 있는 군용 물건. look 0 = 탄약 궤짝, 1 = 버려진 군용 가방 */
export interface SupplyProp { id: number; x: number; y: number; look: 0 | 1; tick: number }
/** 바닥에 놓인 물건 */
export interface SupplyItem { id: number; kind: SupplyKind; x: number; y: number; tick: number }
/** 공중 투하 상자. fall 초 뒤 땅에 닿고(0 = 닿음), 분대가 닿으면 open 초 뒤 열린다(−1 = 아직 닫힘) */
export interface SupplyDrop { id: number; x: number; y: number; fall: number; total: number; open: number; indoor: boolean }
/** 진행 중인 폭격: (x, y)를 가운데로 dir 쪽으로 쓸고 간다. t 는 부른 뒤 지난 시간 */
export interface SupplyStrike { x: number; y: number; dir: 1 | -1; t: number; blastIn: number; n: number }

export interface SupplyRun {
  props: SupplyProp[];
  items: SupplyItem[];
  drops: SupplyDrop[];
  strike: SupplyStrike | null;
  /** 탄약 상자: 장전 없이 쏘는 남은 시간(초) */
  freeAmmo: number;
  /** 회수 신호기: 전리품까지 끌려오는 남은 시간(초) */
  rush: number;
  /** 연 상자와 주운 물건 수 */
  opened: number;
  picked: number;

  // ─── 아래는 규칙 내부용 ───
  rng: Rng;
  propIn: number;
  dropIn: number;
  /** 마지막 투하 뒤 지난 시간(초) */
  sinceDrop: number;
  /** 정예가 마지막으로 물건을 떨어뜨린 뒤 지난 시간(초) */
  sinceEliteItem: number;
  lastKind: SupplyKind | null;
  nextId: number;
}

export type FieldSupplyEvent =
  | { type: 'propBroken'; x: number; y: number; look: 0 | 1 }
  | { type: 'supplyPicked'; kind: SupplyKind; x: number; y: number; index: number }
  /** 보급 상자를 부름 / 땅에 닿음 / 열려서 전술이 오름 (gains 는 오른 순서대로, 새 단계) */
  | { type: 'airdropCalled'; x: number; y: number; indoor: boolean }
  | { type: 'airdropLanded'; x: number; y: number }
  | { type: 'supplyOpened'; x: number; y: number; gains: { id: TacticId; rank: number }[] };

export function createSupply(seed: number): SupplyRun {
  return {
    props: [], items: [], drops: [], strike: null, freeAmmo: 0, rush: 0, opened: 0, picked: 0,
    rng: new Rng((seed ^ 0x3c6ef372) >>> 0), propIn: SUPPLY.prop.firstSec, dropIn: SUPPLY.airdrop.firstSec, sinceDrop: SUPPLY.airdrop.eliteGapSec, sinceEliteItem: SUPPLY.eliteItemSec, lastKind: null, nextId: 1,
  };
}

/** 회수 장비가 늘리는 거리 배율 */
export function recoveryMul(shift: ShiftRun): number {
  return 1 + rankValue(shift, 'recovery', SHIFT.tactics.recovery.magnet, 0);
}

/** 전리품을 끌어오는 거리와 속도 (loot.ts). 뱀서 전환이 아니면 그대로 */
export function lootPull(state: RunState, radius: number, speed: number): { radius: number; speed: number } {
  if (!state.shift) return { radius, speed };
  if (state.shift.supply.rush > 0) return { radius: Infinity, speed: SUPPLY.beacon.lootSpeed };
  return { radius: radius * recoveryMul(state.shift), speed };
}

// ─── 자리 고르기 ───────────

/** 낮은 엄폐물 위인가 */
function covered(state: RunState, x: number, y: number, r: number): boolean {
  for (const s of state.cover?.scene.obstacles(x - r, y - r, x + r, y + r) ?? []) {
    const c = Math.cos(s.angle);
    const n = Math.sin(s.angle);
    const [dx, dy] = [x - s.x, y - s.y];
    if (Math.abs(dx * c + dy * n) <= s.w / 2 + r && Math.abs(dy * c - dx * n) <= s.h / 2 + r) return true;
  }
  return false;
}

/** 실내: 분대가 닫힌 문을 지나지 않고 걸어갈 수 있는 칸 가운데 걸음 수가 [near, far] 인 곳. 없으면 far 안의 가장 먼 칸 */
function walkable(state: RunState, near: number, far: number, rng: Rng): { x: number; y: number } | null {
  const g = state.walls!.grid;
  const start = g.cellY(state.player.y) * g.cols + g.cellX(state.player.x);
  const steps = new Map<number, number>([[start, 0]]);
  const queue = [start];
  const good: number[] = [];
  let last = -1;
  for (let i = 0; i < queue.length; i++) {
    const c = queue[i];
    const d = steps.get(c)!;
    const [cx, cy] = [c % g.cols, Math.floor(c / g.cols)];
    if (d * CELL > far) break;
    const [x, y] = [g.originX + (cx + 0.5) * CELL, g.originY + (cy + 0.5) * CELL];
    if (d > 2 && g.roomFor(x, y, 20) && !covered(state, x, y, 20)) {
      last = c;
      if (d * CELL >= near) good.push(c);
    }
    for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const o = c + u + v * g.cols;
      if (g.blocked(cx + u, cy + v) || steps.has(o)) continue;
      steps.set(o, d + 1);
      queue.push(o);
    }
  }
  const pick = good.length > 0 ? good[Math.floor(rng.next() * good.length)] : last;
  return pick < 0 ? null : { x: g.originX + ((pick % g.cols) + 0.5) * CELL, y: g.originY + (Math.floor(pick / g.cols) + 0.5) * CELL };
}

/** 분대에서 near~far 떨어진 빈자리. 야외에서는 가는 쪽을 앞세운다 */
export function supplySpot(state: RunState, near: number, far: number): { x: number; y: number } | null {
  const { rng } = state.shift!.supply;
  if (state.walls) return walkable(state, near, far, rng);
  const p = state.player;
  const moving = state.moveX !== 0 || state.moveY !== 0;
  for (let i = 0; i < 12; i++) {
    const a = moving ? Math.atan2(state.moveY, state.moveX) + rng.range(-1.1, 1.1) : rng.range(0, Math.PI * 2);
    const d = rng.range(near, far);
    const at = { x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d };
    if (!covered(state, at.x, at.y, 24)) return at;
  }
  return null;
}

// ─── 군용 물건 → 물건 ───────────

function pickKind(state: RunState, run: SupplyRun): SupplyKind {
  const up = state.squad.filter((s) => s.state === 'active');
  const hurt = up.length > 0 ? up.reduce((a, s) => a + 1 - s.hp / s.maxHp, 0) / up.length : 0;
  const weights = Object.fromEntries(SUPPLY_KINDS.filter((k) => k !== run.lastKind || k === 'medkit').map((k) => [k, SUPPLY.weights[k] + (k === 'medkit' ? hurt * SUPPLY.hurtMedkit : 0)])) as Partial<Record<SupplyKind, number>>;
  return (run.lastKind = run.rng.weighted(weights));
}

/** 물건 하나를 바닥에 놓는다 (테스트 모드도 쓴다) */
export function placeSupply(state: RunState, kind: SupplyKind, x: number, y: number): void {
  const run = state.shift?.supply;
  if (!run) return;
  if (run.items.length >= SUPPLY.item.max) run.items.shift();
  run.items.push({ id: run.nextId++, kind, x, y, tick: state.tick });
}

function updateProps(state: RunState, run: SupplyRun, dt: number): void {
  const c = SUPPLY.prop;
  const p = state.player;
  run.propIn -= dt;
  if (run.propIn <= 0) {
    run.propIn += c.everySec;
    const at = run.props.length < c.max ? supplySpot(state, c.near, c.far) : null;
    if (at) run.props.push({ id: run.nextId++, ...at, look: run.rng.next() < 0.55 ? 0 : 1, tick: state.tick });
  }
  if (run.props.length === 0) return;
  const blasts = state.events.filter((e) => e.type === 'tacticBlast' || e.type === 'explosion');
  run.props = run.props.filter((q) => {
    if (distSq(q.x, q.y, p.x, p.y) > c.dropFar * c.dropFar) return false; // 두고 온 것은 치워 새것이 앞에 나오게 한다
    const reach = c.radius + 6;
    const broken =
      state.squad.some((s) => s.state === 'active' && distSq(s.x, s.y, q.x, q.y) <= c.touch * c.touch) ||
      state.projectiles.some((b) => b.alive && distSq(b.x, b.y, q.x, q.y) <= reach * reach) ||
      blasts.some((b) => distSq(b.x, b.y, q.x, q.y) <= (b.radius + c.radius) ** 2);
    if (!broken) return true;
    state.events.push({ type: 'propBroken', x: q.x, y: q.y, look: q.look });
    placeSupply(state, pickKind(state, run), q.x, q.y);
    return false;
  });
}

function updateItems(state: RunState, shift: ShiftRun, run: SupplyRun, dt: number): void {
  if (run.items.length === 0) return;
  const c = SUPPLY.item;
  const mul = recoveryMul(shift);
  const used: SupplyItem[] = [];
  run.items = run.items.filter((it) => {
    const s = nearestActiveSoldier(state, it.x, it.y);
    if (!s || it.tick === state.tick) return true;
    const d = Math.hypot(s.x - it.x, s.y - it.y);
    if (d > c.dropFar) return false;
    if (d <= c.touch) {
      used.push(it);
      state.events.push({ type: 'supplyPicked', kind: it.kind, x: it.x, y: it.y, index: s.index });
      return false;
    }
    if (d <= c.magnet * mul && sees(state, s, it)) {
      const move = Math.min(d, c.speed * dt);
      it.x += ((s.x - it.x) / d) * move;
      it.y += ((s.y - it.y) / d) * move;
    }
    return true;
  });
  for (const it of used) useSupply(state, shift, it.kind);
}

/** 물건을 쓴다 */
export function useSupply(state: RunState, shift: ShiftRun, kind: SupplyKind): void {
  const run = shift.supply;
  run.picked += 1;
  if (kind === 'beacon') {
    run.rush = SUPPLY.beacon.lootSec;
    for (const g of shift.shards) if (g.alive) {
      g.pulled = true;
      g.rush = 0;
    }
  } else if (kind === 'ammo') run.freeAmmo = SUPPLY.ammo.sec;
  else if (kind === 'medkit') {
    let total = 0;
    for (const s of state.squad) if (s.state === 'active') total += cellsOn(state) ? healCells(state, s, SUPPLY.medkit.cells) : healShare(state, s, SUPPLY.medkit.frac);
    state.events.push({ type: 'tacticHeal', x: state.player.x, y: state.player.y, amount: Math.round(total) });
  } else run.strike = { x: state.player.x, y: state.player.y, dir: state.moveX < 0 ? -1 : 1, t: -SUPPLY.radio.delay, blastIn: 0, n: 0 };
}

/** 탄약 상자: 장전 없이 쏜다 */
function updateFreeAmmo(state: RunState, run: SupplyRun, dt: number): void {
  if (run.freeAmmo <= 0) return;
  run.freeAmmo -= dt;
  for (const s of state.squad) {
    if (s.state !== 'active') continue;
    s.ammo = s.magazine;
    s.reloading = false;
    s.reloadQueued = false;
    s.reloadLeft = 0;
  }
}

/** 폭격이 이 적에게 주는 피해. 약한 무리는 쓰러지고 보스는 조금만 다친다 */
function strikeDamage(state: RunState, e: Enemy): number {
  if (e.kind === 'boss' || e.elite || e.fixed) return Math.max(1, Math.round(e.maxHp * SUPPLY.radio.bossFrac));
  const base = damageOf(state, SUPPLY.radio.damage);
  return e.horde || ((e.kind === 'chaser' || e.kind === 'runner') && e.variant !== 'elite') ? Math.max(base, e.hp) : base;
}

/** 폭격: 화면 한쪽에서 반대쪽으로 쓸고 간다. 방금 지나간 띠의 적만 맞아 한 번씩만 다친다 */
function updateStrike(state: RunState, run: SupplyRun, dt: number): void {
  const k = run.strike;
  if (!k) return;
  const c = SUPPLY.radio;
  const from = k.t;
  k.t += dt;
  if (k.t <= 0) return;
  const at = (t: number): number => -c.halfW + (Math.max(0, t) / c.sec) * c.halfW * 2;
  const [a, b] = [at(from), at(k.t)];
  for (const e of state.enemies) {
    if (!e.alive || e.suppressed || isAirborne(e)) continue;
    const along = (e.x - k.x) * k.dir;
    if (along < a || along >= b || Math.abs(e.y - k.y) > c.halfH || !sees(state, state.player, e)) continue;
    damageEnemy(state, e, strikeDamage(state, e));
  }
  k.blastIn -= dt;
  while (k.blastIn <= 0) {
    k.blastIn += c.blastEvery;
    // 띠를 위아래로 고르게 덮는다 (황금비로 건너뛰어 난수 없이 흩어진다)
    const y = k.y + (((k.n++ * 0.618) % 1) * 2 - 1) * c.halfH;
    const x = k.x + k.dir * b;
    if (sees(state, state.player, { x, y })) state.events.push({ type: 'tacticBlast', x, y, radius: c.blastRadius, src: 'bomb' });
  }
  if (k.t >= c.sec) run.strike = null;
}

// ─── 공중 투하 ───────────

/** 보급 상자를 부른다. 자리가 없으면 false (테스트 모드도 쓴다) */
export function callAirdrop(state: RunState, near: number = SUPPLY.airdrop.near, far: number = SUPPLY.airdrop.far): boolean {
  const run = state.shift?.supply;
  const at = run && supplySpot(state, near, far);
  if (!run || !at) return false;
  const indoor = state.walls !== null;
  const total = indoor ? SUPPLY.airdrop.indoorSec : SUPPLY.airdrop.fallSec;
  if (run.drops.length >= SUPPLY.airdrop.max) run.drops.shift(); // 오래 두고 온 상자를 거둔다
  run.drops.push({ id: run.nextId++, ...at, fall: total, total, open: -1, indoor });
  run.sinceDrop = 0;
  run.dropIn = SUPPLY.airdrop.everySec;
  state.events.push({ type: 'airdropCalled', ...at, indoor });
  return true;
}

/** 정예가 쓰러졌다 (shift.ts onShiftKill): 보급 상자를 부른다. 방금 왔으면 가끔 물건 하나를 떨어뜨린다 */
export function onEliteDown(state: RunState, shift: ShiftRun, e: Enemy): void {
  const run = shift.supply;
  if (run.sinceDrop >= SUPPLY.airdrop.eliteGapSec && callAirdrop(state)) return;
  if (run.sinceEliteItem < SUPPLY.eliteItemSec) return;
  run.sinceEliteItem = 0;
  // 실내에서 닫힌 문 너머에 쓰러졌으면 걸어갈 수 있는 자리로 옮긴다
  const at = !state.walls || sees(state, state.player, e) ? e : supplySpot(state, 80, 260);
  if (at) placeSupply(state, pickKind(state, run), at.x, at.y);
}

function updateDrops(state: RunState, shift: ShiftRun, run: SupplyRun, dt: number): void {
  const c = SUPPLY.airdrop;
  run.sinceDrop += dt;
  run.sinceEliteItem += dt;
  run.dropIn -= dt;
  if (run.dropIn <= 0 && !callAirdrop(state)) run.dropIn = 5;
  if (run.drops.length === 0) return;
  const opened: SupplyDrop[] = [];
  run.drops = run.drops.filter((d) => {
    if (d.fall > 0) {
      d.fall = Math.max(0, d.fall - dt);
      if (d.fall === 0) state.events.push({ type: 'airdropLanded', x: d.x, y: d.y });
      return true;
    }
    if (d.open < 0) {
      if (state.squad.some((s) => s.state === 'active' && distSq(s.x, s.y, d.x, d.y) <= c.touch * c.touch)) d.open = c.openSec;
      return true;
    }
    d.open -= dt;
    if (d.open > 0) return true;
    opened.push(d);
    return false;
  });
  for (const d of opened) openCrate(state, shift, d);
}

/** 상자가 열린다: 1~3단계를 뽑아 올린다. 올릴 것이 없으면 응급 키트로 대신한다 */
function openCrate(state: RunState, shift: ShiftRun, d: SupplyDrop): void {
  const run = shift.supply;
  const w = SUPPLY.gainWeight;
  run.opened += 1;
  const gains: { id: TacticId; rank: number }[] = [];
  const roll = run.rng.next();
  const n = roll < SUPPLY.gains[1] ? 1 : roll < SUPPLY.gains[1] + SUPPLY.gains[2] ? 2 : 3;
  for (let i = 0; i < n; i++) {
    const pool: Partial<Record<TacticId, number>> = {};
    for (const id of openSlot(shift)) pool[id] = completesCombo(shift, id) ? w.evolve : shift.tactics[id] > 0 ? w.owned : w.fresh;
    if (Object.keys(pool).length === 0) break;
    const id = run.rng.weighted(pool);
    gainTactic(state, shift, id);
    gains.push({ id, rank: Math.min(TACTIC_MAX_RANK, shift.tactics[id]) });
  }
  state.events.push({ type: 'supplyOpened', x: d.x, y: d.y, gains });
  if (gains.length === 0) useSupply(state, shift, 'medkit');
}

/** 매 틱 한 번 (지원 화기 뒤, 조각 줍기 앞) */
export function updateSupply(state: RunState, shift: ShiftRun, dt: number): void {
  const run = shift.supply;
  if (run.rush > 0) run.rush -= dt;
  updateFreeAmmo(state, run, dt);
  updateProps(state, run, dt);
  updateItems(state, shift, run, dt);
  updateDrops(state, shift, run, dt);
  updateStrike(state, run, dt);
}

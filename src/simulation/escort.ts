// 호송 목표 (docs/design/11-missions-and-maps.md 3.1) [잠정]: 차량이 정해진 길을 따라 스스로 나아간다. 분대가 곁에 없으면 멈추고,
// 길을 막은 것을 만나도 멈춘다. 대원이 막힌 곳 곁에 머물면 치워진다(미리 가서 치워도 된다). 차량이 부서지면 실패다.
// 적은 대원보다 차량이 가까우면 차량을 노린다. 길은 건물을 가장 덜 지나는 곧은 길을 고른다.
import type { EscortObjectiveDef } from '../content/chapters';
import { distSq } from '../core/math';
import type { Rng } from '../core/rng';
import type { Solid } from '../terrain/scene';
import { anyActiveWithin, createHoldPoint, tickHold, type HoldPoint } from './holdPoint';
import { requestAbort } from './objectives';
import type { Enemy, EnemyShot, RunState } from './state';

export interface EscortVehicle {
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  /** 접촉 피해 뒤 다시 맞기까지 남은 시간(초) */
  invuln: number;
  /** 출발점에서 나아간 거리 */
  traveled: number;
  /** 멈춘 까닭 (표시용). 가고 있으면 null */
  halt: 'squad' | 'block' | null;
}

export interface EscortObjectiveState {
  kind: 'escort';
  def: EscortObjectiveDef;
  /** 출발점과 방향(단위 벡터) */
  startX: number;
  startY: number;
  dirX: number;
  dirY: number;
  vehicle: EscortVehicle;
  /** 길을 막은 곳. at = 출발점에서의 거리 */
  blocks: (HoldPoint & { at: number })[];
  arrived: boolean;
  failed: boolean;
}

/** 전장에서 막힌 것처럼 보이는 물체를 읽는 함수 (terrain/scene.ts obstacles) */
export type ObstacleSource = (x0: number, y0: number, x1: number, y1: number) => readonly Solid[];

export interface Route {
  x: number;
  y: number;
  angle: number;
}

const HP_GROWTH = 1.5; // [잠정] 피해뿐 아니라 붙는 적의 수도 늘어서 1 보다 크다
const LANE_STEP = 60;
const LANES = 6; // 시작 지점에서 옆으로 ±LANES × LANE_STEP 까지 본다
const LANE_HALF = 34; // 차가 지나는 폭의 절반

/** 물체가 길을 가리는 정도: 건물과 담은 길게, 낮은 물체는 조금 */
const WEIGHT: Partial<Record<Solid['kind'], number>> = { building: 1, wall: 0.5, vehicle: 0.4, barrier: 0.3, sandbag: 0.3, log: 0.3, rock: 0.3, bale: 0.3 };

/**
 * 네 방향 × 나란한 길 가운데 물체와 가장 덜 겹치는 곧은 길. 동률이면 먼저 본 것(시작 방향은 목표 RNG 로 돌린다).
 * 장소를 모르면(시험용) 시작 지점에서 곧게 간다.
 */
export function pickRoute(length: number, rng: Rng, obstacles?: ObstacleSource): Route {
  const first = Math.floor(rng.range(0, 4));
  if (!obstacles) return { x: 0, y: 0, angle: (first * Math.PI) / 2 };
  let best: Route = { x: 0, y: 0, angle: (first * Math.PI) / 2 };
  let bestCost = Infinity;
  const side = LANES * LANE_STEP + LANE_HALF;
  for (let k = 0; k < 4; k++) {
    const angle = (((first + k) % 4) * Math.PI) / 2;
    const cx = Math.round(Math.cos(angle));
    const cy = Math.round(Math.sin(angle));
    const xs = [cx * length - cy * side, cy * side, cx * length + cy * side, -cy * side];
    const ys = [cy * length + cx * side, -cx * side, cy * length - cx * side, cx * side];
    const boxes = obstacles(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)).map((s) => {
      const c = Math.abs(Math.cos(s.angle - angle));
      const n = Math.abs(Math.sin(s.angle - angle));
      const along = s.x * cx + s.y * cy;
      const across = s.y * cx - s.x * cy;
      const ha = (s.w * c + s.h * n) / 2;
      const hc = (s.w * n + s.h * c) / 2;
      return { from: Math.max(0, along - ha), to: Math.min(length, along + ha), across, hc, w: WEIGHT[s.kind] ?? 0 };
    });
    for (let i = 0; i <= LANES * 2; i++) {
      // 가운데 길부터 양옆으로
      const lane = (i % 2 === 0 ? 1 : -1) * Math.ceil(i / 2) * LANE_STEP;
      let cost = Math.abs(lane) * 0.05;
      for (const b of boxes) if (b.to > b.from && Math.abs(b.across - lane) < b.hc + LANE_HALF) cost += (b.to - b.from) * b.w;
      if (cost < bestCost - 1e-6) {
        bestCost = cost;
        best = { x: -cy * lane, y: cx * lane, angle };
      }
    }
  }
  return best;
}

export function createEscortState(def: EscortObjectiveDef, toTicks: (seconds: number) => number, rng: Rng, obstacles?: ObstacleSource, damageMul = 1): EscortObjectiveState {
  // 적이 세지는 만큼 차량도 버틴다: 위협도 피해 배율의 HP_GROWTH 제곱
  const hp = Math.round(def.hp * damageMul ** HP_GROWTH);
  const route = pickRoute(def.distance, rng, obstacles);
  const dirX = Math.round(Math.cos(route.angle));
  const dirY = Math.round(Math.sin(route.angle));
  const blocks: EscortObjectiveState['blocks'] = [];
  for (let i = 0; i < def.blocks; i++) {
    // 길을 고르게 나눈 구간마다 하나씩, 구간 안에서 조금 흔든다
    const at = (def.distance * (i + 1 + rng.range(-0.2, 0.2))) / (def.blocks + 1);
    blocks.push({ ...createHoldPoint(route.x + dirX * at, route.y + dirY * at, toTicks(def.clearTime)), at });
  }
  return {
    kind: 'escort',
    def,
    startX: route.x,
    startY: route.y,
    dirX,
    dirY,
    vehicle: { x: route.x, y: route.y, hp, maxHp: hp, invuln: 0, traveled: 0, halt: null },
    blocks,
    arrived: false,
    failed: false,
  };
}

/** 적이 노릴 수 있는 차량. 도착했거나 부서졌으면 null */
export function targetVehicle(state: RunState): EscortObjectiveState | null {
  const o = state.objective;
  return o.kind === 'escort' && !o.arrived && !o.failed ? o : null;
}

/** 도착 지점 */
export function escortGoal(o: EscortObjectiveState): { x: number; y: number } {
  return { x: o.startX + o.dirX * o.def.distance, y: o.startY + o.dirY * o.def.distance };
}

/** 적이 다가갈 자리: 차 가장자리 (차 안으로 파고들지 않게). soldierSq = 가장 가까운 대원까지 거리의 제곱 */
export function vehicleTarget(state: RunState, x: number, y: number, soldierSq: number): { x: number; y: number } | null {
  const o = targetVehicle(state);
  if (!o) return null;
  const v = o.vehicle;
  const dx = x - v.x;
  const dy = y - v.y;
  const d = Math.hypot(dx, dy);
  const edge = Math.max(0, d - o.def.radius);
  if (edge * edge >= soldierSq || d < 1e-6) return null;
  return { x: v.x + (dx / d) * o.def.radius, y: v.y + (dy / d) * o.def.radius };
}

function damageVehicle(state: RunState, o: EscortObjectiveState, amount: number): void {
  const v = o.vehicle;
  v.hp = Math.max(0, v.hp - amount);
  state.events.push({ type: 'vehicleHurt', x: v.x, y: v.y, amount });
  if (v.hp > 0) return;
  o.failed = true;
  state.events.push({ type: 'vehicleDestroyed', x: v.x, y: v.y });
  state.events.push({ type: 'radio', text: '본부: 차량을 잃었다. 분대라도 살아서 돌아와라.' });
  requestAbort(state);
}

/** 적 탄이 차량에 닿았으면 피해를 주고 true (탄은 사라진다) */
export function shotHitsVehicle(state: RunState, s: EnemyShot): boolean {
  const o = targetVehicle(state);
  if (!o) return false;
  const rr = o.def.radius + s.radius;
  if (distSq(s.x, s.y, o.vehicle.x, o.vehicle.y) >= rr * rr) return false;
  damageVehicle(state, o, s.damage);
  return true;
}

/** 차량 자리는 나아간 거리로만 정한다 */
function place(o: EscortObjectiveState): void {
  o.vehicle.x = o.startX + o.dirX * o.vehicle.traveled;
  o.vehicle.y = o.startY + o.dirY * o.vehicle.traveled;
}

const CONTACT_INVULN = 0.5; // [잠정] 차량은 0.5초마다 한 번, 닿은 적 가운데 가장 센 피해를 받는다
const CONTACT_REACH = 4; // 가장자리에 붙은 적도 닿은 것으로 본다
const scratch: Enemy[] = [];

export function updateEscort(state: RunState, o: EscortObjectiveState): void {
  if (o.arrived || o.failed) return;
  const dt = state.balance.run.fixedDt;
  const v = o.vehicle;
  const d = o.def;
  place(o);

  for (const b of o.blocks) {
    if (tickHold(state, b, d.clearRadius)) state.events.push({ type: 'blockCleared', x: b.x, y: b.y, remaining: o.blocks.filter((n) => !n.done).length });
  }

  // 막힌 곳 바로 앞에서 멈춘다. 분대가 떨어져 있으면 출발하지 않는다
  const block = o.blocks.find((b) => !b.done);
  const limit = block ? Math.max(v.traveled, block.at - d.radius - BLOCK_GAP) : d.distance;
  if (v.traveled >= limit && block) v.halt = 'block';
  else if (!anyActiveWithin(state, v.x, v.y, d.escortRadius)) v.halt = 'squad';
  else {
    v.halt = null;
    v.traveled = Math.min(limit, v.traveled + d.speed * dt);
    place(o);
  }

  if (v.invuln > 0) v.invuln -= dt;
  else {
    state.hash.query(v.x, v.y, d.radius + CONTACT_REACH, scratch, state.balance.boss.radius);
    let hit = 0;
    for (const e of scratch) {
      if (!e.alive || e.suppressed) continue;
      const rr = d.radius + CONTACT_REACH + e.radius;
      if (distSq(v.x, v.y, e.x, e.y) < rr * rr) hit = Math.max(hit, e.contactDamage);
    }
    if (hit > 0) {
      v.invuln = CONTACT_INVULN;
      damageVehicle(state, o, hit);
    }
  }
  if (!o.failed && v.traveled >= d.distance) {
    o.arrived = true;
    v.halt = null;
    state.events.push({ type: 'vehicleArrived', x: v.x, y: v.y });
  }
}

/** 막힌 곳과 차 앞머리 사이 거리 */
const BLOCK_GAP = 26;

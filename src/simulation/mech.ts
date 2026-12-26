// 기갑병 전투 규칙 (강화 병사 계획 docs/design/09-enhanced-soldiers.md 4절). 데이터는 src/content/mech.ts, 수치는 balance.mech.
// - 분대에서 적이 몰린 쪽 앞에 서고, 적이 조금 더 멀어도 기갑병을 먼저 노린다(받아 내는 역할).
// - 슈트 능력은 모두 자동이다. 난수를 쓰지 않고 대원 index 순서로 판정한다(결정적).
// - 쓰러지면 업을 수 없다. 의무병·구급 키트·수리 안개로 일으키거나, 대원만 빼내고 슈트를 잃는다.
// 기갑병이 없는 작전에는 state.mechFx 가 없고, 이 파일의 함수는 아무것도 바꾸지 않는다.
import { MECH_GUN, mechAbilityIds, type MechSuitTier } from '../content/mech';
import { distSq } from '../core/math';
import type { DeployedSoldier, MechBuild } from '../squad/contract';
import { abilityState, cooldownReady, durationOf, enemyFx, hasAbility, reviveSoldier, triggerAbility } from './abilities';
import { damageEnemy, scaledDamage } from './combat';
import { pushWeight, stunEnemy } from './crowdControl';
import { bodyCells, cellsOn, healCells } from './healthCells';
import { shiftBleedMul } from './shift';
import type { Enemy, RunState, Soldier } from './state';
import { sees, shove } from './walls';

/** 작전 중 기갑병 상태 (Soldier.mech) */
export interface MechState {
  suit: MechSuitTier;
  /** 대원만 빼낸 뒤 (슈트 없음). 이때부터는 보통 쓰러진 대원처럼 업는다 */
  lost: boolean;
  /** 슈트를 벗은 대원의 최대 체력 */
  pilotHp: number;
  /** 작전 중 일으킬 수 있는 남은 횟수 */
  repairsLeft: number;
  /** 일으키기·빼내기 진행 0~1 (표시용으로도 쓴다) */
  repair: number;
  hatch: number;
  /** 막아서기: 모은 힘 (어깨 등)과 내리칠 수 있는 양. 쓰러지거나 슈트를 잃으면 0. 능력 칸의 stacks 도 같은 값이다 */
  charge: number;
  chargeMax: number;
  /** 돌진 주먹으로 나가는 중: 방향, 남은 거리, 떠난 자리(x0, y0), 길의 적을 마지막으로 본 자리(x, y)와 이미 친 적 */
  dash: { dirX: number; dirY: number; left: number; x0: number; y0: number; x: number; y: number; hitIds: number[] } | null;
  /** 화염 방사 남은 초, 다음 피해까지, 방향 */
  flameLeft: number;
  flameTick: number;
  flameX: number;
  flameY: number;
  /** 유탄을 잇달아 쏘는 중: 남은 발, 다음 발까지 남은 초, 겨눈 자리 */
  volley: { left: number; timer: number; x: number; y: number } | null;
}

export interface MechMine {
  id: number;
  x: number;
  y: number;
  /** 파편이 튈 쪽: 뿌린 기갑병에서 바깥쪽 (단위 벡터) */
  dirX: number;
  dirY: number;
  /** 켜지기까지 / 사라지기까지 남은 초 */
  armLeft: number;
  left: number;
  owner: number;
}

export interface MechMist {
  x: number;
  y: number;
  radius: number;
  left: number;
  owner: number;
  /** 이 안개로 이미 회복한 대원 index */
  healed: number[];
}

/** 기갑병이 있는 작전에만 있는 상태 (RunState.mechFx) */
export interface MechFx {
  mines: MechMine[];
  mists: MechMist[];
  /** 분대 앞 방향 (적이 몰린 쪽, 단위 벡터) */
  frontX: number;
  frontY: number;
  nextId: number;
}

export type MechEvent =
  /** 막아서기: 공격을 막았거나 칸이 닳은 순간. (dirX, dirY) = 기갑병에서 공격이 온 쪽, charge = 이 공격까지 모은 힘 */
  | { type: 'mechBlock'; index: number; x: number; y: number; dirX: number; dirY: number; charge: number; chargeMax: number }
  /** 막아서기: 모은 힘으로 내리쳤다. (dirX, dirY) 쪽 부채꼴(반경 radius, 반각 half) 안의 적 hits 기를 밀고 멈춘다 */
  | { type: 'mechSlam'; index: number; x: number; y: number; dirX: number; dirY: number; radius: number; half: number; hits: number }
  /** 돌진 주먹이 닿은 자리와 떠난 자리(x0, y0), 달린 방향, 연 길의 폭. 벽에 막히면 두 자리가 가까울 수 있다 */
  | { type: 'mechPunch'; index: number; x: number; y: number; radius: number; x0: number; y0: number; dirX: number; dirY: number; width: number }
  /** 유탄 한 발이 나갔다 (shot = 1부터 of 까지). (tx, ty) = 떨어질 자리, radius = 폭발 반경 */
  | { type: 'mechGrenade'; index: number; shot: number; of: number; x: number; y: number; tx: number; ty: number; radius: number }
  /** 기뢰 하나를 뿌렸다. (dirX, dirY) = 터질 때 파편이 튈 쪽. 터지면 explosion 에 cone 이 붙어 나온다 */
  | { type: 'mechMineLaid'; index: number; x: number; y: number; dirX: number; dirY: number }
  | { type: 'mechMist'; index: number; x: number; y: number; radius: number; duration: number }
  /** 전기 충격파. sec = 적이 멈추는 초(보스는 멈추지 않는다), arcs = 튀는 전기 줄기마다 꺾이는 자리 (x, y 가 번갈아, 기갑병에서 시작해 맞은 적을 잇는다) */
  | { type: 'mechShock'; index: number; x: number; y: number; radius: number; sec: number; arcs: number[][] }
  /** 쓰러진 기갑병이 일어남 (soldierRevived 도 함께 난다) */
  | { type: 'mechRepaired'; index: number; x: number; y: number }
  /** 대원만 빼냄: 슈트를 잃는다. by = 빼낸 대원 */
  | { type: 'mechEjected'; index: number; by: number; x: number; y: number };

export function createMechFx(): MechFx {
  return { mines: [], mists: [], frontX: 1, frontY: 0, nextId: 1 };
}

/** 슈트를 입고 있는 기갑병인가 */
export function inSuit(s: Soldier): boolean {
  return s.mech !== undefined && !s.mech.lost;
}

// ─── 출격 ─────────────────────────────────────────────

/** 출격 대원 → 슈트를 입은 출격 대원: 병과 능력·방어구·소형 장비 대신 슈트의 것을 쓴다. 기갑병이 아니면 그대로 */
export function mechDeployed(state: RunState, d: DeployedSoldier): DeployedSoldier {
  if (!d.mech) return d;
  const suit = state.balance.mech.suits[d.mech.suit];
  return {
    ...d,
    maxHp: d.maxHp + suit.hp,
    mobility: d.mobility + suit.mobility,
    defense: d.defense + suit.armor * 100,
    abilities: mechAbilityIds(d.mech, d.classId),
    genes: undefined, // 기갑병은 유전자 강화·감응을 함께 갖지 않는다
    psi: undefined,
    targetPriority: d.targetPriority ?? 'nearest',
    loadout: { weaponTier: d.loadout.weaponTier, gun: MECH_GUN, armor: '', items: [] },
  };
}

/** 만들어진 대원에 슈트 상태를 붙인다 */
export function attachMech(state: RunState, s: Soldier, build: MechBuild): void {
  const b = state.balance.mech;
  const suit = b.suits[build.suit];
  s.mech = { suit: build.suit, lost: false, pilotHp: Math.max(1, s.maxHp - suit.hp), repairsLeft: b.down.repairs, repair: 0, hatch: 0, charge: 0, chargeMax: b.guard.charge, dash: null, flameLeft: 0, flameTick: 0, flameX: 1, flameY: 0, volley: null };
  setCharge(s, 0);
  s.radius = suit.radius;
  s.bleedMax *= b.down.bleedMul; // 조종석의 생명 유지 장치
  s.bleed = s.bleedMax;
}

// ─── 자리와 표적 ──────────────────────────────────────

/** 기갑병의 대형 자리: 분대 중심에서 적이 몰린 쪽 앞. 여럿이면 옆으로 벌린다 */
export function mechSlot(state: RunState, s: Soldier): { x: number; y: number } {
  const f = state.mechFx!;
  const c = state.balance.mech.front;
  let order = 0;
  let count = 0;
  for (const o of state.squad) {
    if (o.state !== 'active' || !inSuit(o)) continue;
    if (o.index < s.index) order++;
    count++;
  }
  const side = (order - (count - 1) / 2) * c.side * 2;
  const ahead = count > 1 ? c.manyDistance : c.distance;
  return { x: state.player.x + f.frontX * ahead - f.frontY * side, y: state.player.y + f.frontY * ahead + f.frontX * side };
}

/** 돌진 주먹으로 나가는 동안의 이동. 벽 앞에서 멈춘다. 나가는 중이면 true (대형 이동을 건너뛴다) */
export function moveMechDash(state: RunState, s: Soldier, dt: number): boolean {
  const d = s.mech?.dash;
  if (!d) return false;
  const len = Math.min(d.left, state.balance.mech.punch.speed * dt);
  const x = s.x + d.dirX * len;
  const y = s.y + d.dirY * len;
  if (state.walls && !state.walls.grid.roomFor(x, y, s.radius * 0.6)) {
    d.left = 0;
    return true;
  }
  s.x = x;
  s.y = y;
  d.left -= len;
  return true;
}

/** 적이 노릴 기갑병: 가장 가까운 대원보다 taunt 만큼 더 멀어도 기갑병을 고른다. 없으면 null */
export function mechTaunt(state: RunState, e: { x: number; y: number }, nearest: Soldier | null): Soldier | null {
  if (!state.mechFx || !nearest || inSuit(nearest)) return null;
  const reach = Math.sqrt(distSq(e.x, e.y, nearest.x, nearest.y)) + state.balance.mech.taunt;
  let best: Soldier | null = null;
  let bestSq = reach * reach;
  for (const s of state.squad) {
    if (s.state !== 'active' || !inSuit(s)) continue;
    const d = distSq(e.x, e.y, s.x, s.y);
    if (d < bestSq) {
      best = s;
      bestSq = d;
    }
  }
  return best;
}

/** 적이 몰린 쪽: 가까운 적일수록 무겁게 더한 방향으로 조금씩 돈다. 적이 없으면 분대가 가는 쪽 */
function updateFront(state: RunState, f: MechFx): void {
  const p = state.player;
  const r = state.balance.mech.front.senseRadius;
  let x = 0;
  let y = 0;
  for (const e of near(state, p.x, p.y, r)) {
    const d = Math.max(20, Math.sqrt(distSq(p.x, p.y, e.x, e.y)));
    x += (e.x - p.x) / (d * d);
    y += (e.y - p.y) / (d * d);
  }
  let len = Math.hypot(x, y);
  if (len < 1e-6) {
    x = p.faceX;
    y = p.faceY;
    len = Math.hypot(x, y) || 1;
  }
  const nx = f.frontX * 0.75 + (x / len) * 0.25;
  const ny = f.frontY * 0.75 + (y / len) * 0.25;
  const n = Math.hypot(nx, ny);
  // 정반대로 돌 때 0 이 되지 않게 옆으로 비킨다
  [f.frontX, f.frontY] = n > 1e-3 ? [nx / n, ny / n] : [-f.frontY, f.frontX];
}

// ─── 피해와 조준 ──────────────────────────────────────

/** 대원이 받는 피해 배율: 기갑병의 흔적 능력 (돌격 = 자기 접촉 피해, 로켓 = 자기 원거리 피해, 기관총 = 뒤쪽 대원, 의무 = 주변). 같은 흔적은 겹치지 않는다 */
export function mechDamageMul(state: RunState, s: Soldier, ranged: boolean): number {
  if (!state.mechFx) return 1;
  const t = state.balance.mech.trace;
  let mul = inSuit(s) && !ranged && hasAbility(s, 'mech_trace_assault') ? 1 - t.assaultMeleeCut : 1;
  if (inSuit(s) && ranged && hasAbility(s, 'mech_trace_rocketeer')) mul *= 1 - t.rocketeerRangedCut;
  let back = false;
  let zone = false;
  for (const o of state.squad) {
    if (o.state !== 'active' || !inSuit(o)) continue;
    const d = distSq(o.x, o.y, s.x, s.y);
    if (hasAbility(o, 'mech_trace_support') && d <= t.supportRadius * t.supportRadius) zone = true;
    if (o === s || !hasAbility(o, 'mech_trace_heavy') || d > t.heavyBackRadius * t.heavyBackRadius) continue;
    if ((s.x - o.x) * state.mechFx.frontX + (s.y - o.y) * state.mechFx.frontY <= 0) back = true;
  }
  if (back) mul *= 1 - t.heavyBackCut;
  if (zone) mul *= 1 - t.supportCut;
  return mul;
}

/** 고정 조준(저격병의 흔적): 멈춰서 쏘면 덜 퍼진다. 이동 사격(보병의 흔적): 걸으면서 쏘면 덜 퍼진다 */
export function mechSpreadMul(state: RunState, s: Soldier): number {
  if (s.mech && s.stillTime <= 0 && hasAbility(s, 'mech_trace_infantry')) return state.balance.mech.trace.infantryMoveSpreadMul;
  return s.mech && s.stillTime > 0 && hasAbility(s, 'mech_trace_sniper') ? state.balance.mech.trace.sniperSpreadMul : 1;
}

// ─── 능력 ─────────────────────────────────────────────

/** 반경 안(몸 크기 포함) 맞을 수 있는 적. 해시 순서와 무관하게 id 순 */
function near(state: RunState, x: number, y: number, r: number): Enemy[] {
  return state.hash
    .query(x, y, r, [], state.balance.boss.radius)
    .filter((e) => {
      const rr = r + e.radius;
      return e.alive && !e.suppressed && distSq(x, y, e.x, e.y) <= rr * rr;
    })
    .sort((a, b) => a.id - b.id);
}

/** 기갑병 둘레 r 안에서 벽에 가리지 않은 적 (id 순) */
function inSight(state: RunState, s: Soldier, r: number): Enemy[] {
  return near(state, s.x, s.y, r).filter((e) => sees(state, s, e));
}

/** 슈트 무장 피해: 기관포 단계(재래식·레이저·펄스)를 따른다 */
function suitDamage(state: RunState, s: Soldier, base: number): number {
  return scaledDamage(state, base * state.balance.weaponTiers[s.tier].damageMul);
}

/** 적들의 한가운데 방향 (단위 벡터). 겹쳐 있으면 지금 보는 쪽 */
function toward(s: Soldier, list: readonly Enemy[]): { x: number; y: number } {
  let x = 0;
  let y = 0;
  for (const e of list) {
    x += e.x - s.x;
    y += e.y - s.y;
  }
  const d = Math.hypot(x, y);
  return d > 1e-6 ? { x: x / d, y: y / d } : { x: s.faceX, y: s.faceY };
}

/** 적을 (ux, uy) 쪽으로 dist 만큼 민다: 순간 이동하지 않고 미끄러지며, 그동안 걷지도 해치지도 않는다. 무거운 적은 덜 밀리고 보스와 고정 개체는 그대로다 */
function knock(state: RunState, e: Enemy, ux: number, uy: number, dist: number): void {
  const d = dist * pushWeight(state, e);
  if (!e.alive || d <= 0) return;
  Object.assign(enemyFx(e), { pushX: ux * d, pushY: uy * d, pushLeft: state.balance.items.pushSec });
}

/** 적이 at 에서 (ux, uy) 쪽 부채꼴 안인가. at 의 반경에 닿은 적은 방향과 상관없이 안으로 친다 */
function inFan(at: { x: number; y: number; radius: number }, e: Enemy, ux: number, uy: number, cos: number): boolean {
  const d = Math.sqrt(distSq(at.x, at.y, e.x, e.y));
  return d <= at.radius + e.radius || ((e.x - at.x) * ux + (e.y - at.y) * uy) / d >= cos;
}

// ─── 막아서기 (18 문서 5절) ────────────────────────────

function setCharge(s: Soldier, n: number): void {
  s.mech!.charge = n;
  const a = abilityState(s, 'mech_guard');
  if (a) a.stacks = n;
}

/**
 * 기갑병이 공격을 받아 냈다: 힘을 하나 모은다. (fromX, fromY) = 공격이 온 자리.
 * 지휘 명령 "내 뒤로"가 동료 대신 받아 낼 때도 이 함수를 부른다. 슈트가 없거나 쓰러졌으면 아무 일도 없다
 */
export function onMechBlock(state: RunState, s: Soldier, fromX: number, fromY: number): void {
  if (!inSuit(s) || s.state !== 'active' || s.hp <= 0) return;
  const m = s.mech!;
  setCharge(s, Math.min(m.chargeMax, m.charge + 1));
  const d = Math.sqrt(distSq(s.x, s.y, fromX, fromY));
  const f = state.mechFx!;
  state.events.push({ type: 'mechBlock', index: s.index, x: s.x, y: s.y, dirX: d > 1e-6 ? (fromX - s.x) / d : f.frontX, dirY: d > 1e-6 ? (fromY - s.y) / d : f.frontY, charge: m.charge, chargeMax: m.chargeMax });
}

/** 피격 한 번 뒤 (squad.ts). 막았든 칸이 닳았든 센다. 맞힌 것이 전해지지 않으므로 몸에 닿은 탄, 없으면 가장 가까운 적 쪽으로 본다 */
export function onMechHit(state: RunState, s: Soldier): void {
  const shot = state.enemyShots.find((p) => p.alive && distSq(p.x, p.y, s.x, s.y) < (p.radius + s.radius) ** 2);
  if (shot) return onMechBlock(state, s, shot.x - shot.vx, shot.y - shot.vy);
  let from: { x: number; y: number } = s; // 둘레에 아무도 없으면(예고 구역 피해) 분대 앞쪽
  let best = Infinity;
  for (const e of near(state, s.x, s.y, state.balance.mech.front.senseRadius)) {
    const d = distSq(s.x, s.y, e.x, e.y);
    if (d < best) [from, best] = [e, d];
  }
  onMechBlock(state, s, from.x, from.y);
}

/** 모은 힘으로 적이 몰린 쪽을 내리친다. 그쪽에 밀 수 있는 적이 모자라면 힘을 쥐고 기다린다. 내리쳤으면 true */
function slam(state: RunState, s: Soldier): boolean {
  const c = state.balance.mech.guard;
  const list = inSight(state, s, c.radius).filter((e) => pushWeight(state, e) > 0);
  const d = toward(s, list);
  const hit = list.filter((e) => inFan(s, e, d.x, d.y, Math.cos(c.halfAngle)));
  if (hit.length < c.triggerCount) return false;
  setCharge(s, 0);
  s.faceX = d.x;
  s.faceY = d.y;
  state.events.push({ type: 'mechSlam', index: s.index, x: s.x, y: s.y, dirX: d.x, dirY: d.y, radius: c.radius, half: c.halfAngle, hits: hit.length });
  for (const e of hit) {
    const r = Math.max(1e-6, Math.sqrt(distSq(s.x, s.y, e.x, e.y)));
    knock(state, e, (e.x - s.x) / r, (e.y - s.y) / r, c.push);
    stunEnemy(state, e, c.stunSec);
  }
  triggerAbility(state, s, 'mech_guard');
  return true;
}

// ─── 돌진 주먹 ─────────────────────────────────────────

/** 지난번에 본 자리부터 지금 자리까지 지나온 길의 적을 치고 옆으로 헤친다 (한 번 돌진에 한 번씩) */
function plow(state: RunState, s: Soldier, d: NonNullable<MechState['dash']>): void {
  const p = state.balance.mech.punch;
  const len = Math.sqrt(distSq(d.x, d.y, s.x, s.y));
  const damage = suitDamage(state, s, p.pathDamage);
  for (const e of near(state, (d.x + s.x) / 2, (d.y + s.y) / 2, (len + p.width) / 2)) {
    if (d.hitIds.includes(e.id)) continue;
    const along = Math.max(0, Math.min(len, (e.x - d.x) * d.dirX + (e.y - d.y) * d.dirY));
    const r = p.width / 2 + e.radius;
    if (distSq(e.x, e.y, d.x + d.dirX * along, d.y + d.dirY * along) > r * r || !sees(state, s, e)) continue;
    d.hitIds.push(e.id);
    damageEnemy(state, e, damage, s.index);
    // 길 한가운데 있던 적은 id 로 옆을 정한다
    const cross = d.dirX * (e.y - d.y) - d.dirY * (e.x - d.x);
    const side = Math.abs(cross) > 1 ? Math.sign(cross) : e.id % 2 === 0 ? 1 : -1;
    knock(state, e, d.dirX * 0.6 - d.dirY * side * 0.8, d.dirY * 0.6 + d.dirX * side * 0.8, p.pathPush);
  }
  d.x = s.x;
  d.y = s.y;
}

function landPunch(state: RunState, s: Soldier, d: NonNullable<MechState['dash']>): void {
  const p = state.balance.mech.punch;
  state.events.push({ type: 'mechPunch', index: s.index, x: s.x, y: s.y, radius: p.radius, x0: d.x0, y0: d.y0, dirX: d.dirX, dirY: d.dirY, width: p.width });
  const damage = suitDamage(state, s, p.damage);
  for (const e of inSight(state, s, p.radius)) {
    damageEnemy(state, e, damage, s.index);
    const r = Math.sqrt(distSq(s.x, s.y, e.x, e.y));
    knock(state, e, r > 1e-6 ? (e.x - s.x) / r : d.dirX, r > 1e-6 ? (e.y - s.y) / r : d.dirY, p.push);
  }
}

// ─── 화염 방사 ─────────────────────────────────────────

/** 벽 너머로 떨어지지 않게 (ux, uy) 쪽으로 dist 만큼 간 자리 */
function ahead(state: RunState, s: Soldier, ux: number, uy: number, dist: number): { x: number; y: number } {
  const at = { x: s.x, y: s.y, radius: 6 };
  shove(state, at, ux * dist, uy * dist);
  return at;
}

/** 불탄 자리: 뿜는 시간을 자리 수로 나눈 가운데마다, 그때 불길이 향한 쪽에 가까운 곳부터 하나씩 남긴다. before = 이 틱 앞의 남은 초 */
function scorch(state: RunState, s: Soldier, m: MechState, before: number): void {
  const c = state.balance.mech.flamer.scorch;
  const sec = durationOf('mech_flamer', 2.6);
  const left = Math.round((m.flameLeft / sec) * c.at.length);
  if (left === Math.round((before / sec) * c.at.length)) return;
  const at = ahead(state, s, m.flameX, m.flameY, c.at[c.at.length - 1 - left]);
  const tick = state.balance.abilityFx.firestorm.tickSec; // 불길은 화력 폭풍과 같은 주기로 태운다 (weapons.ts)
  state.squadFx.fires.push({ x: at.x, y: at.y, radius: c.radius, left: c.sec, tickLeft: tick, damage: suitDamage(state, s, c.dps * tick), owner: s.index, explosive: false });
}

function burn(state: RunState, s: Soldier, m: MechState, dt: number): void {
  const c = state.balance.mech.flamer;
  const before = m.flameLeft;
  m.flameLeft = Math.max(0, before - dt);
  scorch(state, s, m, before);
  m.flameTick -= dt;
  if (m.flameTick > 0) return;
  m.flameTick += c.tickSec;
  const list = inSight(state, s, c.range);
  if (list.length > 0) {
    const d = toward(s, list);
    m.flameX = d.x;
    m.flameY = d.y;
  }
  const damage = suitDamage(state, s, c.dps * c.tickSec);
  const cos = Math.cos(c.halfAngle);
  for (const e of list) if (inFan(s, e, m.flameX, m.flameY, cos)) damageEnemy(state, e, damage, s.index);
}

/** 유탄 표적: 사거리 안에서 적이 가장 모인 자리 (앞쪽 후보 일부만 본다) */
function grenadeTarget(state: RunState, s: Soldier): Enemy | null {
  const g = state.balance.mech.grenade;
  const list = near(state, s.x, s.y, g.range);
  let best: Enemy | null = null;
  let bestCount = g.minCluster - 1;
  for (const c of list.slice(0, 24)) {
    if (distSq(s.x, s.y, c.x, c.y) < g.minDistance * g.minDistance || !sees(state, s, c)) continue;
    let n = 0;
    for (const o of list) if (distSq(c.x, c.y, o.x, o.y) <= g.radius * g.radius) n++;
    if (n > bestCount) {
      bestCount = n;
      best = c;
    }
  }
  return best;
}

/** 유탄 연발: 겨눈 자리, 그 한쪽 옆, 반대쪽 옆 차례로 조금씩 벌려 떨어뜨린다 */
function fireVolley(state: RunState, s: Soldier, m: MechState, dt: number): void {
  const g = state.balance.mech.grenade;
  const v = m.volley!;
  v.timer -= dt;
  if (v.timer > 1e-6) return;
  v.timer += g.gapSec;
  const shot = g.shots - v.left;
  v.left -= 1;
  if (v.left <= 0) m.volley = null;
  const aim = Math.atan2(v.y - s.y, v.x - s.x);
  const off = g.spread * Math.ceil(shot / 2) * (shot % 2 === 0 ? 1 : -1);
  const tx = v.x - Math.sin(aim) * off;
  const ty = v.y + Math.cos(aim) * off;
  const a = Math.atan2(ty - s.y, tx - s.x);
  state.events.push({ type: 'mechGrenade', index: s.index, shot: shot + 1, of: g.shots, x: s.x, y: s.y, tx, ty, radius: g.radius });
  state.projectiles.push({
    x: s.x,
    y: s.y,
    vx: Math.cos(a) * g.speed,
    vy: Math.sin(a) * g.speed,
    radius: 5,
    damage: 0,
    travelLeft: Math.sqrt(distSq(s.x, s.y, tx, ty)),
    alive: true,
    kind: 'grenade',
    tier: s.tier,
    owner: s.index,
    pierceLeft: 0,
    hitIds: [],
    explode: { radius: g.radius, damage: suitDamage(state, s, g.damage) },
    eliteMul: 1,
    counted: false,
  });
}

/** 1칸(칸 규칙이 꺼진 런은 1칸만큼의 HP) 이상 닳았는가 */
function worn(state: RunState, s: Soldier): boolean {
  return s.maxHp - s.hp >= (cellsOn(state) ? 1 : state.balance.hpCells.hpPerCell);
}

/** 수리 안개를 쓸 때인가: 둘레에 1칸 이상 닳은 대원이나 일으킬 수 있는 기갑병이 있다 */
function mistWanted(state: RunState, s: Soldier): boolean {
  const r = state.balance.mech.mist.radius;
  return state.squad.some((o) => distSq(o.x, o.y, s.x, s.y) <= r * r && (canRepair(o) || (o.state === 'active' && worn(state, o))));
}

/** 기뢰: 적이 몰린 쪽에 부채꼴 벽으로 뿌린다 */
function layMines(state: RunState, s: Soldier, f: MechFx): void {
  const c = state.balance.mech.mines;
  const base = Math.atan2(f.frontY, f.frontX);
  for (let i = 0; i < c.count; i++) {
    const a = base + (i - (c.count - 1) / 2) * c.spreadAngle;
    const [dirX, dirY] = [Math.cos(a), Math.sin(a)];
    const at = ahead(state, s, dirX, dirY, c.distance);
    f.mines.push({ id: f.nextId++, x: at.x, y: at.y, dirX, dirY, armLeft: c.armSec, left: c.lifeSec, owner: s.index });
    state.events.push({ type: 'mechMineLaid', index: s.index, x: at.x, y: at.y, dirX, dirY });
  }
}

/** 튀는 전기 줄기: 기갑병에서 시작해 아직 지나지 않은 가장 가까운 적으로 거듭 건너뛴다 (그림용) */
function shockArcs(s: Soldier, hit: readonly Enemy[], c: { count: number; hops: number; jump: number }): number[][] {
  const rest = [...hit];
  const arcs: number[][] = [];
  while (arcs.length < c.count && rest.length > 0) {
    const arc = [s.x, s.y];
    for (let k = 0; k < c.hops && rest.length > 0; k++) {
      const [x, y] = arc.slice(-2);
      let best = 0;
      for (let i = 1; i < rest.length; i++) if (distSq(x, y, rest[i].x, rest[i].y) < distSq(x, y, rest[best].x, rest[best].y)) best = i;
      if (k > 0 && distSq(x, y, rest[best].x, rest[best].y) > c.jump * c.jump) break;
      const [e] = rest.splice(best, 1);
      arc.push(e.x, e.y);
    }
    arcs.push(arc);
  }
  return arcs;
}

function shockwave(state: RunState, s: Soldier): void {
  const c = state.balance.mech.shock;
  const hit = inSight(state, s, c.radius);
  state.events.push({ type: 'mechShock', index: s.index, x: s.x, y: s.y, radius: c.radius, sec: c.stunSec, arcs: shockArcs(s, hit, c.arcs) });
  const damage = suitDamage(state, s, c.damage);
  for (const e of hit) {
    damageEnemy(state, e, damage, s.index);
    stunEnemy(state, e, c.stunSec, true);
  }
}

function updateMines(state: RunState, f: MechFx, dt: number): void {
  const c = state.balance.mech.mines;
  for (const mine of f.mines) {
    mine.left -= dt;
    if (mine.armLeft > 0) {
      mine.armLeft -= dt;
      continue;
    }
    if (near(state, mine.x, mine.y, c.triggerRadius).length === 0) continue;
    mine.left = 0;
    const { x, y, dirX, dirY, owner } = mine;
    state.events.push({ type: 'explosion', x, y, radius: c.radius, cone: { dirX, dirY, length: c.length, half: c.halfAngle } });
    const damage = suitDamage(state, state.squad[owner], c.damage);
    const cos = Math.cos(c.halfAngle);
    for (const e of near(state, x, y, c.length)) if (inFan({ x, y, radius: c.radius }, e, dirX, dirY, cos) && sees(state, mine, e)) damageEnemy(state, e, damage, owner, true);
  }
  f.mines = f.mines.filter((m) => m.left > 0);
}

/** 안개에 닿은 다친 대원을 한 번씩 바로 회복한다 (깔린 뒤에 들어오거나 다쳐도 한 번). 막기는 주지 않는다. 쓰러진 기갑병은 머무는 동안 일으킨다 */
function updateMists(state: RunState, f: MechFx, dt: number): void {
  const c = state.balance.mech.mist;
  for (const z of f.mists) {
    z.left -= dt;
    for (const s of state.squad) {
      if (distSq(z.x, z.y, s.x, s.y) > z.radius * z.radius) continue;
      if (canRepair(s)) advanceRepair(state, s, dt / c.reviveSec);
      else if (s.state === 'active' && worn(state, s) && !z.healed.includes(s.index)) {
        z.healed.push(s.index);
        healCells(state, s, inSuit(s) ? c.suitCells : c.cells);
      }
    }
  }
  f.mists = f.mists.filter((z) => z.left > 0);
}

/** 매 틱 기갑병 능력. 공간 해시를 만든 뒤, 대원 무기 전에 부른다 */
export function updateMechs(state: RunState, dt: number): void {
  const f = state.mechFx;
  if (!f) return;
  const b = state.balance.mech;
  const every = state.balance.abilityFx.checkEveryTicks;
  if (state.tick % every === 0) updateFront(state, f);
  for (const s of state.squad) {
    const m = s.mech;
    if (!m) continue;
    if (s.state !== 'active' || m.lost) {
      m.dash = null;
      m.flameLeft = 0;
      m.volley = null;
      setCharge(s, 0);
      continue;
    }
    if (m.dash) {
      plow(state, s, m.dash);
      if (m.dash.left <= 1e-6) {
        landPunch(state, s, m.dash);
        m.dash = null;
      }
    }
    if (m.flameLeft > 0) burn(state, s, m, dt);
    if (m.volley) fireVolley(state, s, m, dt);
    if (s.carrying >= 0 || m.dash || (state.tick + s.index) % every !== 0) continue; // 동료를 업으면 슈트 무장도 쉰다
    if (m.charge >= m.chargeMax && cooldownReady(s, 'mech_guard') && slam(state, s)) continue; // 밀려나는 무리에 다른 무장을 겹쳐 쓰지 않는다
    if (cooldownReady(s, 'mech_charge_punch')) {
      const list = inSight(state, s, b.punch.triggerRadius);
      if (list.length >= b.punch.triggerCount) {
        const d = toward(s, list);
        m.dash = { dirX: d.x, dirY: d.y, left: b.punch.distance, x0: s.x, y0: s.y, x: s.x, y: s.y, hitIds: [] };
        s.faceX = d.x;
        s.faceY = d.y;
        triggerAbility(state, s, 'mech_charge_punch');
        continue;
      }
    }
    if (cooldownReady(s, 'mech_flamer') && inSight(state, s, b.flamer.triggerRadius).length >= b.flamer.triggerCount) {
      m.flameLeft = durationOf('mech_flamer', 2.6);
      m.flameTick = 0;
      triggerAbility(state, s, 'mech_flamer');
    }
    if (cooldownReady(s, 'mech_grenade')) {
      const t = grenadeTarget(state, s);
      if (t) {
        m.volley = { left: b.grenade.shots, timer: 0, x: t.x, y: t.y };
        triggerAbility(state, s, 'mech_grenade');
      }
    }
    if (cooldownReady(s, 'mech_repair_mist') && mistWanted(state, s)) {
      const duration = durationOf('mech_repair_mist', 5);
      f.mists.push({ x: s.x, y: s.y, radius: b.mist.radius, left: duration, owner: s.index, healed: [] });
      state.events.push({ type: 'mechMist', index: s.index, x: s.x, y: s.y, radius: b.mist.radius, duration });
      triggerAbility(state, s, 'mech_repair_mist');
    }
    if (cooldownReady(s, 'mech_mines') && f.mines.filter((x) => x.owner === s.index).length + b.mines.count <= b.mines.max && near(state, s.x, s.y, b.mines.senseRadius).length >= b.mines.senseCount) {
      layMines(state, s, f);
      triggerAbility(state, s, 'mech_mines');
    }
    if (cooldownReady(s, 'mech_shock') && inSight(state, s, b.shock.triggerRadius).length >= b.shock.triggerCount) {
      shockwave(state, s);
      triggerAbility(state, s, 'mech_shock');
    }
  }
  updateMines(state, f, dt);
  updateMists(state, f, dt);
}

// ─── 쓰러짐: 일으키기와 빼내기 ─────────────────────────

/** 쓰러진 기갑병을 아직 일으킬 수 있는가 */
export function canRepair(s: Soldier): boolean {
  return s.state === 'downed' && inSuit(s) && s.mech!.repairsLeft > 0;
}

/** 쓰러진 기갑병을 바로 일으킨다 (구급 키트). 일으켰으면 true */
export function repairMech(state: RunState, s: Soldier): boolean {
  if (!canRepair(s)) return false;
  const m = s.mech!;
  m.repairsLeft -= 1;
  m.repair = 0;
  m.hatch = 0;
  reviveSoldier(state, s, s.maxHp * state.balance.mech.down.reviveFrac);
  state.events.push({ type: 'mechRepaired', index: s.index, x: s.x, y: s.y });
  return true;
}

function advanceRepair(state: RunState, s: Soldier, amount: number): void {
  s.mech!.repair += amount * (hasAbility(s, 'mech_trace_engineer') ? state.balance.mech.trace.engineerRepairMul : 1);
  if (s.mech!.repair >= 1) repairMech(state, s);
}

/** 분대에 이 기갑병을 일으킬 수단이 남아 있는가: 의무병, 구급 키트, 다른 기갑병의 수리 안개 */
export function repairMeans(state: RunState, d: Soldier): boolean {
  if (!canRepair(d)) return false;
  return state.squad.some((s) => s.state === 'active' && ((s.classId === 'support' && !s.mech) || s.itemCooldowns.medkit !== undefined || (inSuit(s) && hasAbility(s, 'mech_repair_mist'))));
}

/** 대원만 빼낸다: 슈트를 잃고, 빼낸 대원이 바로 업는다 */
function eject(state: RunState, d: Soldier, by: Soldier): void {
  const m = d.mech!;
  m.lost = true;
  m.hatch = 1;
  d.radius = state.balance.squad.soldierRadius;
  d.maxHp = cellsOn(state) ? bodyCells(state, m.pilotHp) : m.pilotHp;
  d.abilityStates = [];
  d.abilities = [];
  state.events.push({ type: 'mechEjected', index: d.index, by: by.index, x: d.x, y: d.y });
  by.carrying = d.index;
  d.carriedBy = by.index;
  d.state = 'carried';
  state.events.push({ type: 'soldierPickedUp', index: d.index, by: by.index });
}

/** 쓰러진 기갑병에게 손이 닿은 대원: 일으킬 의무병과, 사람만 빼낼 가장 가까운 빈손 대원 */
function rescuers(state: RunState, d: Soldier): { medic: Soldier | null; helper: Soldier | null } {
  let medic: Soldier | null = null;
  let helper: Soldier | null = null;
  let helperSq = Infinity;
  const reach = state.balance.squad.stabilizeReach + d.radius - state.balance.squad.soldierRadius; // 몸집이 큰 만큼 멀리서도 손이 닿는다
  for (const s of state.squad) {
    if (s.state !== 'active') continue;
    const dd = distSq(s.x, s.y, d.x, d.y);
    if (!medic && s.classId === 'support' && !s.mech && dd <= reach * reach) medic = s;
    const touch = s.radius + d.radius + state.balance.mech.down.reach;
    if (s.carrying < 0 && dd <= touch * touch && dd < helperSq) {
      helper = s;
      helperSq = dd;
    }
  }
  return { medic, helper };
}

/** 이 대원이 지금 쓰러진 기갑병을 일으키거나 빼내고 있으면 끝날 때까지 남은 시간(초), 아니면 0. 수송기는 그동안 이 대원을 태우지 않는다 (dropship.ts) */
export function rescueLeft(state: RunState, s: Soldier): number {
  const c = state.balance.mech.down;
  let left = 0;
  for (const d of state.squad) {
    if (d.state !== 'downed' || !inSuit(d)) continue;
    const { medic, helper } = rescuers(state, d);
    if (medic && canRepair(d)) {
      if (medic === s) left = Math.max(left, (1 - d.mech!.repair) * c.repairSec);
    } else if (helper === s) left = Math.max(left, (1 - d.mech!.hatch) * c.hatchSec);
  }
  return left;
}

/**
 * 쓰러진 기갑병 한 명의 한 틱 (squad.ts updateSquadStatus 가 업기 대신 부른다). 슈트를 입은 기갑병이 아니면 false.
 * 의무병이 곁에 있으면 일으키기, 아니면 (수송기를 불렀거나 일으킬 수단이 없을 때) 빼내기. 곁에 아무도 없으면 빼내던 진행만 되돌아간다.
 * 일으키던 진행은 남아서 의무병이 돌아오면 이어 가고(수리 안개로 모은 몫도 같다), 의무병의 손이 한 번도 닿지 않았으면 출혈이 흐른다
 */
export function updateDownedMech(state: RunState, d: Soldier, dt: number): boolean {
  if (!inSuit(d)) return false;
  const m = d.mech!;
  const c = state.balance.mech.down;
  const { medic, helper } = rescuers(state, d);
  if (medic && !d.stabilized) {
    d.stabilized = true;
    state.events.push({ type: 'soldierStabilized', index: d.index });
  }
  if (medic && canRepair(d)) {
    m.hatch = 0;
    advanceRepair(state, d, dt / c.repairSec);
    return true;
  }
  if (helper && (state.dropship !== null || !repairMeans(state, d))) {
    m.hatch += dt / c.hatchSec;
    if (m.hatch >= 1) eject(state, d, helper);
    return true;
  }
  m.hatch = Math.max(0, m.hatch - dt / c.hatchSec);
  if (d.stabilized || helper) return true; // 곁에 대원이 있으면 출혈을 막아 준다
  d.bleed = Math.max(0, d.bleed - dt * shiftBleedMul(state));
  if (d.bleed <= 0) {
    d.state = 'dead';
    state.events.push({ type: 'soldierKilled', index: d.index, x: d.x, y: d.y });
  }
  return true;
}

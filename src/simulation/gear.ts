// 들고만 있어도 도는 소형 장비와 바닥에 놓는 장비 (결정 101, 분대 설계 12.4). 수치는 balance.ts 의 gear.
// - 개인 보호막: 한 번을 통째로 막고 다시 찬다
// - 독 저항 내피·충격 흡수 갑판: 근접 공격을 덜 받는다. 체력 칸 규칙에서는 칸이 닳을 근접 공격을 몇 번에 한 번 막는다.
//   칸 규칙의 막기(SoldierCells.guard)에는 더하지 않는다: 마지막 1칸의 막기가 0.95 라 조금만 더해도 무리에게 죽지 않게 된다
// - 호흡 보호구: 숨 고르기가 빠르다
// - 수리 드론: 곁의 다친 대원을 천천히 고친다
// - 정신 차폐 장치: 정신 교란이 짧고 정신 파동이 약하다
// - 위장 감지기(훑기), 번식 억제제(약제 구름), 전개 장갑판(엄폐판): items.ts 가 여기 함수를 불러 쓴다
// 난수를 쓰지 않는다. 이 장비를 든 대원에게만 Soldier.gear 가 있다.
import { distSq } from '../core/math';
import type { Balance } from '../content/balance';
import { enemyFx } from './abilities';
import { isAirborne } from './gliders';
import type { Enemy, RunState, Soldier } from './state';
import { cellsOn, healCells, healSoldier, pushAway } from './healthCells';
import { shove } from './walls';

/** 맞는 피해의 종류 (장비가 가려 막는다). melee = 몸으로 부딪침, pulse = 정신 파동 */
export type HitSource = 'melee' | 'pulse';

export interface SoldierGear {
  /** 개인 보호막이 다시 찰 때까지(초). 0 이면 준비됐다. 없으면 이 장비가 없다 */
  shieldLeft?: number;
  /** 근접 공격을 막는 장비와, 칸 규칙에서 쌓인 양(1이 되면 한 번을 막는다) */
  brace?: { itemId: 'toxin_liner' | 'impact_plate'; charge: number };
  /** 호흡 보호구: 맞지 않은 시간(초). 칸 규칙이 꺼진 런에서만 센다 */
  breath?: number;
  /** 수리 드론: 다음 수리까지, 수리 빛이 보이는 남은 시간, 고친 대원 index */
  drone?: { left: number; beamLeft: number; target: number };
  /** 정신 차폐 장치 */
  mind?: true;
}

/** 전개 장갑판: 적 탄과 무리를 막는 판. (ux, uy) = 판의 긴 쪽 방향 */
export interface Plate {
  x: number;
  y: number;
  ux: number;
  uy: number;
  left: number;
  /** 막은 순간의 번쩍임(초, 표시용) */
  flash: number;
  /** 판의 길이 (없으면 balance.gear.plate.length) */
  length?: number;
  /** 그림: 없음 = 전개 장갑판, shield = 들고 다니는 방탄판, wall = 기술병의 방벽 */
  look?: 'shield' | 'wall';
  /** 대원 index(-1 = 분대 한가운데)를 따라다닌다 (classActs.ts carryPlates) */
  carry?: { index: number; angle: number; dist: number };
}

/** 번식 억제제 구름 */
export interface BroodMist {
  x: number;
  y: number;
  radius: number;
  left: number;
}

export type GearEvent =
  /** 장비가 한 번을 막았다 */
  | { type: 'gearBlocked'; index: number; itemId: string; x: number; y: number }
  /** 개인 보호막이 다시 찼다 */
  | { type: 'gearReady'; index: number; itemId: string; x: number; y: number }
  /** 위장 감지기로 훑었다. targets = 걸린 적 수 */
  | { type: 'scanPulse'; x: number; y: number; radius: number; targets: number }
  | { type: 'mistDeployed'; x: number; y: number; radius: number }
  | { type: 'plateDeployed'; x: number; y: number }
  /** 돌파체·보스가 판을 부쉈다 */
  | { type: 'plateBroken'; x: number; y: number };

/** 든 장비 → 상태. 해당하는 장비가 없으면 undefined */
export function createGear(b: Balance, items: readonly string[]): SoldierGear | undefined {
  const g: SoldierGear = {};
  if (items.includes('personal_shield')) g.shieldLeft = 0;
  // 둘 다 들면(테스트 모드) 더 센 충격 흡수 갑판만 듣는다
  const brace = items.includes('impact_plate') ? 'impact_plate' : items.includes('toxin_liner') ? 'toxin_liner' : null;
  if (brace) g.brace = { itemId: brace, charge: Math.max(0, 1 - 2 / b.gear.brace[brace].every) }; // 두 번째 공격부터 막는다
  if (items.includes('rebreather')) g.breath = 0;
  if (items.includes('repair_drone')) g.drone = { left: b.gear.drone.interval / 2, beamLeft: 0, target: -1 };
  if (items.includes('mind_shield')) g.mind = true;
  return Object.keys(g).length > 0 ? g : undefined;
}

// ─── 맞을 때 ───

function blocked(state: RunState, s: Soldier, itemId: string, pushMul: number): true {
  state.events.push({ type: 'gearBlocked', index: s.index, itemId, x: s.x, y: s.y });
  pushAway(state, s, pushMul);
  return true;
}

/** 개인 보호막이 이 한 번을 막는가. 막으면 다시 차기 시작한다 */
export function gearShieldBlocks(state: RunState, s: Soldier): boolean {
  const g = s.gear;
  if (g?.shieldLeft !== 0) return false;
  g.shieldLeft = state.balance.gear.shieldSec;
  return blocked(state, s, 'personal_shield', 1);
}

/** 칸 규칙: 칸이 닳을 근접 공격을 몇 번에 한 번 막는다 */
export function gearBraceBlocks(state: RunState, s: Soldier, source?: HitSource): boolean {
  const br = s.gear?.brace;
  if (!br || source !== 'melee') return false;
  const cfg = state.balance.gear.brace[br.itemId];
  br.charge += 1 / cfg.every;
  if (br.charge < 1 - 1e-9) return false;
  br.charge = Math.max(0, br.charge - 1);
  return blocked(state, s, br.itemId, cfg.pushMul);
}

/** 체력 수치 규칙의 피해 배율 */
export function gearDamageMul(state: RunState, s: Soldier, source?: HitSource): number {
  const g = s.gear;
  if (!g) return 1;
  if (source === 'melee' && g.brace) return 1 - state.balance.gear.brace[g.brace.itemId].cut;
  if (source === 'pulse' && g.mind) return state.balance.gear.mind.pulseMul;
  return 1;
}

/** 정신 차폐 장치: 정신 파동이 큰 공격(2칸)이 아니게 된다 */
export function gearSoftens(s: Soldier, source?: HitSource): boolean {
  return source === 'pulse' && s.gear?.mind === true;
}

/** 정신 교란 시간 배율 (controllers.ts) */
export function gearMindMul(state: RunState, s: Soldier): number {
  return s.gear?.mind ? state.balance.gear.mind.timeMul : 1;
}

/** 숨 고르기: 걸리는 시간 배율과 더 채우는 칸 (healthCells.ts updateCells) */
export function gearBreath(state: RunState, s: Soldier): { mul: number; extra: number } {
  const r = state.balance.gear.rebreather;
  return s.gear?.breath !== undefined ? { mul: r.calmMul, extra: r.extraCells } : { mul: 1, extra: 0 };
}

/** 피해를 입었다 (체력 수치 규칙): 호흡 보호구가 처음부터 다시 센다 */
export function onGearHurt(s: Soldier): void {
  if (s.gear?.breath !== undefined) s.gear.breath = 0;
}

// ─── 작전 중 쓰는 장비 ───

/** 위장 감지기에 걸릴 적 */
function scannable(state: RunState, s: Soldier, e: Enemy): boolean {
  const r = state.balance.gear.scan.radius + e.radius;
  return e.alive && !e.suppressed && distSq(s.x, s.y, e.x, e.y) <= r * r;
}

export function canScan(state: RunState, s: Soldier): boolean {
  return state.enemies.some((e) => scannable(state, s, e));
}

/** 위장 감지기: 둘레의 적을 벽 너머까지 표시한다. 표시된 적은 분대에게 피해를 더 받는다 */
export function scanAround(state: RunState, s: Soldier): void {
  const c = state.balance.gear.scan;
  let n = 0;
  for (const e of state.enemies) {
    if (!scannable(state, s, e)) continue;
    enemyFx(e).scanLeft = c.sec;
    n++;
  }
  state.events.push({ type: 'scanPulse', x: s.x, y: s.y, radius: c.radius, targets: n });
}

export function deployMist(state: RunState, x: number, y: number): void {
  const c = state.balance.gear.mist;
  (state.squadFx.mists ??= []).push({ x, y, radius: c.radius, left: c.sec });
  state.events.push({ type: 'mistDeployed', x, y, radius: c.radius });
}

/** 억제제 구름 안인가: 시민이 감염되지 않고, 숙주가 터지지 않고, 모체가 번식하지 못한다 */
export function inMist(state: RunState, p: { x: number; y: number; radius?: number }): boolean {
  for (const z of state.squadFx.mists ?? []) if (distSq(z.x, z.y, p.x, p.y) <= (z.radius + (p.radius ?? 0)) ** 2) return true;
  return false;
}

/** 자동으로 뿌릴 자리: 투척 거리 안의 숙주 > 번식체·모체. 없으면 null (items.ts 가 밀집한 곳을 고른다) */
export function broodTarget(state: RunState, s: Soldier): Enemy | null {
  const r = state.balance.grenade.range;
  let best: Enemy | null = null;
  let bestScore = Infinity;
  for (const e of state.enemies) {
    if (!e.alive || e.suppressed || (e.role !== 'host' && e.role !== 'infector' && e.role !== 'brood_mother')) continue;
    const d = distSq(s.x, s.y, e.x, e.y);
    if (d > r * r) continue;
    const score = d + (e.role === 'host' ? 0 : r * r);
    if (score >= bestScore) continue;
    bestScore = score;
    best = e;
  }
  return best;
}

/** 전개 장갑판: 던진 사람이 보는 쪽을 가로막게 세운다 */
export function deployPlate(state: RunState, s: Soldier, x: number, y: number): void {
  let dx = x - s.x;
  let dy = y - s.y;
  const d = Math.hypot(dx, dy);
  if (d < 1e-6) {
    dx = s.faceX;
    dy = s.faceY;
  } else {
    dx /= d;
    dy /= d;
  }
  (state.squadFx.plates ??= []).push({ x, y, ux: -dy, uy: dx, left: state.balance.gear.plate.sec, flash: 0 });
  state.events.push({ type: 'plateDeployed', x, y });
}

/** 적 탄이 판에 막혔는가 (탄이 조금씩 나아갈 때마다 부른다) */
export function plateStopsShot(state: RunState, x: number, y: number, r: number): boolean {
  const c = state.balance.gear.plate;
  for (const p of state.squadFx.plates ?? []) {
    const dx = x - p.x;
    const dy = y - p.y;
    if (Math.abs(dx * p.ux + dy * p.uy) > (p.length ?? c.length) / 2 + r || Math.abs(dy * p.ux - dx * p.uy) > c.width / 2 + r) continue;
    p.flash = 0.15;
    state.events.push({ type: 'coverHit', x, y });
    return true;
  }
  return false;
}

/** 판이 막는 적인가. 보스와 돌파체는 부수고, 공중의 적은 넘어간다 */
function breaksPlate(e: Enemy): boolean {
  return e.kind === 'boss' || e.breach !== undefined;
}

/** 적 이동 뒤: 판에 닿은 무리를 판 밖으로 밀고 가까운 끝으로 흘려보낸다 */
function holdAtPlates(state: RunState, dt: number): void {
  const plates = state.squadFx.plates;
  if (!plates || plates.length === 0) return;
  const c = state.balance.gear.plate;
  for (const p of plates) {
    p.left -= dt;
    p.flash = Math.max(0, p.flash - dt);
    for (const e of state.enemies) {
      if (!e.alive || e.suppressed || e.fixed || e.drone || isAirborne(e)) continue;
      const dx = e.x - p.x;
      const dy = e.y - p.y;
      const along = dx * p.ux + dy * p.uy;
      const across = dy * p.ux - dx * p.uy;
      const deep = c.width / 2 + e.radius - Math.abs(across);
      if (deep <= 0 || Math.abs(along) > (p.length ?? c.length) / 2 + e.radius) continue;
      if (breaksPlate(e)) {
        p.left = 0;
        state.events.push({ type: 'plateBroken', x: p.x, y: p.y });
        break;
      }
      const side = across >= 0 ? 1 : -1;
      const slip = (along >= 0 ? 1 : -1) * e.speed * c.slip * dt;
      shove(state, e, -p.uy * side * deep + p.ux * slip, p.ux * side * deep + p.uy * slip);
    }
  }
  state.squadFx.plates = plates.filter((p) => p.left > 1e-9);
}

/** 구름 안의 적은 느려진다 (crowdControl.ts controlSpeedMul 이 mistLeft 를 읽는다) */
function soakInMist(state: RunState, dt: number): void {
  const mists = state.squadFx.mists;
  if (!mists || mists.length === 0) return;
  for (const z of mists) z.left -= dt;
  state.squadFx.mists = mists.filter((z) => z.left > 1e-9);
  if (state.squadFx.mists.length === 0) return;
  for (const e of state.enemies) if (e.alive && inMist(state, e)) enemyFx(e).mistLeft = 0.1;
}

/** 적이 움직인 뒤에 부른다: 판과 구름 */
export function updateGearField(state: RunState, dt: number): void {
  holdAtPlates(state, dt);
  soakInMist(state, dt);
}

// ─── 매 틱 ───

function flyDrone(state: RunState, s: Soldier, dt: number): void {
  const d = s.gear!.drone!;
  const c = state.balance.gear.drone;
  d.beamLeft = Math.max(0, d.beamLeft - dt);
  d.left = Math.max(0, d.left - dt);
  if (d.left > 0) return;
  // 칸 규칙에서는 의무병의 치료와 쉬는 시간을 함께 센다: 드론과 의무병을 겹쳐도 한 대원이 계속 치료받지 못한다
  let best: Soldier | null = null;
  for (const o of state.squad) {
    if (o.state !== 'active' || o.hp >= o.maxHp || distSq(s.x, s.y, o.x, o.y) > c.radius * c.radius) continue;
    if (o.cells && (o.cells.careRest > 0 || o.cells.calm < state.balance.hpCells.medic.calmSec)) continue;
    if (!best || o.hp / o.maxHp < best.hp / best.maxHp) best = o;
  }
  if (!best) return;
  if (cellsOn(state) && best.cells) {
    healCells(state, best, 1);
    best.cells.careRest = state.balance.hpCells.medic.restSec;
  } else healSoldier(state, best, c.hp);
  d.left = c.interval;
  d.beamLeft = c.beamSec;
  d.target = best.index;
  state.events.push({ type: 'squadHeal', index: best.index, x: best.x, y: best.y, radius: best.radius * 2 });
}

/** 매 틱 (updateCells 뒤): 보호막 재충전, 호흡 보호구(수치 규칙), 수리 드론 */
export function updateGear(state: RunState, dt: number): void {
  for (const s of state.squad) {
    const g = s.gear;
    if (!g) continue;
    if (g.shieldLeft) {
      g.shieldLeft = g.shieldLeft - dt < 1e-6 ? 0 : g.shieldLeft - dt;
      if (g.shieldLeft === 0 && s.state === 'active') state.events.push({ type: 'gearReady', index: s.index, itemId: 'personal_shield', x: s.x, y: s.y });
    }
    if (s.state !== 'active') continue;
    if (g.breath !== undefined && !cellsOn(state)) {
      const r = state.balance.gear.rebreather;
      g.breath += dt;
      if (g.breath >= r.hpCalmSec) {
        g.breath = 0;
        if (s.hp < s.maxHp * r.hpUpTo) healSoldier(state, s, Math.min(r.hp, s.maxHp * r.hpUpTo - s.hp));
      }
    }
    if (g.drone) flyDrone(state, s, dt);
  }
}

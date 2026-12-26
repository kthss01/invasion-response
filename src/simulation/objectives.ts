// 작전 목표(생존·회수·포획·구조·파괴·확산 저지·호송)와 무전 일정. 챕터 데이터(content/chapters.ts)를 런 상태로 옮기고 매 틱 진행한다.
// 목표 배치는 전투용 RNG(state.rng)와 분리된 목표 전용 시드 RNG를 쓴다. 그래야 목표가 생겨도
// 적 생성 순서가 흔들리지 않고, 챕터 1(목표 배치 없음)은 현행 v0.1과 같은 난수열을 유지한다.
import type { Balance, EnemyKind } from '../content/balance';
import { assertNever, type CaptureObjectiveDef, type ChapterDef, type DestroyObjectiveDef, type ObjectiveLoot, type RecoverObjectiveDef, type RescueObjectiveDef } from '../content/chapters';
import { distSq } from '../core/math';
import { Rng } from '../core/rng';
import { countNormalAlive, createEnemy } from './enemies';
import { hordeBatch, weakenCrowd } from './horde';
import type { Enemy, RunState } from './state';
import { callDropship } from './dropship';
import { updateStructureSpawns } from './chapterThreats';
import { nearestActiveSoldier, squadSpeed } from './squad';
import { anyActiveWithin } from './holdPoint';
import { createEscortState, escortGoal, updateEscort, type EscortObjectiveState, type ObstacleSource } from './escort';
import { covertAchieved, createCovertState, updateCovert, type CovertObjectiveState } from './covert';
import type { DefensePlan } from '../arena/plan';
import { createDefendState, updateDefend, type DefendObjectiveState } from './defend';
import { createDefuseState, updateDefuse, type DefuseObjectiveState } from './defuse';
import { createRaidState, updateRaid, type RaidObjectiveState } from './raid';
import type { InteriorLayout } from '../interior/layout';
import { along, outsideHull, type WreckSite } from '../terrain/wreck';

export interface Debris {
  x: number;
  y: number;
  collected: boolean;
}

export interface SurviveObjectiveState {
  kind: 'survive';
}

export interface RecoverObjectiveState {
  kind: 'recover';
  def: RecoverObjectiveDef;
  debris: Debris[];
  collected: number;
  need: number; // 수송기를 부르는 데 필요한 잔해 수. 넘겨 주운 것은 추가 조각이다
  extraction: { x: number; y: number; radius: number };
  extractionOpenTick: number; // 수송기 도착 틱 (이 틱 전에는 필요한 잔해를 다 모아도 열리지 않음)
  extractionOpen: boolean; // 필요한 만큼 줍고 도착 틱이 지나면 열린다
  extracted: boolean; // 승리 조건 충족
}

export interface CaptureObjectiveState {
  kind: 'capture';
  def: CaptureObjectiveDef;
  spawnTick: number;
  target: Enemy | null; // 등장 전에는 null
  suppressed: boolean;
  holdTicks: number; // 반경 안에 머문 누적 틱
  holdTicksRequired: number;
  captured: boolean; // 승리 조건 충족
}

/** 구조 목표의 시민. 대원이 다가가면 following 이 되어 분대를 따라온다 */
export interface Civilian {
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  /** boarded = 수송기에 탐 (일반 구조 작전) */
  state: 'waiting' | 'following' | 'dead' | 'boarded';
  /** 접촉 피해 뒤 무적 남은 시간(초) */
  invuln: number;
  /** 따라올 때 분대 뒤 자리 번호 */
  slot: number;
  /** 숨은 곳에서 꺼내는 진행 틱 (def.freeTime 이 있을 때) */
  freeTicks: number;
}

export interface RescueObjectiveState {
  kind: 'rescue';
  def: RescueObjectiveDef;
  civilians: Civilian[];
  /** 따라오는(살아 있는) 시민 수 */
  following: number;
  /** 수송기에 탄 시민 번호 (탄 순서, def.evac 일 때) */
  boarded: number[];
  /** 한 번이라도 목표 조건(따라오는 인원 + 보스)을 채웠는가 — 수송기 호출 */
  achieved: boolean;
  /** 구조 불가(살아 있는 시민 < required)로 자동 철수했는가 */
  failed: boolean;
}

export interface DestroyObjectiveState {
  kind: 'destroy';
  def: DestroyObjectiveDef;
  /** 구조물 자리 (목표 RNG 로 정한다). 첫 틱에 구조물을 세운다 */
  sites: { x: number; y: number }[];
  structures: Enemy[];
  destroyed: number;
}

/** 목표별 런 상태. ObjectiveDef 와 같은 kind 로 구분하는 판별 유니온이다(추가 절차는 chapters.ts 의 ObjectiveDef 주석). */
export type ObjectiveState = SurviveObjectiveState | RecoverObjectiveState | CaptureObjectiveState | RescueObjectiveState | DestroyObjectiveState | DefuseObjectiveState | EscortObjectiveState | CovertObjectiveState | DefendObjectiveState | RaidObjectiveState;

/** 무전 진행 상태. log 는 지금까지 송신된 무전(UI 연결 시 사용) */
export interface RadioState {
  next: number; // 다음에 보낼 chapter.radio 인덱스
  log: { tick: number; text: string }[];
}

/** 목표 전용 RNG 시드. 전투 RNG 와 다른 난수열을 쓰기 위해 시드를 섞는다. */
const OBJECTIVE_SEED_SALT = 0x9e3779b9;

function toTicks(balance: Balance, seconds: number): number {
  return Math.round(seconds / balance.run.fixedDt);
}

function polar(rng: Rng, min: number, max: number): { x: number; y: number } {
  const angle = rng.range(0, Math.PI * 2);
  const dist = rng.range(min, max);
  return { x: Math.cos(angle) * dist, y: Math.sin(angle) * dist };
}

/** 조각과 부서진 선체 사이의 빈틈: 주우러 설 자리가 남는다 */
const HULL_CLEAR = 34;

/** 떨어진 비행체를 따라 놓는 i 번째 조각 (19 문서 12절). 추락 현장은 선체 크기를 따르고, 잔해 지대는 거리 [min, max] 안에서 띠 위에 놓는다 */
function wreckPiece(rng: Rng, w: WreckSite, i: number, min: number, max: number): { x: number; y: number } {
  const wide = rng.range(-1, 1);
  if (w.kind === 'debris') {
    const s = rng.range(min, max);
    const d = wide * 260;
    return along(w, (i % 2 ? -1 : 1) * Math.sqrt(s * s - d * d), d);
  }
  if (i < 2) return along(w, wide * w.a * 0.5, (i ? -1 : 1) * (w.b + rng.range(80, 140))); // 선체 양옆
  if (i === 2) return along(w, w.a + rng.range(500, 900), wide * w.b); // 튕겨 나간 앞쪽
  return along(w, -w.a - rng.range(i % 2 ? 700 : 1150, i % 2 ? 1050 : 1500), wide * 200); // 자국을 따라 뒤쪽
}

/** 일반 구조 작전의 i 번째 시민 자리: 거리는 가까운 쪽부터 한 칸씩, 방향은 둘레를 나눠 흩는다 */
function scattered(rng: Rng, base: number, i: number, o: RescueObjectiveDef): { x: number; y: number } {
  const dist = o.distMin + ((o.distMax - o.distMin) * (i + rng.next())) / o.civilians;
  const angle = base + ((i + rng.range(-0.3, 0.3)) * Math.PI * 2) / o.civilians;
  return { x: Math.cos(angle) * dist, y: Math.sin(angle) * dist };
}

export function createObjectiveRng(seed: number): Rng {
  return new Rng((seed ^ OBJECTIVE_SEED_SALT) >>> 0);
}

/** 챕터의 목표 정의로 초기 목표 상태를 만든다. 회수 목표의 잔해·후송 지점은 여기서 배치한다. */
export function createObjectiveState(chapter: ChapterDef, balance: Balance, rng: Rng, obstacles?: ObstacleSource, defense?: DefensePlan, interior: InteriorLayout | null = null, wreck: WreckSite | null = null): ObjectiveState {
  const o = chapter.objective;
  switch (o.kind) {
    case 'survive':
      return { kind: 'survive' };
    case 'recover': {
      const debris: Debris[] = [];
      const need = o.required ?? o.debrisCount;
      for (let i = 0; i < o.debrisCount; i++) {
        const [min, max] = (i >= need && o.extraDist) || [o.debrisDistMin, o.debrisDistMax];
        const p = (wreck && o.scatter && wreckPiece(rng, wreck, i, min, max)) || polar(rng, min, max);
        if (wreck) outsideHull(wreck, p, HULL_CLEAR);
        debris.push({ x: p.x, y: p.y, collected: false });
      }
      const ex = wreck?.kind === 'crash' && o.scatter ? along(wreck, wreck.a + rng.range(o.extractionDistMin, o.extractionDistMax), rng.range(-1, 1) * wreck.b) : polar(rng, o.extractionDistMin, o.extractionDistMax);
      if (wreck) outsideHull(wreck, ex, o.extractionRadius + 30);
      return {
        kind: 'recover',
        def: o,
        debris,
        collected: 0,
        need,
        extraction: { x: ex.x, y: ex.y, radius: o.extractionRadius },
        extractionOpenTick: toTicks(balance, o.extractionOpenTime ?? 0),
        extractionOpen: false,
        extracted: false,
      };
    }
    case 'capture':
      return {
        kind: 'capture',
        def: o,
        spawnTick: toTicks(balance, o.spawnTime),
        target: null,
        suppressed: false,
        holdTicks: 0,
        holdTicksRequired: Math.max(1, toTicks(balance, o.holdTime)),
        captured: false,
      };
    case 'rescue': {
      const civilians: Civilian[] = [];
      const base = o.evac ? rng.range(0, Math.PI * 2) : 0;
      for (let i = 0; i < o.civilians; i++) {
        const p = o.evac ? scattered(rng, base, i, o) : polar(rng, o.distMin, o.distMax);
        civilians.push({ x: p.x, y: p.y, hp: o.hp, maxHp: o.hp, state: 'waiting', invuln: 0, slot: 0, freeTicks: 0 });
      }
      return { kind: 'rescue', def: o, civilians, following: 0, boarded: [], achieved: false, failed: false };
    }
    case 'destroy': {
      const sites: { x: number; y: number }[] = [];
      for (let i = 0; i < o.structures; i++) sites.push(polar(rng, o.distMin, o.distMax));
      return { kind: 'destroy', def: o, sites, structures: [], destroyed: 0 };
    }
    case 'defuse':
      return createDefuseState(o, (sec) => toTicks(balance, sec), rng);
    case 'escort':
      return createEscortState(o, (sec) => toTicks(balance, sec), rng, obstacles, balance.spawn.threatDamageMul);
    case 'covert':
      return createCovertState(o, (sec) => toTicks(balance, sec), rng);
    case 'defend':
      return createDefendState(o, defense, (sec) => toTicks(balance, sec), balance.spawn.threatDamageMul);
    case 'raid':
      return createRaidState(o, (sec) => toTicks(balance, sec), interior);
    default:
      return assertNever(o);
  }
}

/** 파괴 목표 구조물 세우기 (첫 틱). HP 는 미션 HP 배율을 따른다 */
function placeStructures(state: RunState, obj: DestroyObjectiveState): void {
  const c = state.balance.structure;
  const hp = Math.round((obj.def.structureHp ?? c.hp) * (1 + (state.balance.spawn.objectiveHpMul - 1) * (obj.def.hpShare ?? 1)));
  for (const p of obj.sites) {
    const e = createEnemy(state, 'brute', p.x, p.y);
    e.role = 'outpost_spire';
    e.fixed = true;
    e.hp = e.maxHp = hp;
    e.speed = 0;
    e.contactDamage = 0;
    e.radius = c.radius;
    e.xp = 0;
    obj.structures.push(e);
  }
}

/** 정해진 시각이 된 무전을 송신한다. 같은 틱에 여러 개면 정의 순서대로 보낸다. */
export function updateRadio(state: RunState): void {
  const list = state.chapter.radio;
  const radio = state.radio;
  while (radio.next < list.length && state.tick >= toTicks(state.balance, list[radio.next].time)) {
    const msg = list[radio.next];
    radio.next += 1;
    radio.log.push({ tick: state.tick, text: msg.text });
    state.events.push({ type: 'radio', text: msg.text });
  }
}

/** 포획 목표의 엘리트 등장. 보스 생성 직후에 호출한다. */
export function updateObjectiveSpawn(state: RunState): void {
  const obj = state.objective;
  if (obj.kind === 'destroy') {
    if (obj.structures.length === 0) placeStructures(state, obj);
    else if (!state.sandbox?.spawnPaused) updateStructureSpawns(state, obj.structures, obj.def.spawnKind);
    return;
  }
  if (obj.kind !== 'capture' || obj.target || state.tick < obj.spawnTick) return;
  const d = obj.def;
  const w = state.balance.world;
  const off = polar(state.objectiveRng, w.spawnDistanceMin, w.spawnDistanceMax);
  const e = createEnemy(state, d.baseKind, state.player.x + off.x, state.player.y + off.y);
  // 미션 HP 배율(난이도·위협도)을 포획 목표에도 건다. 제압 기준도 같은 비율로
  const hpMul = state.balance.spawn.objectiveHpMul;
  e.hp = e.maxHp = Math.round(d.hp * hpMul);
  e.speed = d.speed;
  e.contactDamage = d.contactDamage;
  e.radius = d.radius;
  e.xp = 0;
  e.captureHp = Math.round(d.suppressHp * hpMul);
  const sh = d.shield;
  e.elite = {
    shield: Math.round((sh?.max ?? 0) * hpMul),
    shieldMax: Math.round((sh?.max ?? 0) * hpMul),
    regenDelay: sh?.regenDelay ?? 0,
    regenRate: sh?.regenRate ?? 0,
    sinceHit: 0,
  };
  obj.target = e;
  state.events.push({ type: 'eliteSpawned', x: e.x, y: e.y });
}

/**
 * 목표 진행. XP 수거 뒤, 승패 판정 전에 호출한다.
 * 반경 판정은 모두 "거리 ≤ 반경"(경계 포함)이다. 잔해 회수와 확보는 활동 중인 대원 누구든 한다.
 * 탈출(수송기 탑승)은 dropship.ts 가 대원별로 판정한다.
 */
export function updateObjective(state: RunState): void {
  const obj = state.objective;
  if (obj.kind === 'recover') {
    const r = obj.def.pickupRadius;
    for (const d of obj.debris) {
      if (d.collected || !anyActiveWithin(state, d.x, d.y, r)) continue;
      d.collected = true;
      obj.collected += 1;
      const extra = obj.collected > obj.need ? obj.def.extra : undefined;
      const bonus = obj.collected === obj.debris.length ? obj.def.allBonus : undefined;
      state.events.push({ type: 'debrisCollected', x: d.x, y: d.y, remaining: Math.max(0, obj.need - obj.collected), ...(extra && { extra }), ...(bonus && { bonus }) });
      if (extra) secureObjectiveLoot(state, extra, d);
      if (bonus) secureObjectiveLoot(state, bonus, d);
    }
    if (!obj.extractionOpen && obj.collected >= obj.need && state.tick >= obj.extractionOpenTick) {
      obj.extractionOpen = true;
      state.events.push({ type: 'extractionOpen', x: obj.extraction.x, y: obj.extraction.y });
    }
  } else if (obj.kind === 'capture') {
    const t = obj.target;
    if (!t) return;
    if (!t.suppressed) updateElite(state, obj, t);
    if (!obj.suppressed && t.suppressed) {
      obj.suppressed = true;
      state.events.push({ type: 'eliteSuppressed', x: t.x, y: t.y });
    }
    if (!obj.suppressed || obj.captured) return;
    const r = obj.def.holdRadius;
    // 누적 방식: 반경을 벗어나도 쌓인 시간은 유지된다.
    if (anyActiveWithin(state, t.x, t.y, r)) obj.holdTicks += 1;
    if (obj.holdTicks >= obj.holdTicksRequired) obj.captured = true;
  } else if (obj.kind === 'rescue') {
    updateRescue(state, obj);
  } else if (obj.kind === 'defuse') {
    updateDefuse(state, obj, (sec) => toTicks(state.balance, sec));
  } else if (obj.kind === 'escort') {
    updateEscort(state, obj);
  } else if (obj.kind === 'covert') {
    updateCovert(state, obj, (sec) => toTicks(state.balance, sec));
  } else if (obj.kind === 'defend') {
    updateDefend(state, obj, toTicks(state.balance, state.balance.run.timeLimit));
  } else if (obj.kind === 'raid') {
    updateRaid(state, obj);
  }
}

/** 추가 조각의 전리품: 바닥에 떨구지 않고 바로 확보분에 넣는다 */
function secureObjectiveLoot(state: RunState, loot: ObjectiveLoot, at: { x: number; y: number }): void {
  const s = nearestActiveSoldier(state, at.x, at.y);
  state.loot.secured[loot.key] = (state.loot.secured[loot.key] ?? 0) + loot.amount;
  if (s) state.events.push({ type: 'lootPicked', item: loot.key, amount: loot.amount, x: at.x, y: at.y, index: s.index });
}

const CIVILIAN_RADIUS = 10;
const CIVILIAN_INVULN = 1.5; // [잠정]
/** 착륙한 수송기에서 탑승 구역 밖 이 거리 안에 온 시민은 분대를 떠나 램프로 뛴다 [잠정] */
export const CIVILIAN_RUSH = 160;
const scratchEnemies: Enemy[] = [];

/** 구조 목표: 발견, 따라오기, 접촉 피해, 구조 불가 판정, 달성 표시 */
function updateRescue(state: RunState, obj: RescueObjectiveState): void {
  const dt = state.balance.run.fixedDt;
  const d = obj.def;
  const anchor = state.player;
  const speed = Math.max(120, squadSpeed(state) * 1.2);
  let following = 0;
  let alive = 0;
  for (const c of obj.civilians) {
    if (c.state === 'dead') continue;
    if (c.state === 'boarded') {
      alive++;
      continue;
    }
    if (c.state === 'waiting' && anyActiveWithin(state, c.x, c.y, d.findRadius) && ++c.freeTicks >= toTicks(state.balance, d.freeTime ?? 0)) {
      c.state = 'following';
      c.slot = obj.civilians.filter((o) => o.state === 'following').length - 1;
      state.events.push({ type: 'civilianFound', x: c.x, y: c.y });
    }
    if (c.state === 'following') {
      // 분대 중심 둘레의 자리로 간다 (자리 번호로 각도를 나눈다)
      const a = c.slot * 2.399963;
      const toShip = d.evac && rushesToShip(state, c);
      const tx = toShip ? state.dropship!.x : anchor.x + Math.cos(a) * 34;
      const ty = toShip ? state.dropship!.y : anchor.y + Math.sin(a) * 34;
      const dx = tx - c.x;
      const dy = ty - c.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 1e-6) {
        const step = Math.min(speed * dt, dist);
        c.x += (dx / dist) * step;
        c.y += (dy / dist) * step;
      }
    }
    // 적 접촉 피해 (대원처럼 맞은 뒤 잠시 무적). 숨어 기다리는 시민은 다치지 않는다 — 데려오는 동안 지키는 것이 과제다
    if (c.invuln > 0) c.invuln -= dt;
    else if (c.state === 'following') {
      state.hash.query(c.x, c.y, CIVILIAN_RADIUS, scratchEnemies, state.balance.boss.radius);
      let hit = 0;
      for (const e of scratchEnemies) {
        if (!e.alive || e.suppressed) continue;
        const rr = CIVILIAN_RADIUS + e.radius;
        if (distSq(c.x, c.y, e.x, e.y) < rr * rr) hit = Math.max(hit, e.contactDamage);
      }
      if (hit > 0) {
        c.hp -= hit;
        c.invuln = CIVILIAN_INVULN;
        if (c.hp <= 0) {
          c.hp = 0;
          c.state = 'dead';
        }
      }
    }
    if (c.state === 'dead') {
      state.events.push({ type: 'civilianLost', x: c.x, y: c.y, alive: obj.civilians.filter((o) => o.state !== 'dead').length });
      continue;
    }
    alive++;
    if (c.state === 'following') following++;
  }
  obj.following = following;
  // 살아 있는 시민이 필요 인원보다 적으면 구조 불가 → 자동 철수 (작전 실패, 진행이 막히지 않게)
  if (!obj.failed && alive < d.required) {
    obj.failed = true;
    state.events.push({ type: 'radio', text: '본부: 구조 대상을 너무 많이 잃었다. 철수하라.' });
    requestAbort(state);
  }
  if (d.evac) {
    if (!obj.failed && following + obj.boarded.length >= d.required) obj.achieved = true;
    return;
  }
  const bossOk = !state.chapter.boss.enabled || state.bossDefeated;
  if (!obj.achieved && !obj.failed && following >= d.required && bossOk) obj.achieved = true;
}

/** 착륙한 수송기 가까이 온 시민인가 (탑승 구역 + CIVILIAN_RUSH 안) */
export function rushesToShip(state: RunState, c: { x: number; y: number }): boolean {
  const ship = state.dropship;
  if (!ship || ship.phase !== 'landed') return false;
  const r = ship.radius + CIVILIAN_RUSH;
  return distSq(c.x, c.y, ship.x, ship.y) <= r * r;
}

/** 일반 구조 작전(탑승 판정)의 목표 상태. 다른 목표면 null */
export function evacRescue(state: RunState): RescueObjectiveState | null {
  const o = state.objective;
  return o.kind === 'rescue' && o.def.evac ? o : null;
}

/** 일반 구조 작전에서 지금 떠나도 성공할 인원이 모였는가 (따라오는 시민 + 탄 시민) */
export function evacReady(obj: RescueObjectiveState): boolean {
  return !obj.failed && obj.following + obj.boarded.length >= obj.def.required;
}

/** 일반 구조 작전에서 데려올 수 있는 시민을 모두 찾아 필요 인원 이상이 따라오는가 (수송기 자동 호출) */
export function evacAllFound(obj: RescueObjectiveState): boolean {
  return evacReady(obj) && !obj.civilians.some((c) => c.state === 'waiting');
}

/** 제압 전 엘리트: 보호막 재생, 호위 소환 */
function updateElite(state: RunState, obj: CaptureObjectiveState, t: Enemy): void {
  tickEliteGuard(state, t, obj.def.summon, state.tick - obj.spawnTick);
}

/** 보호막 재생과 호위 소환 (포획 대상, 비행체의 지휘 개체). since = 등장 뒤 지난 틱 */
export function tickEliteGuard(state: RunState, t: Enemy, sm: { kind: EnemyKind; count: number; interval: number } | undefined, since: number): void {
  const el = t.elite;
  if (!el) return;
  const dt = state.balance.run.fixedDt;
  el.sinceHit += dt;
  if (el.shieldMax > 0 && el.shield < el.shieldMax && el.sinceHit >= el.regenDelay) {
    el.shield = Math.min(el.shieldMax, el.shield + el.regenRate * dt);
  }
  if (!sm) return;
  // 등장 틱 기준 정수 틱 주기 (부동소수 누적 오차 없음). 대상은 정확히 spawnTick 에 등장한다.
  if (since <= 0 || since % Math.max(1, toTicks(state.balance, sm.interval)) !== 0) return;
  // 일반 적 상한을 지킨다. 위치는 난수 없이 틱 기반 각도로 엘리트 둘레에 놓는다.
  const room = Math.max(0, state.balance.spawn.maxActive - countNormalAlive(state));
  const batch = hordeBatch(state, sm.kind, sm.count);
  const n = Math.min(batch, room);
  const base = (state.tick * 0.618) % (Math.PI * 2);
  const ring = t.radius + state.balance.enemies[sm.kind].radius + 12;
  for (let i = 0; i < n; i++) {
    const a = base + (i * Math.PI * 2) / batch;
    weakenCrowd(state, createEnemy(state, sm.kind, t.x + Math.cos(a) * ring, t.y + Math.sin(a) * ring));
  }
  if (n > 0) state.events.push({ type: 'eliteSummon', x: t.x, y: t.y, count: n });
}

/**
 * 목표 달성 여부 (탈출 전). 생존(섬멸)은 지휘체 처치, 회수는 필요한 잔해 수거 + 수송기 도착 시각, 포획은 확보.
 * 달성하면 수송기가 오고(dropship.ts), 타고 떠나야 작전 성공이다(설계 8절·12.1).
 */
export function objectiveAchieved(state: RunState): boolean {
  const obj = state.objective;
  switch (obj.kind) {
    case 'survive':
      return state.bossDefeated;
    case 'recover':
      return obj.extractionOpen;
    case 'capture':
      return obj.captured;
    case 'rescue':
      if (obj.def.evac) {
        // 떠난 뒤에는 실제로 탄 인원으로, 그 전에는 수송기가 오는 동안 데리고 있는 인원으로 본다.
        // 수송기를 부르기 전에는 더 찾을지 떠날지 고르는 중이므로 달성이 아니다
        const ship = state.dropship;
        if (!ship) return false;
        return ship.phase === 'departing' || ship.phase === 'gone' ? obj.boarded.length >= obj.def.required : evacReady(obj);
      }
      // 한 번 조건을 채우면 수송기가 온다. 그 뒤로는 따라오는 시민이 한 명이라도 살아 있으면 성공 [잠정]
      // (떠날 때도 required 명을 요구하면 후송로에서 한 명만 잃어도 실패해 봇 측정에서 승률이 0 이었다)
      return obj.achieved && obj.following > 0;
    case 'destroy':
      return obj.structures.length > 0 && obj.destroyed >= obj.structures.length;
    case 'defuse':
      return obj.core.done;
    case 'escort':
      return obj.arrived;
    case 'covert':
      return covertAchieved(state, obj);
    case 'defend':
      return obj.held;
    case 'raid':
      return obj.leaderDown;
    default:
      return assertNever(obj);
  }
}

/** 작전 성공(목표 달성 후 수송기로 탈출) 여부 */
export function objectiveComplete(state: RunState): boolean {
  return objectiveAchieved(state) && state.dropship?.phase === 'gone' && state.dropship.boarded.length > 0;
}

/**
 * 탈출(철수) 요청 (명령, 분대 설계 12.1). 수송기가 requestArrive 뒤 착륙 지점에 온다. 요청은 취소할 수 없다.
 * 목표 달성 전에 떠나면 철수(작전 실패, 확보분만 회수)다. 이미 수송기가 오고 있으면 표시만 남긴다.
 * 일반 구조 작전에서 필요 인원을 이미 데리고 있으면 철수가 아니라 "지금 인원만 태우고 떠나기"다 (결정 50).
 */
export function requestAbort(state: RunState): void {
  if (state.outcome || state.abortRequested || state.objective.kind === 'defend') return; // 기지 방어전에는 철수가 없다
  const evac = evacRescue(state);
  if (evac && evacReady(evac)) {
    if (!state.dropship) callDropship(state, 'objective');
    return;
  }
  state.abortRequested = true;
  if (!state.dropship) callDropship(state, 'abort');
}

/**
 * 수송기 착륙 지점(LZ). 회수 목표는 처음부터 배치된 자기 후송 지점, 그 밖은 분대 중심에서 extraction 거리 범위.
 * 목표 전용 RNG 를 쓴다(전투 난수열과 분리).
 */
export function pickLandingZone(state: RunState): { x: number; y: number; radius: number } {
  const obj = state.objective;
  if (obj.kind === 'recover') return obj.extraction;
  const e = state.balance.extraction;
  // 호송은 차량이 닿은 곳이 후송 지점이다
  if (obj.kind === 'escort' && obj.arrived) return { ...escortGoal(obj), radius: e.radius };
  if (state.walls) return { ...(state.walls.layout.landing ?? { x: 0, y: 0 }), radius: e.radius }; // 실내 맵은 정해진 착륙장
  const off = polar(state.objectiveRng, e.distMin, e.distMax);
  return { x: state.player.x + off.x, y: state.player.y + off.y, radius: e.radius };
}

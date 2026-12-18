// 작전 목표(생존·회수·포획)와 무전 일정. 챕터 데이터(content/chapters.ts)를 런 상태로 옮기고 매 틱 진행한다.
// 목표 배치는 전투용 RNG(state.rng)와 분리된 목표 전용 시드 RNG를 쓴다. 그래야 목표가 생겨도
// 적 생성 순서가 흔들리지 않고, 챕터 1(목표 배치 없음)은 현행 v0.1과 같은 난수열을 유지한다.
import type { Balance } from '../content/balance';
import { assertNever, type CaptureObjectiveDef, type ChapterDef, type RecoverObjectiveDef } from '../content/chapters';
import { distSq } from '../core/math';
import { Rng } from '../core/rng';
import { countNormalAlive, createEnemy } from './enemies';
import type { Enemy, RunState } from './state';

/** 활동 중인 대원 중 하나라도 (x, y)에서 반경 r 안(경계 포함)에 있는가 */
function anyActiveWithin(state: RunState, x: number, y: number, r: number): boolean {
  for (const s of state.squad) if (s.state === 'active' && distSq(s.x, s.y, x, y) <= r * r) return true;
  return false;
}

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
  extraction: { x: number; y: number; radius: number };
  extractionOpenTick: number; // 후송기 도착 틱 (이 틱 전에는 잔해를 다 모아도 열리지 않음)
  extractionOpen: boolean; // 잔해를 모두 줍고 도착 틱이 지나면 열린다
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

/** 목표별 런 상태. ObjectiveDef 와 같은 kind 로 구분하는 판별 유니온이다(추가 절차는 chapters.ts 의 ObjectiveDef 주석). */
export type ObjectiveState = SurviveObjectiveState | RecoverObjectiveState | CaptureObjectiveState;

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

export function createObjectiveRng(seed: number): Rng {
  return new Rng((seed ^ OBJECTIVE_SEED_SALT) >>> 0);
}

/** 챕터의 목표 정의로 초기 목표 상태를 만든다. 회수 목표의 잔해·후송 지점은 여기서 배치한다. */
export function createObjectiveState(chapter: ChapterDef, balance: Balance, rng: Rng): ObjectiveState {
  const o = chapter.objective;
  switch (o.kind) {
    case 'survive':
      return { kind: 'survive' };
    case 'recover': {
      const debris: Debris[] = [];
      for (let i = 0; i < o.debrisCount; i++) {
        const p = polar(rng, o.debrisDistMin, o.debrisDistMax);
        debris.push({ x: p.x, y: p.y, collected: false });
      }
      const ex = polar(rng, o.extractionDistMin, o.extractionDistMax);
      return {
        kind: 'recover',
        def: o,
        debris,
        collected: 0,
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
    default:
      return assertNever(o);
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
 * 반경 판정은 모두 "거리 ≤ 반경"(경계 포함)이다. 잔해 회수와 확보는 활동 중인 대원 누구든,
 * 후송 지점 도착은 분대 중심(앵커) 기준이다.
 */
export function updateObjective(state: RunState): void {
  const obj = state.objective;
  if (obj.kind === 'recover') {
    const r = obj.def.pickupRadius;
    for (const d of obj.debris) {
      if (d.collected || !anyActiveWithin(state, d.x, d.y, r)) continue;
      d.collected = true;
      obj.collected += 1;
      state.events.push({ type: 'debrisCollected', x: d.x, y: d.y, remaining: obj.debris.length - obj.collected });
    }
    if (!obj.extractionOpen && obj.collected >= obj.debris.length && state.tick >= obj.extractionOpenTick) {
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
  }
}

/** 제압 전 엘리트: 보호막 재생, 호위 소환 */
function updateElite(state: RunState, obj: CaptureObjectiveState, t: Enemy): void {
  const el = t.elite;
  if (!el) return;
  const dt = state.balance.run.fixedDt;
  el.sinceHit += dt;
  if (el.shieldMax > 0 && el.shield < el.shieldMax && el.sinceHit >= el.regenDelay) {
    el.shield = Math.min(el.shieldMax, el.shield + el.regenRate * dt);
  }
  const sm = obj.def.summon;
  if (!sm) return;
  // 등장 틱 기준 정수 틱 주기 (부동소수 누적 오차 없음). 대상은 정확히 spawnTick 에 등장한다.
  const since = state.tick - obj.spawnTick;
  if (since <= 0 || since % Math.max(1, toTicks(state.balance, sm.interval)) !== 0) return;
  // 일반 적 상한을 지킨다. 위치는 난수 없이 틱 기반 각도로 엘리트 둘레에 놓는다.
  const room = Math.max(0, state.balance.spawn.maxActive - countNormalAlive(state));
  const n = Math.min(sm.count, room);
  const base = (state.tick * 0.618) % (Math.PI * 2);
  const ring = t.radius + state.balance.enemies[sm.kind].radius + 12;
  for (let i = 0; i < n; i++) {
    const a = base + (i * Math.PI * 2) / sm.count;
    createEnemy(state, sm.kind, t.x + Math.cos(a) * ring, t.y + Math.sin(a) * ring);
  }
  if (n > 0) state.events.push({ type: 'eliteSummon', x: t.x, y: t.y, count: n });
}

/**
 * 목표 달성 여부 (탈출 전). 생존(섬멸)은 지휘체 처치, 회수는 잔해 전부 수거 + 후송기 도착, 포획은 확보.
 * 달성하면 후송 지점이 열리고, 탈출해야 작전 성공이다(설계 8절: 대부분 목표 → 탈출).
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
    default:
      return assertNever(obj);
  }
}

/** 작전 성공(목표 달성 후 탈출) 여부 */
export function objectiveComplete(state: RunState): boolean {
  return objectiveAchieved(state) && extracted(state);
}

/** 철수 요청 (명령). 후송 지점이 아직 없으면 연다. 목표 달성 후라면 이미 열려 있으므로 아무 일도 없다. */
export function requestAbort(state: RunState): void {
  if (state.outcome || state.abortRequested) return;
  state.abortRequested = true;
  if (!state.extraction) openExtraction(state, 'abort');
}

function openExtraction(state: RunState, cause: 'objective' | 'abort'): void {
  const obj = state.objective;
  let at: { x: number; y: number; radius: number };
  if (obj.kind === 'recover') {
    // 회수 목표는 처음부터 배치된 자기 후송 지점을 쓴다. 철수로 일찍 열려도 같은 자리다.
    at = obj.extraction;
  } else {
    const e = state.balance.extraction;
    const off = polar(state.objectiveRng, e.distMin, e.distMax);
    at = { x: state.player.x + off.x, y: state.player.y + off.y, radius: e.radius };
  }
  state.extraction = { x: at.x, y: at.y, radius: at.radius, cause, openTick: state.tick };
  // 회수 목표의 목표 달성 개방은 기존 extractionOpen 이벤트가 이미 알린다
  if (!(obj.kind === 'recover' && cause === 'objective')) state.events.push({ type: 'extractionCalled', x: at.x, y: at.y, cause });
}

/** 분대 중심이 열린 후송 지점 반경 안(경계 포함)인가 */
function extracted(state: RunState): boolean {
  const ex = state.extraction;
  if (!ex) return false;
  const p = state.player;
  return distSq(p.x, p.y, ex.x, ex.y) <= ex.radius * ex.radius;
}

/**
 * 후송 지점: 목표를 달성하면 연다. 탈출 판정 자체는 승패 판정(checkOutcome)이 한다.
 * 회수 목표의 기존 표시 필드(extracted)도 함께 맞춘다.
 */
export function updateExtraction(state: RunState): void {
  if (!state.extraction && objectiveAchieved(state)) openExtraction(state, 'objective');
  const obj = state.objective;
  if (obj.kind === 'recover' && obj.extractionOpen && !obj.extracted && extracted(state)) obj.extracted = true;
}

/** 탈출 가능 상태에서 분대가 후송 지점에 들어왔는가 (철수 포함) */
export function squadAtExtraction(state: RunState): boolean {
  return extracted(state);
}

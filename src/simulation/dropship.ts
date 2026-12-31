// 수송기 탈출 (분대 설계 12.1, 결정 33). 작전의 끝을 맡는다: 호출 → 비행(도착 카운트다운) → 착륙·램프 개방
// → 구역 안 대원 탑승(한 명씩) → 이륙. 이륙하면 탄 대원만 귀환하고, 남은 대원은 전사(쓰러짐)·실종(서 있음)이다.
// 호출 계기: 목표 달성(자동, objectiveArrive), 탈출 요청(명령, requestArrive), 목표 미달성으로 제한 시간 도달(자동).
// 모든 시각은 정수 틱이라 결정적이다. 승패 판정은 boss.ts checkOutcome 이 phase 'gone' 을 보고 한다.
import { distSq } from '../core/math';
import { updateCoverFire, type CoverFireState } from './coverFire';
import { rescueLeft } from './mech';
import { evacAllFound, evacRescue, objectiveAchieved, pickLandingZone, rushesToShip, type RescueObjectiveState } from './objectives';
import { ticksPerSecond, type RunState, type Soldier } from './state';

/** 수송기 호출 계기 */
export type DropshipCause = 'objective' | 'abort' | 'timeout';

/** inbound = 비행 중(카운트다운), landed = 착륙·탑승 중, departing = 이륙 연출(결과 보류), gone = 떠남(작전 종료) */
export type DropshipPhase = 'inbound' | 'landed' | 'departing' | 'gone';

export interface DropshipState {
  phase: DropshipPhase;
  cause: DropshipCause;
  /** 착륙 지점(LZ)과 탑승 구역 반경 */
  x: number;
  y: number;
  radius: number;
  calledTick: number;
  /** 착륙 틱 (카운트다운 기준) */
  arriveTick: number;
  /** 대기 종료 틱 (이 틱에 남은 대원을 두고 이륙). 착륙 전에는 -1 */
  waitUntilTick: number;
  /** 이륙 시작 틱, 떠난 틱 (없으면 -1) */
  departTick: number;
  goneTick: number;
  /** 다음 탑승까지 남은 틱 */
  boardCooldown: number;
  /** 탑승 순서 (대원 index, 업혀 탄 대원 포함) */
  boarded: number[];
  /** 두고 간 대원 index */
  leftBehind: number[];
  /** 이미 보낸 도착 예고 무전 (남은 초) */
  calls: number[];
  /** 엄호 사격 (결정 99, coverFire.ts). 쏘기 시작하기 전에는 없다 */
  cover?: CoverFireState;
}

/** 도착 예고 무전을 보내는 남은 초 */
const ETA_CALLS = [30, 10];

function toTicks(state: RunState, seconds: number): number {
  return Math.round(seconds * ticksPerSecond(state.balance));
}

/** 제한 시간 틱 */
export function timeLimitTick(state: RunState): number {
  return toTicks(state, state.balance.run.timeLimit);
}

/** 목표 미달성일 때 수송기가 자동 출발하는 틱 (제한 시각에 착륙하도록 objectiveArrive 만큼 앞서) */
export function timeoutDispatchTick(state: RunState): number {
  return Math.max(0, timeLimitTick(state) - toTicks(state, state.balance.dropship.objectiveArrive));
}

/** 목표 달성 자동 호출 조건. 회수 목표는 필요한 잔해를 모으면 부른다(도착은 수송기 도착 시각 이후) */
function objectiveDispatchReady(state: RunState): boolean {
  const o = state.objective;
  if (o.kind === 'recover') return o.collected >= o.need;
  if (o.kind === 'rescue' && o.def.evac) return evacAllFound(o);
  return objectiveAchieved(state);
}

/**
 * 수송기 호출. 이미 불렀으면 아무 일도 없다(요청은 취소할 수 없다). 착륙 지점은 pickLandingZone.
 * 도착: 목표 달성 objectiveArrive(회수 목표는 수송기 도착 시각보다 일찍 오지 않음), 요청 requestArrive, 제한 시간은 제한 시각.
 */
export function callDropship(state: RunState, cause: DropshipCause): DropshipState | null {
  if (state.dropship || state.outcome || state.objective.kind === 'defend') return null; // 기지 방어전에는 수송기가 없다
  const d = state.balance.dropship;
  const lz = pickLandingZone(state);
  let arrive: number;
  if (cause === 'abort') arrive = state.tick + toTicks(state, d.requestArrive);
  else if (cause === 'timeout') arrive = Math.max(state.tick + 1, timeLimitTick(state));
  else {
    arrive = state.tick + toTicks(state, d.objectiveArrive);
    const o = state.objective;
    if (o.kind === 'recover') arrive = Math.max(arrive, o.extractionOpenTick);
  }
  const ship: DropshipState = {
    phase: 'inbound',
    cause,
    x: lz.x,
    y: lz.y,
    radius: lz.radius,
    calledTick: state.tick,
    arriveTick: arrive,
    waitUntilTick: -1,
    departTick: -1,
    goneTick: -1,
    boardCooldown: 0,
    boarded: [],
    leftBehind: [],
    calls: [],
  };
  state.dropship = ship;
  // 기존 표시 계층(후송 지점 원·화살표)은 state.extraction 을 본다: 같은 자리를 착륙 구역으로 연다
  state.extraction = { x: lz.x, y: lz.y, radius: lz.radius, cause, openTick: state.tick };
  const arriveIn = (arrive - state.tick) / ticksPerSecond(state.balance);
  // 회수 목표의 목표 달성 개방은 기존 extractionOpen 이벤트가 따로 알린다
  if (!(state.objective.kind === 'recover' && cause === 'objective')) state.events.push({ type: 'extractionCalled', x: lz.x, y: lz.y, cause });
  state.events.push({ type: 'dropshipInbound', x: lz.x, y: lz.y, cause, arriveIn });
  return ship;
}

/** 착륙까지 남은 초 (비행 중이 아니면 0) */
export function dropshipEta(state: RunState): number {
  const s = state.dropship;
  if (!s || s.phase !== 'inbound') return 0;
  return Math.max(0, (s.arriveTick - state.tick) / ticksPerSecond(state.balance));
}

/** 탑승 대기 남은 초 (착륙 중이 아니면 0) */
export function dropshipWaitLeft(state: RunState): number {
  const s = state.dropship;
  if (!s || s.phase !== 'landed') return 0;
  return Math.max(0, (s.waitUntilTick - state.tick) / ticksPerSecond(state.balance));
}

function radio(state: RunState, text: string): void {
  state.radio.log.push({ tick: state.tick, text });
  state.events.push({ type: 'radio', text });
}

/** 쓰러진 기갑병을 돕는 중인가. 돕기를 마치고 모두 탈 시간이 남아 있을 때만 기다린다 */
function busyRescuing(state: RunState, ship: DropshipState, s: Soldier): boolean {
  const left = rescueLeft(state, s);
  if (left <= 0) return false;
  const active = state.squad.filter((o) => o.state === 'active').length;
  return ship.waitUntilTick - state.tick > toTicks(state, left + state.balance.dropship.boardInterval * (active + 1));
}

/** 탑승 후보: 구역 안 활동 대원 중 LZ 에 가장 가까운 대원 (동률이면 index 순). 쓰러진 기갑병을 돕는 대원은 마친 뒤에 탄다 */
function nextBoarder(state: RunState, ship: DropshipState): Soldier | null {
  let best: Soldier | null = null;
  let bestSq = Infinity;
  const r2 = ship.radius * ship.radius;
  for (const s of state.squad) {
    if (s.state !== 'active') continue;
    const d = distSq(s.x, s.y, ship.x, ship.y);
    if (d <= r2 && d < bestSq && !busyRescuing(state, ship, s)) {
      bestSq = d;
      best = s;
    }
  }
  return best;
}

function board(state: RunState, ship: DropshipState, s: Soldier): void {
  const carried = s.carrying >= 0 ? state.squad[s.carrying] : null;
  s.state = 'extracted';
  s.itemAction = null;
  s.reloading = false;
  s.reloadQueued = false;
  s.burstLeft = 0;
  ship.boarded.push(s.index);
  if (carried) {
    carried.state = 'extracted';
    carried.carriedBy = -1;
    ship.boarded.push(carried.index);
  }
  s.carrying = -1;
  state.events.push({ type: 'soldierBoarded', index: s.index, x: s.x, y: s.y, carried: carried ? carried.index : -1 });
}

/** 구역 안에서 따라오는 시민 중 착륙 지점에 가장 가까운 사람을 태운다 (동률이면 번호 순). 태웠으면 true */
function boardCivilian(state: RunState, ship: DropshipState, obj: RescueObjectiveState): boolean {
  let best = -1;
  let bestSq = ship.radius * ship.radius;
  obj.civilians.forEach((c, i) => {
    if (c.state !== 'following') return;
    const d = distSq(c.x, c.y, ship.x, ship.y);
    if (d < bestSq || (d === bestSq && best < 0)) {
      bestSq = d;
      best = i;
    }
  });
  if (best < 0) return false;
  const c = obj.civilians[best];
  c.state = 'boarded';
  c.pose = 'board';
  c.poseTime = 0;
  obj.boarded.push(best);
  obj.following -= 1;
  state.events.push({ type: 'civilianBoarded', index: best, x: c.x, y: c.y, boarded: obj.boarded.length });
  return true;
}

/** 램프로 뛰어오는 시민이 있으면 대원은 잠시 기다린다. 대원이 모두 탈 시간은 남겨 둔다 */
function waitForCivilians(state: RunState, ship: DropshipState, obj: RescueObjectiveState): boolean {
  if (!obj.civilians.some((c) => c.state === 'following' && rushesToShip(state, c))) return false;
  const active = state.squad.filter((s) => s.state === 'active').length;
  return ship.waitUntilTick - state.tick > toTicks(state, state.balance.dropship.boardInterval * active + 1);
}

/** 이륙: 아직 타지 않은 생존 대원은 남는다 (쓰러진 채 = 전사, 서 있음 = 실종. 둘 다 전사로 처리) */
function depart(state: RunState, ship: DropshipState): void {
  ship.phase = 'departing';
  ship.departTick = state.tick;
  for (const s of state.squad) {
    if (s.state === 'dead' || s.state === 'extracted') continue;
    const downed = s.state !== 'active';
    s.state = 'dead';
    s.hp = 0;
    s.carrying = -1;
    s.carriedBy = -1;
    s.itemAction = null;
    ship.leftBehind.push(s.index);
    state.events.push({ type: 'soldierLeftBehind', index: s.index, x: s.x, y: s.y, downed });
    state.events.push({ type: 'soldierKilled', index: s.index, x: s.x, y: s.y });
  }
  const evac = evacRescue(state);
  const civiliansLeft = evac ? evac.civilians.filter((c) => c.state === 'waiting' || c.state === 'following').length : 0;
  if (civiliansLeft > 0) state.events.push({ type: 'civiliansLeft', count: civiliansLeft });
  state.events.push({ type: 'dropshipTakeoff', x: ship.x, y: ship.y, boarded: ship.boarded.length, left: ship.leftBehind.length });
  radio(state, ship.boarded.length > 0 ? '이륙한다! 꽉 잡아라.' : '구역에 아무도 없다… 이륙한다.');
}

/**
 * 매 틱 수송기 진행. 목표 진행 뒤, 승패 판정 전에 호출한다.
 * - 호출 전: 목표 달성이면 자동 호출, 목표 미달성으로 제한 시각이 가까우면(timeoutDispatchTick) 자동 호출.
 * - 엄호 사격: 착륙 조금 전부터 이륙할 때까지 (coverFire.ts).
 * - 비행: 30·10초 전 무전, arriveTick 에 착륙(무전 "램프 개방").
 * - 착륙: boardInterval 마다 구역 안 활동 대원 한 명 탑승(업힌 대원 함께). 쓰러진 기갑병을 돕는 대원은 마친 뒤에 탄다. 밖에 활동 대원이 없으면(모두 탔거나 쓰러짐)
 *   한 명이라도 탔을 때 즉시 이륙, 대기 시간이 끝나도 이륙.
 * - 이륙 연출(takeoff) 뒤 gone: checkOutcome 이 결과를 정한다.
 */
export function updateDropship(state: RunState): void {
  if (state.outcome) return;
  let ship = state.dropship;
  if (!ship) {
    if (objectiveDispatchReady(state)) ship = callDropship(state, 'objective');
    else if (state.tick >= timeoutDispatchTick(state)) {
      ship = callDropship(state, 'timeout');
      if (ship) radio(state, '작전 시간 초과. 수송기를 보낸다, 착륙 지점으로 집결하라.');
    }
    if (!ship) return;
  }
  const d = state.balance.dropship;
  updateCoverFire(state, ship); // 착륙 전부터 이륙할 때까지 길을 연다 (결정 99)
  switch (ship.phase) {
    case 'inbound': {
      const left = ship.arriveTick - state.tick;
      for (const sec of ETA_CALLS) {
        if (left === toTicks(state, sec) && !ship.calls.includes(sec)) {
          ship.calls.push(sec);
          radio(state, `수송기 도착 ${sec}초 전. 착륙 지점 확보하라.`);
        }
      }
      if (left <= 0) {
        ship.phase = 'landed';
        ship.waitUntilTick = state.tick + toTicks(state, d.wait);
        ship.boardCooldown = 0;
        state.events.push({ type: 'dropshipLanded', x: ship.x, y: ship.y });
        radio(state, `램프 개방, 탑승! ${d.wait}초 뒤 이륙한다.`);
      }
      break;
    }
    case 'landed': {
      if (ship.boardCooldown > 0) ship.boardCooldown -= 1;
      if (ship.boardCooldown <= 0) {
        // 시민 먼저, 그다음 대원 (일반 구조 작전)
        const evac = evacRescue(state);
        const civilian = evac !== null && boardCivilian(state, ship, evac);
        const s = civilian || (evac && waitForCivilians(state, ship, evac)) ? null : nextBoarder(state, ship);
        if (s) board(state, ship, s);
        if (s || civilian) {
          ship.boardCooldown = Math.max(1, toTicks(state, d.boardInterval));
        }
      }
      let activeLeft = 0;
      for (const s of state.squad) if (s.state === 'active') activeLeft++;
      if ((activeLeft === 0 && ship.boarded.length > 0) || state.tick >= ship.waitUntilTick) depart(state, ship);
      break;
    }
    case 'departing':
      if (state.tick - ship.departTick >= toTicks(state, d.takeoff)) {
        ship.phase = 'gone';
        ship.goneTick = state.tick;
      }
      break;
    case 'gone':
      break;
  }
  // 회수 목표의 기존 표시 필드: 목표를 달성한 채 수송기가 떠나면 후송 완료
  const o = state.objective;
  if (o.kind === 'recover' && ship.phase === 'gone' && o.extractionOpen && ship.boarded.length > 0) o.extracted = true;
}

// 비밀 작전 목표 (계획 12 의 4절) [잠정]. 이 파일은 상태와 공통 규칙(요원, 달성 판정), 방식별 진행은 extract·defend·base 파일에 있다.
// 자리 배치는 목표 전용 RNG 를 쓴다. 조를 부르고 신호기를 세우는 일은 rival/ 의 함수만 쓴다.
import { COVERT, COVERT_AGENT_NAME, type CovertAgentStatus, type CovertMode } from '../../content/covertMissions';
import type { CovertObjectiveDef } from '../../content/chapters';
import { distSq } from '../../core/math';
import type { Rng } from '../../core/rng';
import type { DeployedSoldier } from '../../squad/contract';
import { createHoldPoint, type HoldPoint } from '../holdPoint';
import { createSoldier, nearestActiveSoldier } from '../squad';
import type { RunState, Soldier } from '../state';
import { updateBase } from './base';
import { updateDefend } from './defend';
import { updateExtract } from './extract';

/** 중계 장치 */
export interface Relay {
  x: number;
  y: number;
  /** 침투원이 우리 대원 없이 머문 누적 틱 */
  ticks: number;
  need: number;
  lost: boolean;
}

export interface CovertObjectiveState {
  kind: 'covert';
  def: CovertObjectiveDef;
  mode: CovertMode;
  /** 요원의 대원 index. 아직 숨어 있거나 요원이 없는 작전이면 -1 */
  agentIndex: number;
  /** 숨은 자리 (빼내기에서 합류하기 전까지) */
  hideout: { x: number; y: number; leftTicks: number } | null;
  /** 요원을 잃어 목표를 이룰 수 없거나 장치를 모두 잃었다 */
  failed: boolean;
  /** 자료를 뺄 신호기 (빼내기) */
  points: HoldPoint[];
  /** 신호기마다 조를 불렀는가 */
  alerted: boolean[];
  /** 마지막 조를 불렀는가 (빼내기의 탈출) */
  finalCalled: boolean;
  /** 중계 장치 둘: 첫 장치, 예비 장치 (지키기) */
  relays: Relay[];
  /** 부른 조 수와 다음 조를 부를 틱 (지키기) */
  waves: number;
  nextWaveTick: number;
  /** 지키는 시간이 끝나는 틱 */
  holdUntil: number;
  /** 본부: 0 바깥 신호기, 1 기록실로, 2 기록실 전투, 3 수신실로, 4 수석 응답자, 5 끝 */
  stage: number;
  room: { x: number; y: number };
  hall: { x: number; y: number };
  /** 지금 싸우는 조 id, 수석 응답자의 적 id (없으면 -1) */
  cellId: number;
  chiefId: number;
  /** 지키기·본부의 목표 달성 */
  done: boolean;
}

function around(rng: Rng, angle: number, dist: number): { x: number; y: number } {
  const a = angle + rng.range(-0.25, 0.25);
  return { x: Math.cos(a) * dist, y: Math.sin(a) * dist };
}

export function createCovertState(def: CovertObjectiveDef, toTicks: (seconds: number) => number, rng: Rng): CovertObjectiveState {
  const base = rng.range(0, Math.PI * 2);
  const o: CovertObjectiveState = {
    kind: 'covert',
    def,
    mode: def.mode,
    agentIndex: -1,
    hideout: null,
    failed: false,
    points: [],
    alerted: [],
    finalCalled: false,
    relays: [],
    waves: 0,
    nextWaveTick: 0,
    holdUntil: 0,
    stage: 0,
    room: { x: 0, y: 0 },
    hall: { x: 0, y: 0 },
    cellId: -1,
    chiefId: -1,
    done: false,
  };
  if (def.mode === 'extract') {
    const c = COVERT.extract;
    const h = around(rng, base, COVERT.agent.hideDist);
    o.hideout = { ...h, leftTicks: toTicks(COVERT.agent.hideSec) };
    // 신호기는 숨은 자리에서 양옆으로 벌려 놓아 어느 쪽부터 갈지 고르게 한다
    for (let i = 0; i < c.points; i++) {
      const p = around(rng, base + (i === 0 ? 1 : -1) * 1.2, rng.range(c.distMin, c.distMax));
      // 활동 중이면 틱마다 2, 업힌 채면 1 이 쌓인다
      o.points.push(createHoldPoint(h.x + p.x, h.y + p.y, toTicks(c.sec) * 2));
      o.alerted.push(false);
    }
  } else if (def.mode === 'defend') {
    const c = COVERT.defend;
    const a = around(rng, base, c.offset);
    const b = around(rng, base + Math.PI, c.spareDist);
    const need = toTicks(c.loseSec);
    o.relays.push({ ...a, ticks: 0, need, lost: false }, { x: a.x + b.x, y: a.y + b.y, ticks: 0, need, lost: false });
    o.nextWaveTick = toTicks(c.firstSec);
    o.holdUntil = toTicks(c.holdSec);
  } else {
    o.room = around(rng, base, COVERT.base.roomDist);
    const h = around(rng, base, COVERT.base.hallDist);
    o.hall = { x: o.room.x + h.x, y: o.room.y + h.y };
  }
  return o;
}

/** 요원의 출격 정보. 능력 없이 카빈을 든다. 무기 단계는 분대에서 가장 앞선 대원을 따른다 */
function agentDeployment(state: RunState): DeployedSoldier {
  const b = state.balance.squad;
  return {
    id: 'covert-agent',
    name: COVERT_AGENT_NAME,
    classId: 'rookie',
    rank: 0,
    aim: b.defaultAim,
    maxHp: b.defaultHp,
    mobility: b.speed,
    will: b.defaultWill,
    defense: 0,
    abilities: [],
    loadout: { weaponTier: state.squad[0].tier, gun: 'carbine', armor: 'armor_basic', items: [] },
  };
}

/** 요원을 분대에 더한다. 이때부터 다른 대원처럼 움직이고, 쏘고, 쓰러진다 */
export function joinAgent(state: RunState, o: CovertObjectiveState, x: number, y: number): Soldier {
  const s = createSoldier(state, agentDeployment(state), state.squad.length);
  s.mods.damageMul *= COVERT.agent.damageMul;
  s.x = s.lastX = x;
  s.y = s.lastY = y;
  state.squad.push(s);
  o.agentIndex = s.index;
  o.hideout = null;
  state.events.push({ type: 'covertAgent', status: 'joined', x, y });
  return s;
}

export function covertAgent(state: RunState, o: CovertObjectiveState): Soldier | null {
  return state.squad[o.agentIndex] ?? null;
}

/** 끝난 작전에서 요원이 어떻게 됐는가. 요원이 없는 작전이면 null */
export function covertAgentStatus(state: RunState): CovertAgentStatus | null {
  const o = state.objective;
  if (o.kind !== 'covert' || o.mode === 'base') return null;
  if (!state.outcome) return 'unknown';
  const a = covertAgent(state, o);
  if (!a) return 'missed';
  if (a.state === 'dead') return 'dead';
  return a.downedCount > 0 ? 'wounded' : 'home';
}

/** 요원이 살아 있는가 (숨어 있거나 수송기에 탔어도 true) */
export function agentAlive(state: RunState, o: CovertObjectiveState): boolean {
  const a = covertAgent(state, o);
  return a ? a.state !== 'dead' : o.hideout !== null;
}

export function covertRadio(state: RunState, text: string): void {
  state.radio.log.push({ tick: state.tick, text });
  state.events.push({ type: 'radio', text });
}

/** 활동 대원이 (x, y)에서 r 안에 있는가 */
export function squadNear(state: RunState, x: number, y: number, r: number): boolean {
  const s = nearestActiveSoldier(state, x, y);
  return s !== null && distSq(s.x, s.y, x, y) <= r * r;
}

export function updateCovert(state: RunState, o: CovertObjectiveState, toTicks: (seconds: number) => number): void {
  if (o.mode === 'extract') updateExtract(state, o);
  else if (o.mode === 'defend') updateDefend(state, o, toTicks);
  else updateBase(state, o);
}

/** 자료를 모두 뺐는가 */
export function dataTaken(o: CovertObjectiveState): boolean {
  return o.points.every((p) => p.done);
}

/**
 * 목표 달성. 빼내기는 요원이 있어야 한다: 떠나기 전에는 살아 있으면, 떠난 뒤에는 수송기에 탔어야 성공이다.
 * 지키기는 요원을 잃어도 성공이고, 본부 습격에는 요원이 없다.
 */
export function covertAchieved(state: RunState, o: CovertObjectiveState): boolean {
  if (o.mode !== 'extract') return o.done;
  if (o.failed || !dataTaken(o)) return false;
  const phase = state.dropship?.phase;
  if (phase === 'departing' || phase === 'gone') return covertAgent(state, o)?.state === 'extracted';
  return agentAlive(state, o);
}

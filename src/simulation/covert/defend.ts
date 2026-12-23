// 자료 지키기 (계획 12 의 4.3): 세 조가 차례로 중계 장치를 되찾으러 온다. 장치 곁에 우리 대원이 있으면 손대지 못한다.
import { COVERT } from '../../content/covertMissions';
import { distSq } from '../../core/math';
import { requestAbort } from '../objectives';
import { placeBeacons } from '../rival/beacon';
import { callCell, rivalRun } from '../rival/cell';
import type { RunState } from '../state';
import { agentAlive, covertAgent, covertRadio, joinAgent, squadNear, type CovertObjectiveState, type Relay } from './index';

/** 지금 지키는 장치 (둘 다 잃었으면 null) */
export function activeRelay(o: CovertObjectiveState): Relay | null {
  return o.relays.find((r) => !r.lost) ?? null;
}

export function updateDefend(state: RunState, o: CovertObjectiveState, toTicks: (seconds: number) => number): void {
  const c = COVERT.defend;
  const run = rivalRun(state);
  if (o.agentIndex < 0) {
    joinAgent(state, o, o.relays[0].x, o.relays[0].y);
    placeBeacons(state, run, c.beacons, true);
  }
  // 요원을 잃어도 전송은 이어진다
  if (!agentAlive(state, o) && !state.radio.log.some((m) => m.text === AGENT_LOST)) {
    const a = covertAgent(state, o)!;
    state.events.push({ type: 'covertAgent', status: 'lost', x: a.x, y: a.y });
    covertRadio(state, AGENT_LOST);
  }
  if (o.done || o.failed) return;
  const relay = activeRelay(o)!;

  // 다음 조: 앞 조가 사라지면 잠시 뒤, 오래 버티면 그대로 둔 채 온다
  if (o.waves < c.cells) {
    if (run.cells.length === 0 && o.waves > 0) o.nextWaveTick = Math.min(o.nextWaveTick, state.tick + toTicks(c.gapSec));
    if (state.tick >= o.nextWaveTick && callCell(state, { goal: relay })) {
      o.waves += 1;
      o.nextWaveTick = state.tick + toTicks(c.maxGapSec);
      covertRadio(state, `관제: ${o.waves}번째 조가 온다. 장치 곁을 비우지 마라.`);
    }
  }

  // 침투원만 곁에 있으면 장치가 넘어간다
  const r2 = c.radius * c.radius;
  const intruder = state.enemies.some((e) => e.alive && e.rival && !e.rival.fleeing && distSq(e.x, e.y, relay.x, relay.y) <= r2);
  // 우리 대원이 돌아오면 넘어가던 것이 천천히 되돌아온다. 지키는 쪽은 반경을 넓게 본다
  if (squadNear(state, relay.x, relay.y, c.guardRadius)) {
    if (relay.ticks > 0 && state.tick % c.recoverEvery === 0) relay.ticks -= 1;
  } else if (intruder) relay.ticks += 1;
  if (relay.ticks >= relay.need) {
    relay.lost = true;
    const next = activeRelay(o);
    state.events.push({ type: 'relayLost', x: relay.x, y: relay.y, last: next === null });
    if (!next) {
      o.failed = true;
      covertRadio(state, '관제: 장치를 모두 잃었다. 전송이 끊겼다. 철수하라.');
      requestAbort(state);
      return;
    }
    for (const cell of run.cells) cell.goal = next;
    covertRadio(state, '관제: 첫 장치를 잃었다. 예비 장치로 옮겨라.');
  }

  if ((o.waves >= c.cells && run.cells.length === 0) || state.tick >= o.holdUntil) {
    o.done = true;
    state.events.push({ type: 'dataTaken', x: relay.x, y: relay.y, remaining: 0 });
    covertRadio(state, '관제: 전송이 끝났다. 수송기를 보낸다.');
  }
}

const AGENT_LOST = '관제: 요원이 쓰러졌다. 전송은 이어진다. 장치를 지켜라.';

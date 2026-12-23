// 확산 저지 목표 (docs/design/11-missions-and-maps.md 3.1) [잠정]: 외계 확산기의 전원 장치 여러 곳 중 몇 곳을 끄면
// 본체의 보호가 풀리고, 본체를 멈추면 목표 달성이다. 남은 시간은 전원 장치를 끌 때마다 늘고, 0 이 되면 실패한다.
import type { DefuseObjectiveDef } from '../content/chapters';
import type { Rng } from '../core/rng';
import { createHoldPoint, tickHold, type HoldPoint } from './holdPoint';
import { requestAbort } from './objectives';
import type { RunState } from './state';

export interface DefuseObjectiveState {
  kind: 'defuse';
  def: DefuseObjectiveDef;
  /** 전원 장치 자리 (목표 RNG 로 정한다) */
  nodes: HoldPoint[];
  /** 끈 전원 장치 수 */
  cut: number;
  /** 본체. cut 이 required 에 이르면 멈출 수 있다 */
  core: HoldPoint;
  /** 확산까지 남은 틱 (0 이면 실패). 본체를 멈추면 더 줄지 않는다 */
  leftTicks: number;
  failed: boolean;
}

/** 전원 장치는 시작 지점 둘레에 고르게(±jitter) 놓아 어느 쪽으로 가든 고를 것이 있게 한다 */
export function createDefuseState(def: DefuseObjectiveDef, toTicks: (seconds: number) => number, rng: Rng): DefuseObjectiveState {
  const base = rng.range(0, Math.PI * 2);
  const gap = (Math.PI * 2) / def.nodes;
  const nodes: HoldPoint[] = [];
  for (let i = 0; i < def.nodes; i++) {
    const a = base + gap * (i + rng.range(-0.25, 0.25));
    const r = rng.range(def.distMin, def.distMax);
    nodes.push(createHoldPoint(Math.cos(a) * r, Math.sin(a) * r, toTicks(def.holdTime)));
  }
  const ca = rng.range(0, Math.PI * 2);
  return {
    kind: 'defuse',
    def,
    nodes,
    cut: 0,
    core: createHoldPoint(Math.cos(ca) * def.coreDist, Math.sin(ca) * def.coreDist, toTicks(def.coreHoldTime)),
    leftTicks: toTicks(def.startTime),
    failed: false,
  };
}

/** 본체를 멈출 수 있는가 (전원 장치를 필요한 만큼 껐는가) */
export function coreExposed(o: DefuseObjectiveState): boolean {
  return o.cut >= o.def.required;
}

export function updateDefuse(state: RunState, o: DefuseObjectiveState, toTicks: (seconds: number) => number): void {
  if (o.failed || o.core.done) return;
  if (!coreExposed(o)) {
    for (const n of o.nodes) {
      if (!tickHold(state, n, o.def.holdRadius)) continue;
      o.cut += 1;
      o.leftTicks += toTicks(o.def.addTime);
      state.events.push({ type: 'nodeCut', x: n.x, y: n.y, remaining: Math.max(0, o.def.required - o.cut), addSec: o.def.addTime });
      if (coreExposed(o)) break;
    }
  } else if (tickHold(state, o.core, o.def.holdRadius)) {
    state.events.push({ type: 'coreStopped', x: o.core.x, y: o.core.y });
    return;
  }
  // 같은 틱에 끝낸 일은 인정한 뒤에 시간을 줄인다
  o.leftTicks -= 1;
  if (o.leftTicks > 0) return;
  o.leftTicks = 0;
  o.failed = true;
  state.events.push({ type: 'defuseFailed', x: o.core.x, y: o.core.y });
  state.events.push({ type: 'radio', text: '본부: 확산을 막지 못했다. 당장 그곳을 벗어나라.' });
  requestAbort(state);
}

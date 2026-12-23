// "지점에 머물면 진행" 공용 규칙 (docs/design/11-missions-and-maps.md 3.2). 확산 저지의 전원 장치, 호송의 길 막힘이 쓰고,
// 비밀 작전의 자료 빼내기·지키기와 기지 방어의 장치도 같은 규칙을 쓰기로 했다. 반경과 시간만 다르다.
// 누적 방식이다: 반경을 벗어나도 쌓인 시간은 남는다. 활동 중인 대원이 한 명이라도 안에 있으면 진행한다(인원수와 무관).
import { distSq } from '../core/math';
import type { RunState } from './state';

export interface HoldPoint {
  x: number;
  y: number;
  /** 머문 누적 틱 */
  ticks: number;
  /** 끝나는 데 필요한 틱 */
  need: number;
  done: boolean;
}

export function createHoldPoint(x: number, y: number, need: number): HoldPoint {
  return { x, y, ticks: 0, need: Math.max(1, need), done: false };
}

/** 활동 중인 대원 중 하나라도 (x, y)에서 반경 r 안(경계 포함)에 있는가 */
export function anyActiveWithin(state: RunState, x: number, y: number, r: number): boolean {
  for (const s of state.squad) if (s.state === 'active' && distSq(s.x, s.y, x, y) <= r * r) return true;
  return false;
}

/** 한 틱 진행한다. 이번 틱에 끝났으면 true */
export function tickHold(state: RunState, p: HoldPoint, radius: number): boolean {
  if (p.done || !anyActiveWithin(state, p.x, p.y, radius)) return false;
  p.ticks += 1;
  p.done = p.ticks >= p.need;
  return p.done;
}

/** 진행 비율 0~1 */
export function holdFrac(p: HoldPoint): number {
  return Math.min(1, p.ticks / p.need);
}

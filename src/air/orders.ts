// 편대 명령의 효과 (결정 56, 04 문서 4.15): 명령마다 동료가 잘하는 일과 못하는 일을 나눈다. 상태를 읽기만 한다.
import { AIR_WING, WING_ORDER_FX } from '../content/aircraft';
import type { AirState, Craft } from './state';

/** 명령에 따른 동료의 피해 배율. 편대장과 주인 없는 피해는 1 이다 */
export function orderDamageMul(state: AirState, owner: Craft | null, target: 'boss' | 'escort'): number {
  if (!owner || owner === state.craft[0]) return 1;
  return WING_ORDER_FX[state.wingOrder][target];
}

/** 명령에 따라 동료가 받는 피해 감소. 편대장은 leadCover 를 쓴다 */
export function orderCover(state: AirState, c: Craft): number {
  return c === state.craft[0] ? leadCover(state) : WING_ORDER_FX[state.wingOrder].armor;
}

/** 모여서 방어: 곁에 붙은 동료 수만큼 편대장이 받는 피해가 준다 (0~1 비율). 편대장이 멈춰 있으면 0 이다 */
export function leadCover(state: AirState): number {
  const per = WING_ORDER_FX[state.wingOrder].cover;
  if (per <= 0) return 0;
  const lead = state.craft[0];
  if (Math.hypot(lead.vx, lead.vy) < AIR_WING.coverMinSpeed) return 0;
  let n = 0;
  for (let i = 1; i < state.craft.length; i++) {
    const c = state.craft[i];
    if (c.alive && Math.hypot(c.x - lead.x, c.y - lead.y) <= AIR_WING.coverRange) n++;
  }
  return per * n;
}

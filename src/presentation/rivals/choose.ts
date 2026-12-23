// 응답회 상태 → 겉모습 단계·자세·몸 방향 (순수 함수, 상태를 읽기만 한다).
import { RIVAL } from '../../content/rival';
import { TELEGRAPH } from '../../simulation/rival/fire';
import type { Enemy, RunState } from '../../simulation/state';

/** 장치에 붙어 푸는 중인 침투원의 적 id 와 그 장치 */
export type Hackers = ReadonlyMap<number, { x: number; y: number }>;
const NONE: Hackers = new Map();

export function hackersOf(state: RunState): Hackers {
  let out: Map<number, { x: number; y: number }> | null = null;
  for (const c of state.rival?.cells ?? []) {
    if (!c.goal || c.hackerId < 0) continue;
    const e = state.enemies.find((q) => q.id === c.hackerId && q.alive);
    const r = RIVAL.cell.hackerReach + 2;
    if (e && !e.rival?.fleeing && (e.x - c.goal.x) ** 2 + (e.y - c.goal.y) ** 2 <= r * r) (out ??= new Map()).set(e.id, c.goal);
  }
  return out ?? NONE;
}

/** 치료받는 동료의 적 id, 없으면 -1. 침투를 맡은 응급수는 치료를 멈춘 채 예전 값이 남을 수 있어 치지 않는다 */
export function healTarget(state: RunState, e: Enemy): number {
  const id = e.rival?.healId ?? -1;
  return id >= 0 && !state.rival?.cells.some((c) => c.hackerId === e.id) ? id : -1;
}

/** 신호기가 우리 손에 잠시 멈췄는가. 멈춘 동안에는 무리가 오지 않으므로 신호기는 꺼지고 바닥 고리도 없다 */
export const signalJammed = (state: RunState): boolean => (state.rival?.hackLeft ?? 0) > 0;

/** 겉모습 단계 (people.ts 의 병과별 단계 번호). healing = 실제로 치료 중 */
export function rivalStage(e: Enemy, hacking = false, healing = e.rival!.healId >= 0): number {
  const a = e.rival!;
  switch (a.branch) {
    case 'agent':
      return a.fleeing ? 1 : hacking ? 2 : 0;
    case 'shield':
      return a.shieldHp <= 0 ? 2 : a.shieldHp < RIVAL.shield.hp / 2 ? 1 : 0;
    case 'medic':
      return a.fleeing ? 2 : healing ? 1 : 0;
    case 'chief':
      return a.channel ? 1 : 0; // 신호가 멈춰도 접시를 세운 동안은 단단하다(channelDamageMul). 자세는 그대로 둔다
    default:
      return a.fleeing ? 1 : 0;
  }
}

/** 쏘고 나서 총이 튀는 시간(초) */
const RECOIL = 0.12;

/** 열 번호. frames·rate 는 외형의 걸음 장수와 초당 반복 수. 예고는 시뮬레이션 상태 그대로 보여 준다 */
export function rivalColumn(e: Enemy, frames: number, rate: number, time: number, moving: boolean, hacking = false): number {
  const a = e.rival!;
  const wind = frames;
  if (a.mode === 'aim') return a.timer < TELEGRAPH[a.attack] * 0.4 ? wind : wind + 1;
  if (a.mode === 'burst') return a.timer < RIVAL.suppress.gap * 0.5 ? wind + 2 : wind + 1;
  if (e.hitFlash > 0) return wind + 3;
  const armed = !a.fleeing && !a.channel && !hacking && a.branch !== 'medic';
  if (armed && a.timer > 0 && a.timer < RECOIL) return wind + 2;
  if (!moving && !a.channel && !hacking) return 0;
  const g = time * rate * (a.fleeing ? 1.3 : 1) + e.id * 0.137;
  return Math.floor((g - Math.floor(g)) * frames) % frames;
}

/** 몸이 보는 방향. tx, ty = 가장 가까운 대원, dx, dy = 앞 프레임에서 움직인 만큼. null 이면 보던 쪽을 지킨다 */
export function rivalAngle(e: Enemy, tx: number, ty: number, dx: number, dy: number, patient: { x: number; y: number } | undefined, goal: { x: number; y: number } | undefined): number | null {
  const a = e.rival!;
  if (a.shieldHp > 0) return a.guard; // 방패가 실제로 막는 쪽
  if (a.mode !== 'move') return Math.atan2(a.dirY, a.dirX);
  if (a.fleeing) return Math.abs(dx) + Math.abs(dy) > 0.2 ? Math.atan2(dy, dx) : null;
  const t = goal ?? patient;
  return t ? Math.atan2(t.y - e.y, t.x - e.x) : Math.atan2(ty - e.y, tx - e.x);
}

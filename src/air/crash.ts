// 모선 격추 → 추락 연출 (결정 48, 검토 문서 4절). 격추가 확정된 뒤의 시간이며, 게임 규칙은 이미 끝났다.
// - 순서: 기울어짐 → 불·연기 → 고도 하강(2D에서는 크기·그림자) → 지면 충돌(bossCrashed). 시간 AIR_RUN.bossDeathTime.
// - 모선 통제가 끊긴 작은 비행체는 차례로 추락한다(보상 없음). 적 탄은 격추 순간 사라진다.
// - 건너뛰기: skipAirCrash → 바로 충돌 직전으로 넘겨 결과 화면까지 짧게 간다. 결과·추락지 미션은 같다(한 번만 만든다).
// 렌더러는 bossCrashView 만 읽는다. 연출용 무작위는 쓰지 않는다(결정적).
import { AIR_RUN } from '../content/airWaves';
import { killEscort } from './combat';
import type { AirState, Boss } from './state';

export const CRASH = {
  /** 지면 충돌 시점 (진행 비율) */
  impactAt: 0.82,
  /** 최대 기울기(rad) */
  tiltMax: 0.6,
  /** 충돌 직전 크기 (고도가 낮아질수록 작게) */
  minScale: 0.5,
  /** 작은 비행체가 모두 떨어지는 시점 (진행 비율) */
  escortsGoneAt: 0.7,
} as const;

export interface BossCrashView {
  /** 0 → 1 진행 */
  t: number;
  /** 기울기(rad) */
  tilt: number;
  /** 그림 크기 배율 (고도) */
  scale: number;
  /** 그림자 거리 비율 (1 = 높이 떠 있음, 0 = 지면) */
  altitude: number;
  /** 연기·불 세기 0~1 */
  smoke: number;
  /** 지면에 닿았는가 */
  impacted: boolean;
}

function progress(b: Boss): number {
  if (b.dyingLeft < 0) return -1;
  return Math.max(0, Math.min(1, 1 - b.dyingLeft / AIR_RUN.bossDeathTime));
}

/** 렌더러용 추락 상태. 추락 중이 아니면 null */
export function bossCrashView(b: Boss): BossCrashView | null {
  const t = progress(b);
  if (t < 0) return null;
  const fall = Math.min(1, t / CRASH.impactAt);
  return {
    t,
    tilt: CRASH.tiltMax * fall * fall,
    scale: 1 - (1 - CRASH.minScale) * fall * fall,
    altitude: 1 - fall,
    smoke: Math.min(1, t * 2.5),
    impacted: t >= CRASH.impactAt,
  };
}

/** 격추 순간 (combat.ts 가 부른다): 적 탄 제거 */
export function beginCrash(state: AirState): void {
  for (const s of state.enemyShots) s.alive = false;
}

/** 추락 진행 (boss.ts 의 격추 분기에서 매 틱) */
export function updateCrash(state: AirState, b: Boss, dt: number): void {
  const before = progress(b);
  b.dyingLeft -= dt;
  const t = progress(b);
  // 고도가 떨어지며 미끄러지듯 내려간다 (화면 y 이동은 작게: 탑다운에서 y 는 고도가 아니다)
  b.y += 30 * dt * (1 - t);
  b.x += 18 * dt * (1 - t);
  if (before < CRASH.impactAt && t >= CRASH.impactAt) {
    state.events.push({ type: 'bossCrashed', x: b.x, y: b.y, radius: b.radius * 3 });
    state.events.push({ type: 'explosion', x: b.x, y: b.y, radius: b.radius * 3, source: 'boss' });
  }
  // 통제가 끊긴 작은 비행체: id 순서로 흩어진 시점에 떨어진다 (결정적)
  for (const e of state.escorts) {
    if (!e.alive) continue;
    const at = ((e.id * 7919) % 97) / 97 * CRASH.escortsGoneAt;
    if (t >= at) killEscort(state, e, false);
  }
}

/** 추락 연출 건너뛰기 (Space·Enter·클릭). 격추 추락 중이 아니면 false */
export function skipAirCrash(state: AirState): boolean {
  const b = state.boss;
  if (!b || b.dyingLeft < 0 || state.outcome !== 'shotDown' || state.phase !== 'playing') return false;
  // 다음 틱에 충돌 이벤트가 나가도록 충돌 시점 한 틱 앞으로. 이미 그 뒤면(건너뛴 뒤 포함) 할 것이 없다
  const target = AIR_RUN.bossDeathTime * (1 - CRASH.impactAt) + AIR_RUN.fixedDt * 0.5;
  if (b.dyingLeft <= target + 1e-9) return false;
  b.dyingLeft = target;
  state.endingLeft = b.dyingLeft; // 충돌 섬광을 보고 끝난다 (추락 시간과 종료 시간은 늘 같다)
  for (const e of state.escorts) if (e.alive) killEscort(state, e, false);
  state.events.push({ type: 'crashSkipped' });
  return true;
}

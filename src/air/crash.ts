// 모선 격추 뒤의 연출 (결정 48, 검토 문서 4절). 격추가 확정된 뒤의 시간이며, 게임 규칙은 이미 끝났다.
// 마지막 일격의 무기로 떨어지는 방식이 갈린다 (fallKind). 어느 쪽이든 시간은 AIR_RUN.bossDeathTime.
// - 추락: 기울어짐 → 불·연기 → 고도 하강(2D에서는 크기·그림자) → 지면 충돌(bossCrashed) → 추락지 회수 미션.
// - 공중 폭파: 유폭 → 선체가 부서짐(bossBrokeUp) → 잔해만 흩어져 떨어짐 → 잔해 회수 미션.
// - 모선 통제가 끊긴 작은 비행체는 차례로 추락한다(보상 없음). 적 탄은 격추 순간 사라진다.
// - 건너뛰기: skipAirCrash → 끝 무렵으로 넘겨 결과 화면까지 짧게 간다. 결과·생기는 미션은 같다(한 번만 만든다).
// 렌더러는 bossCrashView 와 bossBreakupView 만 읽는다. 연출용 무작위는 쓰지 않는다(결정적).
import { AIR_BREAKUP_WEAPONS } from '../content/aircraft';
import { AIR_RUN } from '../content/airWaves';
import { killEscort } from './combat';
import type { AirState, Boss } from './state';

/** 격추한 모선이 떨어지는 방식: 형체를 지킨 채 추락 / 공중에서 부서져 잔해만 떨어짐 */
export type FallKind = 'crash' | 'breakup';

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

export const BREAKUP = {
  /** 선체가 부서지는 시점 (진행 비율) [잠정]. 그 전에는 선체에서 유폭이 이어진다 */
  burstAt: 0.2,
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

export interface BossBreakupView {
  /** 0 → 1 진행 */
  t: number;
  /** 선체가 부서졌는가. 부서진 뒤에는 선체가 없다 */
  burst: boolean;
  /** 부서진 뒤 잔해가 퍼진 정도 0 → 1 */
  spread: number;
  /** 잔해가 남은 정도 1 → 0 (고도가 낮아지며 사라진다) */
  fade: number;
}

/** 마지막 일격으로 떨어지는 방식을 정한다: 미사일이면 공중 폭파, 포면 추락. 캠페인의 첫 격추는 언제나 추락 */
export function fallKind(state: AirState): FallKind {
  return !state.launch.firstKill && AIR_BREAKUP_WEAPONS.has(state.stats.lastBossHitBy ?? '') ? 'breakup' : 'crash';
}

/** 격추 뒤의 진행 비율 0 → 1. 연출이 끝난 뒤에도 1 이라 결과 화면 뒤에 선체가 되살아나지 않는다. 격추되지 않았으면 -1 */
function progress(b: Boss): number {
  if (b.fall === undefined) return -1;
  return Math.max(0, Math.min(1, 1 - b.dyingLeft / AIR_RUN.bossDeathTime));
}

/** 렌더러용 추락 상태. 추락한 모선이 아니면(공중 폭파 포함) null */
export function bossCrashView(b: Boss): BossCrashView | null {
  const t = progress(b);
  if (t < 0 || b.fall === 'breakup') return null;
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

/** 렌더러용 공중 폭파 상태. 공중에서 폭파한 모선이 아니면 null */
export function bossBreakupView(b: Boss): BossBreakupView | null {
  const t = progress(b);
  if (t < 0 || b.fall !== 'breakup') return null;
  const spread = Math.max(0, (t - BREAKUP.burstAt) / (1 - BREAKUP.burstAt));
  return { t, burst: t >= BREAKUP.burstAt, spread, fade: 1 - spread * spread };
}

/** 격추 순간 (combat.ts 가 부른다): 적 탄 제거 */
export function beginCrash(state: AirState): void {
  for (const s of state.enemyShots) s.alive = false;
}

/** 추락하면 지면 충돌, 공중 폭파면 선체가 부서짐 */
function breakHull(state: AirState, b: Boss): void {
  const radius = b.radius * 3;
  state.events.push({ type: b.fall === 'breakup' ? 'bossBrokeUp' : 'bossCrashed', x: b.x, y: b.y, radius });
  state.events.push({ type: 'explosion', x: b.x, y: b.y, radius, source: 'boss' });
}

/** 선체가 부서지는(땅에 닿거나 공중에서) 진행 비율 */
function breakAt(b: Boss): number {
  return b.fall === 'breakup' ? BREAKUP.burstAt : CRASH.impactAt;
}

/** 추락·폭파 진행 (boss.ts 의 격추 분기에서 매 틱) */
export function updateCrash(state: AirState, b: Boss, dt: number): void {
  const before = progress(b);
  b.dyingLeft -= dt;
  const t = progress(b);
  // 고도가 떨어지며 미끄러지듯 내려간다 (화면 y 이동은 작게: 탑다운에서 y 는 고도가 아니다)
  b.y += 30 * dt * (1 - t);
  b.x += 18 * dt * (1 - t);
  if (before < breakAt(b) && t >= breakAt(b)) breakHull(state, b);
  // 통제가 끊긴 작은 비행체: id 순서로 흩어진 시점에 떨어진다 (결정적)
  for (const e of state.escorts) {
    if (!e.alive) continue;
    const at = ((e.id * 7919) % 97) / 97 * CRASH.escortsGoneAt;
    if (t >= at) killEscort(state, e, false);
  }
}

/** 추락·폭파 연출 건너뛰기 (Space·Enter·클릭). 격추 연출 중이 아니면 false */
export function skipAirCrash(state: AirState): boolean {
  const b = state.boss;
  if (!b || b.dyingLeft < 0 || state.outcome !== 'shotDown' || state.phase !== 'playing') return false;
  // 다음 틱에 충돌 이벤트가 나가도록 충돌 시점 한 틱 앞으로. 이미 그 뒤면(건너뛴 뒤 포함) 할 것이 없다
  const target = AIR_RUN.bossDeathTime * (1 - CRASH.impactAt) + AIR_RUN.fixedDt * 0.5;
  if (b.dyingLeft <= target + 1e-9) return false;
  state.events.push({ type: 'crashSkipped' });
  // 공중 폭파: 아직 부서지기 전이면 여기서 부서진다 (부서지는 시점을 뛰어넘으므로 다시 나오지 않는다)
  if (b.fall === 'breakup' && progress(b) < BREAKUP.burstAt) breakHull(state, b);
  b.dyingLeft = target;
  state.endingLeft = b.dyingLeft; // 충돌 섬광을 보고 끝난다 (추락 시간과 종료 시간은 늘 같다)
  for (const e of state.escorts) if (e.alive) killEscort(state, e, false);
  return true;
}

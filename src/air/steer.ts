// 위협 회피 힘: 자동 조종 봇(편대장 측정용)과 동료 기체가 함께 쓴다. 상태를 읽기만 한다.
import type { AirState, Craft } from './state';

export interface Avoidance {
  x: number;
  y: number;
  /** 코앞까지 온 적 탄 수 */
  threat: number;
  /** 이 기체를 쫓는 적 미사일까지의 거리 (없으면 Infinity) */
  missile: number;
}

/** sees 를 주면 그 함수가 false 인 적 탄·소형기·미사일은 못 본 것으로 친다 (실수하는 봇) */
export function avoidance(state: AirState, c: Craft, sees?: (threat: object) => boolean): Avoidance {
  let x = 0;
  let y = 0;
  let threat = 0;
  let missile = Infinity;
  // 접근 중인 탄은 진행 방향 앞쪽 위치까지 보고 피한다
  for (const s of state.enemyShots) {
    if (sees && !sees(s)) continue;
    const dx = c.x - (s.x + s.vx * 0.25);
    const dy = c.y - (s.y + s.vy * 0.25);
    const d = Math.hypot(dx, dy);
    if (d < 170 && d > 1e-3) {
      const w = ((170 - d) / 170) * 3.2;
      x += (dx / d) * w;
      y += (dy / d) * w;
      if (d < 70) threat += 1;
    }
  }
  for (const e of state.escorts) {
    if (sees && !sees(e)) continue;
    const dx = c.x - e.x;
    const dy = c.y - e.y;
    const d = Math.hypot(dx, dy);
    const avoid = e.kind === 'mine' ? 150 : e.guarding ? 0 : 130;
    if (d < avoid && d > 1e-3) {
      const w = ((avoid - d) / avoid) * (e.kind === 'mine' ? 3 : 2);
      x += (dx / d) * w;
      y += (dy / d) * w;
    }
  }
  // 적 미사일: 진행 방향의 옆으로 벗어난다 (선회가 느려 지나친다)
  for (const m of state.enemyMissiles) {
    if (!m.alive || m.target !== c) continue;
    if (sees && !sees(m)) continue;
    const dx = c.x - m.x;
    const dy = c.y - m.y;
    const d = Math.hypot(dx, dy);
    missile = Math.min(missile, d);
    if (d > 260 || d < 1e-3) continue;
    const side = dx * -Math.sin(m.heading) + dy * Math.cos(m.heading) >= 0 ? 1 : -1;
    const w = ((260 - d) / 260) * 3;
    x += -Math.sin(m.heading) * side * w;
    y += Math.cos(m.heading) * side * w;
  }
  return { x, y, threat, missile };
}

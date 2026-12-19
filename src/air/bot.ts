// 공중전 자동 조종 봇 (밸런스 측정·테스트·E2E 용). 시뮬레이션 상태만 읽고 입력 벡터를 돌려준다.
// 규칙: 가까운 적 탄·작은 비행체·기뢰는 피하고, 모선과 무장 사거리 안쪽 거리를 유지하며,
// 위협이 없으면 가까운 에너지 조각을 줍는다. 탄이 몰리면 회피 기동, 멀면 부스트를 쓴다.
import { AIR_MODULES } from '../content/aircraft';
import type { AirState } from './state';

export interface AirBotInput {
  x: number;
  y: number;
  /** 사용할 능동 모듈 키 (없으면 null) */
  module: number | null;
  /** 회피 기동 사용 */
  roll: boolean;
  /** 부스트 누름 */
  boost: boolean;
}

export function airBotInput(state: AirState): AirBotInput {
  const c = state.craft[0];
  let fx = 0;
  let fy = 0;
  let threat = 0;
  // 위협 회피: 접근 중인 탄은 진행 방향 앞쪽 위치까지 보고 피한다
  for (const s of state.enemyShots) {
    const px = s.x + s.vx * 0.25;
    const py = s.y + s.vy * 0.25;
    const dx = c.x - px;
    const dy = c.y - py;
    const d = Math.hypot(dx, dy);
    if (d < 170 && d > 1e-3) {
      const w = ((170 - d) / 170) * 3.2;
      fx += (dx / d) * w;
      fy += (dy / d) * w;
      if (d < 70) threat += 1;
    }
  }
  for (const e of state.escorts) {
    const dx = c.x - e.x;
    const dy = c.y - e.y;
    const d = Math.hypot(dx, dy);
    const avoid = e.kind === 'mine' ? 150 : e.guarding ? 0 : 130;
    if (d < avoid && d > 1e-3) {
      const w = ((avoid - d) / avoid) * (e.kind === 'mine' ? 3 : 2);
      fx += (dx / d) * w;
      fy += (dy / d) * w;
    }
  }
  const b = state.boss;
  const range = state.weapon.range;
  // 가까운 에너지 조각 (위협이 적을 때만 주우러 간다)
  let gBest = Infinity;
  let gx = 0;
  let gy = 0;
  for (const g of state.shards) {
    const d = Math.hypot(g.x - c.x, g.y - c.y);
    if (d < gBest && d < 300) {
      gBest = d;
      gx = g.x;
      gy = g.y;
    }
  }
  if (gBest !== Infinity && threat === 0) {
    fx += ((gx - c.x) / gBest) * 0.9;
    fy += ((gy - c.y) / gBest) * 0.9;
  }
  let far = false;
  if (b && b.alive && b.dyingLeft < 0) {
    // 모선 쪽, 무장 사거리 안쪽 거리를 유지 (모선 기준 요격기 방향으로 hold 만큼 떨어진 지점)
    const hold = Math.min(range * 0.7, 300);
    const away = Math.atan2(c.y - b.y, c.x - b.x);
    const tx = b.x + Math.cos(away) * hold;
    const ty = b.y + Math.sin(away) * hold;
    const dx = tx - c.x;
    const dy = ty - c.y;
    const d = Math.hypot(dx, dy);
    far = d > 420;
    if (d > 30) {
      const w = d > 200 ? 1.6 : 1.1;
      fx += (dx / d) * w;
      fy += (dy / d) * w;
    }
  }
  const len = Math.hypot(fx, fy);
  let module: number | null = null;
  for (const m of state.modules) {
    const def = AIR_MODULES[m.id];
    if (def.kind !== 'active' || m.cooldown > 0 || m.charges <= 0) continue;
    if (m.id === 'mod-aim' && b && b.alive && !b.shielded) module = m.key;
    if (m.id === 'mod-track' && b && b.alive && state.contactLeft < 4 && b.hp / b.maxHp < 0.6) module = m.key;
  }
  // 회피 기동: 탄이 몰리면 쓴다 (충전이 있을 때)
  const roll = threat >= 2 && c.rollCharges > 0 && c.dashLeft <= 0;
  const boost = far && c.boost > 0.35;
  if (len < 0.15) return { x: 0, y: 0, module, roll, boost: false };
  return { x: fx / len, y: fy / len, module, roll, boost };
}

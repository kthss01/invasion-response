// 공중전 자동 조종 봇 (밸런스 측정·테스트·E2E 용). 시뮬레이션 상태만 읽고 입력 벡터를 돌려준다.
// 규칙: 가까운 적 탄·작은 비행체·기뢰는 피하고, 모선과 무장 사거리 안쪽 거리를 유지하며,
// 탄이 몰리면 회피 기동, 모선에서 멀면 부스트를 쓴다.
import { AIR_MODULES } from '../content/aircraft';
import type { AirState } from './state';
import { avoidance } from './steer';

export interface AirBotInput {
  x: number;
  y: number;
  /** 사용할 능동 모듈 키 (없으면 null) */
  module: number | null;
  /** 회피 기동 사용 */
  roll: boolean;
  /** 부스트 누름 */
  boost: boolean;
  /** 대형 미사일 발사 키 (고정이 끝났을 때) */
  missile: boolean;
}

export function airBotInput(state: AirState): AirBotInput {
  const c = state.craft[0];
  const av = avoidance(state, c);
  let fx = av.x;
  let fy = av.y;
  const b = state.boss;
  const range = c.weapon.range;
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
  // 쫓아온 적 미사일도 회피 기동(유인탄)으로 떨친다
  const roll = (av.threat >= 2 || av.missile < 100) && c.rollCharges > 0 && c.dashLeft <= 0;
  // 대형은 보호막이 꺼진 모선에 쏘고, 막혀 있으면 뭉친 무리에 쏜다
  const missile = c.missile?.manual === true && c.seek !== null && c.seek.left <= 0;
  const boost = far && c.boost > 0.35;
  if (len < 0.15) return { x: 0, y: 0, module, roll, boost: false, missile };
  return { x: fx / len, y: fy / len, module, roll, boost, missile };
}

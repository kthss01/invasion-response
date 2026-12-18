// 공중전 자동 조종 봇 (밸런스 측정·테스트·E2E 용). 시뮬레이션 상태만 읽고 입력 벡터를 돌려준다.
// 규칙: 가까운 적 탄·요격정·기뢰는 피하고, 보스가 있으면 보스 아래쪽 사거리 안을 유지하고,
// 없으면 에너지 조각과 가까운 요격정 쪽으로 간다. 회피 장치가 있으면 탄이 몰릴 때 쓴다.
import { AIR_MODULES } from '../content/aircraft';
import type { AirState } from './state';

export interface AirBotInput {
  x: number;
  y: number;
  /** 사용할 능동 모듈 키 (없으면 null) */
  module: number | null;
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
  if (b && b.alive && b.dyingLeft < 0) {
    // 보스 아래쪽, 무장 사거리 안쪽을 유지
    const hold = Math.min(range * 0.7, 300);
    const tx = b.x;
    const ty = b.y + hold;
    const dx = tx - c.x;
    const dy = ty - c.y;
    const d = Math.hypot(dx, dy);
    if (d > 30) {
      fx += (dx / d) * 1.4;
      fy += (dy / d) * 1.4;
    }
  } else {
    let best = Infinity;
    let gx = 0;
    let gy = 0;
    for (const g of state.shards) {
      const d = Math.hypot(g.x - c.x, g.y - c.y);
      if (d < best && d < 420) {
        best = d;
        gx = g.x;
        gy = g.y;
      }
    }
    if (best === Infinity) {
      for (const e of state.escorts) {
        if (e.kind === 'mine') continue;
        const d = Math.hypot(e.x - c.x, e.y - c.y);
        if (d < best) {
          best = d;
          gx = e.x;
          gy = e.y;
        }
      }
      // 사거리 근처까지만 다가간다 (정면 사격 무장은 계속 기수를 들이댄다)
      if (state.weapon.mode !== 'cone' && best < Math.min(range * 0.6, 260)) best = Infinity;
    }
    if (best !== Infinity) {
      const d = Math.hypot(gx - c.x, gy - c.y) || 1;
      fx += ((gx - c.x) / d) * 1.1;
      fy += ((gy - c.y) / d) * 1.1;
    }
  }
  const len = Math.hypot(fx, fy);
  let module: number | null = null;
  for (const m of state.modules) {
    const def = AIR_MODULES[m.id];
    if (def.kind !== 'active' || m.cooldown > 0 || m.charges <= 0) continue;
    if (m.id === 'mod-dodge' && threat >= 2) module = m.key;
    if (m.id === 'mod-aim' && b && b.alive && !b.shielded) module = m.key;
    if (m.id === 'mod-track' && b && b.alive && state.contactLeft < 4 && b.hp / b.maxHp < 0.6) module = m.key;
  }
  if (len < 0.15) return { x: 0, y: 0, module };
  return { x: fx / len, y: fy / len, module };
}

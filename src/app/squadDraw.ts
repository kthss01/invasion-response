// 분대 시뮬레이션 상태(작업 A) → 분대 그리기 상태(작업 C, squadView.ts) 변환. 표시 전용이며 상태를 바꾸지 않는다.
import type { RunState } from '../simulation/state';
import type { SoldierDrawState } from '../presentation/squadView';

/** 발사 후 총구 섬광을 보이는 틱 수 */
const FIRE_FLASH_TICKS = 4;
/** 피격 번쩍임: 무적 시작 후 이 시간(초) 동안 */
const HIT_FLASH = 0.1;

/** 분대장: 계급이 가장 높은 활동 가능 대원(동률이면 출격 순서가 앞선 대원) */
function leaderIndex(state: RunState): number {
  let best = -1;
  for (const m of state.squad) {
    if (m.state === 'dead' || m.state === 'extracted') continue;
    if (best < 0 || m.rank > state.squad[best].rank) best = m.index;
  }
  return best;
}

export function squadDrawStates(state: RunState): SoldierDrawState[] {
  const moving = state.moveX !== 0 || state.moveY !== 0;
  const invulnTime = state.balance.squad.invulnTime;
  const leader = leaderIndex(state);
  const out: SoldierDrawState[] = [];
  for (const m of state.squad) {
    if (m.state === 'dead' || m.state === 'extracted') continue; // 전사자는 시신 대신 사라진다(표시 방식은 작업 C 후속)
    const carrier = m.carriedBy >= 0 ? state.squad[m.carriedBy] : null;
    out.push({
      id: m.id,
      name: m.name,
      classId: m.classId,
      tier: m.tier,
      x: m.x,
      y: m.y,
      radius: m.radius,
      hp: m.hp,
      maxHp: m.maxHp,
      life: m.state,
      faceX: m.faceX,
      faceY: m.faceY,
      aimX: m.faceX,
      aimY: m.faceY,
      moving: moving && m.state === 'active',
      hitFlash: m.invuln > 0 && m.invuln > invulnTime * m.mods.invulnMul - HIT_FLASH,
      invulnerable: m.invuln > 0,
      firing: m.firedTick >= 0 && state.tick - m.firedTick < FIRE_FLASH_TICKS,
      carrying: m.carrying >= 0,
      carrierId: carrier ? carrier.id : null,
      bleedLeft: m.state === 'downed' || m.state === 'carried' ? m.bleed : 0,
      bleedMax: m.bleedMax,
      stabilized: m.stabilized,
      leader: m.index === leader,
    });
  }
  return out;
}

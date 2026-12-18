// 런 상태 + 분대 표시 상태 → 사주경계 자세 입력(squadPose.ts). 읽기 전용이며 런 상태를 바꾸지 않는다.
// 장전 필드는 분대 시뮬레이션(chapter-system)이 구현 중이므로 선택적으로 읽는다(readAmmo).
import type { RunState, Soldier } from '../simulation/state';
import { POSE, type PoseInput } from './squadPose';
import type { SoldierDrawState } from './squadView';

/** 장전 상태 (시뮬레이션에 필드가 있으면). 비율은 0~1 */
export interface AmmoView {
  ammo: number;
  magazine: number;
  /** 장전 중이면 진행 0~1, 아니면 null */
  reload: number | null;
}

/** 장전 필드 후보 이름 (시뮬레이션 구현 전 선택적 읽기) */
interface ReloadFields {
  ammo: number;
  magazine: number;
  reloadLeft: number;
  reloadTime: number;
}

/** 대원 런 상태에서 탄창·장전을 읽는다. 시뮬레이션에 필드가 아직 없으면 null */
export function readAmmo(s: Soldier): AmmoView | null {
  const r = s as Soldier & Partial<ReloadFields>;
  if (typeof r.ammo !== 'number' || typeof r.magazine !== 'number' || r.magazine <= 0) return null;
  const left = typeof r.reloadLeft === 'number' ? r.reloadLeft : 0;
  const total = typeof r.reloadTime === 'number' && r.reloadTime > 0 ? r.reloadTime : 0;
  return {
    ammo: Math.max(0, r.ammo),
    magazine: r.magazine,
    reload: left > 0 && total > 0 ? Math.max(0, Math.min(1, 1 - left / total)) : left > 0 ? 0 : null,
  };
}

/** 대원 무기 사거리 (시뮬레이션 weaponRange 와 같은 식) */
function rangeOf(state: RunState, s: Soldier): number {
  const w = state.balance.squadWeapons[s.weapon];
  return (w ? w.range : 0) * s.mods.rangeMul;
}

/**
 * 자세 입력 만들기. members 는 renderer 에 넘어온 표시 상태(활동 대원 순서 = 대형 칸 순서).
 * state 가 없거나 대원을 못 찾으면(검증용 미리보기) 조준·위협 없이 칸만 채운다.
 */
export function buildPoseInputs(members: readonly SoldierDrawState[], state: RunState | null): PoseInput[] {
  const active = members.filter((m) => m.life === 'active');
  const out: PoseInput[] = [];
  const tps = state ? 1 / state.balance.run.fixedDt : 60;
  const aimTicks = Math.round(POSE.aimHold * tps);
  active.forEach((m, slot) => {
    const s = state?.squad.find((q) => q.id === m.id);
    let aimAngle: number | null = null;
    let threatAngle: number | null = null;
    let threatDist = Infinity;
    if (state && s) {
      if (s.firedTick >= 0 && state.tick - s.firedTick <= aimTicks) aimAngle = Math.atan2(s.faceY, s.faceX);
      const range = rangeOf(state, s);
      let best = range * range;
      for (const e of state.enemies) {
        if (!e.alive || e.suppressed) continue;
        const dx = e.x - s.x;
        const dy = e.y - s.y;
        const d = dx * dx + dy * dy;
        if (d < best) {
          best = d;
          threatAngle = Math.atan2(dy, dx);
          threatDist = Math.sqrt(d);
        }
      }
    } else if (m.aimX !== undefined && m.aimY !== undefined && m.firing) {
      aimAngle = Math.atan2(m.aimY, m.aimX);
    }
    out.push({ id: m.id, slot, slotCount: active.length, carrying: m.carrying, leader: m.leader, aimAngle, threatAngle, threatDist });
  });
  return out;
}

/** 이동 입력 방향. 정지면 null. 런 상태가 없으면(미리보기) 표시 상태의 moving·face 로 대신한다 */
export function moveAngleOf(members: readonly SoldierDrawState[], state: RunState | null): number | null {
  if (state && !members.some((m) => m.id && !state.squad.some((q) => q.id === m.id))) {
    return state.moveX !== 0 || state.moveY !== 0 ? Math.atan2(state.moveY, state.moveX) : null;
  }
  const mv = members.find((m) => m.life === 'active' && m.moving);
  return mv ? Math.atan2(mv.faceY, mv.faceX) : null;
}

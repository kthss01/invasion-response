// 런 상태 + 분대 표시 상태 → 사주경계 자세 입력(squadPose.ts). 읽기 전용이며 런 상태를 바꾸지 않는다.
// 탄창·장전 표시값도 여기서 읽는다(readAmmo).
import type { Balance } from '../content/balance';
import { gunModeStats } from '../simulation/gunStats';
import type { RunState, Soldier } from '../simulation/state';
import { weaponRange } from '../simulation/weapons';
import { filledPips, pipsOf, type AmmoState } from './ammoPips';
import { POSE, type PoseInput } from './squadPose';
import type { SoldierDrawState } from './squadView';

/** 장전 상태. 비율은 0~1 */
export interface AmmoView {
  ammo: number;
  magazine: number;
  /** 장전 중이면 진행 0~1 (한 발씩 장전이면 탄창이 차오르는 비율), 아니면 null */
  reload: number | null;
  /** 한 발씩 장전하는 총기 (펌프 산탄총). 자동 산탄총처럼 상자 탄창이면 false */
  perShell: boolean;
  /** 지금 동작 하나의 진행 0~1: 탄창 교체 전체, 한 발씩이면 넣고 있는 한 발. 장전 중이 아니면 null */
  step: number | null;
  /** 탄약 칸 (ammoPips.ts): 전체 칸 수와 켜진 칸 수. 장전 중에는 채워지는 만큼 켜진다 */
  pips: number;
  filled: number;
  state: AmmoState;
}

/**
 * 대원 런 상태에서 탄창·장전을 읽는다 (분대 설계 3.5). 탄창이 없는 무기면 null.
 * 한 발씩 장전 여부는 총기 계열이 아니라 대원 총기 × 사격 방식의 수치(gunModeStats.reloadPerRound)로 판단한다
 * — 시뮬레이션 장전(weapons.ts)과 같은 기준.
 */
export function readAmmo(s: Soldier, balance: Balance): AmmoView | null {
  if (!(s.magazine > 0)) return null;
  const ammo = Math.max(0, s.ammo);
  const gun = gunModeStats(balance, s.gun, s.fireMode);
  const perShell = gun.reloadPerRound;
  let reload: number | null = null;
  let step: number | null = null;
  if (s.reloading) {
    const p = s.reloadTime > 0 ? Math.max(0, Math.min(1, 1 - s.reloadLeft / s.reloadTime)) : 0;
    step = p;
    // 한 발씩 장전하면 실제 탄 수 + 지금 넣는 한 발의 진행으로 차오르고, 탄창 교체면 진행률 그대로
    reload = perShell ? Math.min(1, (ammo + p) / s.magazine) : p;
  }
  const pips = pipsOf(s.magazine, gun.burst);
  const filled = reload !== null && !perShell ? Math.floor(reload * pips.count) : filledPips(pips, ammo);
  const state: AmmoState =
    reload !== null ? 'reloading' : ammo <= 0 ? 'empty' : s.reloadQueued ? 'queued' : ammo / s.magazine < balance.squad.coverReloadBelow ? 'low' : 'ok';
  return { ammo, magazine: s.magazine, reload, perShell, step, pips: pips.count, filled, state };
}

/** 대원 무기 사거리 (시뮬레이션 weaponRange 와 같은 식) */
function rangeOf(state: RunState, s: Soldier): number {
  return weaponRange(state, s); // 총기·사격 방식 반영 (결정 35·38)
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

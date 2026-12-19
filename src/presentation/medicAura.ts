// 의무병 강화 오라 '야전 지휘' 표시 (결정 45, 분대 설계 12.10) — 표시 전용 판정.
// 12.10: 의무병 반경 200 안 대원의 연사 +10%·조준 +5, 의무병이 쓰러지면 꺼진다.
// 시뮬레이션에 오라 효과가 들어오기 전이라 표시층이 같은 규칙(반경·활동 중 의무병)으로 범위만 계산한다.
// 시뮬레이션이 오라를 구현하면 그쪽 상태(버프 여부)를 읽도록 바꾼다. 수치는 [잠정].
import type { ClassId } from '../squad/contract';

/** 12.10 오라 반경 (wu) [잠정] */
export const MEDIC_AURA_RADIUS = 200;

export interface AuraMember {
  classId: ClassId;
  /** 활동 중 (쓰러짐·업힘·전사·탈출이 아님) */
  active: boolean;
  x: number;
  y: number;
}

/** 오라를 내는 대원(활동 중 의무병)의 번호 */
export function medicAuraSources(members: readonly AuraMember[]): number[] {
  const out: number[] = [];
  members.forEach((m, i) => {
    if (m.active && m.classId === 'support') out.push(i);
  });
  return out;
}

/** 대원별 강화 여부: 활동 중이고 활동 중 의무병 반경 안(의무병 자신 포함) */
export function medicAuraBuffed(members: readonly AuraMember[], radius = MEDIC_AURA_RADIUS): boolean[] {
  const sources = medicAuraSources(members);
  const r2 = radius * radius;
  return members.map((m) => m.active && sources.some((i) => (members[i].x - m.x) ** 2 + (members[i].y - m.y) ** 2 <= r2));
}

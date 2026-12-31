// 전투에서 드러나는 직업 (docs/design/18-identity-overhaul.md 4.2).
// 기갑병과 감응병은 classId 가 원래 병과로 남는다. 지휘 명령, 그림, 이름표가 저마다 판정하면 어긋나므로 이 파일 하나를 함께 쓴다.
import type { ClassId, SoldierRecord } from '../squad/contract';
import type { CombatClassId } from './classes';

export type CombatRole = CombatClassId | 'mech' | 'psi';

export const COMBAT_ROLES: readonly CombatRole[] = ['assault', 'infantry', 'rocketeer', 'heavy', 'sniper', 'support', 'engineer', 'mech', 'psi'];

/** 기갑 > 감응 > 병과 순으로 정한다. 신병은 null. 런의 대원(Soldier)과 출격 대원(DeployedSoldier)을 모두 받는다 */
export function combatRole(s: { classId: ClassId; mech?: unknown; psi?: unknown }): CombatRole | null {
  if (s.mech) return 'mech';
  if (s.psi) return 'psi';
  return s.classId === 'rookie' ? null : s.classId;
}

/** 기지 명단의 대원. 슈트를 잃은 기갑병도 기갑병이고, 감응은 재능이 확인된(1단계 이상) 대원만이다 */
export function recordRole(s: Pick<SoldierRecord, 'classId' | 'enhance'>): CombatRole | null {
  return combatRole({ classId: s.classId, mech: s.enhance?.mech, psi: (s.enhance?.psi?.level ?? 0) > 0 });
}

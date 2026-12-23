// 대원 총기 수치 (결정 35). 총마다 사격 방식이 하나로 정해져 있다(결정 81: 사격 방식 선택을 없앴다).
// 계열 기본 총(돌격소총·펌프 산탄총·중기관총·저격총)은 balance.squadWeapons 의 계열 키(rifle·shotgun·mg·sniperRifle)를 쓰고,
// 나머지 총은 자기 키를 쓴다. 수치 객체를 그대로 돌려준다(복사 없음).
import type { Balance, SquadWeaponKind, SquadWeaponStats } from '../content/balance';
import { findGun } from '../content/guns';
import { MECH_GUN } from '../content/mech';
import type { GunFamily, GunId } from '../squad/contract';

/** 총기 계열 → 표시·탄 종류 (= 계열 기본 총의 수치 키) */
const FAMILY_KIND: Readonly<Record<GunFamily, SquadWeaponKind>> = {
  rifle: 'rifle',
  shotgun: 'shotgun',
  mg: 'mg',
  sniper: 'sniperRifle',
};

/** 총기의 표시·탄 종류 (모르는 총은 소총) */
export function gunKind(gun: GunId): SquadWeaponKind {
  if (gun === MECH_GUN) return 'mg'; // 기갑병 기관포의 표시·탄 종류
  const def = findGun(gun);
  return def ? FAMILY_KIND[def.family] : 'rifle';
}

/** 총기의 계열 (모르는 총은 소총) */
export function gunFamily(gun: GunId): GunFamily {
  if (gun === MECH_GUN) return 'mg';
  return findGun(gun)?.family ?? 'rifle';
}

/** 총기 발사 수치 */
export function squadGunStats(balance: Balance, gun: GunId): SquadWeaponStats {
  return balance.squadWeapons[gun] ?? balance.squadWeapons[gunKind(gun)];
}

